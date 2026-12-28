// Runs a persistent, authenticated, single-node MongoDB replica set for local work.
// The official mongod binary is downloaded and cached on first use, so neither
// Docker nor a system-wide MongoDB install is needed. Data lives in .data/mongo.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
import { MongoBinary } from 'mongodb-memory-server-core';

const root = fileURLToPath(new URL('../../', import.meta.url));
try {
  process.loadEnvFile(join(root, '.env'));
} catch {
  console.error('No .env found. Run `npm run setup` first.');
  process.exit(1);
}

const port = Number(process.env.LOCAL_MONGO_PORT ?? 27027);
const rootPassword = process.env.LOCAL_MONGO_ROOT_PASSWORD;
const dbName = process.env.MONGODB_DB;
const appUri = new URL(process.env.MONGODB_URI ?? '');
if (!rootPassword || !dbName) throw new Error('LOCAL_MONGO_ROOT_PASSWORD and MONGODB_DB are required.');
if (appUri.hostname !== '127.0.0.1' || Number(appUri.port) !== port) {
  throw new Error('MONGODB_URI does not point at the local database; refusing to manage it.');
}

const dataDir = join(root, '.data', 'mongo');
const keyFile = join(root, '.data', 'mongo.key');
mkdirSync(dataDir, { recursive: true });
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(96).toString('base64'), { mode: 0o400 });

console.log('Locating mongod (first run downloads it)...');
const binary = await MongoBinary.getPath();
const mongod = spawn(
  binary,
  [
    '--dbpath',
    dataDir,
    '--port',
    String(port),
    '--bind_ip',
    '127.0.0.1',
    '--replSet',
    'rs0',
    '--auth',
    '--keyFile',
    keyFile,
    '--quiet',
    '--logpath',
    join(root, '.data', 'mongod.log'),
  ],
  { stdio: 'inherit' },
);
mongod.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => mongod.kill('SIGINT'));

const connect = async (auth) => {
  const client = new MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true`, {
    serverSelectionTimeoutMS: 20_000,
    ...(auth ? { auth: { username: 'root', password: rootPassword }, authSource: 'admin' } : {}),
  });
  return client.connect();
};
const untilPrimary = async (client) => {
  for (let i = 0; i < 100; i += 1) {
    if ((await client.db('admin').command({ hello: 1 })).isWritablePrimary) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('mongod did not become primary within 20 seconds.');
};

try {
  // Until the first user exists, mongod allows this bootstrap from localhost only.
  const marker = join(root, '.data', 'initialised');
  if (!existsSync(marker)) {
    const bootstrap = await connect(false);
    await bootstrap.db('admin').command({
      replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${port}` }] },
    });
    await untilPrimary(bootstrap);
    await bootstrap.db('admin').command({ createUser: 'root', pwd: rootPassword, roles: ['root'] });
    await bootstrap.close();

    writeFileSync(marker, new Date().toISOString());
  }
  const admin = await connect(true);
  await untilPrimary(admin);
  // Also runs when .env names a new database: each one gets its own user, limited to it.
  const db = admin.db(dbName);
  const user = decodeURIComponent(appUri.username);
  if ((await db.command({ usersInfo: user })).users.length === 0) {
    // Least privilege: this one database only, plus collMod so validators can evolve.
    await db.command({
      createRole: 'preorderApp',
      privileges: [{ resource: { db: dbName, collection: '' }, actions: ['collMod'] }],
      roles: [{ role: 'readWrite', db: dbName }],
    });
    await db.command({ createUser: user, pwd: decodeURIComponent(appUri.password), roles: ['preorderApp'] });
  }
  const { version } = await admin.db('admin').command({ buildInfo: 1 });
  await admin.close();
  console.log(`MongoDB ${version} ready on 127.0.0.1:${port} (database ${dbName}). Ctrl+C stops it.`);
} catch (error) {
  console.error('Local MongoDB failed to start:', error.message);
  mongod.kill('SIGINT');
  process.exitCode = 1;
}
