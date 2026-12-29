import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const output = new URL('../dist/build/h5/', import.meta.url);

test('Webpushr is disabled in the deployed HTML', () => {
  const html = readFileSync(new URL('index.html', output), 'utf8');
  assert.ok(!html.includes('cdn.webpushr.com'), 'Webpushr SDK must not be loaded while disabled');
  assert.ok(!html.includes("webpushr('setup'"), 'Webpushr setup script must be absent while disabled');
  assert.ok(!html.includes('webpushr-jssdk'), 'Webpushr script tag must be absent while disabled');
  assert.ok(!html.includes('_webpushrScriptReady'), 'Webpushr ready callback must be absent while disabled');
  assert.ok(!html.includes('_webpushrHideBell'), 'Webpushr bell helper must be absent while disabled');
});

test('fallback worker is deployed as executable JavaScript loading Webpushr', () => {
  const imports = [];
  runInNewContext(readFileSync(new URL('webpushr-sw.js', output), 'utf8'), {
    self: { addEventListener() {} },
    importScripts: (...urls) => imports.push(...urls),
  });
  assert.deepEqual(imports, ['https://cdn.webpushr.com/sw-server.min.js']);
});

test('Webpushr cannot force immediate activation of PWA updates', () => {
  const listeners = new Map();
  let immediateActivations = 0;
  const self = {
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    skipWaiting() { immediateActivations++; },
  };
  const originalAddEventListener = self.addEventListener;
  runInNewContext(readFileSync(new URL('webpushr-sw.js', output), 'utf8'), {
    self,
    // Simulate the lifecycle side effect verified in Webpushr's CDN worker.
    importScripts() {
      self.addEventListener('install', () => self.skipWaiting());
      self.addEventListener('push', () => {});
      self.addEventListener('notificationclick', () => {});
    },
  });
  for (const listener of listeners.get('install') ?? []) listener({});
  assert.equal(immediateActivations, 0, 'PWA updates must wait until next launch');
  assert.equal(listeners.get('push')?.length, 1);
  assert.equal(listeners.get('notificationclick')?.length, 1);
  assert.equal(self.addEventListener, originalAddEventListener);
});

test('generated PWA worker keeps offline routes without loading Webpushr', () => {
  const imports = [];
  let precached = [];
  const routes = [];
  // Workbox is a browser dependency; exercise our generated worker against its API boundary.
  const workbox = {
    clientsClaim() {},
    precacheAndRoute: (entries) => { precached = entries; },
    cleanupOutdatedCaches() {},
    createHandlerBoundToURL: (url) => url,
    NavigationRoute: class { constructor(handler) { this.handler = handler; } },
    registerRoute: (route) => routes.push(route),
  };
  const define = (_dependencies, factory) => factory(workbox);
  const context = {
    self: { define, addEventListener() {} },
    define,
    importScripts: (...urls) => {
      for (const url of urls) {
        if (url.startsWith('https://')) imports.push(url);
        else runInNewContext(readFileSync(new URL(url.replace(/^\//, ''), output), 'utf8'), context);
      }
    },
  };
  runInNewContext(readFileSync(new URL('sw.js', output), 'utf8'), context);
  assert.ok(!imports.includes('https://cdn.webpushr.com/sw-server.min.js'), 'PWA worker must not load Webpushr while disabled');
  assert.ok(precached.some(({ url }) => url === 'index.html'));
  assert.ok(routes.some(({ handler }) => handler === '/index.html'));
});
