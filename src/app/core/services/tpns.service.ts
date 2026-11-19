/**
 * Tencent TPNS push client service — APP-PLUS (Android) only.
 *
 * Mirrors `webpushr.service.ts`: the TPNS account is the CAMS user UUID. Every
 * native call sits behind `#ifdef APP-PLUS` so H5 bundles no TPNS bridge code,
 * and is runtime-guarded + wrapped in try/catch so a missing plugin or a native
 * exception can never break the app.
 */

export type TpnsPayload = {
  type: 'activity' | 'attendance' | 'general';
  id?: number | string;
  url?: string;
};

export type TpnsMessage = {
  kind: 'click' | 'receive';
  payload: TpnsPayload | null;
};

type NativeResult = { success: boolean; error?: string };

interface TpnsBridge {
  init(options: { debug: boolean }, callback: (result: NativeResult) => void): void;
  getToken(callback: (result: NativeResult) => void): void;
  bindAccount(account: string, callback: (result: NativeResult) => void): void;
  unbindAccount(account: string, callback: (result: NativeResult) => void): void;
  onMessage(handler: (raw: unknown) => void): void;
}

interface TpnsState {
  registered: boolean;
  boundAccount: string | null;
  pendingAccount: string | null;
  pendingUnbind: string | null;
  initAttempts: number;
  onMessageRegistered: boolean;
  messageHandler: ((message: TpnsMessage) => void) | null;
}

const STORAGE_KEY = 'cams_tpns_account';
const STATE_KEY = '__CAMS_TPNS_STATE__';

function initialState(): TpnsState {
  return {
    registered: false,
    boundAccount: null,
    pendingAccount: null,
    pendingUnbind: null,
    initAttempts: 0,
    onMessageRegistered: false,
    messageHandler: null,
  };
}

/** Module state lives on globalThis so tests can reset it with `delete`. */
function getState(): TpnsState {
  const g = globalThis as unknown as Record<string, unknown>;
  let state = g[STATE_KEY] as TpnsState | undefined;
  if (!state) {
    state = initialState();
    g[STATE_KEY] = state;
  }
  return state;
}

function getPlugin(): TpnsBridge | null {
  // #ifdef APP-PLUS
  if (typeof uni !== 'undefined') {
    try {
      const info = uni.getSystemInfoSync();
      if (info && info.platform === 'android') {
        return uni.requireNativePlugin('cams-tpns') as TpnsBridge | null;
      }
    } catch {
      /* system info / plugin unavailable */
    }
  }
  // #endif
  return null;
}

function readStoredAccount(): string | null {
  // #ifdef APP-PLUS
  if (typeof uni !== 'undefined') {
    try {
      const value = uni.getStorageSync(STORAGE_KEY);
      return typeof value === 'string' && value ? value : null;
    } catch {
      /* storage unavailable */
    }
  }
  // #endif
  return null;
}

function writeStoredAccount(account: string): void {
  // #ifdef APP-PLUS
  if (typeof uni !== 'undefined') {
    try {
      uni.setStorageSync(STORAGE_KEY, account);
    } catch {
      /* storage unavailable */
    }
  }
  // #endif
}

function removeStoredAccount(): void {
  // #ifdef APP-PLUS
  if (typeof uni !== 'undefined') {
    try {
      uni.removeStorageSync(STORAGE_KEY);
    } catch {
      /* storage unavailable */
    }
  }
  // #endif
}

/** 500ms, then 1000ms, then 0 (stop) — at most three attempts. */
export function tpnsRetryDelayMs(attempt: number): number {
  if (attempt === 1) return 500;
  if (attempt === 2) return 1000;
  return 0;
}

function performBind(plugin: TpnsBridge, account: string): void {
  plugin.bindAccount(account, (result: NativeResult) => {
    try {
      if (result && result.success) {
        const state = getState();
        state.boundAccount = account;
        writeStoredAccount(account);
      }
    } catch {
      /* callback failure is non-fatal */
    }
  });
}

function performUnbind(plugin: TpnsBridge, account: string): void {
  try {
    plugin.unbindAccount(account, () => { /* ignore result */ });
  } catch {
    /* native failure is non-fatal */
  }
}

/** Apply the account that was requested before registration completed. */
function applyDeferredBind(): void {
  const state = getState();
  const account = state.pendingAccount ?? readStoredAccount();
  if (!account) {
    return;
  }
  state.pendingAccount = null;
  const plugin = getPlugin();
  if (!plugin) {
    return;
  }
  try {
    performBind(plugin, account);
  } catch {
    /* native failure is non-fatal */
  }
}

function doInit(): void {
  const state = getState();
  state.initAttempts += 1;
  const plugin = getPlugin();
  if (!plugin) {
    return;
  }
  try {
    plugin.init({ debug: false }, (result: NativeResult) => {
      try {
        if (result && result.success) {
          state.registered = true;
          // A logout that happened before registration completed must be
          // applied to the native side before any deferred bind, otherwise the
          // previous user's account would stay bound on a shared device.
          if (state.pendingUnbind) {
            const account = state.pendingUnbind;
            state.pendingUnbind = null;
            performUnbind(plugin, account);
          }
          applyDeferredBind();
          return;
        }
        const delay = tpnsRetryDelayMs(state.initAttempts);
        if (delay > 0) {
          globalThis.setTimeout(() => { doInit(); }, delay);
        }
      } catch {
        /* callback failure is non-fatal */
      }
    });
  } catch {
    /* native failure is non-fatal */
  }
}

function normalizeMessage(raw: unknown): TpnsMessage {
  if (!raw || typeof raw !== 'object') {
    return { kind: 'receive', payload: null };
  }
  const obj = raw as Record<string, unknown>;
  const kind: TpnsMessage['kind'] = obj.kind === 'click' ? 'click' : 'receive';
  let payload: TpnsPayload | null = null;
  const rawPayload = obj.payload;
  if (rawPayload && typeof rawPayload === 'object') {
    const p = rawPayload as Record<string, unknown>;
    const type: TpnsPayload['type'] =
      p.type === 'activity' || p.type === 'attendance' ? p.type : 'general';
    payload = { type };
    if (p.id !== undefined && p.id !== null) {
      payload.id = p.id as number | string;
    }
    if (typeof p.url === 'string') {
      payload.url = p.url;
    }
  }
  return { kind, payload };
}

/** Register the JS handler that receives normalized TPNS messages. */
export function setTpnsMessageHandler(handler: (message: TpnsMessage) => void): void {
  getState().messageHandler = handler;
}

/** Initialize the TPNS bridge. Returns false off-app or on any failure. */
export function initTpns(): boolean {
  if (getPlugin() === null) {
    return false;
  }
  const state = getState();
  try {
    doInit();
    if (!state.onMessageRegistered) {
      const plugin = getPlugin();
      if (plugin) {
        plugin.onMessage((raw: unknown) => {
          try {
            const message = normalizeMessage(raw);
            const handler = getState().messageHandler;
            if (handler) {
              handler(message);
            }
          } catch {
            /* handler failure is non-fatal */
          }
        });
        state.onMessageRegistered = true;
      }
    }
    return state.registered;
  } catch {
    return false;
  }
}

/** Bind the CAMS user UUID as the TPNS account (deferred until registered). */
export function bindTpnsUser(user: { id?: string | number } | null | undefined): boolean {
  const id = user?.id;
  if (id === undefined || id === null || id === '') {
    return false;
  }
  const account = String(id);
  const plugin = getPlugin();
  if (!plugin) {
    return false;
  }
  const state = getState();
  try {
    if (state.registered) {
      // Record the intended account synchronously so a logout while the bind
      // callback is still in flight can unbind it on the native side.
      state.boundAccount = account;
      writeStoredAccount(account);
      performBind(plugin, account);
    } else {
      state.pendingAccount = account;
      writeStoredAccount(account);
    }
    return true;
  } catch {
    return false;
  }
}

/** Unbind the previously bound account and clear all persisted state. */
export function unbindTpnsUser(): void {
  const state = getState();
  const account = state.boundAccount ?? readStoredAccount();
  state.boundAccount = null;
  state.pendingAccount = null;
  removeStoredAccount();
  if (!account) {
    return;
  }
  // Registration may still be in flight (e.g. logout on a cold start, before
  // registerPush's callback fires). Defer the native unbind until then so the
  // old account is not silently left bound on TPNS.
  if (!state.registered) {
    state.pendingUnbind = account;
    return;
  }
  const plugin = getPlugin();
  if (!plugin) {
    return;
  }
  performUnbind(plugin, account);
}

/** The account currently bound on the TPNS side, if any. */
export function getBoundTpnsAccount(): string | null {
  return getState().boundAccount ?? null;
}
