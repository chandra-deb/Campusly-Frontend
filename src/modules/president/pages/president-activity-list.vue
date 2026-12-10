<script setup lang="ts">
import { onLoad, onPullDownRefresh, onReachBottom, onUnload } from '@dcloudio/uni-app';
import { computed, ref, watch } from 'vue';
import { API_CONFIG } from '@/app/core/constants/api.constants';
import { getActivities } from '@/app/data/api/activities.api';
import { activateAttendanceWindow, createAttendanceWindow, deleteAttendanceWindow, extendAttendanceWindow, getActivityDetailForPresident, getSessionWindows } from '@/app/data/api/president.api';
import type { ActivitySummary, ActivityType } from '@/app/data/models/activity.models';
import type { ActivityDetailWithSessions, AttendanceWindow, PresidentActivitySession } from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';
import { useActingPresident } from '../composables/use-acting-president';
import PresidentVolunteerManager from '../components/president-volunteer-manager.vue';

type ActivityTab = 'ALL' | 'DRAFT' | 'PUBLISHED' | 'COMPLETED';
type WindowPhase = 'live' | 'scheduled' | 'stopped' | 'past';
type WindowAction = 'create' | 'activate' | 'extend-5' | 'extend-10' | 'delete';

const EARLY_OPEN_MINUTES = 20;

const activityTabs: Array<{ value: ActivityTab; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'COMPLETED', label: 'Past' },
];
const durationPresets = [15, 30, 60];
const ACTIVITY_TYPE_META: Record<ActivityType, { icon: string; tint: string; color: string }> = {
  GENERAL: { icon: 'list-dot', tint: '#e3f2fd', color: '#1565c0' },
  WORKSHOP: { icon: 'setting', tint: '#fce4cc', color: '#672c00' },
  COMPETITION: { icon: 'star-fill', tint: '#fff3d6', color: '#5b4300' },
  SEMINAR: { icon: 'bookmark', tint: '#ede7f6', color: '#4527a0' },
  VOLUNTEER: { icon: 'heart', tint: '#e8f5e9', color: '#2e7d32' },
};

const { org, load } = usePresidentOrg();
const actingOrgId = computed(() => org.value?.orgId ?? null);
const canManageActingPresident = computed(() => Boolean(org.value) && org.value?.isActing !== true);
const {
  showSheet: actingSheetOpen,
  actingPresidents,
  loading: actingLoading,
  loadError: actingLoadError,
  feedback: actingFeedback,
  assignPanelOpen: actingAssignOpen,
  query: actingQuery,
  searchResults: actingSearchResults,
  searching: actingSearching,
  searchError: actingSearchError,
  hasSearched: actingHasSearched,
  selectedStudent: actingSelectedStudent,
  selectedAlreadyActing: actingSelectedAlreadyActing,
  assigning: actingAssigning,
  revokingStudentId: actingRevokingStudentId,
  revokingAll: actingRevokingAll,
  revoking: actingRevoking,
  load: loadActingPresident,
  open: openActingPresidentSheet,
  close: closeActingPresidentSheet,
  openAssign: openActingAssignPanel,
  closeAssign: closeActingAssignPanel,
  searchNow: searchActingStudentsNow,
  selectStudent: selectActingStudent,
  clearSelectedStudent: clearActingSelectedStudent,
  assign: assignActingPresident,
  confirmRemove: confirmRemoveActingPresident,
  confirmRemoveAll: confirmRemoveAllActingPresidents,
  dispose: disposeActingPresidentSearch,
} = useActingPresident(actingOrgId, canManageActingPresident);
const activities = ref<ActivitySummary[]>([]);
const tab = ref<ActivityTab>('ALL');
const loading = ref(false);
const activitiesLoaded = ref(false);
const activitiesError = ref(false);
const detailLoading = ref(false);
const detailError = ref(false);
const priorityDetail = ref<ActivityDetailWithSessions | null>(null);
const priorityWindows = ref<AttendanceWindow[]>([]);
const attendanceDuration = ref('30');
const windowAction = ref<WindowAction | null>(null);
const createFormOpen = ref(false);
const more = ref(true);
const now = ref(Date.now());
let skip = 0;
let countdownTimer: ReturnType<typeof setInterval> | null = null;

const today = computed(() => startOfDay(new Date()));
const todayLabel = computed(() => new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }));
const activeTabLabel = computed(() => activityTabs.find((item) => item.value === tab.value)?.label ?? '');
const priorityActivity = computed(() => choosePriorityActivity(activities.value));
const prioritySession = computed(() => choosePrioritySession(priorityDetail.value?.sessions ?? []));
const prioritySessionIsToday = computed(() => Boolean(prioritySession.value && isSameDay(new Date(prioritySession.value.start_time), new Date())));
const prioritySessionDisplayStatus = computed(() => (prioritySession.value ? sessionDisplayStatus(prioritySession.value) : ''));
const prioritySessionIsLive = computed(() => prioritySessionDisplayStatus.value === 'IN_PROGRESS');
const livePriorityWindow = computed(() => priorityWindows.value.find((item) => windowPhase(item) === 'live') ?? null);
const stoppedPriorityWindow = computed(() => priorityWindows.value.find((item) => windowPhase(item) === 'stopped') ?? null);
const scheduledPriorityWindow = computed(() => priorityWindows.value
  .filter((item) => windowPhase(item) === 'scheduled')
  .sort((first, second) => new Date(first.opens_at).getTime() - new Date(second.opens_at).getTime())[0] ?? null);
const recentCompletedPriorityWindow = computed(() => priorityWindows.value
  .filter((item) => windowPhase(item) === 'past')
  .sort((first, second) => windowEndTime(second) - windowEndTime(first))[0] ?? null);
const queuedPriorityWindow = computed(() => stoppedPriorityWindow.value ?? scheduledPriorityWindow.value);
const queuedWindowPhase = computed(() => (queuedPriorityWindow.value ? windowPhase(queuedPriorityWindow.value) : null));
const queuedWindowLabel = computed(() => (queuedWindowPhase.value === 'stopped' ? 'Deactivated' : 'Scheduled'));
const hasRunningWindows = computed(() => priorityWindows.value.some((item) => windowPhase(item) !== 'past'));
const shouldTickClock = computed(() => hasRunningWindows.value || prioritySessionIsLive.value);
const attendanceSubLabel = computed(() => {
  if (!queuedPriorityWindow.value) {
    return recentCompletedPriorityWindow.value
      ? 'Extend the previous window or start a new one'
      : 'Set up a window so students can attend';
  }
  return queuedWindowPhase.value === 'stopped' ? 'Attendance is stopped' : 'Will open automatically';
});
const priorityAction = computed(() => {
  if (!prioritySession.value) return priorityActivity.value?.status === 'DRAFT' ? 'Continue setup' : 'Open management';
  if (prioritySessionDisplayStatus.value === 'COMPLETED') return 'View attendance';
  return 'Session details';
});
const windowCountdownLabel = computed(() => {
  const windowItem = livePriorityWindow.value;
  if (!windowItem) return '';
  if (!windowItem.closes_at) return 'Open ended';
  const closesAt = new Date(windowItem.closes_at).getTime();
  if (Number.isNaN(closesAt)) return 'Open ended';
  const remaining = closesAt - now.value;
  if (remaining <= 0) return 'Closing now';
  const minutes = Math.ceil(remaining / 60000);
  return minutes <= 1 ? 'Closes in under a minute' : `Closes in ${minutes} min`;
});

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function isSameDay(first: Date, second: Date): boolean {
  return startOfDay(first) === startOfDay(second);
}

function windowPhase(windowItem: AttendanceWindow): WindowPhase {
  const opensAt = new Date(windowItem.opens_at).getTime();
  const closesRaw = windowItem.closes_at ? new Date(windowItem.closes_at).getTime() : null;
  const closesAt = closesRaw !== null && !Number.isNaN(closesRaw) ? closesRaw : null;
  if (closesAt !== null && now.value >= closesAt) return 'past';
  if (!windowItem.is_active) return 'stopped';
  return !Number.isNaN(opensAt) && now.value < opensAt ? 'scheduled' : 'live';
}

function windowEndTime(windowItem: AttendanceWindow): number {
  const closesAt = windowItem.closes_at ? new Date(windowItem.closes_at).getTime() : Number.NaN;
  return Number.isNaN(closesAt) ? new Date(windowItem.opens_at).getTime() : closesAt;
}

// The backend stores a static session status (created as SCHEDULED and never updated),
// so live/completed state has to be derived from the clock instead.
function sessionDisplayStatus(session: PresidentActivitySession): string {
  const start = new Date(session.start_time).getTime();
  const end = new Date(session.end_time).getTime();
  if (!Number.isNaN(end) && now.value >= end) return 'COMPLETED';
  if (!Number.isNaN(start) && !Number.isNaN(end) && now.value >= start) return 'IN_PROGRESS';
  return session.status;
}

function choosePriorityActivity(items: ActivitySummary[]): ActivitySummary | null {
  const todayItems = items.filter((item) => item.status !== 'COMPLETED' && item.status !== 'CANCELLED'
    && item.start_date && item.end_date
    && startOfDay(new Date(item.start_date)) <= today.value
    && startOfDay(new Date(item.end_date)) >= today.value);
  if (todayItems.length) return todayItems[0];

  const upcoming = items
    .filter((item) => item.status !== 'COMPLETED' && item.status !== 'CANCELLED' && item.start_date)
    .filter((item) => startOfDay(new Date(item.start_date as string)) >= today.value)
    .sort((first, second) => startOfDay(new Date(first.start_date as string)) - startOfDay(new Date(second.start_date as string)));
  if (upcoming.length) return upcoming[0];
  return items.find((item) => item.status === 'DRAFT') ?? items[0] ?? null;
}

function choosePrioritySession(sessions: PresidentActivitySession[]): PresidentActivitySession | null {
  const active = sessions.find((session) => sessionDisplayStatus(session) === 'IN_PROGRESS');
  if (active) return active;
  const upcoming = sessions
    .filter((session) => {
      const display = sessionDisplayStatus(session);
      return display !== 'COMPLETED' && display !== 'CANCELLED';
    })
    .sort((first, second) => new Date(first.start_time).getTime() - new Date(second.start_time).getTime());
  return upcoming[0] ?? sessions[sessions.length - 1] ?? null;
}

function formatDate(value?: string | null): string {
  if (!value) return 'Date to be announced';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date to be announced' : date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatSessionTime(session: PresidentActivitySession): string {
  const start = new Date(session.start_time);
  const end = new Date(session.end_time);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'Time to be announced';
  return `${start.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function statusLabel(status: string): string {
  return status === 'COMPLETED' ? 'Past' : status.charAt(0) + status.slice(1).toLowerCase();
}

function sessionStateLabel(status: string): string {
  if (status === 'IN_PROGRESS') return 'In progress';
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'CANCELLED') return 'Cancelled';
  return 'Scheduled';
}

function sessionStateClass(status: string): string {
  if (status === 'IN_PROGRESS') return 'live';
  if (status === 'COMPLETED') return 'done';
  if (status === 'CANCELLED') return 'cancelled';
  return 'scheduled';
}

function participantsLabel(activity: ActivitySummary): string {
  return activity.max_participants
    ? `${activity.current_participants} / ${activity.max_participants} participants`
    : `${activity.current_participants} participants`;
}

function formatTimeOfDay(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatActingAssignedAt(value?: string | null): string {
  if (!value) return 'Assigned time unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Assigned time unavailable';
  return `Assigned ${date.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
}

function formatWindowRange(windowItem: AttendanceWindow): string {
  const opens = new Date(windowItem.opens_at);
  if (Number.isNaN(opens.getTime())) return 'Times to be announced';
  const dayPrefix = isSameDay(opens, new Date()) ? '' : `${opens.toLocaleDateString([], { month: 'short', day: 'numeric' })}, `;
  return `${dayPrefix}${formatTimeOfDay(windowItem.opens_at)} → ${formatTimeOfDay(windowItem.closes_at) || 'Open ended'}`;
}

function activityTypeMeta(type: ActivityType): { icon: string; tint: string; color: string } {
  return ACTIVITY_TYPE_META[type] ?? ACTIVITY_TYPE_META.GENERAL;
}

function pickDuration(minutes: number) {
  attendanceDuration.value = String(minutes);
}

function syncCountdownTimer() {
  const shouldRun = shouldTickClock.value;
  if (shouldRun && !countdownTimer) {
    countdownTimer = setInterval(() => { now.value = Date.now(); }, 30000);
  } else if (!shouldRun && countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

watch(shouldTickClock, syncCountdownTimer, { immediate: true });

function windowActionLoading(action: WindowAction): boolean {
  return windowAction.value === action;
}

function windowActionBlocked(action: WindowAction): boolean {
  return windowAction.value !== null && windowAction.value !== action;
}

async function fetchPriorityDetail() {
  if (!priorityActivity.value) return;
  detailLoading.value = true;
  detailError.value = false;
  priorityDetail.value = null;
  priorityWindows.value = [];
  createFormOpen.value = false;
  try {
    priorityDetail.value = await getActivityDetailForPresident(priorityActivity.value.id);
    if (prioritySession.value) priorityWindows.value = await getSessionWindows(prioritySession.value.id);
    now.value = Date.now();
  } catch (error) {
    detailError.value = true;
    handlePresidentApiError(error);
  } finally {
    detailLoading.value = false;
  }
}

async function refreshPriorityWindows() {
  if (!prioritySession.value) return;
  priorityWindows.value = await getSessionWindows(prioritySession.value.id);
  now.value = Date.now();
}

async function createPriorityWindow() {
  if (!prioritySession.value) return;
  const duration = Number(attendanceDuration.value);
  if (!Number.isInteger(duration) || duration < 1 || duration > 60) {
    uni.showToast({ title: 'Enter a duration from 1 to 60 minutes', icon: 'none' });
    return;
  }
  const sessionStart = new Date(prioritySession.value.start_time);
  const sessionEnd = new Date(prioritySession.value.end_time);
  if (Number.isNaN(sessionStart.getTime()) || Number.isNaN(sessionEnd.getTime()) || sessionEnd <= sessionStart) {
    uni.showToast({ title: 'This session has invalid times', icon: 'none' });
    return;
  }
  const nowMs = Date.now();
  // Windows may open up to EARLY_OPEN_MINUTES before the session starts, so once we are inside that
  // lead-in (or the session is running) the window opens immediately instead of waiting for the start.
  const earliestOpenMs = sessionStart.getTime() - EARLY_OPEN_MINUTES * 60 * 1000;
  const opensImmediately = nowMs >= earliestOpenMs && nowMs < sessionEnd.getTime();
  const opensAt = opensImmediately ? new Date(nowMs) : sessionStart;
  const closesAt = new Date(Math.min(opensAt.getTime() + duration * 60 * 1000, sessionEnd.getTime()));
  if (closesAt <= opensAt) {
    uni.showToast({ title: 'This session has already ended', icon: 'none' });
    return;
  }
  windowAction.value = 'create';
  try {
    // Backend enforces exclusive modes: live sends duration only, scheduled sends times only.
    await createAttendanceWindow(prioritySession.value.id, opensImmediately
      ? { is_live: true, duration_minutes: duration, attendance_mode: 'VOLUNTEER' }
      : { is_live: false, opens_at: opensAt.toISOString(), closes_at: closesAt.toISOString(), attendance_mode: 'VOLUNTEER' });
    await refreshPriorityWindows();
    createFormOpen.value = false;
    uni.showToast({ title: 'Attendance window created', icon: 'success' });
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not create window', icon: 'none' });
  } finally {
    windowAction.value = null;
  }
}

async function activatePriorityWindow(windowItem: AttendanceWindow) {
  windowAction.value = 'activate';
  try {
    await activateAttendanceWindow(windowItem.id);
    await refreshPriorityWindows();
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not update window', icon: 'none' });
  } finally {
    windowAction.value = null;
  }
}

async function extendPriorityWindow(windowItem: AttendanceWindow, minutes: 5 | 10) {
  windowAction.value = `extend-${minutes}`;
  try {
    await extendAttendanceWindow(windowItem.id, minutes);
    await refreshPriorityWindows();
    uni.showToast({ title: `Added ${minutes} minutes`, icon: 'success' });
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not extend window', icon: 'none' });
  } finally {
    windowAction.value = null;
  }
}

function confirmDeletePriorityWindow(windowItem: AttendanceWindow) {
  uni.showModal({
    title: 'Delete window?',
    content: 'This cannot be undone. All record of this window will get deleted too.',
    success: (result) => {
      if (!result.confirm) return;
      windowAction.value = 'delete';
      void deleteAttendanceWindow(windowItem.id)
        .then(async () => {
          await refreshPriorityWindows();
          uni.showToast({ title: 'Window deleted', icon: 'success' });
        })
        .catch((error) => {
          if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not delete window', icon: 'none' });
        })
        .finally(() => { windowAction.value = null; });
    },
  });
}

async function fetchActivities(reset = false) {
  if (!org.value || loading.value || (!more.value && !reset)) return;
  if (reset) { skip = 0; more.value = true; activities.value = []; priorityDetail.value = null; }
  activitiesError.value = false;
  loading.value = true;
  try {
    const items = await getActivities({ org_id: org.value.orgId, status: tab.value === 'ALL' ? undefined : tab.value, skip, limit: 20 });
    activities.value.push(...items);
    skip += items.length;
    more.value = items.length === 20;
    activitiesLoaded.value = true;
    await fetchPriorityDetail();
  } catch (error) {
    if (!activities.value.length) activitiesError.value = true;
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Failed to load activities', icon: 'none' });
  } finally {
    activitiesLoaded.value = true;
    loading.value = false;
    uni.stopPullDownRefresh();
  }
}

function openActivity(id: number) { uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${id}` }); }
function openPrioritySession() {
  if (!priorityActivity.value) return;
  if (!prioritySession.value || priorityActivity.value.status === 'DRAFT') { openActivity(priorityActivity.value.id); return; }
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_SESSION_DETAIL)}?activityId=${priorityActivity.value.id}&sessionId=${prioritySession.value.id}` });
}
function createActivity() { uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_CREATE_ACTIVITY) }); }
function findStudent() { uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_STUDENT_LOOKUP) }); }
function openBlocks() { uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_BLOCKS) }); }
function showShiftQr() {
  if (!prioritySession.value || !priorityActivity.value) return;
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${prioritySession.value.id}&activityId=${priorityActivity.value.id}` });
}

function copyVolunteerShiftLink() {
  const session = prioritySession.value;
  const activityId = priorityActivity.value?.id;
  if (!session || !activityId) return;

  const origin = (typeof window !== 'undefined' && window.location?.origin)
    ? window.location.origin
    : API_CONFIG.PUBLIC_WEB_BASE_URL;
  const url = `${origin.replace(/\/+$/, '')}/volunteer?sessionId=${session.id}&activityId=${activityId}`;

  uni.setClipboardData({
    data: url,
    success: () => uni.showToast({ title: 'Volunteer link copied', icon: 'none' }),
    fail: () => uni.showToast({ title: 'Could not copy volunteer link', icon: 'none' }),
  });
}

async function init() { if (!await load()) return bounceOutOfPresidentArea(); await fetchActivities(true); }
function selectTab(nextTab: ActivityTab) { tab.value = nextTab; void fetchActivities(true); }
function handleAppTabChange(tabIndex: number | string) {
  const routes: Record<string, string> = {
    '0': APP_ROUTES.STUDENT_HOME,
    '1': APP_ROUTES.STUDENT_ACTIVITY_BROWSE,
    '4': APP_ROUTES.STUDENT_PROGRESS_LIST,
    '2': APP_ROUTES.STUDENT_ME,
  };
  const route = routes[String(tabIndex)];
  if (route) uni.redirectTo({ url: toPageUrl(route) });
}

onLoad(init);
onPullDownRefresh(() => fetchActivities(true));
onReachBottom(() => fetchActivities());
onUnload(() => {
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  disposeActingPresidentSearch();
});
</script>

<template>
  <view class="page">
    <view class="head">
      <view class="head-copy">
        <text class="eyebrow">{{ org?.orgName || 'Organization' }}</text>
        <text class="title">{{ org?.isActing ? 'Acting President dashboard' : 'President dashboard' }}</text>
        <view class="head-meta">
          <text class="head-date">{{ todayLabel }}</text>
          <view
            v-if="org"
            class="acting-trigger"
            hover-class="acting-trigger-hover"
            role="button"
            aria-label="Manage acting president"
            @click="openActingPresidentSheet"
          >
            <up-icon name="man-add" size="13" color="#E63946" />
            <text>Acting president</text>
          </view>
        </view>
      </view>
      <view class="head-actions">
        <up-button class="head-action-button" size="small" :plain="true" shape="circle" icon="search" aria-label="Find student" title="Find student" @click="findStudent" />
        <up-button class="head-action-button" size="small" :plain="true" shape="circle" icon="lock" aria-label="Blocks" title="Blocks" @click="openBlocks" />
        <up-button class="head-action-button" type="primary" size="small" shape="circle" icon="plus" aria-label="Create activity" title="Create activity" @click="createActivity" />
      </view>
    </view>

    <template v-if="!activitiesLoaded || (loading && !activities.length)">
      <view class="skeleton hero-skeleton"><view class="skeleton-shine" /></view>
      <view class="activity-section">
        <view v-for="n in 3" :key="n" class="skeleton row-skeleton"><view class="skeleton-shine" /></view>
      </view>
    </template>

    <template v-else>
      <view v-if="priorityActivity" class="priority-section">
        <view class="section-heading">
          <view>
            <text class="section-kicker">Today’s management</text>
            <text class="section-title">{{ prioritySessionIsToday ? 'Happening today' : 'Next up' }}</text>
          </view>
        </view>

        <view class="hero">
          <view class="hero-top">
            <view class="hero-copy">
              <text class="hero-title">{{ priorityActivity.title }}</text>
              <text class="hero-meta">{{ priorityActivity.category || priorityActivity.type }} · {{ participantsLabel(priorityActivity) }}</text>
            </view>
            <text class="hero-status">{{ statusLabel(priorityActivity.status) }}</text>
          </view>

          <view v-if="detailLoading" class="hero-loading">
            <up-loading-icon mode="circle" color="#ffffff" />
            <text>Loading session controls…</text>
          </view>
          <view v-else-if="detailError" class="hero-error">
            <text>Session controls are unavailable right now.</text>
            <view class="hero-retry" hover-class="hero-btn-hover" @click="fetchPriorityDetail">Retry</view>
          </view>

          <template v-else-if="prioritySession">
            <view class="session-tile">
              <view class="session-icon"><up-icon name="calendar" color="#fff" size="24" /></view>
              <view class="session-copy">
                <view class="session-top">
                  <text class="session-label">Session {{ prioritySession.session_number }}</text>
                  <text class="session-state" :class="sessionStateClass(prioritySessionDisplayStatus)">{{ sessionStateLabel(prioritySessionDisplayStatus) }}</text>
                </view>
                <text class="session-time">{{ formatSessionTime(prioritySession) }}</text>
                <text class="session-location">{{ prioritySession.location || 'Location to be announced' }}</text>
              </view>
              <PresidentVolunteerManager :session-id="prioritySession.id" :org-id="org?.orgId" />
            </view>

            <view v-if="livePriorityWindow" class="live-window-card">
              <view class="live-window-head">
                <view class="live-note">
                  <view class="live-dot" />
                  <text>Attendance is live</text>
                </view>
                <text class="live-countdown">{{ windowCountdownLabel }}</text>
              </view>
              <view class="window-details">
                <text class="window-number">Window {{ livePriorityWindow.window_number }}</text>
                <text class="window-time">{{ formatWindowRange(livePriorityWindow) }}</text>
              </view>
              <view class="window-actions">
                <up-button size="small" type="primary" @click="showShiftQr">Show QR</up-button>
                <up-button size="small" :plain="true" @click="copyVolunteerShiftLink">Copy QR link</up-button>
                <up-button size="small" :plain="true" :loading="windowActionLoading('extend-5')" :disabled="windowActionBlocked('extend-5')" @click="extendPriorityWindow(livePriorityWindow, 5)">＋5 min</up-button>
                <up-button size="small" :plain="true" :loading="windowActionLoading('extend-10')" :disabled="windowActionBlocked('extend-10')" @click="extendPriorityWindow(livePriorityWindow, 10)">＋10 min</up-button>
              </view>
            </view>

            <view v-else-if="prioritySessionDisplayStatus !== 'COMPLETED'" class="attendance-card">
              <view class="attendance-head">
                <view class="attendance-copy">
                  <text class="attendance-title">Attendance window</text>
                  <text class="attendance-sub">{{ attendanceSubLabel }}</text>
                </view>
                <text v-if="queuedPriorityWindow" class="window-status" :class="queuedWindowPhase">{{ queuedWindowLabel }}</text>
              </view>

              <template v-if="queuedPriorityWindow">
                <view class="window-details">
                  <text class="window-number">Window {{ queuedPriorityWindow.window_number }}</text>
                  <text class="window-time">{{ formatWindowRange(queuedPriorityWindow) }}</text>
                </view>
                <view v-if="queuedWindowPhase === 'stopped'" class="window-actions">
                  <up-button type="primary" size="small" :loading="windowActionLoading('activate')" :disabled="windowActionBlocked('activate')" @click="activatePriorityWindow(queuedPriorityWindow)">Activate to resume</up-button>
                </view>
                <view class="create-toggle" hover-class="create-toggle-hover" @click="createFormOpen = !createFormOpen">{{ createFormOpen ? 'Cancel new window' : '＋ Create another window' }}</view>
              </template>

                <view v-if="recentCompletedPriorityWindow" class="recent-window live-window-card">
                  <view class="recent-window-head">
                    <view class="attendance-copy">
                      <text class="attendance-title">Previous window</text>
                      <text class="attendance-sub">Ended {{ formatWindowRange(recentCompletedPriorityWindow) }}</text>
                    </view>
                    <text class="window-status closed">Completed</text>
                  </view>
                  <text class="recent-window-hint">Extend this window to keep using its existing QR code.</text>
                  <view class="window-details">
                    <text class="window-number">Window {{ recentCompletedPriorityWindow.window_number }}</text>
                    <text class="window-time">{{ formatWindowRange(recentCompletedPriorityWindow) }}</text>
                  </view>
                  <view class="window-actions">
                      <up-button size="small" :plain="true" :loading="windowActionLoading('extend-5')" :disabled="windowActionBlocked('extend-5')" @click="extendPriorityWindow(recentCompletedPriorityWindow, 5)">＋5 min</up-button>
                      <up-button size="small" :plain="true" :loading="windowActionLoading('extend-10')" :disabled="windowActionBlocked('extend-10')" @click="extendPriorityWindow(recentCompletedPriorityWindow, 10)">＋10 min</up-button>
                      <up-button size="small" type="error" :plain="true" :loading="windowActionLoading('delete')" :disabled="windowActionBlocked('delete')" @click="confirmDeletePriorityWindow(recentCompletedPriorityWindow)">Delete window</up-button>
                  </view>
                </view>

              <template v-if="!queuedPriorityWindow || createFormOpen">
                  <view class="new-window-panel">
                    <text class="new-window-title">Start a new window</text>
                    <text class="new-window-hint">Creates a fresh QR code and attendance period.</text>
                    <text class="field-label">Window duration</text>
                    <view class="duration-chips">
                      <view v-for="preset in durationPresets" :key="preset" class="duration-chip" :class="{ selected: Number(attendanceDuration) === preset }" @click="pickDuration(preset)">{{ preset }} min</view>
                    </view>
                    <up-input v-model="attendanceDuration" type="number" border="surround" placeholder="Custom minutes (1–60)" />
                    <up-button type="primary" :loading="windowActionLoading('create')" :disabled="windowActionBlocked('create')" @click="createPriorityWindow">Create new attendance window</up-button>
                  </view>
              </template>
            </view>
          </template>

          <view v-else class="no-session">
            <text>No sessions scheduled yet.</text>
            <text class="muted">Add a session before publishing this activity.</text>
          </view>

          <view class="hero-actions">
            <view class="hero-btn hero-btn-solid" hover-class="hero-btn-hover" @click="openPrioritySession">{{ priorityAction }}</view>
            <view class="hero-btn hero-btn-ghost" hover-class="hero-btn-hover" @click="openActivity(priorityActivity.id)">Manage activity</view>
          </view>
        </view>
      </view>

      <view class="activity-section">
        <view class="section-heading">
          <view>
            <text class="section-kicker">Your activities</text>
            <text class="section-title">All activities</text>
          </view>
          <text class="section-count">{{ activities.length }}</text>
        </view>

        <scroll-view scroll-x class="tabs">
          <view v-for="item in activityTabs" :key="item.value" class="tab" :class="{ active: tab === item.value }" @click="selectTab(item.value)">{{ item.label }}</view>
        </scroll-view>

        <view v-if="!activities.length && !loading" class="empty-state">
          <template v-if="activitiesError">
            <text class="empty-emoji">⚠️</text>
            <text class="empty-title">Couldn’t load activities</text>
            <text class="empty-hint">Something went wrong. Please try again.</text>
            <up-button type="primary" size="small" @click="fetchActivities(true)">Retry</up-button>
          </template>
          <template v-else-if="tab === 'ALL'">
            <text class="empty-emoji">📋</text>
            <text class="empty-title">No activities yet</text>
            <text class="empty-hint">Create your first activity and manage its attendance from here.</text>
            <up-button type="primary" size="small" icon="plus" @click="createActivity">Create activity</up-button>
          </template>
          <template v-else>
            <text class="empty-emoji">🔍</text>
            <text class="empty-title">No {{ activeTabLabel.toLowerCase() }} activities</text>
            <text class="empty-hint">Try another filter or create a new activity.</text>
          </template>
        </view>

        <template v-else>
          <view v-for="item in activities" :key="item.id" class="activity-card" hover-class="activity-card-hover" @click="openActivity(item.id)">
            <view class="type-tile" :style="{ background: activityTypeMeta(item.type).tint }">
              <up-icon :name="activityTypeMeta(item.type).icon" :color="activityTypeMeta(item.type).color" size="24" />
            </view>
            <view class="activity-main">
              <view class="row-top">
                <text class="row-title">{{ item.title }}</text>
                <text class="status-badge small" :class="item.status.toLowerCase()">{{ statusLabel(item.status) }}</text>
                <text v-if="item.entry_mode === 'WALK_IN'" class="walk-in-badge">Walk-in</text>
              </view>
              <view class="meta-row">
                <up-icon name="calendar" size="14" color="#999999" />
                <text>{{ formatDate(item.start_date || item.registration_open) }}</text>
                <text class="meta-dot">·</text>
                <text>{{ item.category || item.type }}</text>
              </view>
              <view class="meta-row">
                <up-icon name="account" size="14" color="#999999" />
                <text>{{ participantsLabel(item) }}</text>
                <template v-if="item.location">
                  <text class="meta-dot">·</text>
                  <up-icon name="map" size="14" color="#999999" />
                  <text class="ellipsis">{{ item.location }}</text>
                </template>
              </view>
            </view>
            <up-icon name="arrow-right" color="#c8c9cc" />
          </view>

          <up-loading-icon v-if="loading" class="list-footer" mode="circle" />
          <view v-else-if="!more && activities.length" class="list-end">
            <text>That’s all {{ activities.length }} activit{{ activities.length === 1 ? 'y' : 'ies' }}</text>
          </view>
        </template>
      </view>
    </template>

    <up-popup :show="actingSheetOpen" :z-index="900" mode="bottom" round="24" @close="closeActingPresidentSheet">
      <view class="acting-sheet">
        <view class="acting-sheet-head">
          <view>
            <text class="acting-sheet-title">Acting president</text>
            <text class="acting-sheet-subtitle">Temporarily grant president access to this organization.</text>
          </view>
          <up-icon name="close" size="20" color="#666666" @click="closeActingPresidentSheet" />
        </view>

        <view v-if="actingFeedback" class="acting-feedback" :class="actingFeedback.type">
          <up-icon :name="actingFeedback.type === 'success' ? 'checkmark-circle' : 'error-circle'" size="16" :color="actingFeedback.type === 'success' ? '#2e7d32' : '#c1121f'" />
          <text>{{ actingFeedback.message }}</text>
        </view>

        <view v-if="actingLoading" class="acting-state">
          <up-loading-icon mode="circle" />
          <text>Loading acting presidents…</text>
        </view>
        <view v-else-if="actingLoadError" class="acting-state">
          <text class="acting-state-title">Couldn’t load acting presidents</text>
          <text class="acting-state-copy">{{ actingLoadError }}</text>
          <up-button size="mini" type="primary" @click="loadActingPresident">Retry</up-button>
        </view>
        <template v-else>
          <view v-if="actingPresidents.length" class="acting-list">
            <view v-for="person in actingPresidents" :key="person.student_id" class="acting-person">
              <view class="acting-avatar">{{ (person.name || '').trim().slice(0, 1).toUpperCase() || '?' }}</view>
              <view class="acting-copy">
                <text class="acting-name">{{ person.name }}</text>
                <text class="acting-meta">{{ person.university_id }}</text>
                <text class="acting-meta">{{ formatActingAssignedAt(person.assigned_at) }}</text>
              </view>
              <view class="acting-card-side">
                <text class="acting-badge">Acting</text>
                <up-button
                  v-if="canManageActingPresident"
                  size="mini"
                  type="error"
                  :plain="true"
                  :loading="actingRevokingStudentId === person.student_id"
                  :disabled="actingRevoking || actingAssigning"
                  @click="confirmRemoveActingPresident(person)"
                >Remove</up-button>
              </view>
            </view>
          </view>
          <view v-else class="acting-state compact">
            <text class="acting-state-title">No acting president assigned</text>
            <text class="acting-state-copy">Assign a student to temporarily manage this organization when the president is unavailable.</text>
          </view>

          <view v-if="!canManageActingPresident" class="acting-readonly">
            <text>Only the organization’s real president can change the acting president.</text>
          </view>

          <view v-else-if="!actingAssignOpen" class="acting-actions">
            <up-button size="small" type="primary" :disabled="actingRevoking" @click="openActingAssignPanel">Assign acting president</up-button>
            <up-button v-if="actingPresidents.length" size="small" type="error" :plain="true" :loading="actingRevokingAll" :disabled="actingRevoking || actingAssigning" @click="confirmRemoveAllActingPresidents">Remove all</up-button>
          </view>

          <view v-if="canManageActingPresident && actingAssignOpen" class="acting-assign-panel">
            <view class="acting-assign-head">
              <text class="acting-assign-title">Assign acting president</text>
              <text class="acting-cancel-link" @click="closeActingAssignPanel">Cancel</text>
            </view>

            <template v-if="!actingSelectedStudent">
              <view class="acting-search-box">
                <up-input v-model="actingQuery" placeholder="Search by name or university student ID" border="surround" clearable @confirm="searchActingStudentsNow" />
              </view>
              <view v-if="actingSearching" class="acting-state compact">
                <up-loading-icon mode="circle" />
                <text>Searching students…</text>
              </view>
              <view v-else-if="actingSearchError" class="acting-state compact">
                <text class="acting-state-copy">{{ actingSearchError }}</text>
                <up-button size="mini" type="primary" @click="searchActingStudentsNow">Try again</up-button>
              </view>
              <view v-else-if="actingQuery.trim().length < 2" class="acting-state compact">
                <text class="acting-state-copy">Enter at least 2 characters to search students.</text>
              </view>
              <view v-else-if="actingHasSearched && !actingSearchResults.length" class="acting-state compact">
                <text class="acting-state-copy">No students found. Try another name or student ID.</text>
              </view>
              <view v-else-if="actingSearchResults.length" class="acting-results">
                <text class="acting-results-label">{{ actingSearchResults.length }} matching student{{ actingSearchResults.length === 1 ? '' : 's' }}</text>
                <view v-for="student in actingSearchResults" :key="student.student_id" class="acting-result" hover-class="acting-result-hover" @click="selectActingStudent(student)">
                  <view class="acting-avatar small">{{ student.name.slice(0, 1).toUpperCase() || '?' }}</view>
                  <view class="acting-copy">
                    <text class="acting-name">{{ student.name }}</text>
                    <text class="acting-meta">{{ student.university_id }}<template v-if="student.department"> · {{ student.department }}</template><template v-if="student.year"> · Year {{ student.year }}</template></text>
                  </view>
                  <up-icon name="arrow-right" color="#c8c9cc" size="16" />
                </view>
              </view>
            </template>
            <template v-else>
              <view class="acting-selected-card">
                <view class="acting-avatar">{{ actingSelectedStudent.name.slice(0, 1).toUpperCase() || '?' }}</view>
                <view class="acting-copy">
                  <text class="acting-name">{{ actingSelectedStudent.name }}</text>
                  <text class="acting-meta">{{ actingSelectedStudent.university_id }}<template v-if="actingSelectedStudent.department"> · {{ actingSelectedStudent.department }}</template><template v-if="actingSelectedStudent.year"> · Year {{ actingSelectedStudent.year }}</template></text>
                </view>
              </view>
              <text v-if="actingSelectedAlreadyActing" class="acting-replace-note">This student is already an acting president.</text>
              <view class="acting-actions">
                <up-button size="small" :plain="true" :disabled="actingAssigning" @click="clearActingSelectedStudent">Back</up-button>
                <up-button size="small" type="primary" :loading="actingAssigning" :disabled="actingAssigning || actingSelectedAlreadyActing" @click="assignActingPresident">Confirm assignment</up-button>
              </view>
            </template>
          </view>
        </template>
      </view>
    </up-popup>

    <up-tabbar
      :value="3"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleAppTabChange"
    >
      <up-tabbar-item text="Home" icon="list-dot" :name="0" />
      <up-tabbar-item text="Activities" icon="grid" :name="1" />
      <up-tabbar-item text="Progress" icon="clock" :name="4" />
      <up-tabbar-item text="Manage" icon="setting" :name="3" />
      <up-tabbar-item text="Me" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; background: $background; padding: calc(24rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 20rpx calc(120rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))); display: flex; flex-direction: column; gap: 28rpx; box-sizing: border-box; }

/* Header */
.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.head-actions { display: flex; flex-wrap: nowrap; flex-shrink: 0; justify-content: flex-end; align-items: center; gap: 10rpx; }
.head-action-button { width: 64rpx; height: 64rpx; padding: 0 !important; }
.head-copy { display: flex; flex-direction: column; gap: 6rpx; }
.eyebrow { color: $text-secondary; font-size: 22rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.title { color: $text-primary; font-size: 40rpx; font-weight: 800; }
.head-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 12rpx; }
.head-date { color: $text-hint; font-size: 22rpx; }
.acting-trigger { display: inline-flex; align-items: center; gap: 6rpx; padding: 6rpx 14rpx; border-radius: 999rpx; background: #fff; border: 1rpx solid rgba($primary, .22); color: $primary-dark; font-size: 20rpx; font-weight: 700; }
.acting-trigger-hover { opacity: .7; }
.muted { color: $text-secondary; font-size: 22rpx; }

/* Skeletons */
.skeleton { position: relative; overflow: hidden; background: $surface-container; border-radius: 26rpx; }
.hero-skeleton { height: 360rpx; }
.row-skeleton { height: 150rpx; }
.skeleton-shine { position: absolute; top: 0; bottom: 0; left: -60%; width: 50%; background: linear-gradient(90deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, .6), rgba(255, 255, 255, 0)); animation: skeleton-shimmer 1.3s ease-in-out infinite; }
@keyframes skeleton-shimmer { from { transform: translateX(0); } to { transform: translateX(340%); } }

/* Section headings */
.section-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.section-kicker { display: block; color: $primary; font-size: 22rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.section-title { display: block; margin-top: 4rpx; color: $text-primary; font-size: 30rpx; font-weight: 800; }
.section-count { color: $text-secondary; font-size: 22rpx; }

/* Priority hero card */
.hero { display: flex; flex-direction: column; margin-top: 18rpx; padding: 28rpx; border-radius: 28rpx; background: $primary-gradient; box-shadow: 0 16rpx 36rpx rgba($primary, .22); }
.hero-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.hero-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.hero-title { color: $text-on-primary; font-size: 34rpx; font-weight: 800; }
.hero-meta { color: rgba(255, 255, 255, .85); font-size: 22rpx; }
.hero-status { flex-shrink: 0; padding: 8rpx 16rpx; border-radius: 999rpx; background: rgba(255, 255, 255, .22); border: 1rpx solid rgba(255, 255, 255, .4); color: $text-on-primary; font-size: 20rpx; font-weight: 700; }
.hero-loading, .hero-error { display: flex; align-items: center; gap: 12rpx; margin-top: 22rpx; padding: 20rpx; border-radius: 18rpx; background: rgba(255, 255, 255, .14); color: rgba(255, 255, 255, .92); font-size: 22rpx; }
.hero-error { justify-content: space-between; }
.hero-retry { flex-shrink: 0; padding: 10rpx 24rpx; border-radius: 999rpx; background: rgba(255, 255, 255, .92); color: $primary; font-size: 21rpx; font-weight: 700; }

/* Session tile */
.session-tile { display: flex; align-items: center; gap: 18rpx; margin-top: 24rpx; padding: 20rpx; border-radius: 20rpx; background: $surface; }
.session-icon { width: 64rpx; height: 64rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 18rpx; background: $primary-gradient; box-shadow: 0 8rpx 16rpx rgba($primary, .25); }
.session-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.session-top { display: flex; align-items: center; gap: 12rpx; }
.session-label { color: $text-primary; font-size: 23rpx; font-weight: 700; }
.session-state { padding: 4rpx 12rpx; border-radius: 999rpx; font-size: 19rpx; font-weight: 700; }
.session-state.live { background: #e9f7ec; color: #2e7d32; }
.session-state.scheduled { background: #e8f1fd; color: #1565c0; }
.session-state.done { background: $surface-dim; color: $text-secondary; }
.session-state.cancelled { background: #fdecea; color: #c62828; }
.session-time { color: $text-primary; font-size: 28rpx; font-weight: 800; }
.session-location { color: $text-secondary; font-size: 22rpx; }

/* Attendance window */
.attendance-card { display: flex; flex-direction: column; gap: 16rpx; margin-top: 18rpx; padding: 22rpx; border-radius: 20rpx; background: $surface; }
.attendance-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.attendance-copy { display: flex; flex-direction: column; gap: 4rpx; }
.attendance-title { color: $text-primary; font-size: 27rpx; font-weight: 800; }
.attendance-sub { color: $text-secondary; font-size: 21rpx; }
.window-status { flex-shrink: 0; padding: 6rpx 14rpx; border-radius: 999rpx; background: $surface-dim; color: $text-secondary; font-size: 19rpx; font-weight: 700; }
.window-status.scheduled { background: #e8f1fd; color: #1565c0; }
.window-status.stopped { background: #fff1db; color: #a45d00; }
.window-status.closed { background: #f0f0f0; color: $text-secondary; }
.window-details { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.window-number { flex-shrink: 0; padding: 6rpx 12rpx; border-radius: 10rpx; background: #fff0ef; color: $primary; font-size: 20rpx; font-weight: 700; }
.window-time { color: $text-primary; font-size: 23rpx; font-weight: 700; }
.live-note { display: flex; align-items: center; gap: 10rpx; color: $success; font-size: 22rpx; font-weight: 700; }
.live-dot { width: 14rpx; height: 14rpx; border-radius: 50%; background: $success; animation: live-pulse 1.6s ease-in-out infinite; }
@keyframes live-pulse { 0%, 100% { box-shadow: 0 0 0 6rpx rgba($success, .14); } 50% { box-shadow: 0 0 0 12rpx rgba($success, .06); } }

/* Live window card */
.live-window-card { display: flex; flex-direction: column; gap: 16rpx; margin-top: 24rpx; padding: 22rpx; border-radius: 20rpx; background: #fff; border: 2rpx solid rgba($success, .4); box-shadow: 0 10rpx 24rpx rgba($success, .14); }
.live-window-head { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.live-countdown { flex-shrink: 0; color: $success; font-size: 22rpx; font-weight: 700; }
.window-actions { display: flex; gap: 12rpx; }
.window-actions > * { flex: 1; }
.field-label { color: $text-primary; font-size: 22rpx; font-weight: 700; }
.duration-chips { display: flex; flex-wrap: wrap; gap: 12rpx; }
.duration-chip { flex-shrink: 0; padding: 12rpx 24rpx; border-radius: 999rpx; background: $surface-container; color: $text-secondary; font-size: 22rpx; font-weight: 700; }
.duration-chip.selected { background: $primary-gradient; color: $text-on-primary; box-shadow: 0 6rpx 12rpx rgba($primary, .18); }
.create-toggle { align-self: flex-start; color: $primary; font-size: 22rpx; font-weight: 700; }
.create-toggle-hover { opacity: .7; }
.recent-window { display: flex; flex-direction: column; gap: 16rpx; margin-top: 2rpx; padding: 22rpx; border: 2rpx solid #dfe3e8; border-radius: 20rpx; background: #fff; box-shadow: 0 8rpx 18rpx rgba(0, 0, 0, .06); }
.recent-window-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.recent-window-hint { color: $text-secondary; font-size: 21rpx; line-height: 1.4; }
.recent-window .window-actions { flex-wrap: wrap; }
.recent-window .window-actions > * { min-width: 0; }
.new-window-panel { display: flex; flex-direction: column; gap: 14rpx; margin-top: 2rpx; padding: 20rpx; border: 2rpx solid rgba($primary, .2); border-radius: 16rpx; background: #fff9f8; }
.new-window-title { color: $text-primary; font-size: 25rpx; font-weight: 800; }
.new-window-hint { color: $text-secondary; font-size: 21rpx; line-height: 1.4; }

/* Hero states and actions */
.no-session { display: flex; flex-direction: column; gap: 6rpx; margin: 24rpx 0 6rpx; color: #fff; font-size: 26rpx; font-weight: 700; }
.no-session .muted { color: rgba(255, 255, 255, .85); font-weight: 400; }
.hero-actions { display: flex; gap: 14rpx; margin-top: 24rpx; }
.hero-btn { flex: 1; height: 84rpx; display: flex; align-items: center; justify-content: center; border-radius: 18rpx; font-size: 27rpx; font-weight: 800; }
.hero-btn-solid { background: #fff; color: $primary; box-shadow: 0 8rpx 18rpx rgba(0, 0, 0, .12); }
.hero-btn-ghost { background: rgba(255, 255, 255, .16); border: 1rpx solid rgba(255, 255, 255, .55); color: #fff; }
.hero-btn-hover { opacity: .85; }

/* Activity list */
.activity-section { display: flex; flex-direction: column; gap: 18rpx; }
.tabs { width: 100%; white-space: nowrap; }
.tab { display: inline-flex; margin-right: 12rpx; padding: 14rpx 28rpx; border-radius: 999rpx; background: $surface-container; color: $text-secondary; font-size: 23rpx; font-weight: 600; }
.tab.active { background: $primary-gradient; color: $text-on-primary; font-weight: 800; box-shadow: 0 8rpx 16rpx rgba($primary, .25); }
.activity-card { display: flex; align-items: center; gap: 20rpx; padding: 24rpx; border-radius: 12rpx; background: $surface; border: 1rpx solid $surface-dim; box-shadow: $shadow-ambient; }
.activity-card-hover { background: #fafafa; }
.type-tile { width: 84rpx; height: 84rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 20rpx; }
.activity-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.row-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.row-title { flex: 1; min-width: 0; overflow: hidden; color: $text-primary; font-size: 28rpx; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
.meta-row { display: flex; align-items: center; gap: 8rpx; min-width: 0; color: $text-secondary; font-size: 22rpx; }
.meta-row .ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta-dot { color: $text-hint; }
.status-badge { flex-shrink: 0; padding: 8rpx 14rpx; border-radius: 999rpx; background: #fff1db; color: #a45d00; font-size: 20rpx; font-weight: 700; }
.status-badge.published { background: #e9f7ec; color: #2e7d32; }
.status-badge.completed { background: #f0f0f0; color: $text-secondary; }
.status-badge.draft { background: #fff1db; color: #a45d00; }
.status-badge.cancelled { background: #fdecea; color: #c62828; }
.status-badge.small { padding: 5rpx 12rpx; font-size: 18rpx; }
.walk-in-badge { flex-shrink: 0; padding: 5rpx 12rpx; border-radius: 999rpx; background: #e8f1ff; color: #1558a8; font-size: 18rpx; font-weight: 700; }
.list-footer { align-self: center; }
.list-end { padding: 8rpx 0 4rpx; color: $text-hint; font-size: 21rpx; text-align: center; }

/* Empty states */
.empty-state { display: flex; flex-direction: column; align-items: center; gap: 12rpx; padding: 56rpx 32rpx; border-radius: 12rpx; background: #fff; border: 1rpx dashed $border; text-align: center; }
.empty-emoji { font-size: 56rpx; }
.empty-title { color: $text-primary; font-size: 28rpx; font-weight: 800; }
.empty-hint { color: $text-secondary; font-size: 22rpx; line-height: 1.5; }

/* Acting president sheet */
.acting-sheet { display: flex; flex-direction: column; gap: 16rpx; max-height: 80vh; overflow-y: auto; background: #fff; padding: 28rpx 32rpx calc(34rpx + env(safe-area-inset-bottom)); }
.acting-sheet-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.acting-sheet-title { display: block; color: $text-primary; font-size: 34rpx; font-weight: 800; }
.acting-sheet-subtitle { display: block; margin-top: 6rpx; color: $text-secondary; font-size: 22rpx; line-height: 1.4; }
.acting-feedback { display: flex; align-items: center; gap: 8rpx; padding: 12rpx 16rpx; border-radius: 14rpx; font-size: 22rpx; line-height: 1.4; }
.acting-feedback.success { background: #edf7ee; color: #2e7d32; }
.acting-feedback.error { background: #fdecea; color: #c1121f; }
.acting-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12rpx; min-height: 220rpx; padding: 20rpx; color: $text-secondary; font-size: 23rpx; text-align: center; }
.acting-state.compact { min-height: 120rpx; padding: 12rpx; }
.acting-state-title { color: $text-primary; font-size: 27rpx; font-weight: 800; }
.acting-state-copy { color: $text-secondary; font-size: 22rpx; line-height: 1.5; }
.acting-list { display: flex; flex-direction: column; gap: 10rpx; }
.acting-person { display: flex; align-items: center; gap: 16rpx; padding: 20rpx; border-radius: 20rpx; background: $surface-container-low; border: 1rpx solid $divider; }
.acting-card-side { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 8rpx; }
.acting-avatar { width: 72rpx; height: 72rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: $primary-gradient; color: #fff; font-size: 30rpx; font-weight: 800; }
.acting-avatar.small { width: 60rpx; height: 60rpx; font-size: 25rpx; }
.acting-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.acting-name { color: $text-primary; font-size: 27rpx; font-weight: 800; }
.acting-meta { color: $text-secondary; font-size: 21rpx; line-height: 1.45; }
.acting-badge { flex-shrink: 0; padding: 6rpx 14rpx; border-radius: 999rpx; background: #fff1db; color: #a45d00; font-size: 19rpx; font-weight: 700; }
.acting-readonly { padding: 16rpx 18rpx; border-radius: 14rpx; background: $surface-container-low; color: $text-secondary; font-size: 22rpx; line-height: 1.45; }
.acting-actions { display: flex; gap: 12rpx; }
.acting-actions > * { flex: 1; }
.acting-assign-panel { display: flex; flex-direction: column; gap: 14rpx; padding: 20rpx; border-radius: 18rpx; background: #fff9f8; border: 1rpx solid rgba($primary, .18); }
.acting-assign-head { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.acting-assign-title { color: $text-primary; font-size: 25rpx; font-weight: 800; }
.acting-cancel-link { padding: 4rpx 8rpx; color: $primary; font-size: 22rpx; font-weight: 700; }
.acting-replace-note { color: #a45d00; font-size: 21rpx; line-height: 1.45; }
.acting-search-box { background: #fff; border-radius: 16rpx; }
.acting-results { display: flex; flex-direction: column; gap: 6rpx; }
.acting-results-label { color: $text-secondary; font-size: 21rpx; font-weight: 700; }
.acting-result { display: flex; align-items: center; gap: 14rpx; padding: 16rpx 4rpx; border-bottom: 1rpx solid $divider; }
.acting-result-hover { opacity: .65; }
.acting-selected-card { display: flex; align-items: center; gap: 14rpx; padding: 18rpx; border-radius: 16rpx; background: #fff; border: 1rpx solid $divider; }

</style>
