import { computed, getCurrentInstance, onMounted, type Ref } from 'vue';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type { PublicPostSummary } from '@/app/data/models/writing';
import { usePostActions } from './use-post-actions';

/** Shared list intents; cards do not fetch or own mutation state. */
export function usePostInteractions(items: Ref<PublicPostSummary[]>) {
    const actions = usePostActions(), auth = useAuthStore();
    if (getCurrentInstance()) onMounted(() => { if (!auth.user.value) void auth.hydrateSessionFromServer(); });
    const canLike = computed(() => auth.user.value?.user_type === 'STUDENT');
    const go = (route: string, query: string) => uni.navigateTo({ url: toPageUrl(route) + query });
    const open = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL, `?id=${id}`);
    const comment = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL, `?id=${id}&comments=1`);
    const menu = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL, `?id=${id}&menu=1`);
    const profile = (id: number) => go(APP_ROUTES.WRITING_PROFILE, `?student_id=${id}`);
    const activity = (id: number) => go(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, `?id=${id}`);
    function like(id: number) { const post = items.value.find(item => item.id === id); if (post && canLike.value) void actions.toggleLike(post); }
    return { ...actions, canLike, open, comment, menu, profile, activity, like };
}
