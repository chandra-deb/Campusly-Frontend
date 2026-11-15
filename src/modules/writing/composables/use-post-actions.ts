import { ref, getCurrentScope, onScopeDispose } from 'vue';
import * as api from '@/app/data/api/writing';
import type { PublicPostSummary } from '@/app/data/models/writing';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent, invalidateWritingLists } from '../utils/memory';
import { writingError } from './use-writing-feed';

export function usePostActions(client: Pick<typeof api, 'likePost' | 'unlikePost'> = api) {
    const pending = ref<Record<number, boolean>>({}), errors = ref<Record<number, string>>({});
    let epoch = 0;
    function reset() { epoch++; pending.value = {}; errors.value = {}; }
    async function toggleLike(post: PublicPostSummary): Promise<boolean> {
        if (pending.value[post.id]) return false;
        const request = epoch, generation = writingStateGeneration();
        pending.value[post.id] = true; delete errors.value[post.id];
        try {
            const result = await (post.viewer.has_liked ? client.unlikePost(post.id) : client.likePost(post.id));
            if (request !== epoch || !isWritingStateCurrent(generation)) return false;
            post.viewer.has_liked = result.has_liked; post.like_count = result.like_count; invalidateWritingLists(); return true;
        } catch (e) { if (request === epoch && isWritingStateCurrent(generation)) errors.value[post.id] = writingError(e); return false; }
        finally { if (request === epoch && isWritingStateCurrent(generation)) pending.value[post.id] = false; }
    }
    const unregister = registerWritingStateReset(reset);
    function dispose() { reset(); unregister(); }
    if (getCurrentScope()) onScopeDispose(dispose);
    return { pending, errors, toggleLike, reset, dispose };
}
