/**
 * Android push notification lifecycle.
 *
 * First-launch consent is stored locally; OS permission, FCM initialization and
 * backend token registration happen only while the user is signed in and has
 * opted in. Logout unregisters the device token and deletes the native FCM
 * token. Notification taps (including cold starts) map to existing app routes.
 */

import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import {
  getStorageValue,
  removeStorageValue,
  setStorageValue,
} from '@/app/core/services/storage.service';
import { getAccessToken } from '@/app/core/services/token.service';
import {
  getNotificationPreference,
  setNotificationPreference,
  type NotificationPreference,
} from '@/app/core/services/notification-preference.service';
import {
  consumePendingNotificationTap,
  deleteFcmToken,
  fetchFcmToken,
  isFcmNativeAvailable,
  setFcmMessageSink,
  setFcmTokenSink,
  setNotificationTapSink,
  startFcm,
  type FcmMessage,
} from '@/app/core/services/fcm.service';
import {
  registerPushDeviceRequest,
  unregisterPushDeviceRequest,
} from '@/app/data/api/notifications.api';

export interface PushActionResult {
  ok: boolean;
  message?: string;
  skipped?: boolean;
}

const LAST_TOKEN_KEY = STORAGE_KEYS.LAST_PUSH_DEVICE_TOKEN;
const ACTIVITY_EVENT_TYPES = new Set([
  'waitlist_promoted',
  'activity_reminder',
  'activity_published',
]);

let sinksRegistered = false;
let initializePromise: Promise<void> | null = null;
let syncingPromise: Promise<PushActionResult> | null = null;
let uploadPromise: Promise<boolean> | null = null;
let uploadPromiseToken: string | null = null;

function getUniRuntime(): Record<string, unknown> | null {
  if (typeof uni === 'undefined' || !uni) {
    return null;
  }
  return uni as unknown as Record<string, unknown>;
}

function readErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message ?? '').trim();
    if (message) return message;
  }
  return fallback;
}

/** True only inside the Android app-plus build where the native plugin exists. */
export function isPushNotificationAvailable(): boolean {
  return isFcmNativeAvailable();
}

export function isNotificationsOptedIn(): boolean {
  return getNotificationPreference() === 'granted';
}

export function handleForegroundFcmMessage(message: FcmMessage): void {
  // The native service already displays exactly one system notification; JS
  // only forwards the event to the app so no second notification is produced.
  const runtime = getUniRuntime();
  const emit = runtime?.$emit;
  if (typeof emit === 'function') {
    (emit as (event: string, payload: unknown) => void)('cams:push-message', message);
  }
}

function registerPushSinks(): void {
  if (sinksRegistered) {
    return;
  }
  setFcmTokenSink((token) => {
    void handleFcmTokenRefresh(token);
  });
  setFcmMessageSink((message) => {
    handleForegroundFcmMessage(message);
  });
  setNotificationTapSink((data) => {
    void handleNotificationTap(data);
  });
  sinksRegistered = true;
}

/**
 * Ask for first-launch notification consent on Android. No OS permission is
 * requested here; that waits until login + opt-in.
 */
export function promptNotificationConsentIfNeeded(): Promise<NotificationPreference | null> {
  if (!isPushNotificationAvailable()) {
    return Promise.resolve(getNotificationPreference());
  }
  const existing = getNotificationPreference();
  if (existing) {
    return Promise.resolve(existing);
  }

  return new Promise((resolve) => {
    const runtime = getUniRuntime();
    const showModal = runtime?.showModal;
    if (typeof showModal !== 'function') {
      setNotificationPreference('declined');
      resolve('declined');
      return;
    }
    try {
      (showModal as (options: Record<string, unknown>) => void)({
        title: 'Activity notifications',
        content:
          'Allow Campusly to notify you about waitlist promotions, activity reminders and newly published activities? You can change this later in Me. Notifications are only enabled after you sign in.',
        confirmText: 'Allow',
        cancelText: 'Not now',
        success: (result: { confirm?: boolean }) => {
          const preference: NotificationPreference = result?.confirm ? 'granted' : 'declined';
          setNotificationPreference(preference);
          resolve(preference);
        },
        fail: () => {
          setNotificationPreference('declined');
          resolve('declined');
        },
      });
    } catch {
      setNotificationPreference('declined');
      resolve('declined');
    }
  });
}

async function registerFcmToken(token: string): Promise<boolean> {
  if (!getAccessToken()) {
    return false;
  }
  const cleaned = token.trim();
  if (!cleaned) {
    return false;
  }
  if (uploadPromise) {
    if (uploadPromiseToken === cleaned) {
      return uploadPromise;
    }
    await uploadPromise.catch(() => false);
  }

  const previousToken = getStorageValue<string>(LAST_TOKEN_KEY);
  const payload = {
    token: cleaned,
    platform: 'android' as const,
    ...(previousToken && previousToken !== cleaned
      ? { previous_token: previousToken }
      : {}),
  };

  const promise = (async () => {
    try {
      await registerPushDeviceRequest(payload);
      setStorageValue(LAST_TOKEN_KEY, cleaned);
      return true;
    } catch (error) {
      console.warn('[push] failed to register device token', error);
      return false;
    }
  })();
  uploadPromise = promise;
  uploadPromiseToken = cleaned;
  try {
    return await promise;
  } finally {
    if (uploadPromise === promise) {
      uploadPromise = null;
      uploadPromiseToken = null;
    }
  }
}

/** Upload a refreshed token while signed in and opted in; failures are retried on next sync. */
export async function handleFcmTokenRefresh(token: string): Promise<boolean> {
  if (!isPushNotificationAvailable()) {
    return false;
  }
  if (getNotificationPreference() !== 'granted') {
    return false;
  }
  if (!getAccessToken()) {
    return false;
  }
  return registerFcmToken(token);
}

/** Request permission/init FCM and register the device while signed in and opted in. */
export function syncPushForAuthenticatedSession(): Promise<PushActionResult> {
  if (!isPushNotificationAvailable()) {
    return Promise.resolve({ ok: true, skipped: true });
  }
  if (getNotificationPreference() !== 'granted') {
    return Promise.resolve({ ok: true, skipped: true });
  }
  if (!getAccessToken()) {
    return Promise.resolve({ ok: true, skipped: true });
  }
  if (syncingPromise) {
    return syncingPromise;
  }

  syncingPromise = (async (): Promise<PushActionResult> => {
    try {
      registerPushSinks();
      const started = await startFcm();
      if (started.status !== 'started') {
        return { ok: false, message: started.message };
      }
      const token = await fetchFcmToken();
      if (!token) {
        return { ok: false, message: 'Unable to get a notification token.' };
      }
      const uploaded = await registerFcmToken(token);
      if (!uploaded) {
        return { ok: false, message: 'Could not register notifications. Please try again.' };
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        message: readErrorMessage(error, 'Could not enable notifications.'),
      };
    } finally {
      syncingPromise = null;
    }
  })();
  return syncingPromise;
}

async function detachPushDevice(accessToken?: string | null): Promise<void> {
  if (!isPushNotificationAvailable()) {
    return;
  }
  let token = getStorageValue<string>(LAST_TOKEN_KEY);
  if (!token && getNotificationPreference() === 'granted') {
    try {
      token = await fetchFcmToken();
    } catch {
      token = null;
    }
  }
  if (token && accessToken) {
    try {
      await unregisterPushDeviceRequest({ token }, accessToken);
    } catch (error) {
      console.warn('[push] failed to unregister device token', error);
    }
  }
  try {
    await deleteFcmToken();
  } catch (error) {
    console.warn('[push] failed to delete native FCM token', error);
  }
  removeStorageValue(LAST_TOKEN_KEY);
  uploadPromise = null;
  uploadPromiseToken = null;
  syncingPromise = null;
}

/** Unregister and delete the native token on logout before tokens are cleared. */
export async function cleanupPushOnLogout(accessToken?: string | null): Promise<void> {
  await detachPushDevice(accessToken ?? getAccessToken());
}

/** Toggle from the Me page; turning on requires an authenticated session. */
export async function setNotificationsEnabled(enabled: boolean): Promise<PushActionResult> {
  if (!isPushNotificationAvailable()) {
    return { ok: false, message: 'Notifications are not available on this device.' };
  }
  if (!enabled) {
    setNotificationPreference('declined');
    await detachPushDevice(getAccessToken());
    return { ok: true };
  }
  if (!getAccessToken()) {
    return { ok: false, message: 'Sign in to enable notifications.' };
  }
  const previous = getNotificationPreference();
  setNotificationPreference('granted');
  const result = await syncPushForAuthenticatedSession();
  if (!result.ok) {
    setNotificationPreference(previous === 'granted' ? 'granted' : 'declined');
  }
  return result;
}

function parsePushPayload(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeActivityId(value: unknown): string | null {
  const raw =
    typeof value === 'number'
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : '';
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return null;
  }
  return String(parsed);
}

/** Map generic push data to an existing app route; unknown/missing falls back home. */
export function resolvePushTarget(raw: unknown): string {
  const home = toPageUrl(APP_ROUTES.STUDENT_HOME);
  const payload = parsePushPayload(raw);
  if (!payload) {
    return home;
  }
  const type = typeof payload.type === 'string' ? payload.type : '';
  const activityId = normalizeActivityId(payload.activity_id);
  if (ACTIVITY_EVENT_TYPES.has(type)) {
    if (activityId) {
      return `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activityId}`;
    }
    return home;
  }
  const route = typeof payload.route === 'string' ? payload.route : '';
  if (route === 'home') {
    return home;
  }
  if (route === 'attendance') {
    return toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_SCAN);
  }
  if (route === 'activity' && activityId) {
    return `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activityId}`;
  }
  return home;
}

export function navigateFromPushPayload(raw: unknown): boolean {
  const target = resolvePushTarget(raw);
  const runtime = getUniRuntime();
  const reLaunch = runtime?.reLaunch;
  if (typeof reLaunch !== 'function') {
    return false;
  }
  try {
    (reLaunch as (options: { url: string }) => void)({ url: target });
    return true;
  } catch {
    return false;
  }
}

export async function handleNotificationTap(raw: unknown): Promise<boolean> {
  if (raw === null || raw === undefined || raw === '') {
    return false;
  }
  return navigateFromPushPayload(raw);
}

export async function handlePendingNotificationTap(): Promise<boolean> {
  if (!isPushNotificationAvailable()) {
    return false;
  }
  const pending = consumePendingNotificationTap();
  if (!pending) {
    return false;
  }
  return handleNotificationTap(pending);
}

/** App launch: first-launch consent dialog then login-gated sync and tap handling. */
export function initializePushNotifications(): Promise<void> {
  if (!isPushNotificationAvailable()) {
    return Promise.resolve();
  }
  registerPushSinks();
  if (initializePromise) {
    return initializePromise;
  }
  initializePromise = (async () => {
    try {
      await promptNotificationConsentIfNeeded();
      await syncPushForAuthenticatedSession();
      await handlePendingNotificationTap();
    } finally {
      initializePromise = null;
    }
  })();
  return initializePromise;
}

/** App show: handle a notification tap that launched/resumed the app. */
export async function handlePushAppShow(): Promise<void> {
  if (!isPushNotificationAvailable()) {
    return;
  }
  registerPushSinks();
  await handlePendingNotificationTap();
}

/** Reset module state; intended for unit tests. */
export function resetPushLifecycleState(): void {
  sinksRegistered = false;
  initializePromise = null;
  syncingPromise = null;
  uploadPromise = null;
  uploadPromiseToken = null;
}
