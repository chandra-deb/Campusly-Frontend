/** Process memory only. No identity, content, or account IDs are retained here. */
const resets = new Set<() => void>();
let generation = 0;
let revision = 0;
/** Invalidation signal only; never caches post text or identities. */
export function invalidateWritingLists(): void { revision++; }
export function writingListRevision(): number { return revision; }

/** Register synchronously on page/composable creation; unregister on unmount. */
export function registerWritingStateReset(reset: () => void): () => void {
    resets.add(reset);
    return () => { resets.delete(reset); };
}
/** I1 calls before login/account switch and on logout, including refresh failure. */
export function resetWritingState(): void {
    generation++;
    for (const reset of [...resets]) {
        // One broken subscriber must not prevent other pages clearing private state.
        try { reset(); } catch { /* Do not log callback errors or private state. */ }
    }
}
/** Capture before requests; check before assigning any late result. */
export function writingStateGeneration(): number { return generation; }
export function isWritingStateCurrent(value: number): boolean { return value === generation; }
