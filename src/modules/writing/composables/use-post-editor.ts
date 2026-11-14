import { computed, getCurrentScope, onScopeDispose, reactive, ref, type Ref } from 'vue';
import * as api from '@/app/data/api/writing';
import type { OwnerPostDetail, WritingConfig, WritingState } from '@/app/data/models/writing';
import { normalizeWritingText, validateWritingText } from '@/modules/writing/utils/text';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '@/modules/writing/utils/memory';

export function writingErrorCode(error: unknown): string {
    return (error as { data?: { details?: { code?: string } } })?.data?.details?.code ?? '';
}
export function writingErrorMessage(error: unknown): string {
    const code = writingErrorCode(error) || (error as { code?: string })?.code;
    const messages: Record<string, string> = {
        STALE_WRITE: 'This post changed elsewhere. Reload the server copy before saving again; reloading discards your unsaved edits.',
        DAILY_POST_LIMIT_REACHED: 'Your UTC-day posting slot is used. Your draft is still available to save.',
        ACTIVITY_NOT_ELIGIBLE: 'An activity is no longer eligible. Remove it or refresh the eligible activities and choose again.',
        ANONYMOUS_ACTIVITY_CONFLICT: 'Remove all activity links before choosing anonymous.',
        POST_NOT_EDITABLE: 'This post cannot be edited. Reload to check its status.',
        PUBLISHED_METADATA_IMMUTABLE: 'Published identity and activity links cannot change. Reload this post.',
        COLLECTION_NAME_EXISTS: 'That collection name is reserved, including by deleted collections. Choose another name.',
        COLLECTION_POST_NOT_ALLOWED: 'Only your visible, named, published posts may be added.',
        WRITING_DISABLED: 'Writing is currently unavailable.',
        TEXT_TOO_SHORT: 'The text is shorter than the required character minimum.',
        TEXT_TOO_LONG: 'The text exceeds the character or raw input limit.',
        INVALID_TEXT: 'Remove unsupported control characters from the text.',
    };
    return messages[code ?? ''] ?? 'Unable to complete this request. Please try again.';
}

/** H5 unload plus uni-app navigation. Prompts never copy private content. */
export function useWritingLeaveGuard(dirty: Ref<boolean>, busy: Ref<boolean>) {
    let active = true, bypass = false, prompting = false;
    const methods = ['navigateTo', 'redirectTo', 'reLaunch', 'switchTab', 'navigateBack'] as const;
    const interceptors = methods.map(method => ({
        invoke(options: Record<string, unknown>) {
            if (!active || bypass || (!dirty.value && !busy.value)) { bypass = false; return; }
            if (busy.value) { uni.showToast({ title: 'Wait for the current request.', icon: 'none' }); return false; }
            if (!prompting) {
                prompting = true; const generation = writingStateGeneration();
                uni.showModal({ title: 'Discard unsaved changes?', content: 'Unsaved text exists only in this page memory.', success: result => {
                    prompting = false;
                    if (result.confirm && active && isWritingStateCurrent(generation)) { bypass = true; (uni[method] as (options: object) => void)(options); }
                }, fail: () => { prompting = false; } });
            }
            return false;
        },
    }));
    methods.forEach((method, index) => uni.addInterceptor(method, interceptors[index]));
    const unload = (event: BeforeUnloadEvent) => { if (active && (dirty.value || busy.value)) { event.preventDefault(); event.returnValue = ''; } };
    if (typeof window !== 'undefined') window.addEventListener('beforeunload', unload);
    const unregister = registerWritingStateReset(() => { active = false; bypass = prompting = false; });
    function dispose() { active = false; unregister(); methods.forEach((method, index) => (uni.removeInterceptor as (method: string, interceptor: object) => void)(method, interceptors[index])); if (typeof window !== 'undefined') window.removeEventListener('beforeunload', unload); }
    if (getCurrentScope()) onScopeDispose(dispose);
    return { activate: () => { active = true; }, deactivate: () => { active = false; }, back: () => {
        if (!active || bypass || (!dirty.value && !busy.value)) return false;
        uni.navigateBack(); return true;
    }, dispose };
}

/** Private component memory only. API injection is for tests, never a production fallback. */
export function usePostEditor(client = api) {
    const post = ref<OwnerPostDetail | null>(null);
    const config = ref<WritingConfig | null>(null);
    const availability = ref<WritingState | null>(null);
    const form = reactive({ title: '', body: '', is_anonymous: false, activity_ids: [] as number[] });
    const busy = ref(false), loading = ref(false), error = ref(''), notice = ref('');
    const stale = ref(false), uncertain = ref(false), creationUncertain = ref(false), preview = ref(false), blocked = ref(false);
    let epoch = 0, baseline = JSON.stringify(form), resourceId: number | undefined;
    const snapshot = () => JSON.stringify(form);
    const dirty = computed(() => snapshot() !== baseline);
    const published = computed(() => post.value?.status === 'PUBLISHED');
    const editable = computed(() => !blocked.value && !!config.value?.enabled && !post.value?.hidden_at && !busy.value && !loading.value && !stale.value && !uncertain.value && !creationUncertain.value);
    const limits = computed(() => availability.value?.limits ?? config.value?.limits);
    const counts = computed(() => {
        try { return { title: normalizeWritingText(form.title, 'title').char_count, body: normalizeWritingText(form.body).char_count }; }
        catch { return { title: 'Invalid', body: 'Invalid' }; }
    });
    function reset() {
        epoch++; resourceId = undefined; post.value = null; config.value = null; availability.value = null;
        Object.assign(form, { title: '', body: '', is_anonymous: false, activity_ids: [] }); baseline = snapshot();
        busy.value = loading.value = stale.value = uncertain.value = creationUncertain.value = preview.value = false;
        blocked.value = true; error.value = notice.value = '';
    }
    const unregister = registerWritingStateReset(reset);
    function dispose() { reset(); unregister(); }
    if (getCurrentScope()) onScopeDispose(dispose);
    function token() { return { epoch, generation: writingStateGeneration() }; }
    function current(t: ReturnType<typeof token>) { return t.epoch === epoch && isWritingStateCurrent(t.generation); }
    function accept(value: OwnerPostDetail) {
        post.value = value; resourceId = value.id;
        Object.assign(form, { title: value.title, body: value.body, is_anonymous: value.is_anonymous, activity_ids: [...value.activity_ids] });
        baseline = snapshot(); stale.value = uncertain.value = preview.value = false;
    }
    function handleError(e: unknown) {
        error.value = writingErrorMessage(e);
        const status = (e as { statusCode?: number })?.statusCode;
        if ([401, 403, 404, 503].includes(status ?? 0)) { reset(); error.value = status === 404 ? 'This post is unavailable.' : writingErrorMessage(e); }
        if (writingErrorCode(e) === 'STALE_WRITE') stale.value = true;
        const details = (e as { data?: { details?: { server_now?: string; next_post_available_at?: string } } })?.data?.details;
        if (availability.value && details?.server_now && details.next_post_available_at) {
            availability.value = { ...availability.value, can_publish: false, server_now: details.server_now, next_post_available_at: details.next_post_available_at };
        }
    }
    async function load(id?: number, activityId?: number) {
        reset(); resourceId = id; loading.value = true; const t = token();
        try {
            const cfg = await client.getWritingConfig(); if (!current(t)) return;
            config.value = cfg;
            if (!cfg.enabled) { blocked.value = true; error.value = 'Writing is currently unavailable.'; return; }
            const [state, owner] = await Promise.all([client.getWritingState(), id ? client.getMyPost(id) : Promise.resolve(null)]);
            if (!current(t)) return;
            availability.value = state;
            if (owner) accept(owner);
            else if (activityId) { form.activity_ids = [activityId]; notice.value = 'Preselected activity must still be eligible when saved and published.'; }
            blocked.value = false;
        } catch (e) { if (current(t)) handleError(e); }
        finally { if (current(t)) loading.value = false; }
    }
    async function refreshAvailability() {
        if (blocked.value || loading.value) return;
        const t = token();
        try { const state = await client.getWritingState(); if (current(t)) availability.value = state; }
        catch (e) { if (current(t)) handleError(e); }
    }
    function validate(forPublication: boolean) {
        const l = limits.value; if (!l) throw new Error('Limits unavailable');
        validateWritingText(form.title, 'title', forPublication ? l.title_min_chars : 0, l.title_max_chars);
        validateWritingText(form.body, 'body', forPublication ? l.body_min_chars : 0, l.body_max_chars);
        if (form.is_anonymous && form.activity_ids.length) throw { code: 'ANONYMOUS_ACTIVITY_CONFLICT' };
        if (new Set(form.activity_ids).size !== form.activity_ids.length || form.activity_ids.length > Math.min(3, l.max_activity_links)) throw new Error('Invalid activity links');
    }
    async function persist(t: ReturnType<typeof token>) {
        const data = { title: form.title, body: form.body };
        let result: OwnerPostDetail;
        if (post.value) result = await client.updatePost(post.value.id, { ...data, expected_version: post.value.version, ...(published.value ? {} : { is_anonymous: form.is_anonymous, activity_ids: [...form.activity_ids] }) });
        else {
            try { result = await client.createPost({ ...data, is_anonymous: form.is_anonymous, activity_ids: [...form.activity_ids] }); }
            catch (e) {
                const status = (e as { statusCode?: number })?.statusCode;
                if (current(t) && (!status || status >= 500)) creationUncertain.value = true;
                throw e;
            }
        }
        if (!current(t)) return null;
        accept(result); return result;
    }
    async function save() {
        if (!editable.value) return false;
        busy.value = true; error.value = notice.value = ''; const t = token();
        try { validate(published.value); const result = await persist(t); if (!result) return false; notice.value = published.value ? 'Changes saved.' : 'Draft saved privately.'; return true; }
        catch (e) { if (current(t)) { handleError(e); if (creationUncertain.value) error.value = 'Draft creation could not be confirmed. To avoid duplicate drafts, creation will not be retried here. Check My Writing for the saved draft. Your text remains in this page memory.'; } return false; }
        finally { if (current(t)) busy.value = false; }
    }
    function showPreview() {
        if (!editable.value || published.value) return;
        try { validate(true); error.value = ''; preview.value = true; } catch (e) { handleError(e); }
    }
    async function recoverPublication() {
        if (!resourceId || busy.value) return;
        busy.value = true; const t = token(); const id = resourceId;
        try {
            const result = await client.getMyPost(id); if (!current(t)) return;
            if (result.status === 'PUBLISHED') { accept(result); notice.value = 'Publication confirmed.'; }
            else { post.value = result; uncertain.value = false; stale.value = true; error.value = 'Publication was not confirmed. Reload the server draft before retrying; unsaved edits remain here until reload.'; }
        } catch (e) { if (current(t)) { handleError(e); if (current(t)) uncertain.value = true; } }
        finally { if (current(t)) busy.value = false; }
    }
    async function publish() {
        if (!editable.value || published.value || !preview.value) return;
        busy.value = true; error.value = notice.value = ''; const t = token(); let publishing = false;
        try {
            validate(true);
            const saved = dirty.value || !post.value ? await persist(t) : post.value;
            if (!saved || !current(t)) return;
            publishing = true;
            const result = await client.publishPost(saved.id, { expected_version: saved.version });
            if (current(t)) { accept(result); notice.value = 'Published. Identity and activity links are now fixed.'; }
        } catch (e) {
            if (!current(t)) return;
            handleError(e);
            if (creationUncertain.value) error.value = 'Draft creation could not be confirmed. Check My Writing before creating another draft. Your text remains in this page memory.';
            if (current(t) && publishing && (!(e as { statusCode?: number })?.statusCode || (e as { statusCode: number }).statusCode >= 500)) uncertain.value = true;
        } finally { if (current(t)) busy.value = false; }
        if (current(t) && uncertain.value) await recoverPublication();
    }
    async function reload() { if (!busy.value) await load(resourceId); }
    return { post, form, config, availability, limits, counts, dirty, published, editable, busy, loading, error, notice, stale, uncertain, creationUncertain, preview, blocked, load, save, showPreview, publish, reload, recoverPublication, refreshAvailability, reset, dispose };
}
