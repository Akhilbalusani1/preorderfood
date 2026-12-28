import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { PASSWORD } from './support.ts';

const replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'warn',
  PORT: '4100',
  APP_ORIGINS: 'http://localhost:4100',
  MONGODB_URI: replicaSet.getUri(),
  MONGODB_DB: 'pof_e2e',
  DEMO_PASSWORD: PASSWORD,
  RATE_LIMIT_MULTIPLIER: '1000',
});
await import('../server/scripts/seed.ts');
await import('../server/src/main.ts');
