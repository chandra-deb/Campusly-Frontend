import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');

function loadJsonWithBlockComments(relativePath) {
  const raw = readFileSync(resolve(root, relativePath), 'utf8');
  return JSON.parse(raw.replace(/\/\*[\s\S]*?\*\//g, ''));
}

test('Android manifest enables Barcode, Camera, and Record modules, INTERNET/CAMERA/RECORD_AUDIO permissions, and edge-to-edge safearea', () => {
  const manifest = loadJsonWithBlockComments('src/manifest.json');
  const appPlus = manifest['app-plus'];
  assert.ok(appPlus?.modules?.Barcode, 'app-plus.modules.Barcode must be enabled for uni.scanCode');
  assert.ok(appPlus?.modules?.Camera, 'app-plus.modules.Camera must be enabled for native scanning');
  assert.ok(appPlus?.modules?.Record, 'app-plus.modules.Record must be enabled for native voice input');
  assert.equal(appPlus?.safearea?.bottom?.offset, 'none');

  const permissions = appPlus?.distribute?.android?.permissions ?? [];
  assert.ok(
    permissions.some((entry) => entry.includes('android.permission.INTERNET')),
    'INTERNET permission must be declared for Android',
  );
  assert.ok(
    permissions.some((entry) => entry.includes('android.permission.CAMERA')),
    'CAMERA permission must be declared for Android',
  );
  assert.ok(
    permissions.some((entry) => entry.includes('android.permission.RECORD_AUDIO')),
    'RECORD_AUDIO permission must be declared for Android voice input',
  );
});

test('every page using onPullDownRefresh enables enablePullDownRefresh in pages.json', () => {
  const pagesJson = loadJsonWithBlockComments('src/pages.json');
  for (const page of pagesJson.pages) {
    const source = readFileSync(resolve(root, 'src', `${page.path}.vue`), 'utf8');
    if (/\bonPullDownRefresh\s*\(/.test(source)) {
      assert.equal(
        page.style?.enablePullDownRefresh,
        true,
        `${page.path} calls onPullDownRefresh() but is missing enablePullDownRefresh: true in pages.json`,
      );
    }
  }
});

test('every renderable page handles top safe-area insets for notches and status bars', () => {
  const pagesJson = loadJsonWithBlockComments('src/pages.json');
  const authShell = readFileSync(resolve(root, 'src/modules/auth/components/auth-shell.vue'), 'utf8');
  const writingCss = readFileSync(resolve(root, 'src/modules/writing/styles/social-writing.scss'), 'utf8');

  assert.match(authShell, /--app-safe-top/);
  assert.match(writingCss, /--app-safe-top/);

  for (const page of pagesJson.pages) {
    if (page.path === 'pages/index/index') continue;
    const source = readFileSync(resolve(root, 'src', `${page.path}.vue`), 'utf8');
    const usesSharedSafeLayout =
      source.includes('<AuthShell') || source.includes("social-writing.scss");
    const hasOwnSafeTop = /--app-safe-top|safe-area-inset-top|--status-bar-height/.test(source);
    assert.ok(
      usesSharedSafeLayout || hasOwnSafeTop,
      `${page.path} is missing top safe-area inset handling`,
    );
  }
});

test('activity-detail avoids String.prototype.replaceAll so older Android V8 renders cleanly', () => {
  const detailSource = readFileSync(
    resolve(root, 'src/modules/student/pages/activity-detail.vue'),
    'utf8',
  );
  assert.doesNotMatch(detailSource, /\.replaceAll\s*\(/);
});

test('Android high-res Camera2 QR scanner UTS plugin is configured and wired under APP-PLUS', () => {
  const manifest = loadJsonWithBlockComments('src/manifest.json');
  assert.ok(
    Number(manifest['app-plus']?.distribute?.android?.minSdkVersion) >= 21,
    'manifest.json must declare Android minSdkVersion >= 21 for Camera2 + UTS',
  );

  const pluginPkg = JSON.parse(
    readFileSync(resolve(root, 'src/uni_modules/cams-qr-scanner/package.json'), 'utf8'),
  );
  assert.equal(pluginPkg.id, 'cams-qr-scanner');

  const androidConfig = JSON.parse(
    readFileSync(resolve(root, 'src/uni_modules/cams-qr-scanner/utssdk/app-android/config.json'), 'utf8'),
  );
  assert.ok(Number(androidConfig.minSdkVersion) >= 21);

  const kotlinSource = readFileSync(
    resolve(root, 'src/uni_modules/cams-qr-scanner/utssdk/app-android/CamsCamera2QrScanner.kt'),
    'utf8',
  );
  assert.match(kotlinSource, /CONTROL_ZOOM_RATIO/);
  assert.match(kotlinSource, /SCALER_CROP_REGION/);
  assert.match(kotlinSource, /ScaleGestureDetector/);
  assert.match(kotlinSource, /3840/);
  assert.match(kotlinSource, /com\.dcloud\.zxing2\.qrcode\.QRCodeReader/);

  const mainTs = readFileSync(resolve(root, 'src/main.ts'), 'utf8');
  assert.match(mainTs, /#ifdef APP-PLUS[\s\S]*@\/uni_modules\/cams-qr-scanner[\s\S]*#endif/);
  assert.match(mainTs, /registerNativeCameraScanner\s*\(\s*openNativeQrScanner\s*\)/);
});
