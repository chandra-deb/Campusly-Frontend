/**
 * Native QR scanner for the Android APK.
 *
 * `uni.scanCode` opens the platform camera and triggers Android's own runtime
 * permission prompt, so the CAMERA permission in manifest.json is sufficient.
 * H5 keeps using html5-qrcode; only app-plus uses this wrapper.
 */

export interface ScanCodeApi {
  scanCode(options: { scanType: string[]; onlyFromCamera: boolean }): Promise<{ result?: string }>;
}

export type NativeScanResult =
  | { status: 'success'; text: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

function getUniScanApi(): ScanCodeApi {
  const uniRef = typeof uni === 'undefined' ? undefined : uni;
  if (!uniRef || typeof uniRef.scanCode !== 'function') {
    throw new Error('Native scanner is not available on this platform.');
  }
  return uniRef as unknown as ScanCodeApi;
}

function readErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'errMsg' in error) {
    return String((error as { errMsg?: unknown }).errMsg ?? 'Scan failed');
  }
  return error instanceof Error ? error.message : 'Scan failed';
}

export async function scanQrCode(api: ScanCodeApi = getUniScanApi()): Promise<NativeScanResult> {
  try {
    const response = await api.scanCode({ scanType: ['qrCode'], onlyFromCamera: true });
    if (!response?.result) {
      return { status: 'error', message: 'No QR code was read.' };
    }
    return { status: 'success', text: response.result };
  } catch (error) {
    const message = readErrorMessage(error);
    if (/cancel/i.test(message)) {
      return { status: 'cancelled' };
    }
    return { status: 'error', message };
  }
}
