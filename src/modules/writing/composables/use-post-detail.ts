import { ref, onScopeDispose, nextTick } from 'vue';
import * as api from '@/app/data/api/writing';
import type { PublicPostDetail } from '@/app/data/models/writing';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';
import { writingError, writingStatus } from './use-writing-feed';
import { useReadTimer } from './use-read-timer';
import { invalidateWritingLists } from '../utils/memory';

export function usePostDetail() {
    const post = ref<PublicPostDetail | null>(null), loading = ref(false), error = ref<string | null>(null), actionError = ref<string | null>(null), pending = ref(false);
    let epoch = 0;
    const timer = useReadTimer(async id => {
        const request = epoch, generation = writingStateGeneration();
        try {
            const result = await api.recordPostRead(id);
            if (request === epoch && isWritingStateCurrent(generation) && post.value?.id === id) post.value.read_count = result.read_count;
        } catch (e) {
            if (request === epoch && isWritingStateCurrent(generation) && [401, 403, 404, 503].includes(writingStatus(e))) invalidate(e);
            throw e;
        }
    });
    function reset() { epoch++; timer.reset(); post.value = null; loading.value = false; pending.value = false; error.value = null; actionError.value = null; }
    function invalidate(e?: unknown) { reset(); error.value = writingStatus(e) === 404 ? 'This post is unavailable' : writingError(e); }
    async function load(id: number) {
        reset();
        if (!Number.isSafeInteger(id) || id <= 0) { invalidate({ statusCode: 404 }); return; }
        const request = epoch, generation = writingStateGeneration(); loading.value = true;
        try {
            const result = await api.getPost(id);
            if (request !== epoch || !isWritingStateCurrent(generation)) return;
            post.value = result;
            // Vue must render visible content before beginning elapsed reading time.
            await nextTick();
            if (request === epoch && isWritingStateCurrent(generation) && post.value) timer.start(id, result.read_threshold_seconds);
        } catch (e) { if (request === epoch && isWritingStateCurrent(generation)) invalidate(e); }
        finally { if (request === epoch && isWritingStateCurrent(generation)) loading.value = false; }
    }
    async function action(kind: 'like' | 'delete'): Promise<boolean> {
        if (!post.value || pending.value) return false;
        const request = epoch, generation = writingStateGeneration(), current = post.value;
        pending.value = true; actionError.value = null;
        try {
            if (kind === 'delete') await api.deletePost(current.id);
            else {
                const result = await (current.viewer.has_liked ? api.unlikePost(current.id) : api.likePost(current.id));
                if (request === epoch && isWritingStateCurrent(generation) && post.value) {
                    post.value.viewer.has_liked = result.has_liked; post.value.like_count = result.like_count;
                }
            }
            if (request !== epoch || !isWritingStateCurrent(generation)) return false;
            invalidateWritingLists();
            if (kind === 'delete') invalidate({ statusCode: 404 });
            return true;
        } catch (e) {
            if (request === epoch && isWritingStateCurrent(generation)) {
                if ([401, 403, 404, 503].includes(writingStatus(e))) invalidate(e);
                else actionError.value = writingError(e);
            }
            return false;
        } finally { if (request === epoch && isWritingStateCurrent(generation)) pending.value = false; }
    }
    const unregister = registerWritingStateReset(reset);
    onScopeDispose(() => { reset(); unregister(); });
    return { post, loading, error, actionError, pending, load, reset, invalidate, action, timer };
}
