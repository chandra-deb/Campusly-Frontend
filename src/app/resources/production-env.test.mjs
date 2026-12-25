import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');

function parseEnvFile(relativePath) {
  const values = {};
  for (const raw of readFileSync(resolve(root, relativePath), 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const index = line.indexOf('=');
    if (index === -1) continue;
    const key = line.slice(0, index).trim();
    const value = line
      .slice(index + 1)
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2');
    values[key] = value;
  }
  return values;
}

test('production build env uses the live API chat data source', () => {
  const env = parseEnvFile('.env.production');
  assert.equal(
    env.VITE_CHAT_DATA_SOURCE,
    'api',
    '.env.production must set VITE_CHAT_DATA_SOURCE=api so release builds never default to mock chat',
  );
});
