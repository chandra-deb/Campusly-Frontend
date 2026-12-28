<script setup lang="ts">
import { computed, ref, nextTick, onScopeDispose } from 'vue';
import { onShow, onHide, onPullDownRefresh, onReachBottom, onPageScroll } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { usePresidentShortcutTab } from '../composables/use-president-shortcut-tab';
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
import { vSocialControls } from '@/modules/writing/utils/controls';
import PostComposerModal from '@/modules/writing/components/post-composer-modal.vue';
import { useCurrentAssignment } from '@/modules/volunteer/composables/use-current-assignment';
import { getStorageValue, setStorageValue } from '@/app/core/services/storage.service';
import { scanQrCode } from '@/app/core/services/native-scanner.service';
import { parseAttendanceScanQuery } from '@/app/core/utils/attendance-links';
import type { Team } from '@/app/data/models/team.models';
import { TEAM_STATUS_LABELS } from '@/app/data/models/team.models';
import { getStudentActivityRegistrations } from '@/app/data/repositories/student-activities.repository';

const discovery = useActivityDiscovery(), feed = useWritingFeed(), access = useWritingAccess();
const social = usePostInteractions(feed.items), auth = useAuthStore();
const initials = computed(() => (auth.user.value?.name || 'S').trim().charAt(0).toUpperCase());
const { isVisible: showPresidentTab, refresh: refreshPresidentShortcut } = usePresidentShortcutTab();
let active = false, scroll = 0, epoch = 0;

interface VolunteerPromptData {
  activityTitle: string;
  orgName: string;
  sessionNumber: number;
  activityId: number;
  sessionId: number;
  attendanceReady: boolean;
  specialCheckOpen: boolean;
  signature: string;
}
const volunteerAssignment = useCurrentAssignment();
const volunteerPrompt = ref<VolunteerPromptData | null>(null);
const volunteerPromptOpen = computed({
  get: () => volunteerPrompt.value !== null,
  set: (open: boolean) => { if (!open) dismissVolunteerPrompt(); },
});
const dismissalKey = () => `cams.volunteer.prompt.dismissed.${auth.user.value?.id ?? 'anon'}`;

function dismissVolunteerPrompt() {
  const signature = volunteerPrompt.value?.signature;
  if (signature) setStorageValue(dismissalKey(), signature);
  volunteerPrompt.value = null;
}

/** Silent background check — runs after the page's own requests have settled. */
async function checkVolunteerPrompt() {
  const request = epoch;
  const generation = writingStateGeneration();
  await volunteerAssignment.load();
  if (!active || request !== epoch || !isWritingStateCurrent(generation)) return;
  const a = volunteerAssignment.data.value.assignment;
  if (!a) return;
  const attendanceReady = a.attendance.status === 'ready' && a.attendance.window !== null;
  const specialCheckOpen = a.specialCheckWindowOpen === true;
  if (!attendanceReady && !specialCheckOpen) return;
  const signature = `${a.activityId}:${a.sessionId}:${a.attendance.window?.id ?? 0}:${specialCheckOpen ? 1 : 0}`;
  if (getStorageValue<string>(dismissalKey()) === signature) return;
  volunteerPrompt.value = {
    activityTitle: a.activityTitle,
    orgName: a.orgName,
    sessionNumber: a.sessionNumber,
    activityId: a.activityId,
    sessionId: a.sessionId,
    attendanceReady,
    specialCheckOpen,
    signature,
  };
}

function openVolunteerAttendance() {
  const sessionId = volunteerPrompt.value?.sessionId;
  if (!sessionId) return;
  dismissVolunteerPrompt();
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}` });
}

function openVolunteerSpecialCheck() {
  const p = volunteerPrompt.value;
  if (!p) return;
  dismissVolunteerPrompt();
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_START)}?activityId=${p.activityId}&sessionId=${p.sessionId}`,
  });
}

const myTeams = ref<Team[]>([]);
const isLoadingTeams = ref(false);
const teamsError = ref('');
const teamStatusLabels = TEAM_STATUS_LABELS;

async function loadMyTeams() {
  if (isLoadingTeams.value) return;
  isLoadingTeams.value = true;
  teamsError.value = '';
  try {
    const registrations = await getStudentActivityRegistrations();
    myTeams.value = registrations.team_registrations;
  } catch {
    myTeams.value = [];
    teamsError.value = 'Could not load your teams. Please try again.';
  } finally {
    isLoadingTeams.value = false;
  }
}

function openTeamActivity(team: Team) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${team.activity_id}`,
  });
}

const go = (route: string) => uni.navigateTo({ url: toPageUrl(route) });
let nativeScanInFlight = false;
async function openAttendanceScanner() {
  // On Android app-plus, open the native camera directly from this already-visible
  // page instead of pushing an intermediate scan route whose showWebview() animation
  // can slide in over __uniappscan.
  if (typeof plus !== 'undefined') {
    if (nativeScanInFlight) return;
    nativeScanInFlight = true;
    try {
      const outcome = await scanQrCode();
      if (outcome.status === 'success') {
        const query = parseAttendanceScanQuery(outcome.text);
        if (!query) {
          uni.showToast({
            title: "That code is not a valid attendance QR. Point at the QR on your volunteer's phone.",
            icon: 'none',
            duration: 3000,
          });
          return;
        }
        uni.navigateTo({
          url: `${toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION)}?${query}`,
        });
      } else if (outcome.status === 'error') {
        uni.showToast({ title: outcome.message, icon: 'none', duration: 3000 });
      }
    } finally {
      nativeScanInFlight = false;
    }
    return;
  }
  go(APP_ROUTES.STUDENT_ATTENDANCE_SCAN);
}
const composerOpen = ref(false);
function openComposer() { composerOpen.value = true; }
async function onPublished() {
  composerOpen.value = false;
  await loadWriting();
}
async function loadWriting() {
  await access.load();
  if (access.enabled.value) await feed.load(true);
  else if (!access.error.value) feed.reset();
}
async function refresh() {
  try { await Promise.allSettled([discovery.load(), loadWriting(), loadMyTeams()]); }
  finally { uni.stopPullDownRefresh(); }
}
onShow(async () => {
  active = true; const request = ++epoch, generation = writingStateGeneration(), position = scroll;
  refreshPresidentShortcut(); discovery.setVisible(true);
  void loadMyTeams();
  await Promise.allSettled([discovery.load(), loadWriting()]); await nextTick();
  if (active && request === epoch && isWritingStateCurrent(generation)) uni.pageScrollTo({ scrollTop: position, duration: 0 });
  void checkVolunteerPrompt();
});
onHide(() => { active = false; epoch++; discovery.setVisible(false); composerOpen.value = false; });
onPageScroll(event => { if (active) scroll = event.scrollTop; });
onReachBottom(() => { if (access.enabled.value) void feed.load(); });
onPullDownRefresh(refresh);
const unregister = registerWritingStateReset(() => { epoch++; scroll = 0; });
onScopeDispose(unregister);
function handleTabChange(tabIndex: number | string) {
  const n = Number(tabIndex);
  const route = n === 4 ? APP_ROUTES.STUDENT_PROGRESS_LIST
    : n === 2 ? APP_ROUTES.STUDENT_ME
    : n === 3 ? APP_ROUTES.PRESIDENT_ACTIVITY_LIST
    : n === 1 ? APP_ROUTES.STUDENT_ACTIVITY_BROWSE
    : null;
  if (route) uni.redirectTo({ url: toPageUrl(route) });
}
</script>

<template>
  <view v-social-controls class="home-page">
    <view class="top-block">
      <view class="brand-bar" aria-label="Campusly">
        <image class="brand-logo" src="/static/cams-funny-icon.svg" mode="aspectFit" />
        <view class="brand-copy"><text class="brand-name">Campusly</text><text class="tagline">Your campus life, one tap away</text></view>
        <button class="scan-button" aria-label="Scan a campus code" @click="openAttendanceScanner"><up-icon name="scan" color="#E63946" size="24" aria-hidden="true" /></button>
      </view>
      <button v-if="access.canCompose.value" class="composer-entry" aria-label="Create a post" @click="openComposer"><text class="composer-avatar" aria-hidden="true">{{ initials }}</text><text class="composer-prompt">Any thoughts?</text><up-icon name="plus" color="#E63946" size="20" aria-hidden="true" /></button>
    </view>
    <SessionRetryBanner />
    <ActivityStrip v-if="discovery.preview.value.length" :activities="discovery.preview.value" :loading="discovery.loading.value" :error="discovery.error.value" :now="discovery.now.value" @retry="discovery.load" @browse="go(APP_ROUTES.STUDENT_ACTIVITY_BROWSE)" @open="social.activity" />
    <view v-if="isLoadingTeams || teamsError || myTeams.length" class="my-teams-card">
      <view class="my-teams-head">
        <view class="my-teams-title-wrap">
          <text class="my-teams-title">My teams</text>
          <text class="my-teams-subtitle">Your team activity registrations</text>
        </view>
        <text v-if="myTeams.length" class="my-teams-count">{{ myTeams.length }}</text>
      </view>
      <view v-if="isLoadingTeams && !myTeams.length" class="my-teams-state" role="status">Loading your teams…</view>
      <view v-else-if="teamsError" class="my-teams-error" role="alert">
        <text>{{ teamsError }}</text>
        <button class="my-teams-retry" @click="loadMyTeams">Try again</button>
      </view>
      <view v-else class="my-teams-list">
        <button
          v-for="team in myTeams"
          :key="team.team_id"
          class="my-team-row"
          :aria-label="`Open ${team.name} for ${team.activity_title}`"
          @click="openTeamActivity(team)"
        >
          <view class="my-team-avatar">{{ team.name.slice(0, 1).toUpperCase() }}</view>
          <view class="my-team-copy">
            <text class="my-team-name">{{ team.name }}</text>
            <text class="my-team-activity">{{ team.activity_title }}</text>
            <view class="my-team-meta">
              <text class="my-team-status" :class="`my-team-status-${team.status.toLowerCase()}`">{{ teamStatusLabels[team.status] }}</text>
              <text>{{ team.member_count }} {{ team.member_count === 1 ? 'member' : 'members' }}{{ team.status === 'WAITLISTED' && team.queue_position != null ? ` · Queue #${team.queue_position}` : '' }}</text>
            </view>
          </view>
          <up-icon name="arrow-right" color="#999999" size="16" />
        </button>
      </view>
    </view>
    <view class="feed-heading">
      <view class="feed-title-wrap"><text class="feed-title">Campus voices</text><view class="feed-underline" /></view>
      <view class="feed-tools"><button v-if="feed.items.value.length" class="refresh" :disabled="feed.loading.value" aria-label="Refresh campus posts" @click="loadWriting"><up-icon name="reload" size="16" color="#888888" /></button><button v-if="access.canCompose.value" class="my-writing" @click="go(APP_ROUTES.MY_WRITING)">My writing <text aria-hidden="true">›</text></button></view>
    </view>
    <view class="feed-list">
      <view v-if="access.loading.value && !access.config.value || feed.loading.value && !feed.items.value.length" role="status" aria-label="Loading campus posts"><view v-for="n in 3" :key="n" class="post-skeleton"><view class="skeleton-author" /><view class="skeleton-line" /><view class="skeleton-line short" /></view></view>
      <view v-if="access.error.value" class="inline-state" role="alert"><text>{{ access.error.value }}</text><button @click="loadWriting">Retry writing settings</button></view>
      <text v-else-if="access.config.value && !access.enabled.value" class="inline-state">Writing is currently unavailable. You can still explore activities.</text>
      <WritingEmptyState v-else-if="access.enabled.value && !feed.loading.value && !feed.error.value && !feed.items.value.length" title="No posts yet" description="Share something from campus life." :action-label="access.canCompose.value ? 'Create post' : ''" @action="openComposer" />
      <PostCard v-for="post in feed.items.value" :key="post.id" :post="post" :can-like="social.canLike.value && access.enabled.value" :pending="social.pending.value[post.id]" :action-error="social.errors.value[post.id]" @open="social.open" @profile="social.profile" @activity="social.activity" @like="social.like" @comment="social.comment" @menu="social.menu" />
      <view v-if="feed.refreshError.value" role="alert" class="inline-state"><text>{{ feed.refreshError.value }}</text><button @click="loadWriting">Retry refresh</button></view>
      <CursorListFooter v-if="access.enabled.value" :loading="feed.loading.value" :error="feed.error.value" :has-more="feed.hasMore.value" :empty="!feed.items.value.length" @load-more="feed.load()" @retry="feed.load()" />
    </view>
    <up-popup v-model:show="volunteerPromptOpen" mode="center" round="20" :closeable="true" :close-icon-pos="'top-right'">
      <view v-if="volunteerPrompt" class="volunteer-prompt">
        <view class="volunteer-prompt-icon"><up-icon name="scan" color="#E63946" size="30" /></view>
        <text class="volunteer-prompt-kicker">VOLUNTEER DUTY</text>
        <text class="volunteer-prompt-title">{{ volunteerPrompt.activityTitle }}</text>
        <text class="volunteer-prompt-subtitle">{{ [volunteerPrompt.orgName, volunteerPrompt.sessionNumber ? 'Session ' + volunteerPrompt.sessionNumber : ''].filter(Boolean).join(' · ') }}</text>
        <text class="volunteer-prompt-message">You're assigned as a volunteer. Start your shift to continue.</text>
        <view class="volunteer-prompt-actions">
          <button v-if="volunteerPrompt.attendanceReady" class="volunteer-prompt-primary" @click="openVolunteerAttendance">Show attendance QR</button>
          <button v-if="volunteerPrompt.specialCheckOpen" class="volunteer-prompt-secondary" @click="openVolunteerSpecialCheck">Start special check</button>
          <button class="volunteer-prompt-dismiss" @click="dismissVolunteerPrompt">Not now</button>
        </view>
      </view>
    </up-popup>
    <up-tabbar :value="0" :fixed="true" :placeholder="true" :safeAreaInsetBottom="true" activeColor="#E63946" @change="handleTabChange"><up-tabbar-item text="Home" icon="list-dot" :name="0" /><up-tabbar-item text="Activities" icon="grid" :name="1" /><up-tabbar-item text="Progress" icon="clock" :name="4" /><up-tabbar-item v-if="showPresidentTab" text="Manage" icon="setting" :name="3" /><up-tabbar-item text="Me" icon="account" :name="2" /></up-tabbar>
  </view>
  <PostComposerModal :open="composerOpen" @close="composerOpen = false" @published="onPublished" />
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.home-page{box-sizing:border-box;width:100%;min-height:100vh;margin:auto;padding:0 0 calc(80px + env(safe-area-inset-bottom));background:#F5F5F5;color:$text-primary;font-family:$font-family}
.top-block{padding-top:var(--app-safe-top, env(safe-area-inset-top, 0px));background:#fff}
.brand-bar{display:flex;align-items:center;gap:12rpx;padding:24rpx 32rpx 16rpx;background:#fff}
.brand-logo{width:80rpx;height:80rpx;border-radius:14rpx;flex-shrink:0}
.brand-copy{display:flex;flex-direction:column;justify-content:center;min-width:0}
.brand-name{font-size:$h2-size;font-weight:800;line-height:1.2}
.tagline{font-size:$body-md-size;color:$text-secondary;line-height:1.3}
.scan-button{display:flex;align-items:center;justify-content:center;width:48px;min-width:48px;height:48px;margin:0 0 0 auto;padding:0;border-radius:50%;background:#fff1ee}
.scan-button::after,.composer-entry::after,.refresh::after,.my-writing::after{border:0}
.composer-entry{display:flex;align-items:center;gap:16rpx;width:100%;margin:0;padding:20rpx 32rpx 24rpx;background:#fff;text-align:left;line-height:1.5;min-height:64px}
.composer-avatar{display:flex;align-items:center;justify-content:center;width:72rpx;height:72rpx;border-radius:50%;background:#ffe8e1;color:#b3402b;font-size:$body-md-size;font-weight:700;flex-shrink:0}
.composer-prompt{flex:1;min-width:0;padding:20rpx 24rpx;border:1px solid #eee;border-radius:20px;background:#f5f5f5;color:#777;font-size:$body-lg-size;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.my-teams-card{margin:24rpx 32rpx 0;padding:24rpx;border-radius:14px;background:$surface;border:1px solid $divider;box-sizing:border-box;min-width:0;max-width:100%}
.my-teams-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16rpx;min-width:0}
.my-teams-title-wrap{display:flex;flex-direction:column;gap:4rpx;min-width:0;flex:1}
.my-teams-title{font-size:$body-lg-size;font-weight:700;color:$text-primary;overflow-wrap:anywhere}
.my-teams-subtitle{font-size:$label-bold-size;line-height:1.5;color:$text-secondary;overflow-wrap:anywhere}
.my-teams-count{flex-shrink:0;padding:4rpx 14rpx;border-radius:$radius-full;background:rgba($primary,.1);color:$primary;font-size:$label-sm-size;font-weight:700}
.my-teams-state,.my-teams-error{padding:16rpx 0 4rpx;font-size:$body-md-size;color:$text-secondary;line-height:1.5}
.my-teams-error{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16rpx}
.my-teams-retry{min-height:44px;margin:0;padding:0 20rpx;border:1px solid rgba($primary,.25);border-radius:$radius;background:$surface;color:$primary;font-size:$label-bold-size;font-weight:700;line-height:44px}
.my-teams-retry::after,.my-team-row::after{border:0}
.my-teams-list{display:flex;flex-direction:column;margin-top:8rpx}
.my-team-row{display:flex;flex-wrap:wrap;align-items:center;gap:16rpx;width:100%;margin:0;padding:20rpx 0;border-radius:0;background:transparent;text-align:left;line-height:1.5;min-width:0;border-top:1px solid $divider}
.my-team-avatar{flex-shrink:0;width:64rpx;height:64rpx;border-radius:$radius-full;display:flex;align-items:center;justify-content:center;background:rgba($primary,.1);color:$primary;font-size:$body-md-size;font-weight:700}
.my-team-copy{flex:1 1 200rpx;min-width:0;display:flex;flex-direction:column;gap:6rpx;overflow-wrap:anywhere}
.my-team-name{font-size:$body-md-size;font-weight:700;color:$text-primary;overflow-wrap:anywhere}
.my-team-activity{font-size:$label-bold-size;line-height:1.5;color:$text-secondary;overflow-wrap:anywhere}
.my-team-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8rpx;font-size:$label-sm-size;color:$text-secondary;line-height:1.5}
.my-team-status{padding:2rpx 12rpx;border-radius:$radius-full;background:$surface-container-low;font-size:$label-sm-size;font-weight:700}
.my-team-status-confirmed{background:rgba($success,.1);color:#16794a}
.my-team-status-grace,.my-team-status-waitlisted{background:rgba($warning,.1);color:#92400e}
.feed-heading{display:flex;align-items:center;justify-content:space-between;padding:28rpx 32rpx 16rpx;min-height:44px}
.feed-title-wrap{display:flex;flex-direction:column}
.feed-title{font-size:$h2-size;font-weight:800;line-height:1.3}
.feed-underline{width:28px;height:3px;margin-top:4px;border-radius:4px;background:linear-gradient(90deg,#E63946,#FF8C42)}
.feed-tools{display:flex;align-items:center;margin-left:auto}
.refresh,.my-writing{display:flex;align-items:center;justify-content:center;margin:0;padding:0 8px;min-height:44px;background:transparent;color:#666;font-size:$label-bold-size;line-height:1.4}
.refresh{min-width:44px}
.my-writing{font-weight:600;white-space:nowrap}
.feed-list{padding:0 32rpx}
.post-skeleton{margin-bottom:20rpx;padding:32rpx;border-radius:14px;background:#fff}
.skeleton-author{width:132px;height:32px;margin-bottom:14px;border-radius:18px;background:#f2f2f2}
.skeleton-line{height:12px;margin:10px 0;border-radius:6px;background:#f2f2f2}
.skeleton-line.short{width:70%}
.inline-state{display:block;margin:0 0 20rpx;padding:32rpx;border-radius:14px;background:#fff;color:#666;font-size:$body-md-size;line-height:1.6}
.inline-state button{min-height:44px;margin-top:8px;background:#fff4ee;color:#a84736;font-size:$body-md-size}
.feed-list :deep(.post-card){margin:0 0 20rpx;padding:32rpx;border-radius:14px;background:#fff;color:#262626}
.feed-list :deep(.post-card__meta){display:flex;align-items:center;justify-content:space-between;gap:10px;color:#262626;font-size:$body-md-size}
.feed-list :deep(.post-card__meta .identity){gap:10px;min-height:44px;font-size:$body-md-size;font-weight:600}
.feed-list :deep(.post-card__meta .avatar){width:36px;height:36px;background:#ffebe4;color:#c04a2b;font-size:$body-md-size;font-weight:700}
.feed-list :deep(.overflow){display:flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:0;background:transparent}
.feed-list :deep(.timestamp){display:block;margin:-6px 0 10px 46px;color:#999;font-size:$label-bold-size;line-height:1.4}
.feed-list :deep(.post-card__preview){display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;font-size:$body-lg-size;line-height:1.7;color:#262626}
.feed-list :deep(.post-card__preview .writing-text){line-height:1.7}
.feed-list :deep(.see-more){margin:0;padding:0;background:transparent;color:#666;font-size:$body-md-size;font-weight:600;line-height:44px;min-height:44px}
.feed-list :deep(.post-card__activities){margin:4px 0 0;gap:8px}
.feed-list :deep(.post-card__activities button){margin:0;padding:0 12px;min-height:40px;border-radius:18px;background:#fff1e9;color:#a34418;font-size:$label-bold-size;line-height:40px}
.feed-list :deep(.post-actions){display:flex;gap:6px;margin-top:10px;padding-top:4px;border-top:1px solid #f4f4f4;color:#777}
.feed-list :deep(.post-actions .action){min-width:44px;min-height:44px;padding:0 8px;background:transparent;color:#777;font-size:$label-bold-size;gap:8px}
.feed-list :deep(.post-actions .reads){margin-left:auto;color:#888;font-size:$label-bold-size}
.feed-list :deep(.action-error){font-size:$label-bold-size}
.feed-list :deep(.writing-empty){margin-bottom:20rpx;padding:36px 24px;border-radius:14px;background:#fff;color:#777;font-size:$body-lg-size}
.feed-list :deep(.writing-empty__title){color:#262626;font-size:$h2-size;font-weight:700}
.feed-list :deep(.writing-empty button){min-height:44px;margin-top:8px;background:#fff4ee;color:#a84736;font-size:$body-md-size}
.feed-list :deep(.cursor-footer){padding:20px;color:#888;font-size:$body-md-size}
button:focus-visible{outline:2px solid #E63946;outline-offset:2px}
.volunteer-prompt{display:flex;flex-direction:column;align-items:center;gap:$spacing-xs;width:660rpx;max-width:86vw;padding:48rpx 40rpx 40rpx;border-radius:$radius-lg;background:$surface;box-shadow:$shadow-elevated;font-family:$font-family;text-align:center}
.volunteer-prompt-icon{display:flex;align-items:center;justify-content:center;width:96rpx;height:96rpx;margin-bottom:8rpx;border-radius:50%;background:#fff1ee}
.volunteer-prompt-kicker{font-size:$label-bold-size;font-weight:$label-bold-weight;letter-spacing:$label-bold-letter;color:$primary}
.volunteer-prompt-title{font-size:$h2-size;font-weight:$h2-weight;line-height:$h2-line;color:$text-primary}
.volunteer-prompt-subtitle{font-size:$body-md-size;line-height:$body-md-line;color:$text-secondary}
.volunteer-prompt-message{margin-top:8rpx;font-size:$body-md-size;line-height:$body-md-line;color:$text-secondary}
.volunteer-prompt-actions{display:flex;flex-direction:column;gap:$spacing-xs;width:100%;margin-top:24rpx}
.volunteer-prompt-actions button{min-height:44px;margin:0;border-radius:$radius-md;font-size:$body-md-size;font-weight:700}
.volunteer-prompt-actions button::after{border:0}
.volunteer-prompt-primary{background:$button-gradient;color:$text-on-primary}
.volunteer-prompt-secondary{background:#fff1ee;color:$primary}
.volunteer-prompt-dismiss{border:1px solid $divider;background:transparent;color:$text-secondary}
</style>
