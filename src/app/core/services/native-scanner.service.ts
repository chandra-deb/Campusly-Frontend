/**
 * Native QR scanner for the Android APK.
 *
 * Explicitly requests `android.permission.CAMERA` via `plus.android.requestPermissions`
 * before opening the camera so OEM ROMs (notably Xiaomi/MIUI/HyperOS) finish
 * the runtime permission dialog before the native camera mounts.
 *
 * On Android app-plus, prefers our high-resolution Camera2 UTS plugin
 * (`cams-qr-scanner`) which negotiates the highest supported camera resolution
 * and provides pinch-to-zoom, double-tap preset zoom, tap-to-focus, torch, and
 * zoom buttons matching the H5 scanner. Falls back to `uni.scanCode` if the
 * custom Camera2 plugin is unavailable or cannot open on a given device.
 *
 * H5 keeps using html5-qrcode; only app-plus uses this wrapper.
 */

export interface ScanCodeApi {
  scanCode(options: { scanType: string[]; onlyFromCamera: boolean }): Promise<{ result?: string }>;
}

export interface NativeCameraScanSuccess {
  result: string;
  resolution?: string;
}

export interface NativeCameraScanFail {
  errCode?: number;
  errMsg?: string;
}

export interface NativeCameraScanOptions {
  hint?: string;
  success?: (res: NativeCameraScanSuccess) => void;
  fail?: (err: NativeCameraScanFail) => void;
  complete?: () => void;
}

export type NativeCameraScannerFn = (options: NativeCameraScanOptions) => void;

export interface ScanQrCodeOptions {
  hint?: string;
}

interface AndroidPermissionResult {
  granted?: string[];
  deniedPresent?: string[];
  deniedAlways?: string[];
}

export interface AndroidPermissionApi {
  requestPermissions(
    permissions: string[],
    successCb: (result: AndroidPermissionResult) => void,
    errorCb?: (error: unknown) => void,
  ): void;
}

export type NativeScanResult =
  | { status: 'success'; text: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

const CAMERA_PERMISSION = 'android.permission.CAMERA';
const ERR_CAMERA2_CANCELLED = 1001;
const ERR_CAMERA2_UNAVAILABLE = 1002;
const ERR_CAMERA2_PERMISSION = 1003;
const ERR_CAMERA2_HARDWARE = 1004;

let registeredCameraScanner: NativeCameraScannerFn | null = null;

export function registerNativeCameraScanner(scanner: NativeCameraScannerFn | null): void {
  registeredCameraScanner = scanner;
}

function getUniScanApi(): ScanCodeApi {
  const uniRef = typeof uni === 'undefined' ? undefined : uni;
  if (!uniRef || typeof uniRef.scanCode !== 'function') {
    throw new Error('Native scanner is not available on this platform.');
  }
  return uniRef as unknown as ScanCodeApi;
}

function getAndroidPermissionApi(): AndroidPermissionApi | null {
  if (typeof plus === 'undefined') {
    return null;
  }
  const android = (plus as unknown as { android?: AndroidPermissionApi }).android;
  return android && typeof android.requestPermissions === 'function' ? android : null;
}

function ensureCameraPermission(permissionApi: AndroidPermissionApi | null): Promise<string | null> {
  if (!permissionApi) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      permissionApi.requestPermissions(
        [CAMERA_PERMISSION],
        (result) => {
          if (result?.granted?.includes(CAMERA_PERMISSION)) {
            resolve(null);
            return;
          }
          if (result?.deniedAlways?.length) {
            resolve('Camera permission is disabled. Enable Camera in Android App Settings.');
            return;
          }
          if (result?.deniedPresent?.length) {
            resolve('Camera permission denied.');
            return;
          }
          resolve(null);
        },
        (error) => {
          resolve(readErrorMessage(error));
        },
      );
    } catch (error) {
      resolve(readErrorMessage(error));
    }
  });
}

function readErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) {
    return error;
  }
  if (error && typeof error === 'object' && 'errMsg' in error) {
    return String((error as { errMsg?: unknown }).errMsg ?? 'Scan failed');
  }
  return error instanceof Error ? error.message : 'Scan failed';
}

type CustomScannerOutcome =
  | { kind: 'result'; result: NativeScanResult }
  | { kind: 'fallback' };

function runCamera2Scanner(
  scanner: NativeCameraScannerFn,
  hint?: string,
): Promise<CustomScannerOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome: CustomScannerOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    try {
      scanner({
        hint: hint ?? '',
        success(res) {
          if (res?.result) {
            finish({ kind: 'result', result: { status: 'success', text: res.result } });
          } else {
            finish({ kind: 'result', result: { status: 'error', message: 'No QR code was read.' } });
          }
        },
        fail(err) {
          const code = typeof err?.errCode === 'number' ? err.errCode : 0;
          const message = readErrorMessage(err);
          if (code === ERR_CAMERA2_CANCELLED || /cancel|取消/i.test(message)) {
            finish({ kind: 'result', result: { status: 'cancelled' } });
            return;
          }
          if (code === ERR_CAMERA2_PERMISSION) {
            finish({ kind: 'result', result: { status: 'error', message } });
            return;
          }
          if (
            code === ERR_CAMERA2_UNAVAILABLE ||
            code === ERR_CAMERA2_HARDWARE ||
            /not\s+available|not\s+found|not\s+implemented|unimplemented|uts/i.test(message)
          ) {
            finish({ kind: 'fallback' });
            return;
          }
          finish({ kind: 'result', result: { status: 'error', message } });
        },
      });
    } catch {
      // Standard debug base or non-Android platform without the UTS native module.
      finish({ kind: 'fallback' });
    }
  });
}

function isScanQrCodeOptions(value: unknown): value is ScanQrCodeOptions {
  return (
    typeof value === 'object' &&
    value !== null &&
    !('scanCode' in value)
  );
}

export async function scanQrCode(
  apiOrOptions?: ScanCodeApi | ScanQrCodeOptions,
  permissionApi: AndroidPermissionApi | null = getAndroidPermissionApi(),
  cameraScanner?: NativeCameraScannerFn | null,
  options?: ScanQrCodeOptions,
): Promise<NativeScanResult> {
  const resolvedApi = isScanQrCodeOptions(apiOrOptions) ? undefined : apiOrOptions;
  const resolvedOptions = isScanQrCodeOptions(apiOrOptions) ? apiOrOptions : options;
  const resolvedCameraScanner =
    cameraScanner !== undefined
      ? cameraScanner
      : resolvedApi
        ? null
        : registeredCameraScanner;

  const permissionError = await ensureCameraPermission(permissionApi);
  if (permissionError) {
    return { status: 'error', message: permissionError };
  }

  if (resolvedCameraScanner) {
    const customOutcome = await runCamera2Scanner(resolvedCameraScanner, resolvedOptions?.hint);
    if (customOutcome.kind === 'result') {
      return customOutcome.result;
    }
  }

  try {
    const fallbackApi = resolvedApi ?? getUniScanApi();
    const response = await fallbackApi.scanCode({ scanType: ['qrCode'], onlyFromCamera: true });
    if (!response?.result) {
      return { status: 'error', message: 'No QR code was read.' };
    }
    return { status: 'success', text: response.result };
  } catch (error) {
    const message = readErrorMessage(error);
    if (/cancel|取消/i.test(message)) {
      return { status: 'cancelled' };
    }
    return { status: 'error', message };
  }
}
