import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadService() {
  const source = readFileSync(new URL('./native-scanner.service.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    () => { throw new Error('Unexpected dependency'); }, module, module.exports,
  );
  return module.exports;
}

const { scanQrCode } = loadService();

function apiReturning(result) {
  return {
    calls: [],
    async scanCode(options) {
      this.calls.push(options);
      return result;
    },
  };
}

function apiFailing(errMsg) {
  return {
    calls: [],
    async scanCode(options) {
      this.calls.push(options);
      throw { errMsg };
    },
  };
}

test('scanQrCode returns the decoded text from a native QR scan', async () => {
  const api = apiReturning({
    result: 't=v&w=12&v=34&k=abc123',
    scanType: 'qrCode',
    rawData: 't=v&w=12&v=34&k=abc123',
    charSet: 'utf-8',
    path: '',
    errMsg: 'scanCode:ok',
  });
  const outcome = await scanQrCode(api);
  assert.deepEqual(outcome, { status: 'success', text: 't=v&w=12&v=34&k=abc123' });
  assert.equal(api.calls.length, 1);
  assert.deepEqual(api.calls[0], { scanType: ['qrCode'], onlyFromCamera: true });
});

test('scanQrCode reports a user cancel separately from a failure', async () => {
  const api = apiFailing('scanCode:fail cancel');
  assert.deepEqual(await scanQrCode(api), { status: 'cancelled' });
});

test('scanQrCode surfaces the native error message on failure', async () => {
  const api = apiFailing('scanCode:fail permission denied');
  const outcome = await scanQrCode(api);
  assert.equal(outcome.status, 'error');
  assert.match(outcome.message, /permission denied/);
});

test('scanQrCode rejects an empty scan result instead of treating it as success', async () => {
  const api = apiReturning({ result: '', errMsg: 'scanCode:ok' });
  assert.equal((await scanQrCode(api)).status, 'error');
});
