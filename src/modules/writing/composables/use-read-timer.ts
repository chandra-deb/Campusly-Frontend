import { onScopeDispose } from 'vue';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';

interface TimerOptions {
    now?: () => number;
    schedule?: (callback: () => void, milliseconds: number) => ReturnType<typeof setTimeout>;
    cancel?: (handle: ReturnType<typeof setTimeout>) => void;
    onError?: (error: unknown) => void;
}
/** Monotonic, active-route AND visible-document timer. Injected clock supports deterministic lifecycle tests. */
export function createReadTimer(send: (postId: number) => Promise<unknown>, options: TimerOptions = {}) {
    const now = options.now ?? (() => (
        typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : Date.now()
    ));
    const schedule = options.schedule ?? setTimeout, cancel = options.cancel ?? clearTimeout;
    let id: number | null = null, threshold = 0, elapsed = 0, since: number | null = null;
    let active = false, visible = true, done = false, pending = false, epoch = 0;
    let handle: ReturnType<typeof setTimeout> | undefined;
    function stopClock() {
        if (since !== null) elapsed += Math.max(0, now() - since);
        since = null;
        if (handle !== undefined) cancel(handle);
        handle = undefined;
    }
    async function submit() {
        if (id === null || !active || !visible || done || pending) return;
        const request = epoch, generation = writingStateGeneration(), postId = id;
        pending = true;
        try { await send(postId); if (request === epoch && isWritingStateCurrent(generation)) done = true; }
        catch (e) { if (request === epoch && isWritingStateCurrent(generation)) options.onError?.(e); }
        finally { if (request === epoch && isWritingStateCurrent(generation)) { pending = false; run(3000); } }
    }
    function run(retryDelay = 0) {
        if (id === null || !active || !visible || done || pending || handle !== undefined) return;
        if (since === null) since = now();
        const remaining = Math.max(0, threshold - elapsed - Math.max(0, now() - since));
        handle = schedule(() => { handle = undefined; stopClock(); void submit(); }, Math.max(remaining, retryDelay));
    }
    function reset() { epoch++; stopClock(); id = null; elapsed = 0; done = false; pending = false; }
    function start(postId: number, seconds: number) { reset(); id = postId; threshold = Math.max(0, seconds * 1000); run(); }
    function setActive(value: boolean) { stopClock(); active = value; run(); }
    function setVisible(value: boolean) { stopClock(); visible = value; run(); }
    return { start, reset, setActive, setVisible, elapsed: () => elapsed + (since === null ? 0 : Math.max(0, now() - since)) };
}
export function useReadTimer(send: (postId: number) => Promise<unknown>, options: TimerOptions = {}) {
    const timer = createReadTimer(send, options);
    const visibility = () => timer.setVisible(typeof document === 'undefined' || document.visibilityState === 'visible');
    let listening = false;
    function setActive(active: boolean) {
        if (typeof document !== 'undefined') {
            if (active && !listening) { document.addEventListener('visibilitychange', visibility); listening = true; }
            else if (!active && listening) { document.removeEventListener('visibilitychange', visibility); listening = false; }
        }
        if (active) visibility();
        timer.setActive(active);
    }
    const unregister = registerWritingStateReset(() => { setActive(false); timer.reset(); });
    onScopeDispose(() => {
        setActive(false); timer.reset(); unregister();
    });
    return { ...timer, setActive };
}
