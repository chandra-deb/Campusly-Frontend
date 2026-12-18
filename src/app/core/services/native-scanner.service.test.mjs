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

const { scanQrCode, registerNativeCameraScanner } = loadService();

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

test('scanQrCode treats Chinese cancel errors and string rejections cleanly', async () => {
  assert.deepEqual(await scanQrCode(apiFailing('scanCode:fail 用户取消')), { status: 'cancelled' });
  const outcome = await scanQrCode({
    async scanCode() {
      throw 'permission denied';
    },
  });
  assert.deepEqual(outcome, { status: 'error', message: 'permission denied' });
});

test('scanQrCode requests Android CAMERA permission before calling scanCode', async () => {
  const events = [];
  const permissionApi = {
    requestPermissions(perms, onSuccess) {
      events.push(['perm', perms]);
      onSuccess({ granted: perms });
    },
  };
  const scanApi = {
    async scanCode(options) {
      events.push(['scan', options]);
      return { result: 't=v&w=1&v=2&k=abc' };
    },
  };

  const outcome = await scanQrCode(scanApi, permissionApi);
  assert.deepEqual(outcome, { status: 'success', text: 't=v&w=1&v=2&k=abc' });
  assert.deepEqual(events[0], ['perm', ['android.permission.CAMERA']]);
  assert.equal(events[1][0], 'scan');
});

test('scanQrCode returns permission error without opening scanCode when Android denies CAMERA', async () => {
  const deniedApi = apiReturning({ result: 'should-not-run' });
  const deniedOnce = {
    requestPermissions(_perms, onSuccess) {
      onSuccess({ deniedPresent: ['android.permission.CAMERA'] });
    },
  };
  const outcomeOnce = await scanQrCode(deniedApi, deniedOnce);
  assert.equal(outcomeOnce.status, 'error');
  assert.match(outcomeOnce.message, /denied/i);
  assert.equal(deniedApi.calls.length, 0);

  const deniedAlways = {
    requestPermissions(_perms, onSuccess) {
      onSuccess({ deniedAlways: ['android.permission.CAMERA'] });
    },
  };
  const outcomeAlways = await scanQrCode(deniedApi, deniedAlways);
  assert.equal(outcomeAlways.status, 'error');
  assert.match(outcomeAlways.message, /Settings/i);
  assert.equal(deniedApi.calls.length, 0);
});

test('scanQrCode prefers the registered native Camera2 scanner and passes custom hints', async () => {
  const events = [];
  const permissionApi = {
    requestPermissions(perms, onSuccess) {
      events.push(['perm', perms]);
      onSuccess({ granted: perms });
    },
  };
  const fallbackApi = apiReturning({ result: 'fallback-should-not-run' });
  const camera2Scanner = (options) => {
    events.push(['camera2', options.hint]);
    options.success?.({ result: 't=v&w=7&v=9&k=xyz', resolution: '3840×2160' });
    options.complete?.();
  };

  const outcome = await scanQrCode(fallbackApi, permissionApi, camera2Scanner, {
    hint: "Point at the student's QR code.",
  });
  assert.deepEqual(outcome, { status: 'success', text: 't=v&w=7&v=9&k=xyz' });
  assert.deepEqual(events, [
    ['perm', ['android.permission.CAMERA']],
    ['camera2', "Point at the student's QR code."],
  ]);
  assert.equal(fallbackApi.calls.length, 0);
});

test('scanQrCode uses the registered global Camera2 scanner when invoked with options only', async () => {
  let receivedHint = null;
  registerNativeCameraScanner((options) => {
    receivedHint = options.hint;
    options.success?.({ result: 'QR-FROM-REGISTERED', resolution: '3840×2160' });
  });
  try {
    const outcome = await scanQrCode({ hint: 'Custom hint' }, null);
    assert.deepEqual(outcome, { status: 'success', text: 'QR-FROM-REGISTERED' });
    assert.equal(receivedHint, 'Custom hint');
  } finally {
    registerNativeCameraScanner(null);
  }
});

test('scanQrCode does not fall back to uni.scanCode when the user cancels Camera2 scanner', async () => {
  const fallbackApi = apiReturning({ result: 'should-not-run' });
  const camera2Scanner = (options) => {
    options.fail?.({ errCode: 1001, errMsg: 'scanCode:fail cancel' });
  };
  const outcome = await scanQrCode(fallbackApi, null, camera2Scanner);
  assert.deepEqual(outcome, { status: 'cancelled' });
  assert.equal(fallbackApi.calls.length, 0);
});

test('scanQrCode falls back to uni.scanCode if Camera2 scanner is unavailable or fails hardware setup', async () => {
  const fallbackApi = apiReturning({ result: 'FALLBACK-QR' });

  const unavailableScanner = (options) => {
    options.fail?.({ errCode: 1002, errMsg: 'Native Camera2 QR scanner is only available on Android.' });
  };
  assert.deepEqual(
    await scanQrCode(fallbackApi, null, unavailableScanner),
    { status: 'success', text: 'FALLBACK-QR' },
  );

  const hardwareFailScanner = (options) => {
    options.fail?.({ errCode: 1004, errMsg: 'Camera rejected all resolution configurations.' });
  };
  assert.deepEqual(
    await scanQrCode(fallbackApi, null, hardwareFailScanner),
    { status: 'success', text: 'FALLBACK-QR' },
  );

  const throwingScanner = () => {
    throw new Error('UTS proxy missing');
  };
  assert.deepEqual(
    await scanQrCode(fallbackApi, null, throwingScanner),
    { status: 'success', text: 'FALLBACK-QR' },
  );
  assert.equal(fallbackApi.calls.length, 3);
});
