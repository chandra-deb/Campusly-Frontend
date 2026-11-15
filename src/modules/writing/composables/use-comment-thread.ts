import { ref, onScopeDispose } from 'vue';
import * as api from '@/app/data/api/writing';
import type { CommentResponse, HiddenCommentResponse } from '@/app/data/models/writing';
import { mergeCursorPage, registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';
import { useWritingFeed, writingError, writingStatus } from './use-writing-feed';

export function useCommentThread(postId: () => number, invalidate: (e: unknown) => void, changed: () => void) {
    const roots = useWritingFeed<CommentResponse>(params => api.getComments(postId(), params), () => invalidate({ statusCode: 404 }));
    const hidden = useWritingFeed<HiddenCommentResponse>(params => api.getHiddenComments(postId(), params), () => invalidate({ statusCode: 404 }));
    const replies = ref<Record<number, { items: CommentResponse[]; cursor: string | null; more: boolean; loading: boolean; error: string | null }>>({});
    const pending = ref(false), error = ref<string | null>(null);
    let epoch = 0;
    function reset() { epoch++; roots.reset(); hidden.reset(); replies.value = {}; pending.value = false; error.value = null; }
    async function loadReplies(rootId: number) {
        if (!replies.value[rootId]) replies.value[rootId] = { items: [], cursor: null, more: true, loading: false, error: null };
        const state = replies.value[rootId]!;
        if (state.loading || !state.more) return;
        const request = epoch, generation = writingStateGeneration(), id = postId();
        state.loading = true; state.error = null;
        try {
            const page = await api.getReplies(id, rootId, { limit: 20, ...(state.cursor ? { cursor: state.cursor } : {}) });
            if (request !== epoch || !isWritingStateCurrent(generation) || id !== postId()) return;
            state.items = mergeCursorPage(state.items, page); state.cursor = page.next_cursor; state.more = page.has_more;
        } catch (e) {
            if (request !== epoch || !isWritingStateCurrent(generation)) return;
            if ([401, 403, 404, 503].includes(writingStatus(e))) { reset(); invalidate(e); }
            else state.error = writingError(e);
        } finally { if (request === epoch && isWritingStateCurrent(generation)) state.loading = false; }
    }
    async function mutate(kind: 'create' | 'delete' | 'hide' | 'restore', target?: number, body?: string, parent?: number): Promise<boolean> {
        if (pending.value) return false;
        const request = epoch, generation = writingStateGeneration(), id = postId();
        pending.value = true; error.value = null;
        try {
            if (kind === 'create') await api.createComment(id, { body: body!, parent_id: parent ?? null });
            else if (kind === 'delete') await api.deleteComment(id, target!);
            else if (kind === 'hide') await api.hideCommentByAuthor(id, target!);
            else await api.restoreCommentByAuthor(id, target!);
            if (request !== epoch || !isWritingStateCurrent(generation) || id !== postId()) return false;
            // Refetch projections, never fabricate tombstones, permissions, or counts.
            replies.value = {}; await Promise.all([roots.load(true), hidden.items.value.length ? hidden.load(true) : Promise.resolve()]);
            if (request !== epoch || !isWritingStateCurrent(generation)) return false;
            changed(); return true;
        } catch (e) {
            if (request === epoch && isWritingStateCurrent(generation)) {
                if ([401, 403, 404, 503].includes(writingStatus(e))) { reset(); invalidate(e); }
                else error.value = writingError(e);
            }
            return false;
        } finally { if (request === epoch && isWritingStateCurrent(generation)) pending.value = false; }
    }
    const unregister = registerWritingStateReset(reset);
    onScopeDispose(() => { reset(); unregister(); });
    return { roots, hidden, replies, pending, error, reset, loadReplies, mutate };
}
