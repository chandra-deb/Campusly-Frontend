import { computed, getCurrentScope, onScopeDispose, reactive, ref } from 'vue';
import * as api from '@/app/data/api/writing';
import type { CollectionResponse, OwnerPostDetail, PublicPostSummary } from '@/app/data/models/writing';
import { validateWritingText } from '@/modules/writing/utils/text';
import { mergeCursorPage } from '@/modules/writing/utils/pagination';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '@/modules/writing/utils/memory';
import { writingErrorMessage } from './use-post-editor';

export function useCollectionEditor(client = api) {
    const collection = ref<CollectionResponse | null>(null), members = ref<PublicPostSummary[]>([]), candidates = ref<OwnerPostDetail[]>([]);
    const form = reactive({ name: '', description: '' });
    const busy = ref(false), ready = ref(false), error = ref(''), notice = ref('');
    const membersMore = ref(false), candidatesMore = ref(false);
    let epoch = 0, baseline = JSON.stringify(form), membersCursor: string | undefined, candidatesCursor: string | undefined;
    const dirty = computed(() => JSON.stringify(form) !== baseline);
    function reset() {
        epoch++; collection.value = null; members.value = []; candidates.value = [];
        Object.assign(form, { name: '', description: '' }); baseline = JSON.stringify(form);
        membersCursor = candidatesCursor = undefined; membersMore.value = candidatesMore.value = ready.value = busy.value = false; error.value = notice.value = '';
    }
    const unregister = registerWritingStateReset(reset);
    function dispose() { reset(); unregister(); }
    if (getCurrentScope()) onScopeDispose(dispose);
    const token = () => ({ epoch, generation: writingStateGeneration() });
    const current = (t: ReturnType<typeof token>) => t.epoch === epoch && isWritingStateCurrent(t.generation);
    function fail(err: unknown) { const status = (err as { statusCode?: number })?.statusCode; if ([401, 403, 404, 503].includes(status ?? 0)) reset(); error.value = status === 404 ? 'This collection or post is unavailable. Reload to continue.' : writingErrorMessage(err); }
    async function fetchMembers(t: ReturnType<typeof token>, refresh: boolean) {
        if (!collection.value) return;
        if (refresh) { membersCursor = undefined; members.value = []; membersMore.value = false; }
        const page = await client.getCollectionPosts(collection.value.id, { cursor: membersCursor });
        if (current(t)) { members.value = mergeCursorPage(members.value, page); membersCursor = page.next_cursor ?? undefined; membersMore.value = page.has_more; }
    }
    async function fetchCandidates(t: ReturnType<typeof token>) {
        const page = await client.getMyPosts({ status: 'PUBLISHED', cursor: candidatesCursor });
        if (current(t)) {
            candidates.value = mergeCursorPage(candidates.value, { ...page, items: page.items.filter(p => p.status === 'PUBLISHED' && !p.is_anonymous && !p.hidden_at) });
            candidatesCursor = page.next_cursor ?? undefined; candidatesMore.value = page.has_more;
        }
    }
    async function load(id?: number) {
        reset(); busy.value = true; const t = token();
        try {
            const cfg = await client.getWritingConfig(); if (!current(t)) return;
            if (!cfg.enabled) { error.value = 'Writing is currently unavailable.'; return; }
            if (id) {
                // Ownership is established through the private collection list, never a public author fallback.
                let cursor: string | undefined;
                do {
                    const page = await client.getMyCollections({ cursor }); if (!current(t)) return;
                    const own = page.items.find(c => c.id === id);
                    if (own) { collection.value = own; Object.assign(form, { name: own.name, description: own.description }); baseline = JSON.stringify(form); break; }
                    cursor = page.has_more ? page.next_cursor ?? undefined : undefined;
                } while (cursor);
                if (!collection.value) { error.value = 'This collection is unavailable.'; return; }
                await fetchMembers(t, true); if (!current(t)) return;
            }
            await fetchCandidates(t); if (current(t)) ready.value = true;
        } catch (err) { if (current(t)) fail(err); }
        finally { if (current(t)) busy.value = false; }
    }
    async function save() {
        if (!ready.value || busy.value) return;
        busy.value = true; error.value = notice.value = ''; const t = token();
        try {
            const data = { name: validateWritingText(form.name, 'name', 1, 80).stored_text, description: validateWritingText(form.description, 'description', 0, 500).stored_text };
            const result = collection.value ? await client.updateCollection(collection.value.id, data) : await client.createCollection(data);
            if (current(t)) { collection.value = result; Object.assign(form, { name: result.name, description: result.description }); baseline = JSON.stringify(form); notice.value = 'Collection saved.'; }
        } catch (err) { if (current(t)) fail(err); }
        finally { if (current(t)) busy.value = false; }
    }
    async function more(kind: 'members' | 'candidates', refresh = false) {
        if (!ready.value || busy.value || (!refresh && !(kind === 'members' ? membersMore.value : candidatesMore.value))) return;
        busy.value = true; error.value = ''; const t = token();
        try { if (kind === 'members') await fetchMembers(t, refresh); else { if (refresh) { candidatesCursor = undefined; candidates.value = []; } await fetchCandidates(t); } }
        catch (err) { if (current(t)) fail(err); }
        finally { if (current(t)) busy.value = false; }
    }
    async function membership(postId: number, position: number | null, remove = false) {
        if (!ready.value || !collection.value || busy.value) return;
        if (!remove && position !== null && (!Number.isSafeInteger(position) || position < 0)) { error.value = 'Position must be a non-negative integer, or blank for last.'; return; }
        if (!remove && !candidates.value.some(p => p.id === postId) && !members.value.some(p => p.id === postId)) return;
        busy.value = true; error.value = notice.value = ''; const t = token();
        try {
            if (remove) await client.removeCollectionPost(collection.value.id, postId);
            else await client.putCollectionPost(collection.value.id, postId, { position });
            if (!current(t)) return;
            await fetchMembers(t, true); if (current(t)) notice.value = 'Membership saved. The displayed list starts again in server order.';
        } catch (err) { if (current(t)) fail(err); }
        finally { if (current(t)) busy.value = false; }
    }
    return { collection, form, members, candidates, busy, ready, dirty, error, notice, membersMore, candidatesMore, load, save, more, membership, reset, dispose };
}
