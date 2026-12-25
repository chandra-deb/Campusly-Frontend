<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import {
    activateAttendanceWindow,
    createAttendanceWindow,
    deactivateAttendanceWindow,
    deleteAttendanceWindow,
    extendAttendanceWindow,
    getActivityDetailForPresident,
    getSessionWindows,
} from '@/app/data/api/president.api';
import type { AttendanceWindow, PresidentActivitySession } from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import {
    bounceOutOfPresidentArea,
    handlePresidentApiError,
    usePresidentOrg,
} from '../composables/use-president-org';
import {
    buildAttendanceWindowPayload,
    combineSessionDateAndTime,
    defaultScheduledStart,
    findOverlappingWindow,
    sessionPhase,
    validateScheduledWindow,
    windowPhase,
    type WindowMode,
    type WindowSchedule,
} from '../utils/attendance-window';

const { load, hasPower } = usePresidentOrg();
const canManageWindows = computed(() => hasPower('attendance.manage'));
const canReadStats = computed(() => hasPower('attendance.read_stats'));
const canOpenRoster = computed(() => canReadStats.value && hasPower('registration.read'));
const windows = ref<AttendanceWindow[]>([]);
const session = ref<PresidentActivitySession | null>(null);
const windowsLoading = ref(true);
const sessionLoading = ref(true);
const now = ref(Date.now());
const showWindowForm = ref(false);
const windowMode = ref<WindowMode>('live');
const windowDuration = ref('30');
const scheduledStartTime = ref('');
const showStartTimePicker = ref(false);
const startTimePickerValue = ref('09:00');
const savingWindow = ref(false);

const durationPresets = [15, 30, 60];

let sessionId = 0;
let activityId = 0;
let clockTimer: ReturnType<typeof setInterval> | null = null;

const phase = computed(() => (session.value ? sessionPhase(session.value, now.value) : 'upcoming'));
const phaseLabel = computed(() => (phase.value === 'live' ? 'In progress' : phase.value === 'past' ? 'Ended' : 'Upcoming'));
const canStartNow = computed(() => phase.value === 'live');
const durationMinutes = computed(() => Number(windowDuration.value));
const durationValid = computed(() => Number.isInteger(durationMinutes.value) && durationMinutes.value >= 1 && durationMinutes.value <= 60);
const scheduledStartAt = computed(() => (session.value ? combineSessionDateAndTime(session.value.start_time, scheduledStartTime.value) : null));
const scheduledEndAt = computed(() => {
    const startAt = scheduledStartAt.value;
    return startAt ? new Date(startAt.getTime() + durationMinutes.value * 60_000) : null;
});
const liveEndAt = computed(() => new Date(now.value + durationMinutes.value * 60_000));

const windowFormError = computed(() => {
    if (!durationValid.value) return 'Enter a duration from 1 to 60 minutes.';
    if (!session.value) return 'Session details are unavailable.';
    if (phase.value === 'past') return 'This session has ended. New attendance windows cannot be created.';

    if (windowMode.value === 'live') {
        if (!canStartNow.value) return 'Start now is available while the session is in progress.';
        const overlap = findOverlappingWindow(new Date(now.value), liveEndAt.value, windows.value);
        return overlap ? overlapMessage(overlap) : '';
    }

    const opensAt = scheduledStartAt.value;
    const closesAt = scheduledEndAt.value;
    if (!opensAt || !closesAt) return 'Choose a valid start time.';
    return validateScheduledWindow({
        opensAt,
        closesAt,
        nowMs: now.value,
        windows: windows.value,
    });
});

const canCreateWindow = computed(() => Boolean(session.value) && durationValid.value && !windowFormError.value);
const sessionDateLabel = computed(() => (session.value ? formatSessionDate(session.value.start_time) : 'the session date'));
const windowSummary = computed(() => {
    if (windowMode.value === 'live') {
        if (!durationValid.value) return 'Choose a duration to see when the window closes.';
        return `Opens immediately · Closes at ${formatTime(liveEndAt.value)}.`;
    }

    const startAt = scheduledStartAt.value;
    const endAt = scheduledEndAt.value;
    if (!startAt || !endAt || !durationValid.value) return 'Choose a start time and duration.';
    const sameDay = startAt.toDateString() === endAt.toDateString();
    const closeLabel = sameDay ? formatTime(endAt) : `${formatDate(endAt)} at ${formatTime(endAt)}`;
    return `Opens ${formatDate(startAt)} at ${formatTime(startAt)} · Closes ${closeLabel}.`;
});

function formatDate(value: Date | string): string {
    const date = typeof value === 'string' ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) return 'Invalid date';
    return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(value: Date | string): string {
    const date = typeof value === 'string' ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatSessionDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatWindowRange(windowItem: WindowSchedule): string {
    const opensAt = new Date(windowItem.opens_at);
    if (Number.isNaN(opensAt.getTime())) return 'Times to be announced';

    const closesAt = windowItem.closes_at ? new Date(windowItem.closes_at) : null;
    const validClose = closesAt && !Number.isNaN(closesAt.getTime());
    const sameDay = validClose && opensAt.toDateString() === closesAt.toDateString();
    const isToday = opensAt.toDateString() === new Date(now.value).toDateString();
    const dayPrefix = isToday ? '' : `${opensAt.toLocaleDateString([], { month: 'short', day: 'numeric' })}, `;
    const closeLabel = validClose
        ? sameDay ? formatTime(closesAt) : `${formatDate(closesAt)} at ${formatTime(closesAt)}`
        : 'Open ended';
    return `${dayPrefix}${formatTime(opensAt)} → ${closeLabel}`;
}

function overlapMessage(windowItem: WindowSchedule): string {
    return `Overlaps Window ${windowItem.window_number} (${formatWindowRange(windowItem)}). Choose a different time.`;
}

function windowStatus(windowItem: WindowSchedule): { label: string; className: string } {
    const currentPhase = windowPhase(windowItem, now.value);
    if (currentPhase === 'live') return { label: 'Live', className: 'live' };
    if (currentPhase === 'scheduled') return { label: 'Scheduled', className: 'scheduled' };
    if (currentPhase === 'stopped') return { label: 'Inactive', className: 'stopped' };
    return { label: 'Closed', className: 'closed' };
}

async function refresh() {
    windowsLoading.value = true;
    try {
        windows.value = await getSessionWindows(sessionId);
    } catch (error) {
        if (!await handlePresidentApiError(error)) {
            uni.showToast({ title: 'Failed to load windows', icon: 'none' });
        }
    } finally {
        windowsLoading.value = false;
    }
}

async function loadSession() {
    sessionLoading.value = true;
    try {
        const detail = await getActivityDetailForPresident(activityId);
        session.value = detail.sessions.find((item) => item.id === sessionId) ?? null;
        if (!session.value) {
            uni.showToast({ title: 'Session details not found', icon: 'none' });
        }
    } catch (error) {
        if (!await handlePresidentApiError(error)) {
            uni.showToast({ title: 'Failed to load session', icon: 'none' });
        }
    } finally {
        sessionLoading.value = false;
    }
}

async function mutate(action: () => Promise<void>) {
    if (!canManageWindows.value) return;
    try {
        await action();
        await refresh();
    } catch (error) {
        if (!await handlePresidentApiError(error)) {
            uni.showToast({ title: 'Action failed', icon: 'none' });
        }
    }
}

function pickDuration(minutes: number) {
    windowDuration.value = String(minutes);
}

function openWindowForm() {
    if (!canManageWindows.value) return;
    if (!session.value) {
        uni.showToast({ title: 'Session details are unavailable', icon: 'none' });
        return;
    }
    if (phase.value === 'past') {
        uni.showToast({ title: 'This session has ended', icon: 'none' });
        return;
    }

    windowMode.value = canStartNow.value ? 'live' : 'scheduled';
    windowDuration.value = '30';
    scheduledStartTime.value = defaultScheduledStart(session.value, now.value);
    startTimePickerValue.value = scheduledStartTime.value || '09:00';
    showWindowForm.value = true;
}

function selectWindowMode(mode: WindowMode) {
    if (mode === 'live' && !canStartNow.value) {
        uni.showToast({ title: 'Start now is available during the session', icon: 'none' });
        return;
    }
    windowMode.value = mode;
    if (mode === 'scheduled' && !scheduledStartTime.value && session.value) {
        scheduledStartTime.value = defaultScheduledStart(session.value, now.value);
    }
}

function openStartTimePicker() {
    startTimePickerValue.value = scheduledStartTime.value || '09:00';
    showStartTimePicker.value = true;
}

function confirmStartTimePicker() {
    scheduledStartTime.value = startTimePickerValue.value;
    showStartTimePicker.value = false;
}

async function createWindow() {
    if (!canCreateWindow.value) return;
    savingWindow.value = true;
    try {
        const payload = buildAttendanceWindowPayload({
            mode: windowMode.value,
            durationMinutes: durationMinutes.value,
            opensAt: scheduledStartAt.value ?? undefined,
            closesAt: scheduledEndAt.value ?? undefined,
        });
        await createAttendanceWindow(sessionId, payload);
        showWindowForm.value = false;
        await refresh();
        uni.showToast({ title: 'Attendance window created', icon: 'success' });
    } catch (error) {
        if (!await handlePresidentApiError(error)) {
            uni.showToast({ title: 'Could not create window', icon: 'none' });
        }
    } finally {
        savingWindow.value = false;
    }
}

function extendWindow(windowItem: AttendanceWindow) {
    if (!canManageWindows.value) return;
    uni.showModal({
        title: 'Extend window',
        editable: true,
        placeholderText: 'Additional minutes (1-120)',
        content: '30',
        success: (result) => {
            if (!result.confirm) return;
            const minutes = Number(result.content);
            if (!Number.isFinite(minutes) || minutes < 1 || minutes > 120) {
                uni.showToast({ title: 'Enter 1-120 minutes', icon: 'none' });
                return;
            }
            void mutate(() => extendAttendanceWindow(windowItem.id, minutes));
        },
    });
}

function confirmDelete(windowItem: AttendanceWindow) {
    if (!canManageWindows.value) return;
    uni.showModal({
        title: 'Delete window?',
        content: 'This cannot be undone.',
        success: (result) => {
            if (result.confirm) {
                void mutate(() => deleteAttendanceWindow(windowItem.id));
            }
        },
    });
}

function goRoster() {
    if (!canOpenRoster.value) return;
    uni.navigateTo({
        url: `${toPageUrl(APP_ROUTES.PRESIDENT_ROSTER)}?activityId=${activityId}`,
    });
}

function goStats() {
    if (!canReadStats.value) return;
    uni.navigateTo({
        url: `${toPageUrl(APP_ROUTES.PRESIDENT_SESSION_STATS)}?activityId=${activityId}&sessionId=${sessionId}`,
    });
}

function goShift() {
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}&activityId=${activityId}` });
}

onLoad(async (query) => {
    sessionId = Number(query?.sessionId);
    activityId = Number(query?.activityId);
    clockTimer = setInterval(() => { now.value = Date.now(); }, 30_000);
    if (!await load()) {
        bounceOutOfPresidentArea();
        return;
    }
    await Promise.all([loadSession(), refresh()]);
});

onUnload(() => {
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = null;
});
</script>

<template>
    <view class="page">
        <view class="head">
            <view class="heading-copy">
                <text class="eyebrow">SESSION DETAILS</text>
                <text class="title">Session {{ session?.session_number ?? sessionId }}</text>
            </view>
            <text v-if="session" class="tag" :class="`tag-${phase}`">{{ phaseLabel }}</text>
        </view>

        <view class="links">
            <up-button v-if="canManageWindows" size="small" type="primary" :disabled="!session || phase === 'past' || windowsLoading" @click="openWindowForm">Add window</up-button>
            <up-button v-if="canOpenRoster" size="small" :plain="true" @click="goRoster">Roster</up-button>
            <up-button v-if="canReadStats" size="small" :plain="true" @click="goStats">Stats</up-button>
        </view>

        <view v-if="sessionLoading" class="card inline-loading">Loading session…</view>
        <view v-else-if="!session" class="card empty-card">
            <text class="section">Session unavailable</text>
            <text class="muted">We could not load this session's schedule. Return to the activity and try again.</text>
        </view>
        <view v-else class="card session-card">
            <view class="session-date-row">
                <text class="session-date">{{ formatSessionDate(session.start_time) }}</text>
                <text class="session-time">{{ formatTime(session.start_time) }}–{{ formatTime(session.end_time) }}</text>
            </view>
            <text class="session-location">{{ session.location || 'Location to be announced' }}</text>
            <text v-if="phase === 'past'" class="hint">Ended · Attendance windows are read-only.</text>
            <text v-else-if="phase === 'upcoming'" class="hint">Schedule a window now; it can start when the session begins.</text>
            <text v-else class="hint">In progress · Start a window now or schedule one for later.</text>
        </view>

        <view class="section-head">
            <view>
                <text class="section-title">Attendance windows</text>
                <text class="section-hint">{{ windows.length }} created</text>
            </view>
        </view>

        <view v-if="windowsLoading" class="inline-loading">Loading windows…</view>
        <up-empty v-else-if="!windows.length" mode="list" text="No attendance windows yet" />

        <view v-for="windowItem in windows" :key="windowItem.id" class="card">
            <view class="row">
                <text class="section">Window {{ windowItem.window_number }}</text>
                <text class="tag" :class="`tag-${windowStatus(windowItem).className}`">{{ windowStatus(windowItem).label }}</text>
            </view>
            <text class="muted">{{ formatWindowRange(windowItem) }}</text>
            <view v-if="canManageWindows" class="actions">
                <up-button
                    size="small"
                    type="primary"
                    @click="mutate(() => windowItem.is_active
                        ? deactivateAttendanceWindow(windowItem.id)
                        : activateAttendanceWindow(windowItem.id))"
                >
                    {{ windowItem.is_active ? 'Deactivate' : 'Activate' }}
                </up-button>
                <up-button size="small" :plain="true" @click="extendWindow(windowItem)">
                    Extend
                </up-button>
                <up-button size="small" :plain="true" @click="goShift">
                    Show QR
                </up-button>
                <up-button size="small" type="error" :plain="true" @click="confirmDelete(windowItem)">
                    Delete
                </up-button>
            </view>
        </view>

        <up-popup v-model:show="showWindowForm" mode="bottom" round="16">
            <view class="sheet">
                <view class="sheet-head">
                    <view>
                        <text class="section">New attendance window</text>
                        <text class="section-hint">Choose when students can check in.</text>
                    </view>
                    <up-icon name="close" color="#909193" size="20" @click="showWindowForm = false" />
                </view>

                <view v-if="session" class="context-card">
                    <text class="context-title">Session {{ session.session_number }} · {{ phaseLabel }}</text>
                    <text class="context-line">{{ formatSessionDate(session.start_time) }}</text>
                    <text class="context-line">{{ formatTime(session.start_time) }}–{{ formatTime(session.end_time) }}{{ session.location ? ` · ${session.location}` : '' }}</text>
                </view>

                <view class="mode-toggle">
                    <view class="mode-option" :class="{ active: windowMode === 'live', disabled: !canStartNow }" @click="selectWindowMode('live')">
                        <text class="mode-title">Start now</text>
                        <text class="mode-hint">{{ canStartNow ? 'Open immediately' : 'Available during the session' }}</text>
                    </view>
                    <view class="mode-option" :class="{ active: windowMode === 'scheduled' }" @click="selectWindowMode('scheduled')">
                        <text class="mode-title">Schedule</text>
                        <text class="mode-hint">Open later on the session date</text>
                    </view>
                </view>

                <view class="field-group">
                    <text class="field-caption">Duration</text>
                    <view class="duration-chips">
                        <view
                            v-for="preset in durationPresets"
                            :key="preset"
                            class="duration-chip"
                            :class="{ selected: durationMinutes === preset }"
                            @click="pickDuration(preset)"
                        >
                            {{ preset }} min
                        </view>
                    </view>
                    <up-input v-model="windowDuration" type="number" border="surround" placeholder="Custom minutes (1–60)" />
                </view>

                <view v-if="windowMode === 'scheduled'" class="field-group">
                    <text class="field-caption">Starts</text>
                    <view class="picker-field" @click="openStartTimePicker">
                        <text class="picker-value" :class="{ placeholder: !scheduledStartTime }">{{ scheduledStartTime || 'Choose time' }}</text>
                        <up-icon name="clock" color="#667085" />
                    </view>
                    <text class="field-note">Scheduled windows use the session date: {{ sessionDateLabel }}.</text>
                </view>

                <view class="summary-card" :class="{ 'summary-error': windowFormError }">
                    <text class="summary-title">{{ windowMode === 'live' ? 'Starts immediately' : 'Scheduled window' }}</text>
                    <text class="summary-line">{{ windowSummary }}</text>
                    <text v-if="windowFormError" class="summary-line error-note">{{ windowFormError }}</text>
                </view>

                <view class="form-actions">
                    <up-button :plain="true" :disabled="savingWindow" @click="showWindowForm = false">Cancel</up-button>
                    <up-button type="primary" :disabled="!canCreateWindow || savingWindow" :loading="savingWindow" @click="createWindow">
                        {{ windowMode === 'live' ? 'Start window' : 'Schedule window' }}
                    </up-button>
                </view>
            </view>
        </up-popup>

        <up-datetime-picker
            v-model:show="showStartTimePicker"
            v-model="startTimePickerValue"
            mode="time"
            title="Window start time"
            @confirm="confirmStartTimePicker"
        />
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; background: $background; padding: calc(24rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 24rpx calc(44rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))); display: flex; flex-direction: column; gap: 16rpx; box-sizing: border-box; }
.head, .section-head, .row, .links, .actions, .sheet-head, .mode-toggle { display: flex; gap: 12rpx; align-items: center; }
.head, .section-head, .row, .sheet-head { justify-content: space-between; }
.heading-copy { display: flex; flex-direction: column; gap: 2rpx; min-width: 0; }
.eyebrow { color: $text-secondary; font-size: 18rpx; font-weight: 700; letter-spacing: 2rpx; }
.title { color: $text-primary; font-size: 34rpx; line-height: 1.2; font-weight: 800; }
.section-title { display: block; color: $text-primary; font-weight: 750; font-size: 28rpx; }
.section { font-weight: 700; font-size: 27rpx; }
.section-hint { display: block; color: $text-secondary; font-size: 20rpx; margin-top: 2rpx; }
.muted, .hint, .inline-loading { display: block; color: $text-secondary; font-size: 21rpx; }
.hint { margin-top: 0; line-height: 1.4; }
.card { background: #fff; border-radius: $radius-md; padding: 20rpx; display: flex; flex-direction: column; gap: 10rpx; box-shadow: $shadow-ambient; }
.empty-card { align-items: flex-start; }
.links { gap: 8rpx; }
.links :deep(.u-button) { flex: 1; margin: 0; }
.actions { flex-wrap: wrap; gap: 8rpx; }
.actions :deep(.u-button) { flex: 1 1 calc(50% - 8rpx); margin: 0; }
.tag { flex-shrink: 0; font-size: 19rpx; font-weight: 650; padding: 6rpx 12rpx; border-radius: 20rpx; background: #f1f5f9; color: #64748b; }
.tag-live { background: #e7f7ee; color: #16834a; }
.tag-upcoming, .tag-scheduled { background: #eef4ff; color: #1d4ed8; }
.tag-past, .tag-closed, .tag-stopped { background: #f2f2f2; color: #737373; }
.session-card { gap: 7rpx; border-left: 6rpx solid $primary; }
.session-date-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12rpx; }
.session-date { color: $text-primary; font-size: 24rpx; font-weight: 750; }
.session-time { flex-shrink: 0; color: $primary; font-size: 22rpx; font-weight: 700; }
.session-location { color: $text-secondary; font-size: 21rpx; }
.section-head { margin-top: 2rpx; }

.sheet {
    background: #fff;
    border-radius: 24rpx 24rpx 0 0;
    padding: 24rpx;
    padding-bottom: calc(24rpx + env(safe-area-inset-bottom));
    max-height: 88vh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 18rpx;
}

.sheet-head { align-items: flex-start; }
.sheet-head > view { display: flex; flex-direction: column; gap: 4rpx; }

.context-card,
.summary-card {
    display: flex;
    flex-direction: column;
    gap: 6rpx;
    padding: 18rpx 20rpx;
    border-radius: 16rpx;
    background: #f4f7fb;
}

.context-title,
.summary-title {
    color: #344054;
    font-size: 22rpx;
    font-weight: 700;
}

.context-line,
.summary-line,
.field-note,
.error-note {
    color: $text-secondary;
    font-size: 21rpx;
    line-height: 1.45;
}

.summary-error { background: #fff4f2; }
.error-note { color: #b42318; }

.mode-toggle { gap: 12rpx; }
.mode-option {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4rpx;
    padding: 18rpx 20rpx;
    border: 2rpx solid #e5e7eb;
    border-radius: 16rpx;
    background: #fff;
}

.mode-option.active { border-color: $primary; background: rgba($primary, 0.06); }
.mode-option.disabled { opacity: 0.5; }
.mode-title { color: #344054; font-size: 24rpx; font-weight: 700; }
.mode-hint { color: $text-secondary; font-size: 20rpx; }

.field-group { display: flex; flex-direction: column; gap: 8rpx; }
.field-caption { color: #344054; font-size: 22rpx; font-weight: 700; }

.duration-chips { display: flex; gap: 10rpx; }
.duration-chip {
    padding: 12rpx 20rpx;
    border-radius: 999rpx;
    border: 2rpx solid #e5e7eb;
    color: $text-secondary;
    font-size: 22rpx;
    font-weight: 650;
}

.duration-chip.selected { border-color: $primary; background: rgba($primary, 0.08); color: $primary; }

.picker-field {
    display: flex;
    align-items: center;
    gap: 14rpx;
    min-height: 78rpx;
    box-sizing: border-box;
    border: 2rpx solid #e5e7eb;
    border-radius: 16rpx;
    padding: 18rpx 20rpx;
}

.picker-value { flex: 1; color: #344054; font-size: 24rpx; font-weight: 600; }
.picker-value.placeholder { color: #98a2b3; font-weight: 400; }

.form-actions { display: flex; gap: 12rpx; }
.form-actions :deep(.u-button) { flex: 1; margin: 0; }
</style>
