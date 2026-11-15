/** Register before uni-app installs its own H5 history listener. */
const guards = new Set<(event: PopStateEvent) => void>();
let installed = false;
export function installWritingHistoryGuard(): void {
    if (installed || typeof window === 'undefined') return;
    installed = true;
    window.addEventListener('popstate', event => {
        for (const guard of [...guards].reverse()) {
            guard(event);
            if (event.cancelBubble) break;
        }
    });
}
export function registerWritingHistoryGuard(guard: (event: PopStateEvent) => void): () => void {
    guards.add(guard);
    return () => { guards.delete(guard); };
}
