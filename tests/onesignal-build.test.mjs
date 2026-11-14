import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const output = new URL('../dist/build/h5/', import.meta.url);

test('deployed head loads OneSignal and initializes a separate push scope', async () => {
  const html = readFileSync(new URL('index.html', output), 'utf8');
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
  assert.match(head, /<script\b[^>]*src="https:\/\/cdn.onesignal.com\/sdks\/web\/v16\/OneSignalSDK.page.js"[^>]*defer[^>]*>/);
  const script = [...head.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .find((body) => body.includes('OneSignalDeferred'));
  assert.ok(script, 'OneSignal bootstrap must be present in the deployed head');
  const window = { OneSignalDeferred: [] };
  const queue = window.OneSignalDeferred;
  runInNewContext(script, Object.assign(window, { window }));
  assert.equal(window.OneSignalDeferred, queue, 'Preserve callbacks already queued');
  assert.equal(queue.length, 1);
  const calls = [];
  await queue[0]({ init: async (options) => calls.push(options) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].appId, 'a44d0940-54fc-4051-b87f-11f5014464b3');
  assert.equal(calls[0].serviceWorkerPath, 'OneSignalSDKWorker.js');
  assert.equal(calls[0].serviceWorkerParam.scope, '/push/onesignal/');
  assert.doesNotMatch(html, /webpushr/i);
});

test('root worker asset loads the OneSignal v16 push handler', () => {
  const file = new URL('OneSignalSDKWorker.js', output);
  assert.ok(existsSync(file), 'Build must publish the worker at the site root');
  const imports = [];
  runInNewContext(readFileSync(file, 'utf8'), {
    importScripts: (...urls) => imports.push(...urls),
  });
  assert.deepEqual(imports, ['https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js']);
  assert.equal(existsSync(new URL('webpushr-sw.js', output)), false);
});

test('PWA worker retains offline routes without importing a push provider', () => {
  const imports = [];
  let precached = [];
  const routes = [];
  const workbox = {
    clientsClaim() {},
    precacheAndRoute: (entries) => { precached = entries; },
    cleanupOutdatedCaches() {},
    createHandlerBoundToURL: (url) => url,
    NavigationRoute: class { constructor(handler) { this.handler = handler; } },
    registerRoute: (route) => routes.push(route),
  };
  const define = (_dependencies, factory) => factory(workbox);
  runInNewContext(readFileSync(new URL('sw.js', output), 'utf8'), {
    self: { define, addEventListener() {} },
    define,
    importScripts: (...urls) => imports.push(...urls),
  });
  assert.deepEqual(imports, [], 'Push code must remain separate from the PWA worker');
  assert.ok(precached.some(({ url }) => url === 'index.html'));
  assert.ok(routes.some(({ handler }) => handler === '/index.html'));
});
