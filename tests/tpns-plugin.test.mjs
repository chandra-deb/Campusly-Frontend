import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('plugin declares the agreed id and pinned SDK version', () => {
  const pkg = JSON.parse(readFileSync('nativeplugins/cams-tpns/package.json', 'utf8'));
  assert.equal(pkg.id, 'cams-tpns');
  assert.ok(pkg.platforms.includes('android'));
  assert.equal(pkg.tpnsSdkVersion, '1.4.4.12-release');
});

test('bridge stub declares every JS method the service calls', () => {
  const src = readFileSync('nativeplugins/cams-tpns/android/src/main/java/com/campusly/tpns/TpnsModule.java', 'utf8');
  for (const method of ['init', 'getToken', 'bindAccount', 'unbindAccount', 'onMessage']) {
    assert.match(src, new RegExp(method));
  }
});

test('gitignore ignores the untracked TPNS secrets path', () => {
  assert.match(readFileSync('.gitignore', 'utf8'), /hbuilderx\/secrets\//);
});
