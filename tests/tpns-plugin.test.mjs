import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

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

test('bridge is implemented against the documented TPNS SDK APIs', () => {
  const src = readFileSync('nativeplugins/cams-tpns/android/src/main/java/com/campusly/tpns/TpnsModule.java', 'utf8');
  for (const call of [
    'XGPushManager.registerPush',
    'XGPushConfig.enableDebug',
    'XGPushConfig.getToken',
    'XGPushManager.upsertAccounts',
    'XGPushManager.delAccount',
    'AccountType.UNKNOWN',
    'invokeAndKeepAlive',
  ]) {
    assert.ok(src.includes(call), `bridge must use ${call}`);
  }
  // Callbacks are the agreed { success, error? } shape and are null-safe.
  assert.match(src, /"success"/);
  assert.match(src, /"error"/);
  assert.match(src, /callback == null/);
});

test('receiver normalizes messages and the bridge never touches the SecretKey', () => {
  const receiver = readFileSync('nativeplugins/cams-tpns/android/src/main/java/com/campusly/tpns/TpnsPushReceiver.java', 'utf8');
  assert.match(receiver, /extends XGPushBaseReceiver/);
  assert.match(receiver, /onTextMessage/);
  assert.match(receiver, /onNotificationClickedResult/);
  assert.match(receiver, /TpnsModule\.dispatch\("receive"/);
  assert.match(receiver, /TpnsModule\.dispatch\("click"/);
  const nativeDir = 'nativeplugins/cams-tpns/android/src/main/java/com/campusly/tpns';
  const sources = readdirSync(nativeDir).map((f) => readFileSync(`${nativeDir}/${f}`, 'utf8')).join('\n');
  assert.doesNotMatch(sources, /SecretKey|secret_key|secretKey/i);
});

test('guide records concrete verified SDK facts, not placeholders', () => {
  const guide = readFileSync('docs_to_read/guides/tpns-android-push.md', 'utf8');
  for (const fact of [
    'com.tencent.tpns:tpns:1.4.4.12-release',
    'com.tencent.tpns:xiaomi:1.4.4.12-release',
    'XG_V2_ACCESS_ID',
    'XG_V2_ACCESS_KEY',
    'XG_SERVER_SUFFIX',
    'tpns.hk.tencent.com',
    'POST_NOTIFICATIONS',
    'upsertAccounts',
    'delAccount',
    'getCustomContentFromIntent',
  ]) {
    assert.ok(guide.includes(fact), `guide must record ${fact}`);
  }
  assert.doesNotMatch(guide, /TODO|TBD|<placeholder>/i);
});

test('gitignore ignores the untracked TPNS secrets path', () => {
  assert.match(readFileSync('.gitignore', 'utf8'), /hbuilderx\/secrets\//);
});
