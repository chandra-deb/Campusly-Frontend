import { ref, watch, getCurrentScope, onScopeDispose, type Ref } from 'vue';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils/memory';
import { registerWritingHistoryGuard } from '../utils/h5-history';

/** Navigation intent only. Private text remains exclusively in the editor. */
export function useWritingLeaveGuard(dirty: Ref<boolean>, busy: Ref<boolean>, options: { published: Ref<boolean>; save: () => Promise<boolean> }) {
    const open = ref(false), saving = ref(false);
    let active = true, bypass = false, disposed = false, intent: (() => void) | undefined, epoch = 0;
    let position = typeof window !== 'undefined' ? window.history.state?.position as number | undefined : undefined;
    let restoring = false, historyBypass = false, replayDelta: number | undefined;
    // uni-app can call onShow before committing its history entry. Capture
    // the committed position when writing becomes dirty or a mutation starts.
    const stopPositionWatch = watch([() => dirty.value, () => busy.value], () => { if (active && !restoring && typeof window !== 'undefined') position = window.history.state?.position; }, { flush: 'sync' });
    const methods = ['navigateTo', 'redirectTo', 'reLaunch', 'switchTab', 'navigateBack'] as const;
    function request(run: () => void) {
        if (!active || bypass || (!dirty.value && !busy.value)) { bypass = false; return; }
        if (busy.value || saving.value) { uni.showToast({ title: 'Please wait for the current request.', icon: 'none' }); return false; }
        if (!open.value) { intent = run; open.value = true; }
        return false;
    }
    const interceptors = methods.map(method => ({ invoke(args: Record<string, unknown>) { return request(() => { if (method === 'navigateBack') historyBypass = true; (uni[method] as (args: object) => void)(args); }); } }));
    methods.forEach((method, i) => uni.addInterceptor(method, interceptors[i]));
    async function choose(choice: 'save' | 'discard' | 'keep') {
        if (!open.value || saving.value || busy.value || disposed || !active) return;
        if (choice === 'keep') { open.value = false; intent = undefined; return; }
        if (choice === 'save' && options.published.value) return;
        const request = epoch, generation = writingStateGeneration();
        if (choice === 'save') {
            saving.value = true;
            let saved = false;
            try { saved = await options.save(); }
            finally { if (request === epoch) saving.value = false; }
            if (!saved || request !== epoch || !isWritingStateCurrent(generation) || disposed || !active) return;
        }
        const run = intent; intent = undefined; open.value = false;
        if (run) { bypass = true; run(); }
    }
    function reset() { epoch++; active = false; open.value = saving.value = false; bypass = historyBypass = false; intent = undefined; replayDelta = undefined; }
    const unregister = registerWritingStateReset(reset);
    const unload = (event: BeforeUnloadEvent) => { if (active && (dirty.value || busy.value)) { event.preventDefault(); event.returnValue = ''; } };
    // H5 only. Capture before uni-app's history listener removes the current
    // page. Restore its history position while the custom leave sheet resolves;
    // navigation itself remains uni-app-based, with no direct router dependency.
    function pop(event: PopStateEvent) {
        const next = event.state?.position as number | undefined;
        if (restoring) {
            event.stopImmediatePropagation(); restoring = false; position = next;
            if (replayDelta !== undefined) { const delta = replayDelta; replayDelta = undefined; historyBypass = true; window.history.go(delta); }
            return;
        }
        if (!active || historyBypass || (!dirty.value && !busy.value)) { historyBypass = false; position = next; return; }
        if (!Number.isFinite(position) || !Number.isFinite(next) || next === position) return;
        const delta = next! - position!;
        event.stopImmediatePropagation(); restoring = true; window.history.go(-delta);
        if (busy.value || saving.value) { uni.showToast({ title: 'Please wait for the current request.', icon: 'none' }); return; }
        if (!open.value) { open.value = true; intent = () => { if (restoring) replayDelta = delta; else { historyBypass = true; window.history.go(delta); } }; }
    }
    const unregisterHistory = registerWritingHistoryGuard(pop);
    if (typeof window !== 'undefined') window.addEventListener('beforeunload', unload);
    function dispose() { disposed = true; reset(); stopPositionWatch(); unregister(); unregisterHistory(); methods.forEach((method, i) => (uni.removeInterceptor as (method: string, interceptor: object) => void)(method, interceptors[i])); if (typeof window !== 'undefined') window.removeEventListener('beforeunload', unload); }
    if (getCurrentScope()) onScopeDispose(dispose);
    return { open, saving, choose, activate: () => { if (!disposed) { active = true; historyBypass = false; if (typeof window !== 'undefined') position = window.history.state?.position; } }, deactivate: () => { active = false; }, back: () => request(() => { historyBypass = true; uni.navigateBack(); }) === false, dispose };
}
