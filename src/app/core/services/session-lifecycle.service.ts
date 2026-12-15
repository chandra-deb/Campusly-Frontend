export type AuthSessionChangeType = 'login' | 'logout';

export interface AuthSessionChangeInput {
    readonly type: AuthSessionChangeType;
    readonly prevUserId: string | null;
    readonly nextUserId: string | null;
}

export interface AuthSessionChangeEvent extends AuthSessionChangeInput {
    readonly epoch: number;
}

export type AuthSessionChangeListener = (event: AuthSessionChangeEvent) => void;

let authEpoch = 0;
const listeners = new Set<AuthSessionChangeListener>();

export function currentAuthEpoch(): number {
    return authEpoch;
}

export function onAuthSessionChange(cb: AuthSessionChangeListener): () => void {
    listeners.add(cb);
    return () => {
        listeners.delete(cb);
    };
}

export function notifyAuthSessionChange(evt: AuthSessionChangeInput): number {
    authEpoch += 1;
    const event: AuthSessionChangeEvent = {
        type: evt.type,
        prevUserId: evt.prevUserId,
        nextUserId: evt.nextUserId,
        epoch: authEpoch,
    };
    const snapshot = [...listeners];
    for (let i = 0; i < snapshot.length; i += 1) {
        const listener = snapshot[i];
        if (!listener) continue;
        try {
            listener(event);
        } catch {
            // Isolate listener failures so auth state transitions always finish cleanly.
        }
    }
    return authEpoch;
}
