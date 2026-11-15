import { getCurrentScope, onScopeDispose, ref } from 'vue';
import * as api from '@/app/data/api/writing';
import type { CollectionResponse, OwnerPostDetail, PostStatus } from '@/app/data/models/writing';
import { mergeCursorPage } from '@/modules/writing/utils/pagination';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '@/modules/writing/utils/memory';
import { writingErrorMessage } from './use-post-editor';

export function useMyWriting(client = api) {
    return privateList<OwnerPostDetail, PostStatus>('DRAFT', (status, cursor) => client.getMyPosts({ status, cursor }), id => client.deletePost(id));
}
export function useMyCollections(client = api) {
    return privateList<CollectionResponse, undefined>(undefined, (_, cursor) => client.getMyCollections({ cursor }), id => client.deleteCollection(id));
}
function privateList<T extends { id: number }, F>(initial: F, fetcher: (filter: F, cursor?: string) => Promise<{ items: T[]; next_cursor: string | null; has_more: boolean }>, remove: (id: number) => Promise<void>) {
    const items = ref<T[]>([]), filter = ref(initial), busy = ref(false), error = ref(''), hasMore = ref(false);
    let epoch = 0, cursor: string | undefined, active = true;
    function reset() { epoch++; active = false; items.value = []; cursor = undefined; hasMore.value = busy.value = false; error.value = ''; }
    const unregister = registerWritingStateReset(reset);
    function dispose() { reset(); unregister(); }
    if (getCurrentScope()) onScopeDispose(dispose);
    async function load(refresh = false) {
        if (refresh) { reset(); active = true; }
        if (!active || busy.value || (!refresh && !hasMore.value)) return;
        busy.value = true; error.value = ''; const e = epoch, g = writingStateGeneration();
        const current = () => active && epoch === e && isWritingStateCurrent(g);
        try { const page = await fetcher(filter.value as F, cursor); if (current()) { items.value = mergeCursorPage(items.value as T[], page) as typeof items.value; cursor = page.next_cursor ?? undefined; hasMore.value = page.has_more; } }
        catch (err) { if (current()) { error.value = writingErrorMessage(err); if ([401, 403, 503].includes((err as { statusCode: number }).statusCode)) { items.value = []; hasMore.value = false; } } }
        finally { if (current()) busy.value = false; }
    }
    async function select(value: F) { filter.value = value as typeof filter.value; await load(true); }
    async function deleteItem(id: number) {
        if (!active || busy.value) return;
        busy.value = true; const e = epoch, g = writingStateGeneration();
        try { await remove(id); if (e !== epoch || !isWritingStateCurrent(g)) return; busy.value = false; await load(true); }
        catch (err) { if (e === epoch && isWritingStateCurrent(g)) { error.value = writingErrorMessage(err); busy.value = false; } }
    }
    return { items, filter, busy, error, hasMore, load, select, deleteItem, reset, dispose };
}
