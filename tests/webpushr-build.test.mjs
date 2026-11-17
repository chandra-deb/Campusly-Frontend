import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const output = new URL('../dist/build/h5/', import.meta.url);

test('deployed Webpushr setup uses the existing root-scoped PWA worker', () => {
  const html = readFileSync(new URL('index.html', output), 'utf8');
  const window = {};
  const document = {
    getElementsByTagName: () => [{ parentNode: { appendChild() {} } }],
    createElement: () => ({}),
  };
  const script = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .find((body) => body.includes("webpushr('setup'"));
  assert.ok(script, 'Webpushr bootstrap must be present in deployed HTML');
  // Browser global properties are available as global variables.
  runInNewContext(script, Object.assign(window, { window, document }));
  const setup = window.webpushr.q.find(([command]) => command === 'setup')[1];
  assert.equal(setup.sw, '/sw.js');
  assert.equal(setup.scope, '/');
});

function deployedReadyScript() {
  const html = readFileSync(new URL('index.html', output), 'utf8');
  const script = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .find((body) => body.includes('_webpushrScriptReady'));
  assert.ok(script, 'Webpushr ready callback must be present in deployed HTML');
  return script;
}

function deployedHideScript() {
  const html = readFileSync(new URL('index.html', output), 'utf8');
  const script = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .find((body) => body.includes('_webpushrHideBell'));
  assert.ok(script, 'Webpushr bell-hiding script must be present in deployed HTML');
  return script;
}

function fakeDocument(cookie = '') {
  const appended = [];
  const head = { appendChild: (el) => appended.push(el) };
  const document = {
    cookie,
    head,
    documentElement: head,
    getElementById: (id) => appended.find((el) => el.id === id) ?? null,
    createElement: (tagName) => ({ tagName, id: '', textContent: '' }),
  };
  return { document, appended };
}

test('Webpushr bell is hidden on load for an already-subscribed browser', () => {
  const { document, appended } = fakeDocument('_webpushrSubscriberID=https://example.test/sub');
  runInNewContext(deployedHideScript(), { document });
  const styles = appended.filter((el) => el.tagName === 'style');
  assert.equal(styles.length, 1);
  assert.match(styles[0].textContent, /#webpushr-prompt-wrapper/);
  assert.match(styles[0].textContent, /display:\s*none/);
});

test('Webpushr bell is left visible when the browser has not subscribed', () => {
  const { document, appended } = fakeDocument('_webpushrOther=1');
  runInNewContext(deployedHideScript(), { document });
  assert.deepEqual(appended, []);
});

function readyScripts() {
  return `${deployedHideScript()}\n${deployedReadyScript()}`;
}

test('Webpushr ready callback tags the remembered CAMS user', () => {
  const calls = [];
  const window = { __CAMS_CURRENT_USER__: { id: 'uuid-123' } };
  const webpushr = (...args) => calls.push(args);
  const { document } = fakeDocument();
  runInNewContext(`${readyScripts()}\n_webpushrScriptReady();`, { window, webpushr, document });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'attributes');
  assert.deepEqual({ ...calls[0][1] }, { cams_user_id: 'uuid-123' });
});

test('Webpushr ready callback does nothing before auth resolves', () => {
  const calls = [];
  const window = {};
  const webpushr = (...args) => calls.push(args);
  const { document } = fakeDocument();
  runInNewContext(`${readyScripts()}\n_webpushrScriptReady();`, { window, webpushr, document });
  assert.deepEqual(calls, []);
});

test('Webpushr ready callback hides the bell once when subscription completes', () => {
  const { document, appended } = fakeDocument();
  const window = { __CAMS_CURRENT_USER__: { id: 'uuid-123' } };
  const webpushr = () => {};
  runInNewContext(
    `${readyScripts()}\n_webpushrScriptReady(); _webpushrScriptReady();`,
    { window, webpushr, document },
  );
  const styles = appended.filter((el) => el.tagName === 'style');
  assert.equal(styles.length, 1, 'hiding the bell must be idempotent');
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

test('generated PWA worker loads the push handler while retaining offline routes', () => {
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
  assert.ok(imports.includes('https://cdn.webpushr.com/sw-server.min.js'), 'PWA worker must load the push handler');
  assert.ok(precached.some(({ url }) => url === 'index.html'));
  assert.ok(routes.some(({ handler }) => handler === '/index.html'));
});
