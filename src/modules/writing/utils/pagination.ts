import type { Page } from '@/app/data/models/writing';

/** Preserve server ordering, deduplicate IDs, and update already-seen items. */
export function mergeCursorPage<T extends { id: number }>(current: readonly T[], page: Page<T>): T[] {
    const result = [...current];
    const positions = new Map(result.map((item, index) => [item.id, index]));
    for (const item of page.items) {
        const index = positions.get(item.id);
        if (index === undefined) { positions.set(item.id, result.length); result.push(item); }
        else result[index] = item;
    }
    return result;
}
/** Used by list owners to ignore stale requests after refresh/filter/account changes. */
export function createWritingRequestGate() {
    let generation = 0;
    let pending = false;
    return {
        reset() { generation++; pending = false; },
        begin(): number | null { if (pending) return null; pending = true; return generation; },
        isCurrent(token: number): boolean { return token === generation; },
        finish(token: number) { if (token === generation) pending = false; },
    };
}
