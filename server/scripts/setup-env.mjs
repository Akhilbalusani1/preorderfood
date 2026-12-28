// Creates .env from .env.example with freshly generated local secrets.
// Never overwrites an existing .env.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const target = fileURLToPath(new URL('.env', root));

if (existsSync(target)) {
  console.log('.env already exists; leaving it untouched.');
} else {
  const secret = () => randomBytes(18).toString('base64url');
  const appPassword = secret();
  const text = readFileSync(new URL('.env.example', root), 'utf8')
    .replaceAll('<app-password>', appPassword)
    .replace('<root-password>', secret())
    .replace('<demo-password>', `demo-${randomBytes(6).toString('base64url')}`);
  writeFileSync(target, text, { mode: 0o600 });
  console.log('Created .env with generated local passwords. It is git-ignored.');
}
