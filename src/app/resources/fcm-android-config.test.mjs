import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');

function loadJsonWithBlockComments(relativePath) {
  const raw = readFileSync(resolve(root, relativePath), 'utf8');
  return JSON.parse(raw.replace(/\/\*[\s\S]*?\*\//g, ''));
}

test('Android manifest declares POST_NOTIFICATIONS and keeps minSdk compatible with FCM', () => {
  const manifest = loadJsonWithBlockComments('src/manifest.json');
  const android = manifest['app-plus']?.distribute?.android;
  assert.ok(Number(android?.minSdkVersion) >= 21);
  const permissions = android?.permissions ?? [];
  assert.ok(
    permissions.some((entry) => entry.includes('android.permission.POST_NOTIFICATIONS')),
    'POST_NOTIFICATIONS permission must be declared for Android 13+',
  );
});

test('cams-fcm UTS plugin is Android app-plus only with compatible dependencies and google-services config', () => {
  const pluginPkg = JSON.parse(
    readFileSync(resolve(root, 'src/uni_modules/cams-fcm/package.json'), 'utf8'),
  );
  assert.equal(pluginPkg.id, 'cams-fcm');
  assert.equal(pluginPkg.uni_modules.platforms.client.App['app-android'], 'y');
  assert.equal(pluginPkg.uni_modules.platforms.client.App['app-ios'], 'n');

  const config = JSON.parse(
    readFileSync(
      resolve(root, 'src/uni_modules/cams-fcm/utssdk/app-android/config.json'),
      'utf8',
    ),
  );
  assert.equal(config.minSdkVersion, 21);
  assert.ok(config.dependencies.includes('com.google.firebase:firebase-messaging:24.1.2'));
  assert.ok(config.dependencies.includes('androidx.core:core-ktx:1.13.1'));
  assert.ok(config.project.plugins.includes('com.google.gms.google-services'));
  assert.ok(config.project.dependencies.includes('com.google.gms:google-services:4.4.3'));

  const googleServices = JSON.parse(
    readFileSync(resolve(root, 'src/nativeResources/android/google-services.json'), 'utf8'),
  );
  assert.equal(googleServices.project_info.project_id, 'campusly-bc142');
  assert.equal(googleServices.client[0].client_info.android_client_info.package_name, 'com.campusly.app');
});

test('native FCM service declares messaging service, notification channel and tap receiver', () => {
  const manifest = readFileSync(
    resolve(root, 'src/uni_modules/cams-fcm/utssdk/app-android/AndroidManifest.xml'),
    'utf8',
  );
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
  assert.match(manifest, /com\.google\.firebase\.MESSAGING_EVENT/);
  assert.match(manifest, /CamsNotificationTapReceiver/);

  const kotlin = readFileSync(
    resolve(root, 'src/uni_modules/cams-fcm/utssdk/app-android/CamsFcm.kt'),
    'utf8',
  );
  assert.match(kotlin, /NotificationChannel/);
  assert.match(kotlin, /cams_activity_notifications/);
  assert.match(kotlin, /ContextCompat\.checkSelfPermission/);
  assert.match(kotlin, /Manifest\.permission\.POST_NOTIFICATIONS/);
  assert.match(kotlin, /NotificationCompat\.Builder/);
  assert.match(kotlin, /CamsNotificationTapReceiver/);
  assert.match(kotlin, /consumePendingTap/);
  assert.match(kotlin, /deleteToken/);
});

test('native plugin is wired only under APP-PLUS and app lifecycle gates FCM behind consent service', () => {
  const mainTs = readFileSync(resolve(root, 'src/main.ts'), 'utf8');
  assert.match(
    mainTs,
    /#ifdef APP-PLUS[\s\S]*@\/uni_modules\/cams-fcm[\s\S]*#endif/,
    'cams-fcm must be imported inside an APP-PLUS conditional block',
  );
  assert.match(mainTs, /#ifdef APP-PLUS[\s\S]*registerFcmNativeApi\s*\([\s\S]*#endif/);
  assert.match(
    mainTs,
    /#ifdef APP-PLUS[\s\S]*@\/uni_modules\/cams-qr-scanner[\s\S]*#endif/,
    'existing native QR scanner wiring must remain intact',
  );

  const appVue = readFileSync(resolve(root, 'src/App.vue'), 'utf8');
  assert.doesNotMatch(appVue, /\bstartFcm\s*\(/);
  assert.match(appVue, /#ifdef APP-PLUS[\s\S]*initializePushNotifications\s*\(\)[\s\S]*#endif/);
  assert.match(appVue, /#ifdef APP-PLUS[\s\S]*handlePushAppShow\s*\(\)[\s\S]*#endif/);

  const webStub = readFileSync(
    resolve(root, 'src/uni_modules/cams-fcm/utssdk/web/index.uts'),
    'utf8',
  );
  assert.match(webStub, /FCM is only available on Android app-plus/);
  assert.match(webStub, /consumePendingNotificationTap/);
});
