import { ref, onScopeDispose } from 'vue';
import { getPosts } from '@/app/data/api/writing';
import type { Page, PageParams, PublicPostSummary } from '@/app/data/models/writing';
import { mergeCursorPage, registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';

export function writingStatus(error: unknown): number {
    return Number((error as { statusCode?: number })?.statusCode || 0);
}
export function writingError(error: unknown): string {
    const status = writingStatus(error);
    const code = (error as { data?: { details?: { code?: string } } })?.data?.details?.code;
    if (code === 'ANONYMOUS_AUTHOR_REPLY_ONLY') return 'On your anonymous post, reply to a reader or edit the post instead.';
    if (code === 'COMMENT_UNAVAILABLE') return 'This comment is unavailable. Refresh the discussion.';
    if (status === 404) return 'This content is unavailable.';
    if (status === 503) return 'Writing is currently unavailable.';
    if (status === 401 || status === 403) return 'Your account cannot perform this action.';
    return 'Could not complete the request. Please try again.';
}
/** Resource-local keyset list; no shared cache and no persistence. */
export function useWritingFeed<T extends { id: number } = PublicPostSummary>(
    fetchPage: (params: PageParams) => Promise<Page<T>> = getPosts as unknown as (params: PageParams) => Promise<Page<T>>,
    unavailable?: () => void,
) {
    const items = ref<T[]>([]) as import('vue').Ref<T[]>;
    const loading = ref(false), error = ref<string | null>(null), hasMore = ref(true);
    const refreshing = ref(false), refreshError = ref<string | null>(null);
    let cursor: string | null = null, epoch = 0;
    function reset() { epoch++; items.value = []; cursor = null; hasMore.value = true; loading.value = refreshing.value = false; error.value = refreshError.value = null; }
    async function load(refresh = false) {
        if (refresh && refreshing.value) return;
        if (refresh) { epoch++; loading.value = false; refreshing.value = true; refreshError.value = null; }
        if (loading.value || (!refresh && !hasMore.value)) return;
        const request = epoch, generation = writingStateGeneration();
        const current = () => request === epoch && isWritingStateCurrent(generation);
        loading.value = true; error.value = null;
        try {
            const targetSize = refresh ? items.value.length : 0;
            let staged: T[] = refresh ? [] : items.value;
            let nextCursor = refresh ? null : cursor;
            let more = true;
            const seen = new Set<string>();
            do {
                const page = await fetchPage({ limit: 20, ...(nextCursor ? { cursor: nextCursor } : {}) });
                if (!current()) return;
                staged = mergeCursorPage(staged, page);
                nextCursor = page.next_cursor; more = page.has_more;
                if (more && (!nextCursor || seen.has(nextCursor))) throw new Error('Invalid writing pagination');
                if (nextCursor) seen.add(nextCursor);
            } while (refresh && more && staged.length < targetSize);
            items.value = staged;
            cursor = nextCursor; hasMore.value = more;
        } catch (e) {
            if (!current()) return;
            const code = (e as { data?: { details?: { code?: string } } })?.data?.details?.code;
            if ([401, 403, 404].includes(writingStatus(e)) || code === 'WRITING_DISABLED') { reset(); unavailable?.(); }
            if (refresh && items.value.length) refreshError.value = writingError(e);
            else error.value = writingError(e);
        } finally { if (current()) loading.value = refreshing.value = false; }
    }
    const unregister = registerWritingStateReset(reset);
    onScopeDispose(() => { reset(); unregister(); });
    return { items, loading, error, hasMore, refreshing, refreshError, load, reset };
}
