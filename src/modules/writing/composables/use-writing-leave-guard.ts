import { ref, getCurrentScope, onScopeDispose, type Ref } from 'vue';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils/memory';

/** Navigation intent only. Private text remains exclusively in the editor. */
export function useWritingLeaveGuard(dirty: Ref<boolean>, busy: Ref<boolean>, options: { published: Ref<boolean>; save: () => Promise<boolean> }) {
    const open = ref(false), saving = ref(false);
    let active = true, bypass = false, disposed = false, intent: (() => void) | undefined, epoch = 0;
    const methods = ['navigateTo', 'redirectTo', 'reLaunch', 'switchTab', 'navigateBack'] as const;
    function request(run: () => void) {
        if (!active || bypass || (!dirty.value && !busy.value)) { bypass = false; return; }
        if (busy.value || saving.value) { uni.showToast({ title: 'Please wait for the current request.', icon: 'none' }); return false; }
        if (!open.value) { intent = run; open.value = true; }
        return false;
    }
    const interceptors = methods.map(method => ({ invoke(args: Record<string, unknown>) { return request(() => (uni[method] as (args: object) => void)(args)); } }));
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
    function reset() { epoch++; active = false; open.value = saving.value = false; bypass = false; intent = undefined; }
    const unregister = registerWritingStateReset(reset);
    const unload = (event: BeforeUnloadEvent) => { if (active && (dirty.value || busy.value)) { event.preventDefault(); event.returnValue = ''; } };
    if (typeof window !== 'undefined') window.addEventListener('beforeunload', unload);
    function dispose() { disposed = true; reset(); unregister(); methods.forEach((method, i) => (uni.removeInterceptor as (method: string, interceptor: object) => void)(method, interceptors[i])); if (typeof window !== 'undefined') window.removeEventListener('beforeunload', unload); }
    if (getCurrentScope()) onScopeDispose(dispose);
    return { open, saving, choose, activate: () => { if (!disposed) active = true; }, deactivate: () => { active = false; }, back: () => request(() => uni.navigateBack()) === false, dispose };
}
