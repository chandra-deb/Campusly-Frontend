<script setup lang="ts">
import { computed, ref, nextTick, onScopeDispose } from 'vue';
import { onShow, onHide, onPullDownRefresh, onReachBottom, onPageScroll } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { hasPresidentShortcut } from '@/app/core/services/president-shortcut.service';
import { useAuthStore } from '@/app/store/auth.store';
import { useActivityDiscovery } from '../composables/use-activity-discovery';
import { useWritingFeed } from '@/modules/writing/composables/use-writing-feed';
import { useWritingAccess } from '@/modules/writing/composables/use-writing-access';
import { usePostInteractions } from '@/modules/writing/composables/use-post-interactions';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '@/modules/writing/utils/memory';
import ActivityStrip from '../components/activity-strip.vue';
import PostCard from '@/modules/writing/components/post-card.vue';
import CursorListFooter from '@/modules/writing/components/cursor-list-footer.vue';
import WritingEmptyState from '@/modules/writing/components/writing-empty-state.vue';

const discovery = useActivityDiscovery(), feed = useWritingFeed(), access = useWritingAccess();
const social = usePostInteractions(feed.items), auth = useAuthStore();
const initials = computed(() => (auth.user.value?.name || 'S').trim().charAt(0).toUpperCase());
const showPresidentTab = ref(hasPresidentShortcut());
let active = false, scroll = 0, epoch = 0;
const go = (route: string) => uni.navigateTo({ url: toPageUrl(route) });
async function loadWriting() {
  await access.load();
  if (access.enabled.value) await feed.load(true);
  else if (!access.error.value) feed.reset();
}
async function refresh() {
  try { await Promise.allSettled([discovery.load(), loadWriting()]); }
  finally { uni.stopPullDownRefresh(); }
}
onShow(async () => {
  active = true; const request = ++epoch, generation = writingStateGeneration(), position = scroll;
  showPresidentTab.value = hasPresidentShortcut(); discovery.setVisible(true);
  await Promise.allSettled([discovery.load(), loadWriting()]); await nextTick();
  if (active && request === epoch && isWritingStateCurrent(generation)) uni.pageScrollTo({ scrollTop: position, duration: 0 });
});
onHide(() => { active = false; epoch++; discovery.setVisible(false); });
onPageScroll(event => { if (active) scroll = event.scrollTop; });
onReachBottom(() => { if (access.enabled.value) void feed.load(); });
onPullDownRefresh(refresh);
const unregister = registerWritingStateReset(() => { epoch++; scroll = 0; });
onScopeDispose(unregister);
function handleTabChange(tabIndex: number | string) {
  const route = Number(tabIndex) === 1 ? APP_ROUTES.STUDENT_PROGRESS_LIST : Number(tabIndex) === 2 ? APP_ROUTES.STUDENT_HOME : Number(tabIndex) === 3 ? APP_ROUTES.PRESIDENT_ACTIVITY_LIST : null;
  if (route) uni.redirectTo({ url: toPageUrl(route) });
}
</script>

<template>
  <view class="home-page">
    <view class="brand-bar" aria-label="Campusly"><image class="brand-logo" src="/static/cams-funny-icon.svg" mode="aspectFit" /><text class="brand-name">Campusly</text><button v-if="access.canCompose.value" class="my-writing" @click="go(APP_ROUTES.MY_WRITING)">My Writing</button></view>
    <button v-if="access.canCompose.value" class="composer-entry" aria-label="Create a post" @click="go(APP_ROUTES.WRITING_EDITOR)"><text class="avatar" aria-hidden="true">{{ initials }}</text><text class="composer-prompt">What's on your mind?</text><up-icon name="edit-pen" color="#E63946" size="20" aria-hidden="true" /></button>
    <ActivityStrip :activities="discovery.preview.value" :loading="discovery.loading.value" :error="discovery.error.value" :now="discovery.now.value" @retry="discovery.load" @browse="go(APP_ROUTES.STUDENT_ACTIVITY_BROWSE)" @open="social.activity" />
    <view class="feed-heading"><text>Latest campus posts</text><button v-if="feed.items.value.length" :disabled="feed.loading.value" aria-label="Refresh campus posts" @click="loadWriting"><up-icon name="reload" size="18" color="#888888" /></button></view>
    <view v-if="access.loading.value && !access.config.value || feed.loading.value && !feed.items.value.length" role="status" aria-label="Loading campus posts"><view v-for="n in 3" :key="n" class="post-skeleton"><view class="skeleton-author" /><view class="skeleton-line" /><view class="skeleton-line short" /></view></view>
    <view v-if="access.error.value" class="inline-state" role="alert"><text>{{ access.error.value }}</text><button @click="loadWriting">Retry writing settings</button></view>
    <text v-else-if="access.config.value && !access.enabled.value" class="inline-state">Writing is currently unavailable. You can still explore activities.</text>
    <WritingEmptyState v-else-if="access.enabled.value && !feed.loading.value && !feed.error.value && !feed.items.value.length" title="No posts yet" description="Share something from campus life." :action-label="access.canCompose.value ? 'Create post' : ''" @action="go(APP_ROUTES.WRITING_EDITOR)" />
    <PostCard v-for="post in feed.items.value" :key="post.id" :post="post" :can-like="social.canLike.value && access.enabled.value" :pending="social.pending.value[post.id]" :action-error="social.errors.value[post.id]" @open="social.open" @profile="social.profile" @activity="social.activity" @like="social.like" @comment="social.comment" @menu="social.menu" />
    <view v-if="feed.refreshError.value" role="alert" class="inline-state"><text>{{ feed.refreshError.value }}</text><button @click="loadWriting">Retry refresh</button></view>
    <CursorListFooter v-if="access.enabled.value" :loading="feed.loading.value" :error="feed.error.value" :has-more="feed.hasMore.value" :empty="!feed.items.value.length" @load-more="feed.load()" @retry="feed.load()" />
    <up-tabbar :value="0" :fixed="true" :placeholder="true" :safeAreaInsetBottom="true" activeColor="#E63946" @change="handleTabChange"><up-tabbar-item text="Activity" icon="list-dot" :name="0" /><up-tabbar-item text="Progress" icon="clock" :name="1" /><up-tabbar-item v-if="showPresidentTab" text="Manage" icon="setting" :name="3" /><up-tabbar-item text="Profile" icon="account" :name="2" /></up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.home-page{box-sizing:border-box;min-height:100vh;max-width:760px;margin:auto;padding:10px 12px calc(80px + env(safe-area-inset-bottom));background:#F5F5F5;color:$text-primary;font-family:$font-family}.brand-bar{display:flex;align-items:center;gap:8px;min-height:44px;margin-bottom:10px}.brand-logo{width:28px;height:28px;border-radius:8px}.brand-name{font-size:18px;font-weight:800}.my-writing{margin:0 0 0 auto;background:transparent;font-size:12px;color:#666;min-height:44px;line-height:44px;padding:0 8px}.my-writing::after{border:0}.composer-entry{display:flex;align-items:center;gap:10px;width:100%;margin:0;background:white;padding:12px;border-radius:14px;text-align:left;line-height:1.5;min-height:60px}.composer-entry::after{border:0}.avatar{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#f5eded;color:#8b4646;font-size:14px;flex-shrink:0}.composer-prompt{flex:1;color:#999;font-size:14px}.feed-heading{display:flex;align-items:center;justify-content:space-between;min-height:44px;font-size:14px;font-weight:600}.feed-heading button{background:transparent;margin:0;min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center}.feed-heading button::after{border:0}.post-skeleton{padding:14px;background:white;border-radius:14px;margin-bottom:10px}.skeleton-author{width:120px;height:34px;background:#f2f2f2;border-radius:18px;margin-bottom:14px}.skeleton-line{height:12px;background:#f2f2f2;border-radius:6px;margin:10px 0}.short{width:70%}.inline-state{display:block;background:white;border-radius:12px;padding:12px;font-size:13px;line-height:1.6;margin-bottom:10px}.inline-state button{min-height:44px;font-size:13px;background:#fff4ee;color:#a84736}button:focus-visible{outline:2px solid #E63946;outline-offset:2px}
</style>
