import {
    TransportError,
    WebStorageCursorStore,
    type CursorStore,
    type HttpRequest,
    type HttpResponse,
    type HttpTransport,
    type WebSocketHandle,
    type WebSocketTransport,
    type WsHandlers,
} from '@campusly/messaging-sdk';

export interface UniRequestTaskLike {
    abort?: () => void;
}

export interface UniRequestSuccessResult {
    statusCode: number;
    data: unknown;
    header?: Record<string, unknown>;
}

export interface UniRequestFailResult {
    errMsg?: string;
}

export interface UniSocketTaskLike {
    onOpen(cb: () => void): void;
    onMessage(cb: (event: { data: unknown }) => void): void;
    onError(cb: (err: unknown) => void): void;
    onClose(cb: (event?: { code?: number; reason?: string }) => void): void;
    send(options: { data: string; fail?: (err: unknown) => void }): void;
    close(options?: { code?: number; reason?: string }): void;
}

export interface UniMessagingFacade {
    request?: (options: Record<string, unknown>) => UniRequestTaskLike | void;
    connectSocket?: (options: Record<string, unknown>) => UniSocketTaskLike | void;
    getStorageSync?: (key: string) => unknown;
    setStorageSync?: (key: string, value: string) => void;
    removeStorageSync?: (key: string) => void;
    getStorageInfoSync?: () => { keys?: string[] };
}

export interface UniHttpTransportOptions {
    timeoutMs?: number;
}

export const CHAT_CACHE_KEY_PREFIX = 'cams.chat.cache.v1:';
export const CURSOR_STORAGE_PREFIX = 'msg:v1:';

function hasUsableUniFacade(
    runtime: UniMessagingFacade | undefined,
): runtime is UniMessagingFacade {
    return (
        runtime !== undefined &&
        (typeof runtime.request === 'function' ||
            typeof runtime.connectSocket === 'function' ||
            typeof runtime.getStorageSync === 'function' ||
            typeof runtime.setStorageSync === 'function' ||
            typeof runtime.removeStorageSync === 'function' ||
            typeof runtime.getStorageInfoSync === 'function')
    );
}

function defaultUniFacade(): UniMessagingFacade {
    // H5 production builds expose an empty `window.uni = {}` placeholder, and
    // bare `uni` reads are not rewritten by the compiler. Direct `uni.*` calls
    // are rewritten to platform imports, so the fallback facade must call them
    // directly instead of returning the global placeholder object.
    return {
        request: (options) =>
            uni.request(
                options as unknown as UniApp.RequestOptions,
            ) as unknown as UniRequestTaskLike,
        connectSocket: (options) =>
            uni.connectSocket(
                options as unknown as UniApp.ConnectSocketOption,
            ) as unknown as UniSocketTaskLike,
        getStorageSync: (key) => uni.getStorageSync(key),
        setStorageSync: (key, value) => uni.setStorageSync(key, value),
        removeStorageSync: (key) => uni.removeStorageSync(key),
        getStorageInfoSync: () => uni.getStorageInfoSync(),
    };
}

export function resolveUniFacade(runtime?: UniMessagingFacade): UniMessagingFacade | undefined {
    if (hasUsableUniFacade(runtime)) {
        return runtime;
    }
    if (typeof uni !== 'undefined') {
        return defaultUniFacade();
    }
    return undefined;
}

function isTimeoutFailure(err: unknown): boolean {
    if (err && typeof err === 'object' && 'errMsg' in err) {
        const msg = (err as UniRequestFailResult).errMsg;
        if (typeof msg === 'string' && /timeout/i.test(msg)) {
            return true;
        }
    }
    return false;
}

export function createUniHttpTransport(
    runtime?: UniMessagingFacade,
    options?: UniHttpTransportOptions,
): HttpTransport {
    const timeoutMs = options?.timeoutMs ?? 15000;

    return {
        request(req: HttpRequest): Promise<HttpResponse> {
            if (req.signal && req.signal.cancelled) {
                return Promise.reject(new TransportError('cancelled'));
            }
            const host = resolveUniFacade(runtime);
            if (!host || typeof host.request !== 'function') {
                return Promise.reject(
                    new TransportError('network', new Error('uni.request is unavailable')),
                );
            }

            return new Promise<HttpResponse>((resolve, reject) => {
                let settled = false;
                let cancelled = false;
                let unsubscribe: (() => void) | null = null;

                const cleanup = (): void => {
                    if (unsubscribe !== null) {
                        const fn = unsubscribe;
                        unsubscribe = null;
                        fn();
                    }
                };

                const requestOptions: Record<string, unknown> = {
                    url: req.url,
                    method: req.method,
                    header: req.headers,
                    // Both are mandatory: uni.request otherwise parses JSON and loses int64 digits.
                    dataType: 'text',
                    responseType: 'text',
                    firstIpv4: true,
                    timeout: timeoutMs,
                    success: (res: UniRequestSuccessResult) => {
                        if (settled) return;
                        settled = true;
                        cleanup();
                        if (cancelled || (req.signal && req.signal.cancelled)) {
                            reject(new TransportError('cancelled'));
                            return;
                        }
                        const headers: Record<string, string> = {};
                        const rawHeaders = (res.header || {}) as Record<string, unknown>;
                        const headerKeys = Object.keys(rawHeaders);
                        for (let i = 0; i < headerKeys.length; i += 1) {
                            const key = headerKeys[i];
                            if (key === undefined) continue;
                            headers[key.toLowerCase()] = String(rawHeaders[key]);
                        }
                        resolve({
                            status: res.statusCode,
                            headers,
                            body:
                                typeof res.data === 'string'
                                    ? res.data
                                    : res.data === null || res.data === undefined
                                      ? ''
                                      : String(res.data),
                        });
                    },
                    fail: (err: UniRequestFailResult) => {
                        if (settled) return;
                        settled = true;
                        cleanup();
                        if (cancelled || (req.signal && req.signal.cancelled)) {
                            reject(new TransportError('cancelled', err));
                            return;
                        }
                        reject(
                            new TransportError(
                                isTimeoutFailure(err) ? 'timeout' : 'network',
                                err,
                            ),
                        );
                    },
                };

                // Empty-body POSTs and GETs must omit `data` so zero bytes are sent.
                if (req.body !== null) {
                    requestOptions.data = req.body;
                }

                let task: UniRequestTaskLike | void;
                try {
                    task = host.request!(requestOptions);
                } catch (err) {
                    if (!settled) {
                        settled = true;
                        cleanup();
                        reject(new TransportError('network', err));
                    }
                    return;
                }

                if (req.signal) {
                    unsubscribe = req.signal.onCancel(() => {
                        cancelled = true;
                        if (task && typeof task.abort === 'function') {
                            try {
                                task.abort();
                            } catch {
                                // Ignore host abort errors.
                            }
                        }
                        if (!settled) {
                            settled = true;
                            cleanup();
                            reject(new TransportError('cancelled'));
                        }
                    });
                }
            });
        },
    };
}

export function createUniWebSocketTransport(runtime?: UniMessagingFacade): WebSocketTransport {
    return {
        connect(url: string, handlers: WsHandlers): WebSocketHandle {
            let opened = false;
            let closed = false;
            let socketTask: UniSocketTaskLike | null = null;

            const finish = (code: number, reason: string): void => {
                if (closed) return;
                closed = true;
                handlers.onClose({ code, reason, opened });
            };

            const host = resolveUniFacade(runtime);
            if (!host || typeof host.connectSocket !== 'function') {
                finish(1006, '');
                return {
                    send() {},
                    close() {},
                };
            }

            try {
                // `complete: () => {}` is required in Vue 3 on app-plus to receive the
                // SocketTask synchronously. Never pass `protocols`.
                const result = host.connectSocket({
                    url,
                    complete: () => {},
                    success: () => {},
                    fail: () => finish(1006, ''),
                });
                socketTask = result || null;
            } catch {
                finish(1006, '');
                return {
                    send() {},
                    close() {},
                };
            }

            if (socketTask) {
                socketTask.onOpen(() => {
                    if (closed) return;
                    opened = true;
                    handlers.onOpen();
                });
                socketTask.onMessage((event) => {
                    if (closed) return;
                    if (event && typeof event.data === 'string') {
                        handlers.onText(event.data);
                    } else {
                        handlers.onNonText();
                    }
                });
                socketTask.onError(() => {
                    // Some app-plus builds omit onClose after a failed upgrade.
                    finish(1006, '');
                });
                socketTask.onClose((event) => {
                    const rawCode = event?.code;
                    const code =
                        typeof rawCode === 'number' && rawCode !== 0 ? rawCode : 1006;
                    const reason =
                        typeof event?.reason === 'string' ? event.reason : '';
                    finish(code, reason);
                });
            }

            return {
                send(data: string): void {
                    if (closed || !socketTask) return;
                    try {
                        socketTask.send({ data });
                    } catch {
                        // Tolerate sends on an already-closed socket.
                    }
                },
                close(code?: number, reason?: string): void {
                    if (!socketTask || typeof socketTask.close !== 'function') return;
                    try {
                        const closeOpts: { code?: number; reason?: string } = {};
                        if (code !== undefined) closeOpts.code = code;
                        if (reason !== undefined) closeOpts.reason = reason;
                        socketTask.close(closeOpts);
                    } catch {
                        // Tolerate closes on an already-closed socket.
                    }
                },
            };
        },
    };
}

export function createUniCursorStore(runtime?: UniMessagingFacade): CursorStore {
    return new WebStorageCursorStore({
        getItem: (key: string): string | null => {
            const host = resolveUniFacade(runtime);
            if (!host || typeof host.getStorageSync !== 'function') {
                return null;
            }
            const value = host.getStorageSync(key);
            // uni returns '' for an absent key; CursorStore treats '' as null.
            return value === '' || value === undefined || value === null ? null : String(value);
        },
        setItem: (key: string, value: string): void => {
            const host = resolveUniFacade(runtime);
            if (!host || typeof host.setStorageSync !== 'function') {
                return;
            }
            host.setStorageSync(key, value);
        },
        removeItem: (key: string): void => {
            const host = resolveUniFacade(runtime);
            if (!host || typeof host.removeStorageSync !== 'function') {
                return;
            }
            host.removeStorageSync(key);
        },
    });
}

export function sweepUserMessagingStorage(userId: string, runtime?: UniMessagingFacade): void {
    if (!userId) return;
    const host = resolveUniFacade(runtime);
    if (!host || typeof host.removeStorageSync !== 'function') {
        return;
    }

    const cursorPrefix = `${CURSOR_STORAGE_PREFIX}${userId}:`;
    const cacheKey = `${CHAT_CACHE_KEY_PREFIX}${userId}`;

    // Always remove the user's metadata cache key even if getStorageInfoSync is unavailable.
    try {
        host.removeStorageSync(cacheKey);
    } catch {
        // Ignore storage errors during logout cleanup.
    }

    if (typeof host.getStorageInfoSync !== 'function') {
        return;
    }

    let keys: string[] = [];
    try {
        const info = host.getStorageInfoSync();
        if (info && Array.isArray(info.keys)) {
            keys = info.keys;
        }
    } catch {
        return;
    }

    for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (typeof key !== 'string') continue;
        if (key.startsWith(cursorPrefix) || key === cacheKey) {
            try {
                host.removeStorageSync(key);
            } catch {
                // Ignore individual key removal errors.
            }
        }
    }
}
