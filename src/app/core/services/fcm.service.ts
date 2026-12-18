/**
 * FCM push adapter for the Android APK.
 *
 * H5 keeps Webpushr (browser Web Push); only app-plus talks to the native
 * `cams-fcm` UTS plugin. The plugin is registered from `main.ts` behind
 * `#ifdef APP-PLUS`, so this shared module never imports native code itself.
 *
 * This adapter owns platform permission checks and native plugin calls. Consent,
 * login/logout lifecycle, token upload and navigation stay in
 * `push-notifications.service.ts`.
 */

export interface FcmError {
  errCode?: number;
  errMsg?: string;
}

export interface FcmMessage {
  title?: string;
  body?: string;
  /** JSON-encoded RemoteMessage.data map. */
  data?: string;
}

export interface FcmInitOptions {
  success?: () => void;
  fail?: (err: FcmError) => void;
}

export interface FcmTokenOptions {
  success?: (res: { token: string }) => void;
  fail?: (err: FcmError) => void;
}

export interface FcmDeleteOptions {
  success?: () => void;
  fail?: (err: FcmError) => void;
}

export type FcmPermissionStatus = 'granted' | 'denied' | 'not_required';

export interface FcmNativeApi {
  initFcm(options: FcmInitOptions): void;
  getFcmToken(options: FcmTokenOptions): void;
  deleteFcmToken(options: FcmDeleteOptions): void;
  onFcmToken(handler: (token: string) => void): void;
  onFcmMessage(handler: (message: FcmMessage) => void): void;
  onNotificationTap(handler: (data: string) => void): void;
  consumePendingNotificationTap(): string | null;
  getNotificationPermissionStatus(): FcmPermissionStatus;
}

export interface AndroidPermissionResult {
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

export type FcmStartResult =
  | { status: 'started' }
  | { status: 'error'; message: string };

const POST_NOTIFICATIONS = 'android.permission.POST_NOTIFICATIONS';

let registeredFcmApi: FcmNativeApi | null = null;
let handlersApi: FcmNativeApi | null = null;
let startedApi: FcmNativeApi | null = null;
let startPromise: Promise<FcmStartResult> | null = null;
let tokenSink: ((token: string) => void) | null = null;
let messageSink: ((message: FcmMessage) => void) | null = null;
let tapSink: ((data: string) => void) | null = null;

/** Called from main.ts behind `#ifdef APP-PLUS` with the native plugin API. */
export function registerFcmNativeApi(api: FcmNativeApi | null): void {
  if (registeredFcmApi !== api) {
    handlersApi = null;
    startedApi = null;
    startPromise = null;
  }
  registeredFcmApi = api;
}

export function isFcmNativeAvailable(): boolean {
  return registeredFcmApi !== null;
}

/** Set the handler that uploads the FCM token to the backend. */
export function setFcmTokenSink(sink: ((token: string) => void) | null): void {
  tokenSink = sink;
}

/** Set the handler for foreground FCM message callbacks. */
export function setFcmMessageSink(sink: ((message: FcmMessage) => void) | null): void {
  messageSink = sink;
}

/** Set the handler for notification taps while the app process is alive. */
export function setNotificationTapSink(sink: ((data: string) => void) | null): void {
  tapSink = sink;
}

/** Reset module state; intended for unit tests. */
export function resetFcmServiceState(): void {
  registeredFcmApi = null;
  handlersApi = null;
  startedApi = null;
  startPromise = null;
  tokenSink = null;
  messageSink = null;
  tapSink = null;
}

function getAndroidPermissionApi(): AndroidPermissionApi | null {
  if (typeof plus === 'undefined') {
    return null;
  }
  const android = (plus as unknown as { android?: AndroidPermissionApi }).android;
  return android && typeof android.requestPermissions === 'function' ? android : null;
}

function readErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) {
    return error;
  }
  if (error && typeof error === 'object' && 'errMsg' in error) {
    return String((error as { errMsg?: unknown }).errMsg ?? 'FCM failed');
  }
  return error instanceof Error ? error.message : 'FCM failed';
}

function ensureNotificationPermission(permissionApi: AndroidPermissionApi | null): Promise<string | null> {
  if (!permissionApi) {
    return Promise.resolve('Notification permission is not available on this device.');
  }
  return new Promise((resolve) => {
    try {
      permissionApi.requestPermissions(
        [POST_NOTIFICATIONS],
        (result) => {
          if (result?.granted?.includes(POST_NOTIFICATIONS)) {
            resolve(null);
            return;
          }
          if (result?.deniedAlways?.length) {
            resolve('Notifications are disabled. Enable them in Android App Settings.');
            return;
          }
          if (result?.deniedPresent?.length) {
            resolve('Notification permission denied.');
            return;
          }
          resolve('Notification permission was not granted.');
        },
        (error) => resolve(readErrorMessage(error)),
      );
    } catch (error) {
      resolve(readErrorMessage(error));
    }
  });
}

function ensureHandlers(api: FcmNativeApi): void {
  if (handlersApi === api) {
    return;
  }
  api.onFcmToken((token) => {
    if (token) {
      tokenSink?.(token);
    }
  });
  api.onFcmMessage((message) => {
    messageSink?.(message);
  });
  api.onNotificationTap((data) => {
    if (data) {
      tapSink?.(data);
    }
  });
  handlersApi = api;
}

/**
 * Check/request Android 13+ POST_NOTIFICATIONS and initialize FCM.
 *
 * Callers must already have consent and a logged-in session; this function
 * only performs the OS permission check/request and native initialization.
 * Concurrent calls share one initialization promise.
 */
export function startFcm(
  permissionApi: AndroidPermissionApi | null = getAndroidPermissionApi(),
  api: FcmNativeApi | null = registeredFcmApi,
): Promise<FcmStartResult> {
  if (!api) {
    return Promise.resolve({
      status: 'error',
      message: 'FCM native plugin is not available on this platform.',
    });
  }
  if (startedApi === api) {
    return Promise.resolve({ status: 'started' });
  }
  if (startPromise) {
    return startPromise;
  }

  startPromise = (async (): Promise<FcmStartResult> => {
    try {
      const permissionStatus = api.getNotificationPermissionStatus();
      if (permissionStatus === 'denied') {
        const permissionError = await ensureNotificationPermission(permissionApi);
        if (permissionError) {
          return { status: 'error', message: permissionError };
        }
      }

      ensureHandlers(api);
      return await new Promise<FcmStartResult>((resolve) => {
        try {
          api.initFcm({
            success: () => resolve({ status: 'started' }),
            fail: (err) => resolve({ status: 'error', message: readErrorMessage(err) }),
          });
        } catch (error) {
          resolve({ status: 'error', message: readErrorMessage(error) });
        }
      }).then((result) => {
        if (result.status === 'started') {
          startedApi = api;
        }
        return result;
      });
    } catch (error) {
      return { status: 'error', message: readErrorMessage(error) };
    } finally {
      startPromise = null;
    }
  })();

  return startPromise;
}

/** Explicitly read the current FCM token (e.g. after login). */
export function fetchFcmToken(api: FcmNativeApi | null = registeredFcmApi): Promise<string | null> {
  if (!api) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      api.getFcmToken({
        success: (res) => resolve(res?.token ?? null),
        fail: () => resolve(null),
      });
    } catch {
      resolve(null);
    }
  });
}

/** Delete the device registration token on logout/opt-out. */
export function deleteFcmToken(api: FcmNativeApi | null = registeredFcmApi): Promise<boolean> {
  if (!api) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    try {
      api.deleteFcmToken({
        success: () => resolve(true),
        fail: () => resolve(false),
      });
    } catch {
      resolve(false);
    }
  });
}

/** Consume a tap payload stored by the native receiver across a cold start. */
export function consumePendingNotificationTap(api: FcmNativeApi | null = registeredFcmApi): string | null {
  if (!api) {
    return null;
  }
  try {
    return api.consumePendingNotificationTap() ?? null;
  } catch {
    return null;
  }
}
