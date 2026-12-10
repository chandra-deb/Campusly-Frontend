import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadAttendanceLinks() {
  const source = readFileSync(new URL('./attendance-links.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    () => { throw new Error('Unexpected dependency'); }, module, module.exports,
  );
  return module.exports;
}
const links = loadAttendanceLinks();

test('volunteer attendance URL is normalized to the confirmation query', () => {
  assert.equal(
    links.parseAttendanceScanQuery('https://campus.example/a?t=v&w=12&v=34&k=abc123'),
    't=v&w=12&v=34&k=abc123',
  );
});

test('relative /a link and a bare query string are both accepted', () => {
  assert.equal(
    links.parseAttendanceScanQuery('/a?t=v&w=7&v=8&k=tok'),
    't=v&w=7&v=8&k=tok',
  );
  assert.equal(
    links.parseAttendanceScanQuery('t=v&w=7&v=8&k=tok'),
    't=v&w=7&v=8&k=tok',
  );
});

test('standard attendance tokens are forwarded as a token query', () => {
  assert.equal(
    links.parseAttendanceScanQuery('https://campus.example/attendance?token=xyz'),
    'token=xyz',
  );
  assert.equal(
    links.parseAttendanceScanQuery('/attendance?t=s&k=xyz'),
    'token=xyz',
  );
});

test('token characters that need encoding survive the round trip', () => {
  const query = links.parseAttendanceScanQuery('/attendance?token=a%2Bb%2Fc%3D');
  assert.equal(query, 'token=a%2Bb%2Fc%3D');
  const params = new URLSearchParams(query);
  assert.equal(params.get('token'), 'a+b/c=');
});

test('unrelated QR text and incomplete volunteer links are rejected', () => {
  assert.equal(links.parseAttendanceScanQuery('https://example.com/profile?id=9'), null);
  assert.equal(links.parseAttendanceScanQuery('just some plain text'), null);
  assert.equal(links.parseAttendanceScanQuery('/a?t=v&w=12&v=34'), null);
  assert.equal(links.parseAttendanceScanQuery('/a?t=v&w=0&v=34&k=tok'), null);
  assert.equal(links.parseAttendanceScanQuery('/attendance?t=s'), null);
});

test('URL resolution and QR parsing work without global URL and strip URL fragments', () => {
  const originalURL = Object.getOwnPropertyDescriptor(globalThis, 'URL');
  Object.defineProperty(globalThis, 'URL', { value: undefined, configurable: true });
  try {
    assert.equal(links.resolveQrBaseUrl('https://ncams.tech/', ''), 'https://ncams.tech');
    assert.equal(
      links.parseAttendanceScanQuery('https://ncams.tech/a?t=v&w=12&v=34&k=abc123#section'),
      't=v&w=12&v=34&k=abc123',
    );
  } finally {
    if (originalURL) Object.defineProperty(globalThis, 'URL', originalURL);
  }
});
