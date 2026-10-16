<script setup lang="ts">
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import UQRCode from 'uqrcodejs';
import { getActivities } from '@/app/data/api/activities.api';
import { activateAttendanceWindow, createAttendanceWindow, deactivateAttendanceWindow, extendAttendanceWindow, getActivityDetailForPresident, getSessionWindows } from '@/app/data/api/president.api';
import { buildStandardAttendanceLink, resolveQrBaseUrl } from '@/app/core/utils/attendance-links';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import type { ActivityDetailWithSessions, AttendanceWindow, PresidentActivitySession } from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';

type ActivityTab = 'ALL' | 'DRAFT' | 'PUBLISHED' | 'COMPLETED';

const { org, load } = usePresidentOrg();
const activities = ref<ActivitySummary[]>([]);
const tab = ref<ActivityTab>('ALL');
const loading = ref(false);
const detailLoading = ref(false);
const detailError = ref(false);
const priorityDetail = ref<ActivityDetailWithSessions | null>(null);
const priorityWindows = ref<AttendanceWindow[]>([]);
const attendanceDuration = ref('30');
const attendanceMode = ref<'STATIC_QR' | 'VOLUNTEER'>('STATIC_QR');
const attendanceBusy = ref(false);
const qrModules = ref<UQRCodeModule[][]>([]);
const qrUrl = ref('');
const qrVisible = ref(false);
const more = ref(true);
let skip = 0;

const today = computed(() => startOfDay(new Date()));
const priorityActivity = computed(() => choosePriorityActivity(activities.value));
const prioritySession = computed(() => choosePrioritySession(priorityDetail.value?.sessions ?? []));
const prioritySessionIsToday = computed(() => Boolean(prioritySession.value && isSameDay(new Date(prioritySession.value.start_time), new Date())));
const activePriorityWindow = computed(() => priorityWindows.value.find((item: AttendanceWindow) => item.is_active));
const displayedPriorityWindow = computed(() => activePriorityWindow.value ?? priorityWindows.value[0] ?? null);
const priorityAction = computed(() => {
  if (!prioritySession.value) return priorityActivity.value?.status === 'DRAFT' ? 'Continue setup' : 'Open management';
  if (prioritySession.value.status === 'COMPLETED') return 'View attendance';
  if (activePriorityWindow.value) return 'Manage attendance';
  return prioritySessionIsToday.value ? 'Open attendance' : 'Prepare attendance';
});

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function isSameDay(first: Date, second: Date): boolean {
  return startOfDay(first) === startOfDay(second);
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
  const active = sessions.find((session) => session.status === 'IN_PROGRESS');
  if (active) return active;
  const upcoming = sessions
    .filter((session) => session.status !== 'COMPLETED' && session.status !== 'CANCELLED')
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

async function fetchPriorityDetail() {
  if (!priorityActivity.value) return;
  detailLoading.value = true;
  detailError.value = false;
  priorityDetail.value = null;
  priorityWindows.value = [];
  try {
    priorityDetail.value = await getActivityDetailForPresident(priorityActivity.value.id);
    if (prioritySession.value) priorityWindows.value = await getSessionWindows(prioritySession.value.id);
  } catch (error) {
    detailError.value = true;
    handlePresidentApiError(error);
  } finally {
    detailLoading.value = false;
  }
}

function publicBaseUrl(): string {
  const configured = (import.meta.env.VITE_ATTENDANCE_PUBLIC_BASE_URL as string | undefined) ?? '';
  return resolveQrBaseUrl(configured, typeof window === 'undefined' ? '' : window.location.origin);
}

function renderQr(windowItem: AttendanceWindow) {
  qrUrl.value = buildStandardAttendanceLink(publicBaseUrl(), windowItem.qr_token);
  try {
    const qr = new UQRCode();
    qr.data = qrUrl.value;
    qr.size = 240;
    qr.margin = 2;
    qr.foregroundColor = '#1A1A2E';
    qr.backgroundColor = '#FFFFFF';
    qr.make();
    qrModules.value = qr.modules;
    qrVisible.value = true;
  } catch {
    qrModules.value = [];
    uni.showToast({ title: 'QR failed to render', icon: 'none' });
  }
}

async function refreshPriorityWindows() {
  if (!prioritySession.value) return;
  priorityWindows.value = await getSessionWindows(prioritySession.value.id);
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
  const now = Date.now();
  const sessionIsInProgress = now >= sessionStart.getTime() && now < sessionEnd.getTime();
  const opensAt = sessionIsInProgress ? new Date(now) : sessionStart;
  const closesAt = new Date(Math.min(opensAt.getTime() + duration * 60 * 1000, sessionEnd.getTime()));
  if (closesAt <= opensAt) {
    uni.showToast({ title: 'This session has already ended', icon: 'none' });
    return;
  }
  attendanceBusy.value = true;
  try {
    // Backend enforces exclusive modes: live sends duration only, scheduled sends times only.
    await createAttendanceWindow(prioritySession.value.id, sessionIsInProgress
      ? { is_live: true, duration_minutes: duration, attendance_mode: attendanceMode.value }
      : { is_live: false, opens_at: opensAt.toISOString(), closes_at: closesAt.toISOString(), attendance_mode: attendanceMode.value });
    await refreshPriorityWindows();
    uni.showToast({ title: 'Attendance window created', icon: 'success' });
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not create window', icon: 'none' });
  } finally {
    attendanceBusy.value = false;
  }
}

async function togglePriorityWindow(windowItem: AttendanceWindow) {
  attendanceBusy.value = true;
  try {
    if (windowItem.is_active) await deactivateAttendanceWindow(windowItem.id);
    else await activateAttendanceWindow(windowItem.id);
    await refreshPriorityWindows();
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not update window', icon: 'none' });
  } finally {
    attendanceBusy.value = false;
  }
}

function extendPriorityWindow(windowItem: AttendanceWindow) {
  uni.showModal({
    title: 'Extend attendance window',
    editable: true,
    placeholderText: 'Additional minutes (1-120)',
    content: '30',
    success: (result) => {
      if (!result.confirm) return;
      const minutes = Number(result.content);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) {
        uni.showToast({ title: 'Enter 1-120 minutes', icon: 'none' });
        return;
      }
      attendanceBusy.value = true;
      void extendAttendanceWindow(windowItem.id, minutes)
        .then(refreshPriorityWindows)
        .catch((error) => { if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not extend window', icon: 'none' }); })
        .finally(() => { attendanceBusy.value = false; });
    },
  });
}

async function fetchActivities(reset = false) {
  if (!org.value || loading.value || (!more.value && !reset)) return;
  if (reset) { skip = 0; more.value = true; activities.value = []; priorityDetail.value = null; }
  loading.value = true;
  try {
    const items = await getActivities({ org_id: org.value.orgId, status: tab.value === 'ALL' ? undefined : tab.value, skip, limit: 20 });
    activities.value.push(...items);
    skip += items.length;
    more.value = items.length === 20;
    await fetchPriorityDetail();
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Failed to load activities', icon: 'none' });
  } finally {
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
async function init() { if (!await load()) return bounceOutOfPresidentArea(); await fetchActivities(true); }
function selectTab(nextTab: ActivityTab) { tab.value = nextTab; void fetchActivities(true); }

onLoad(init);
onPullDownRefresh(() => fetchActivities(true));
</script>

<template>
  <view class="page">
    <view class="head">
      <view>
        <text class="eyebrow">{{ org?.orgName || 'Organization' }}</text>
        <text class="title">President dashboard</text>
      </view>
      <up-button type="primary" size="small" icon="plus" @click="createActivity">Create</up-button>
    </view>

    <up-loading-icon v-if="loading && !activities.length" mode="circle" />

    <template v-else>
      <view v-if="priorityActivity" class="priority-section">
        <view class="section-heading">
          <view><text class="section-kicker">Today’s management</text><text class="section-title">{{ prioritySessionIsToday ? 'Happening today' : 'Next up' }}</text></view>
          <text class="section-count">{{ activities.length }} activities</text>
        </view>
        <view class="priority-card">
          <view class="priority-card-head"><view><text class="priority-title">{{ priorityActivity.title }}</text><text class="muted">{{ priorityActivity.category || priorityActivity.type }} · {{ priorityActivity.current_participants }}{{ priorityActivity.max_participants ? ` / ${priorityActivity.max_participants}` : '' }} participants</text></view><text class="status-badge" :class="priorityActivity.status.toLowerCase()">{{ statusLabel(priorityActivity.status) }}</text></view>
          <view v-if="detailLoading" class="priority-loading"><up-loading-icon mode="circle" /><text>Loading session controls...</text></view>
          <view v-else-if="detailError" class="priority-error"><text>Session controls are unavailable right now.</text><up-button size="mini" :plain="true" @click="fetchPriorityDetail">Retry</up-button></view>
          <template v-else-if="prioritySession">
            <view class="session-highlight"><view class="session-icon"><up-icon name="calendar" color="#fff" size="24" /></view><view class="session-copy"><text class="session-label">Session {{ prioritySession.session_number }} · {{ prioritySession.status === 'IN_PROGRESS' ? 'In progress' : prioritySession.status === 'COMPLETED' ? 'Completed' : 'Scheduled' }}</text><text class="session-time">{{ formatSessionTime(prioritySession) }}</text><text class="muted">{{ prioritySession.location || 'Location to be announced' }}</text></view></view>
            <view v-if="activePriorityWindow" class="live-note"><view class="live-dot" /><text>Attendance window is live</text></view>
            <view v-if="prioritySession.status !== 'COMPLETED'" class="attendance-panel">
              <view class="panel-heading"><view><text class="panel-title">Attendance window</text><text class="muted">{{ displayedPriorityWindow ? (displayedPriorityWindow.is_active ? 'Students can attend now' : 'Window is ready to activate') : 'Create a window for this session' }}</text></view><text v-if="displayedPriorityWindow" class="window-status" :class="{ live: displayedPriorityWindow.is_active }">{{ displayedPriorityWindow.is_active ? 'Active' : 'Inactive' }}</text></view>
              <template v-if="displayedPriorityWindow">
                <view class="window-details"><text>Window {{ displayedPriorityWindow.window_number }}</text><text>{{ displayedPriorityWindow.opens_at }} → {{ displayedPriorityWindow.closes_at || 'Open ended' }}</text></view>
                <view class="window-actions"><up-button size="small" type="primary" :loading="attendanceBusy" @click="togglePriorityWindow(displayedPriorityWindow)">{{ displayedPriorityWindow.is_active ? 'Deactivate' : 'Activate' }}</up-button><up-button size="small" :plain="true" :disabled="attendanceBusy" @click="extendPriorityWindow(displayedPriorityWindow)">Extend</up-button><up-button size="small" :plain="true" :disabled="attendanceBusy" @click="renderQr(displayedPriorityWindow)">Show QR</up-button></view>
              </template>
              <template v-else>
                <view class="window-form"><view class="duration-field"><text class="field-label">Duration</text><up-input v-model="attendanceDuration" type="number" border="surround" /></view><view class="mode-field"><text class="field-label">Mode</text><view class="mode-options"><view class="mode-option" :class="{ selected: attendanceMode === 'STATIC_QR' }" @click="attendanceMode = 'STATIC_QR'"><up-icon name="scan" size="18" color="#E63946" /><text>Static QR</text></view><view class="mode-option" :class="{ selected: attendanceMode === 'VOLUNTEER' }" @click="attendanceMode = 'VOLUNTEER'"><up-icon name="account" size="18" color="#E63946" /><text>Volunteer</text></view></view></view></view>
                <up-button type="primary" :loading="attendanceBusy" @click="createPriorityWindow">Create attendance window</up-button>
              </template>
            </view>
          </template>
          <view v-else class="no-session"><text>No sessions scheduled yet.</text><text class="muted">Add a session before publishing this activity.</text></view>
          <view class="priority-actions"><up-button type="primary" @click="openPrioritySession">{{ priorityAction }}</up-button><up-button :plain="true" @click="openActivity(priorityActivity.id)">Manage activity</up-button></view>
        </view>
      </view>

      <view class="activity-section">
        <view class="section-heading"><view><text class="section-kicker">Your activities</text><text class="section-title">All activities</text></view><text class="section-count">{{ activities.length }}</text></view>
        <scroll-view scroll-x class="tabs"><view v-for="item in [['ALL','All'],['DRAFT','Draft'],['PUBLISHED','Published'],['COMPLETED','Past']]" :key="item[0]" class="tab" :class="{ active: tab === item[0] }" @click="selectTab(item[0] as ActivityTab)">{{ item[1] }}</view></scroll-view>
        <up-empty v-if="!activities.length" mode="list" text="No activities in this view" />
        <view v-for="item in activities" v-else :key="item.id" class="activity-row" @click="openActivity(item.id)">
          <view class="activity-row-main"><view class="row-top"><text class="row-title">{{ item.title }}</text><text class="status-badge small" :class="item.status.toLowerCase()">{{ statusLabel(item.status) }}</text></view><text class="muted">{{ formatDate(item.start_date || item.registration_open) }} · {{ item.category || item.type }}</text><text class="muted">{{ item.current_participants }}{{ item.max_participants ? ` / ${item.max_participants}` : '' }} participants{{ item.location ? ` · ${item.location}` : '' }}</text></view><up-icon name="arrow-right" color="#999" />
        </view>
        <up-loading-icon v-if="loading && activities.length" mode="circle" />
      </view>
    </template>
    <view v-if="qrVisible && qrModules.length" class="qr-overlay" @click="qrVisible = false">
      <view class="qr-overlay-card" @click.stop>
        <view class="qr-grid qr-grid-large"><view v-for="(row, rowIndex) in qrModules" :key="rowIndex" class="qr-row"><view v-for="(module, moduleIndex) in row" :key="`${rowIndex}-${moduleIndex}`" class="qr-cell" :class="{ 'qr-cell-dark': module.isBlack }" /></view></view>
        <text class="qr-url">{{ qrUrl }}</text>
        <text class="muted">Tap outside to close</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.page { min-height: 100vh; background: $background; padding: 30rpx 32rpx 48rpx; display: flex; flex-direction: column; gap: 28rpx; }
.head, .priority-card-head, .row-top, .section-heading { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.head { align-items: flex-start; }.eyebrow, .muted, .section-count { display: block; color: $text-secondary; font-size: 22rpx; }.title { display: block; margin-top: 6rpx; color: $text-primary; font-size: 40rpx; font-weight: 800; }.section-heading { align-items: flex-end; }.section-kicker { display: block; color: $primary; font-size: 22rpx; font-weight: 700; text-transform: uppercase; letter-spacing: 1rpx; }.section-title { display: block; margin-top: 4rpx; color: $text-primary; font-size: 30rpx; font-weight: 800; }
.priority-card { padding: 26rpx; background: #fff; border: 2rpx solid rgba(230, 57, 70, .12); border-radius: 26rpx; box-shadow: 0 12rpx 28rpx rgba(230, 57, 70, .1); }.priority-title { display: block; max-width: 460rpx; color: $text-primary; font-size: 32rpx; font-weight: 800; }.status-badge { flex-shrink: 0; padding: 8rpx 14rpx; border-radius: 999rpx; background: #fff1db; color: #a45d00; font-size: 20rpx; font-weight: 700; }.status-badge.published { background: #e9f7ec; color: #2e7d32; }.status-badge.completed { background: #f0f0f0; color: $text-secondary; }.status-badge.draft { background: #fff1db; color: #a45d00; }.status-badge.small { padding: 5rpx 10rpx; font-size: 18rpx; }.session-highlight { display: flex; align-items: center; gap: 16rpx; margin: 24rpx 0 18rpx; padding: 18rpx; border-radius: 18rpx; background: linear-gradient(135deg, #fff4f3, #fff9f0); }.session-icon { width: 58rpx; height: 58rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 16rpx; background: $primary-gradient; }.session-copy { min-width: 0; }.session-label, .session-time { display: block; color: $text-primary; }.session-label { font-size: 23rpx; font-weight: 700; }.session-time { margin: 4rpx 0; font-size: 27rpx; font-weight: 800; }.live-note { display: flex; align-items: center; gap: 10rpx; margin-bottom: 18rpx; color: #2e7d32; font-size: 22rpx; font-weight: 700; }.live-dot { width: 14rpx; height: 14rpx; border-radius: 50%; background: $success; box-shadow: 0 0 0 6rpx rgba(76,175,80,.14); }.no-session { display: flex; flex-direction: column; gap: 6rpx; margin: 24rpx 0; }.priority-actions { display: flex; gap: 14rpx; }.priority-actions > * { flex: 1; }.priority-loading, .priority-error { display: flex; align-items: center; gap: 12rpx; margin: 24rpx 0; color: $text-secondary; font-size: 22rpx; }.priority-error { justify-content: space-between; }.activity-section { display: flex; flex-direction: column; gap: 18rpx; }.tabs { width: 100%; white-space: nowrap; }.tab { display: inline-flex; margin-right: 12rpx; padding: 14rpx 24rpx; border-radius: 999rpx; background: #ececec; color: $text-secondary; font-size: 23rpx; }.tab.active { background: $primary-gradient; color: #fff; font-weight: 700; }.activity-row { display: flex; align-items: center; gap: 18rpx; padding: 22rpx 4rpx; border-bottom: 1rpx solid $divider; }.activity-row-main { min-width: 0; flex: 1; }.row-title { max-width: 470rpx; overflow: hidden; color: $text-primary; font-size: 27rpx; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }.row-top { align-items: flex-start; margin-bottom: 8rpx; }.activity-row .muted { overflow: hidden; margin-top: 5rpx; text-overflow: ellipsis; white-space: nowrap; }
.attendance-panel { padding: 20rpx; border: 2rpx solid #f3d6d4; border-radius: 20rpx; background: #fffafa; }.panel-heading, .window-details, .window-actions, .window-form { display: flex; gap: 12rpx; }.panel-heading, .window-details { align-items: center; justify-content: space-between; }.panel-title { display: block; color: $text-primary; font-size: 27rpx; font-weight: 800; }.window-status { padding: 6rpx 12rpx; border-radius: 999rpx; background: #f0f0f0; color: $text-secondary; font-size: 19rpx; font-weight: 700; }.window-status.live { background: #e9f7ec; color: #2e7d32; }.window-details { margin: 18rpx 0; color: $text-secondary; font-size: 21rpx; }.window-actions > * { flex: 1; }.window-form { align-items: flex-end; margin: 20rpx 0; }.duration-field { width: 150rpx; flex-shrink: 0; }.mode-field { min-width: 0; flex: 1; }.field-label { display: block; margin-bottom: 8rpx; color: $text-primary; font-size: 21rpx; font-weight: 700; }.mode-options { display: flex; gap: 8rpx; }.mode-option { display: flex; align-items: center; gap: 6rpx; min-width: 0; flex: 1; padding: 16rpx 10rpx; border: 2rpx solid #eee; border-radius: 14rpx; color: $text-secondary; font-size: 19rpx; }.mode-option.selected { border-color: $primary; background: #fff0ef; color: $primary; font-weight: 700; }.qr-overlay { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .82); }.qr-overlay-card { max-width: 86vw; padding: 28rpx; border-radius: 24rpx; background: #fff; display: flex; flex-direction: column; align-items: center; gap: 16rpx; }.qr-grid { display: flex; flex-direction: column; padding: 12rpx; background: #fff; }.qr-row { display: flex; height: 8rpx; }.qr-cell { width: 8rpx; height: 8rpx; background: #fff; }.qr-cell-dark { background: #1a1a2e; }.qr-grid-large .qr-row { height: 14rpx; }.qr-grid-large .qr-cell { width: 14rpx; height: 14rpx; }.qr-url { max-width: 70vw; overflow: hidden; color: $text-secondary; font-size: 18rpx; text-overflow: ellipsis; white-space: nowrap; }
</style>
