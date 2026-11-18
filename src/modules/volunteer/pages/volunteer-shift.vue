<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { onHide, onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import UQRCode from 'uqrcodejs';
import { getActivityDetailForStudent } from '@/app/data/api/activities.api';
import { ApiError } from '@/app/data/api/http.client';
import {
    endVolunteerShift,
    getVolunteerRecentScans,
    markManualAttendance,
    resolveVolunteerActivityId,
    searchRegisteredStudents,
    startVolunteerShift,
} from '@/app/data/api/volunteer.api';
import {
    currentInterval,
    volunteerToken,
} from '@/app/core/crypto/hmac';
import {
    buildVolunteerAttendanceLink,
    resolveQrBaseUrl,
} from '@/app/core/utils/attendance-links';
import type {
    ActiveWindow,
    ClockDriftInfo,
    ManualMarkResponse,
    RegisteredStudent,
    VolunteerScan,
    VolunteerShiftInfo,
} from '@/app/data/models/volunteer.models';
import {
    detectClockDrift,
    extractErrorCode,
    extractErrorDetails,
    isWindowExpired,
    isWindowOpen,
    latestScanTimestamp,
    shouldDisplayWindow,
    windowCloseCountdownLabel,
} from '@/app/data/models/volunteer.models';

type ShiftPhase = 'pre' | 'starting' | 'active' | 'error';

const QR_SIZE = 248;

const sessionId = ref<number | null>(null);
const activityId = ref(0);
const registeredCount = ref(0);
const phase = ref<ShiftPhase>('pre');
const errorMessage = ref('');
const canTakeOver = ref(false);

// In-memory shift secrets — never persisted, never logged.
const secretKey = ref('');
const studentId = ref(0);
const localSyncMs = ref(0);
/** Reactive clock — the 1s rotation timer advances it so time-based
 *  computeds (window open/closed) flip without any other state change. */
const nowMs = ref(Date.now());
const shiftInfo = ref<VolunteerShiftInfo | null>(null);
const selectedWindowId = ref(0);
const currentQrUrl = ref('');
const qrRenderError = ref(false);
const qrModules = ref<UQRCodeModule[][]>([]);
const enlarged = ref(false);

// Live scan feed (Task 5).
const scans = ref<VolunteerScan[]>([]);
const totalScanCount = ref(0);
const lastScanTimestamp = ref<string | null>(null);
const isOnline = ref(true);
const driftInfo = ref<ClockDriftInfo | null>(null);

// End-shift flow.
const showEndConfirm = ref(false);
const isEndingShift = ref(false);
const showSummary = ref(false);
const summaryDuration = ref(0);
const summaryScans = ref(0);
const endedCleanly = ref(false);

let rotationTimer: ReturnType<typeof setInterval> | null = null;
let feedTimer: ReturnType<typeof setInterval> | null = null;
const FEED_POLL_MS = 3000;
let lastInterval = -1;
let wakeLock: { release: () => Promise<void> } | null = null;

// Manual attendance entry — volunteer marks on a student's behalf.
const MANUAL_SEARCH_DEBOUNCE_MS = 300;
const MANUAL_SEARCH_MIN_CHARS = 2;
const MANUAL_SEARCH_LIMIT = 20;

const manualQuery = ref('');
const manualResults = ref<RegisteredStudent[]>([]);
const manualSearching = ref(false);
const manualSearchError = ref('');
const manualTarget = ref<RegisteredStudent | null>(null);
const showMarkConfirm = ref(false);
const isMarking = ref(false);
const markError = ref('');
const alreadyMarkedAt = ref('');

let manualDebounce: ReturnType<typeof setTimeout> | null = null;
/** Monotonic guard so a slow search response cannot overwrite a newer one. */
let manualSearchSeq = 0;

const activityTitle = computed(() => shiftInfo.value?.activityTitle ?? 'Activity');
const sessionNumber = computed(() => shiftInfo.value?.sessionNumber ?? 1);

/** Scans vs registered students, clamped so a stale count can't exceed 100%. */
const attendancePercent = computed((): number => {
    if (registeredCount.value <= 0) {
        return 0;
    }
    return Math.min(100, Math.round((totalScanCount.value / registeredCount.value) * 100));
});

/** Feed shows latest 10 only — container scrolls internally, page stays put. */
const visibleScans = computed((): VolunteerScan[] => scans.value.slice(0, 10));

const selectedWindow = computed((): ActiveWindow | null => {
    const windows = shiftInfo.value?.activeWindows ?? [];
    return windows.find((w) => w.id === selectedWindowId.value) ?? null;
});

const windowBadge = computed(() => {
    const window = selectedWindow.value;
    if (!window) {
        return '';
    }
    return `Window ${window.windowNumber} · Active now`;
});

/** QR vs upcoming vs closed sub-state of an active shift. */
const displayState = computed((): 'qr' | 'upcoming' | 'closed' => {
    const windows = shiftInfo.value?.activeWindows ?? [];
    const now = nowMs.value;
    if (!windows.length) {
        return 'qr';
    }
    if (windows.length > 0 && windows.every((w) => isWindowExpired(w, now))) {
        return 'closed';
    }
    const window = selectedWindow.value;
    if (window && !isWindowOpen(window, now)) {
        return 'upcoming';
    }
    return 'qr';
});

const upcomingHint = computed(() => {
    const window = selectedWindow.value;
    if (!window) {
        return 'Window will open soon';
    }
    const ms = Date.parse(window.opensAt) - nowMs.value;
    const mins = Math.max(0, Math.round(ms / 60000));
    if (mins < 1) {
        return 'Attendance starts in under a minute';
    }
    return `Attendance starts in ${mins} minute${mins === 1 ? '' : 's'}`;
});

/** Live close countdown in the shift header; hidden unless the QR is up. */
const windowCountdownLabel = computed((): string => {
    const window = selectedWindow.value;
    if (!window || displayState.value !== 'qr') {
        return '';
    }
    return windowCloseCountdownLabel(window.closesAt, nowMs.value);
});

// --- Manual attendance entry ---

/** True while the volunteer is searching registered students. */
const manualActive = computed((): boolean => manualQuery.value.trim().length >= MANUAL_SEARCH_MIN_CHARS);

/** Marking is only possible while a window is open, online, in an active shift. */
const canManualMark = computed(
    (): boolean =>
        phase.value === 'active' &&
        isOnline.value &&
        sessionId.value != null &&
        displayState.value === 'qr',
);

const selectedWindowNumber = computed((): number | null => selectedWindow.value?.windowNumber ?? null);

const manualSearchPlaceholder = computed((): string => {
    if (!isOnline.value) {
        return 'Offline — manual entry unavailable';
    }
    if (displayState.value !== 'qr') {
        return 'No open window to mark';
    }
    return 'Search by student number or name';
});

const manualSearchHint = computed((): string => {
    if (!isOnline.value) {
        return 'You are offline. Manual attendance needs a connection.';
    }
    if (displayState.value !== 'qr') {
        return 'Manual entry works only while an attendance window is open.';
    }
    return '';
});

function scanKey(scan: VolunteerScan): string {
    return `${scan.universityStudentId}|${scan.scannedAt}`;
}

function readErrorCode(error: unknown): string {
    return error instanceof ApiError ? extractErrorCode(error.data) : '';
}

function readErrorDetails(error: unknown): Record<string, unknown> {
    return error instanceof ApiError ? extractErrorDetails(error.data) : {};
}

function readErrorMessage(error: unknown): string {
    if (error instanceof ApiError) {
        const data = error.data;
        if (typeof data === 'object' && data !== null) {
            const message = (data as { message?: unknown }).message;
            const detail = (data as { detail?: unknown }).detail;
            if (typeof message === 'string' && message.trim()) {
                return message;
            }
            if (typeof detail === 'string' && detail.trim()) {
                return detail;
            }
        }
        if (error.message) {
            return error.message;
        }
    }
    if (error instanceof Error && error.message) {
        return error.message;
    }
    return 'Something went wrong. Please try again.';
}

// --- Manual-entry helpers & actions ---

function studentSubtitle(student: RegisteredStudent): string {
    const parts = [student.universityId];
    if (student.department) {
        parts.push(student.department);
    }
    if (student.year > 0) {
        parts.push(`Year ${student.year}`);
    }
    return parts.join(' · ');
}

function formatMarkedAt(value: string): string {
    if (!value) {
        return '';
    }
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) {
        return value;
    }
    return new Date(parsed).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Reset the search box and drop any in-flight result. */
function closeManualSearch(): void {
    if (manualDebounce !== null) {
        clearTimeout(manualDebounce);
        manualDebounce = null;
    }
    manualQuery.value = '';
    manualResults.value = [];
    manualSearchError.value = '';
    manualSearching.value = false;
    // Invalidate any in-flight request so its response is ignored.
    manualSearchSeq += 1;
}

async function runManualSearch(rawQuery: string): Promise<void> {
    const query = rawQuery.trim();
    if (sessionId.value == null || query.length < MANUAL_SEARCH_MIN_CHARS) {
        return;
    }
    manualSearchSeq += 1;
    const seq = manualSearchSeq;
    manualSearching.value = true;
    manualSearchError.value = '';
    try {
        const response = await searchRegisteredStudents(
            sessionId.value,
            query,
            MANUAL_SEARCH_LIMIT,
        );
        if (seq !== manualSearchSeq) {
            return;
        }
        manualResults.value = response.results;
    } catch (error) {
        if (seq !== manualSearchSeq) {
            return;
        }
        manualResults.value = [];
        manualSearchError.value = readErrorMessage(error);
    } finally {
        if (seq === manualSearchSeq) {
            manualSearching.value = false;
        }
    }
}

watch(manualQuery, (value) => {
    if (manualDebounce !== null) {
        clearTimeout(manualDebounce);
        manualDebounce = null;
    }
    const query = value.trim();
    if (query.length < MANUAL_SEARCH_MIN_CHARS) {
        // Back to the scan feed — drop stale results and invalidate in-flight.
        manualSearchSeq += 1;
        manualResults.value = [];
        manualSearchError.value = '';
        manualSearching.value = false;
        return;
    }
    manualDebounce = setTimeout(() => {
        manualDebounce = null;
        void runManualSearch(query);
    }, MANUAL_SEARCH_DEBOUNCE_MS);
});

function selectStudent(student: RegisteredStudent): void {
    manualTarget.value = student;
    markError.value = '';
    alreadyMarkedAt.value = '';
    showMarkConfirm.value = true;
}

function cancelManualMark(): void {
    if (isMarking.value) {
        return;
    }
    showMarkConfirm.value = false;
    manualTarget.value = null;
    markError.value = '';
    alreadyMarkedAt.value = '';
}

async function confirmManualMark(): Promise<void> {
    const student = manualTarget.value;
    const window = selectedWindow.value;
    if (!student || !window || sessionId.value == null || isMarking.value) {
        return;
    }
    isMarking.value = true;
    markError.value = '';
    alreadyMarkedAt.value = '';
    try {
        const result = await markManualAttendance(sessionId.value, window.id, student.universityId);
        applyMarkSuccess(result);
    } catch (error) {
        applyMarkError(error);
    } finally {
        isMarking.value = false;
    }
}

function applyMarkSuccess(result: ManualMarkResponse): void {
    showMarkConfirm.value = false;
    manualTarget.value = null;
    closeManualSearch();
    uni.showToast({ title: result.message || 'Attendance marked', icon: 'success' });
    // Manual entries are stored like a QR scan; refresh so it can appear.
    void fetchScans();
}

function applyMarkError(error: unknown): void {
    const code = readErrorCode(error);
    if (code === 'ALREADY_MARKED') {
        const details = readErrorDetails(error);
        alreadyMarkedAt.value = typeof details.marked_at === 'string' ? details.marked_at : '';
        return;
    }
    if (code === 'WINDOW_CLOSED' || code === 'WINDOW_NOT_OPEN' || code === 'WINDOW_EXPIRED') {
        // Local time may still consider it open; let the window predicates resync.
        reselectWindowIfNeeded();
    }
    markError.value = readErrorMessage(error) || 'Could not mark attendance. Please try again.';
}

function currentBaseUrl(): string {
    const configured = (import.meta.env.VITE_ATTENDANCE_PUBLIC_BASE_URL as string | undefined) ?? '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return resolveQrBaseUrl(configured, origin);
}

/** Best-effort denominator for the on-screen attendance percentage. The link
 *  into this page usually carries activityId; when it doesn't (e.g. the home
 *  shortcut), resolve the owning activity once from the session. */
async function loadRegisteredCount(): Promise<void> {
    try {
        let id = activityId.value;
        if (!id && sessionId.value != null) {
            id = (await resolveVolunteerActivityId(sessionId.value)) ?? 0;
        }
        if (!id) {
            return;
        }
        const detail = await getActivityDetailForStudent(id);
        registeredCount.value = Math.max(0, detail.current_participants ?? 0);
    } catch {
        // Supplementary info only — the bar falls back to "—" total / 0%.
        registeredCount.value = 0;
    }
}

function pickDisplayWindow(windows: ActiveWindow[], now: number): ActiveWindow | null {
    const displayable = windows.filter((w) => shouldDisplayWindow(w, windows, now));
    return displayable.find((w) => isWindowOpen(w, now)) ?? displayable[0] ?? null;
}

function renderQrCode(): void {
    if (!currentQrUrl.value) {
        return;
    }
    try {
        const qr = new UQRCode();
        qr.data = currentQrUrl.value;
        qr.size = QR_SIZE;
        qr.margin = 2;
        qr.foregroundColor = '#1A1A2E';
        qr.backgroundColor = '#FFFFFF';
        qr.make();
        qrModules.value = qr.modules;
        qrRenderError.value = false;
    } catch {
        qrModules.value = [];
        qrRenderError.value = true;
    }
}

async function refreshQr(): Promise<void> {
    if (!secretKey.value || !selectedWindowId.value) {
        return;
    }
    const interval = currentInterval();
    const token = await volunteerToken(secretKey.value, studentId.value, selectedWindowId.value, interval);
    currentQrUrl.value = buildVolunteerAttendanceLink(
        currentBaseUrl(),
        selectedWindowId.value,
        studentId.value,
        token,
    );
    lastInterval = interval;
    renderQrCode();
}

function reselectWindowIfNeeded(): void {
    const windows = shiftInfo.value?.activeWindows ?? [];
    if (!windows.length) {
        return;
    }
    const current = windows.find((w) => w.id === selectedWindowId.value);
    if (current && shouldDisplayWindow(current, windows, nowMs.value)) {
        return;
    }
    const next = pickDisplayWindow(windows, nowMs.value);
    // Auto-switch if the displayable window changed.
    // A new window means a new feed: reset cursor + list so early check-ins
    // in the new window (older than the previous cursor) are not skipped.
    if (next && next.id !== selectedWindowId.value) {
        selectedWindowId.value = next.id;
        lastScanTimestamp.value = null;
        scans.value = [];
        // A new window invalidates any manual-search context.
        closeManualSearch();
        void fetchScans();
        void refreshQr();
    }
}

async function onTick(): Promise<void> {
    const now = Date.now();
    // Advance the reactive clock first: displayState and upcomingHint
    // re-evaluate on every tick, so a window closing (or opening) flips
    // the screen immediately instead of waiting for unrelated updates.
    nowMs.value = now;
    const nowSec = now / 1000;
    if (currentInterval(nowSec) !== lastInterval) {
        reselectWindowIfNeeded();
        await refreshQr();
    }
}

function startRotationTimer(): void {
    stopRotationTimer();
    void onTick();
    rotationTimer = setInterval(() => {
        void onTick();
    }, 1000);
}

function stopRotationTimer(): void {
    if (rotationTimer !== null) {
        clearInterval(rotationTimer);
        rotationTimer = null;
    }
}

function onVisibilityReturn(): void {
    if (phase.value === 'active') {
        driftInfo.value = detectClockDrift(
            shiftInfo.value?.serverTime ?? null,
            localSyncMs.value || null,
        );
        void onTick();
        void fetchScans();
    }
}

function onOnlineStatus(online: boolean): void {
    isOnline.value = online;
    if (online && phase.value === 'active') {
        void fetchScans();
    }
}

function handleOnline(): void {
    onOnlineStatus(true);
}

function handleOffline(): void {
    onOnlineStatus(false);
}

function handleVisibility(): void {
    if (typeof document !== 'undefined' && !document.hidden) {
        onVisibilityReturn();
    }
}

/** Incremental feed poll — silent on failure, skipped offline/hidden. */
async function fetchScans(): Promise<void> {
    if (phase.value !== 'active' || !isOnline.value) {
        return;
    }
    if (typeof document !== 'undefined' && document.hidden) {
        return;
    }
    const windowId = selectedWindow.value?.id;
    if (!windowId || sessionId.value == null) {
        return;
    }
    try {
        const response = await getVolunteerRecentScans(
            sessionId.value,
            windowId,
            lastScanTimestamp.value ?? undefined,
        );
        if (response.scans.length > 0) {
            // Backend ordering contract: newest-first is expected but not
            // guaranteed — cursor is max(scannedAt), never scans[0].
            const batchLatest = latestScanTimestamp(response.scans);
            if (batchLatest !== null && (lastScanTimestamp.value === null || batchLatest > lastScanTimestamp.value)) {
                lastScanTimestamp.value = batchLatest;
            }
            let added = 0;
            for (const scan of response.scans) {
                const key = scanKey(scan);
                const exists = scans.value.some((s) => scanKey(s) === key);
                if (!exists) {
                    scans.value.unshift(scan);
                    added += 1;
                }
            }
            // Keep newest-first order.
            scans.value.sort((a, b) => (a.scannedAt < b.scannedAt ? 1 : -1));
            if (added > 0) {
                try {
                    uni.vibrateShort({});
                } catch {
                    // Vibration unsupported — feed update is feedback enough.
                }
            }
        }
        totalScanCount.value = response.totalCount;
    } catch {
        // Poll failures stay silent; retry on next tick.
    }
}

function startFeedPolling(): void {
    stopFeedPolling();
    void fetchScans();
    feedTimer = setInterval(() => {
        void fetchScans();
    }, FEED_POLL_MS);
}

function stopFeedPolling(): void {
    if (feedTimer !== null) {
        clearInterval(feedTimer);
        feedTimer = null;
    }
}

async function acquireWakeLock(): Promise<void> {
    try {
        const nav = navigator as Navigator & {
            wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock) {
            wakeLock = await nav.wakeLock.request('screen');
        }
    } catch {
        wakeLock = null;
    }
}

async function releaseWakeLock(): Promise<void> {
    try {
        await wakeLock?.release();
    } catch {
        // Best effort only.
    }
    wakeLock = null;
}

watch(enlarged, (isOpen) => {
    if (isOpen && currentQrUrl.value) {
        renderQrCode();
    }
});

async function startShift(): Promise<void> {
    if (sessionId.value == null) {
        phase.value = 'error';
        errorMessage.value = 'Missing session. Please reopen this page from your profile.';
        canTakeOver.value = false;
        return;
    }
    phase.value = 'starting';
    errorMessage.value = '';
    canTakeOver.value = false;
    try {
        const info = await startVolunteerShift(sessionId.value);
        // Memory only: secret + ids never leave these refs except into HMAC/QR.
        secretKey.value = info.secretKey;
        studentId.value = info.studentId;
        const now = Date.now();
        localSyncMs.value = now;
        nowMs.value = now;
        shiftInfo.value = info;
        const window = pickDisplayWindow(info.activeWindows, now);
        if (!window) {
            phase.value = 'error';
            errorMessage.value = 'No attendance window is available for this session right now.';
            return;
        }
        selectedWindowId.value = window.id;
        await refreshQr();
        driftInfo.value = detectClockDrift(info.serverTime, localSyncMs.value, Date.now());
        startRotationTimer();
        startFeedPolling();
        void loadRegisteredCount();
        void acquireWakeLock();
        phase.value = 'active';
    } catch (error) {
        const code = readErrorCode(error);
        if (code === 'ALREADY_ON_SHIFT') {
            phase.value = 'error';
            canTakeOver.value = true;
            errorMessage.value =
                readErrorMessage(error) ||
                'You appear to be on shift on another device. Take over to continue here.';
            return;
        }
        phase.value = 'error';
        canTakeOver.value = false;
        if (error instanceof ApiError && error.statusCode === 403) {
            errorMessage.value = 'You are not assigned as a volunteer for this session.';
            return;
        }
        errorMessage.value = readErrorMessage(error);
    }
}

function requestEndShift(): void {
    showEndConfirm.value = true;
}

function cancelEndShift(): void {
    showEndConfirm.value = false;
}

async function confirmEndShift(): Promise<void> {
    if (sessionId.value == null || isEndingShift.value) {
        return;
    }
    showEndConfirm.value = false;
    isEndingShift.value = true;
    try {
        const result = await endVolunteerShift(sessionId.value);
        endedCleanly.value = true;
        stopRotationTimer();
        stopFeedPolling();
        await releaseWakeLock();
        secretKey.value = '';
        currentQrUrl.value = '';
        registeredCount.value = 0;
        closeManualSearch();
        showMarkConfirm.value = false;
        manualTarget.value = null;
        summaryDuration.value = result.durationMinutes;
        summaryScans.value = result.totalScans;
        showSummary.value = true;
    } catch (error) {
        // Timers already stopped; secret cleared — offer retry only.
        stopRotationTimer();
        stopFeedPolling();
        secretKey.value = '';
        errorMessage.value = `${readErrorMessage(error)} Your QR is stopped; scans already recorded are safe.`;
        phase.value = 'error';
    } finally {
        isEndingShift.value = false;
    }
}

function finishSummary(): void {
    showSummary.value = false;
    goBack();
}

function goBack(): void {
    uni.navigateBack();
}

function manualRefresh(): void {
    void fetchScans();
    uni.stopPullDownRefresh();
}

/** On desktop this page opts out of the global 900px frame (see App.vue).
 *  Scoped only by a body class so every other page — and all small screens —
 *  keep the shared layout unchanged. */
function setFullscreenFrame(active: boolean): void {
    if (typeof document === 'undefined') {
        return;
    }
    document.body.classList.toggle('volunteer-shift-fullscreen', active);
}

onLoad((query = {}) => {
    setFullscreenFrame(true);
    const safeQuery = query as Record<string, unknown>;
    const raw = safeQuery.sessionId ?? safeQuery.session_id ?? safeQuery.w;
    const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number(raw);
    sessionId.value = Number.isFinite(parsed) ? (parsed as number) : null;
    const rawActivity = safeQuery.activityId ?? safeQuery.activity_id ?? '';
    const parsedActivity =
        typeof rawActivity === 'string' ? Number.parseInt(rawActivity, 10) : Number(rawActivity);
    activityId.value =
        Number.isFinite(parsedActivity) && parsedActivity > 0 ? (parsedActivity as number) : 0;
    if (typeof window !== 'undefined') {
        isOnline.value = window.navigator.onLine !== false;
    }
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
    }
});

onShow(() => {
    setFullscreenFrame(true);
});

onHide(() => {
    setFullscreenFrame(false);
});

onPullDownRefresh(() => {
    manualRefresh();
});

onUnmounted(() => {
    setFullscreenFrame(false);
    stopRotationTimer();
    stopFeedPolling();
    if (manualDebounce !== null) {
        clearTimeout(manualDebounce);
        manualDebounce = null;
    }
    if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
    }
    // Best-effort auto-end if the volunteer left mid-shift.
    if (phase.value === 'active' && !endedCleanly.value && sessionId.value != null) {
        const id = sessionId.value;
        void endVolunteerShift(id).catch(() => undefined);
    }
    void releaseWakeLock();
    // Secrets die with the page.
    secretKey.value = '';
    currentQrUrl.value = '';
    registeredCount.value = 0;
});
</script>

<template>
    <view class="volunteer-shift-page">
        <!-- PRE-SHIFT / STARTING -->
        <template v-if="phase === 'pre' || phase === 'starting' || phase === 'error'">
            <view class="hero-banner primary-banner">
                <view class="hero-icon-container">
                    <text class="hero-emoji">📷</text>
                </view>
                <text class="hero-title">{{ phase === 'error' ? 'Shift Not Started' : 'Ready to Volunteer?' }}</text>
                <text class="hero-subtitle">Your phone will display a rotating QR code. Students scan it to check in.</text>
            </view>

            <view class="status-card">
                <view v-if="phase === 'starting'" class="loading-row">
                    <view class="spinner" />
                    <text class="loading-text">Starting your shift…</text>
                </view>

                <view v-if="phase === 'error'" class="error-box">
                    <text class="error-box-text">{{ errorMessage }}</text>
                </view>

                <view v-if="phase !== 'starting'" class="instructions">
                    <view class="instruction-row">
                        <text class="instruction-icon">📱</text>
                        <text class="instruction-text">Hold phone so students can scan</text>
                    </view>
                    <view class="instruction-row">
                        <text class="instruction-icon">🔄</text>
                        <text class="instruction-text">QR rotates every 5 seconds, valid ~10 seconds</text>
                    </view>
                    <view class="instruction-row">
                        <text class="instruction-icon">👁️</text>
                        <text class="instruction-text">Keep this screen visible</text>
                    </view>
                </view>

                <button v-if="phase !== 'starting'" class="gradient-btn" @click="startShift">
                    {{ canTakeOver ? 'Take Over Shift' : 'Start Shift' }}
                </button>
                <button v-if="phase !== 'starting'" class="outline-btn" @click="goBack">Back</button>
            </view>
        </template>

        <!-- ACTIVE SHIFT -->
        <template v-else-if="phase === 'active'">
            <view v-if="!isOnline" class="banner offline-banner">
                <text class="banner-text">Offline — QR still works, check-in feed paused</text>
            </view>
            <view v-if="driftInfo" class="banner" :class="driftInfo.isSevere ? 'drift-severe' : 'drift-warn'">
                <text class="banner-text">
                    {{ driftInfo.isSevere ? 'Device clock is off — QR codes may fail. ' : 'Device clock may be slightly off. ' }}
                    Enable automatic date &amp; time in Settings.
                </text>
            </view>

            <view class="shift-header">
                <view class="shift-title-block">
                    <text class="shift-activity">{{ activityTitle }}</text>
                    <text class="shift-session">Session {{ sessionNumber }} · {{ totalScanCount }} checked in</text>
                </view>
                <view class="shift-meta">
                    <view v-if="windowBadge && displayState === 'qr'" class="window-pill">
                        <text class="window-pill-text">{{ windowBadge }}</text>
                    </view>
                    <view v-if="windowCountdownLabel" class="countdown-pill">
                        <text class="countdown-text">{{ windowCountdownLabel }}</text>
                    </view>
                </view>
                <button class="end-shift-btn" :disabled="isEndingShift" @click="requestEndShift">
                    {{ isEndingShift ? 'Ending…' : 'End Shift' }}
                </button>
            </view>

            <!-- UPCOMING + QR + FEED: side-by-side on desktop (>=900px), stacked on mobile -->
            <view class="shift-body">
                <view class="shift-main">
                    <!-- UPCOMING WINDOW -->
                    <view v-if="displayState === 'upcoming'" class="state-card upcoming-card">
                        <text class="state-emoji">⏳</text>
                        <text class="state-title">Shift Starts Soon</text>
                        <text class="state-subtitle">{{ upcomingHint }}</text>
                    </view>

                    <!-- ALL WINDOWS CLOSED -->
                    <view v-else-if="displayState === 'closed'" class="state-card closed-card">
                        <text class="state-emoji">🏁</text>
                        <text class="state-title">All Windows Closed</text>
                        <text class="state-subtitle">All attendance windows for this session have ended. You can end your shift now.</text>
                        <button class="gradient-btn" :disabled="isEndingShift" @click="requestEndShift">End Shift</button>
                    </view>

                    <!-- QR DISPLAY -->
                    <view v-else class="qr-section" @click="enlarged = true">
                        <view class="qr-card">
                            <view v-if="qrModules.length && !qrRenderError" class="qr-grid">
                                <view v-for="(row, rowIndex) in qrModules" :key="rowIndex" class="qr-row">
                                    <view
                                        v-for="(module, moduleIndex) in row"
                                        :key="`${rowIndex}-${moduleIndex}`"
                                        class="qr-cell"
                                        :class="{ 'qr-cell-dark': module.isBlack }"
                                    />
                                </view>
                            </view>
                            <view v-if="qrRenderError" class="qr-error">
                                <text class="qr-error-text">QR failed to render — retrying on next rotation…</text>
                            </view>
                        </view>
                        <view class="countdown-row">
                            <text class="countdown-label">tap QR to enlarge</text>
                        </view>
                        <text class="brightness-hint">Tip: set screen brightness to max for easy scanning</text>

                        <!-- Desktop-only: replaces the two hints above via the >=900px media query. -->
                        <view class="attendance-progress">
                            <view class="attendance-progress-head">
                                <text class="attendance-progress-label">Attendance</text>
                                <text class="attendance-progress-count">
                                    {{ totalScanCount }} / {{ registeredCount || '—' }} students
                                </text>
                                <text class="attendance-progress-percent">{{ attendancePercent }}%</text>
                            </view>
                            <view class="attendance-track">
                                <view class="attendance-fill" :style="{ width: attendancePercent + '%' }" />
                            </view>
                        </view>
                    </view>
                </view>

                <!-- SCAN FEED + MANUAL ENTRY -->
                <view class="feed-section">
                    <!-- Manual-entry search sits on top of the scanned-student list -->
                    <view class="manual-search" :class="{ 'manual-search-disabled': !canManualMark }">
                        <text class="manual-search-icon">🔎</text>
                        <input
                            v-model="manualQuery"
                            class="manual-search-input"
                            type="text"
                            :disabled="!canManualMark"
                            :placeholder="manualSearchPlaceholder"
                            confirm-type="search"
                        />
                        <text v-if="manualActive" class="manual-search-clear" @click="closeManualSearch">✕</text>
                    </view>
                    <text v-if="!canManualMark && manualSearchHint" class="manual-search-hint">{{ manualSearchHint }}</text>

                    <view class="feed-header">
                        <text class="feed-title">{{ manualActive ? 'Registered Students' : 'Recent Check-ins' }}</text>
                        <view v-if="!manualActive" class="feed-count">
                            <text class="feed-count-text">{{ totalScanCount }}</text>
                        </view>
                        <button v-if="!manualActive" class="feed-refresh" @click="manualRefresh">Refresh</button>
                    </view>

                    <!-- SEARCH RESULTS: replaces the scan feed while searching -->
                    <view v-if="manualActive" class="feed-list">
                        <view v-if="manualSearching" class="feed-empty">
                            <text class="feed-empty-subtitle">Searching…</text>
                        </view>
                        <view v-else-if="manualSearchError" class="feed-empty">
                            <text class="feed-empty-title">Search failed</text>
                            <text class="feed-empty-subtitle">{{ manualSearchError }}</text>
                        </view>
                        <view v-else-if="!manualResults.length" class="feed-empty">
                            <text class="feed-empty-title">No registered student found</text>
                            <text class="feed-empty-subtitle">Only students registered for this activity can be marked.</text>
                        </view>
                        <view
                            v-for="student in manualResults"
                            :key="student.studentId"
                            class="feed-item manual-result"
                            @click="selectStudent(student)"
                        >
                            <view class="feed-avatar manual-avatar">
                                <text class="feed-check">＋</text>
                            </view>
                            <view class="feed-meta">
                                <text class="feed-name">{{ student.name }}</text>
                                <text class="feed-id">{{ studentSubtitle(student) }}</text>
                            </view>
                            <text class="manual-mark-cta">Mark</text>
                        </view>
                    </view>

                    <!-- SCAN FEED -->
                    <view v-else class="feed-list">
                        <view v-if="!scans.length" class="feed-empty">
                            <text class="feed-empty-title">No check-ins yet</text>
                            <text class="feed-empty-subtitle">Students will appear here when they scan your QR</text>
                        </view>
                        <view v-for="scan in visibleScans" :key="`${scan.universityStudentId}|${scan.scannedAt}`" class="feed-item">
                            <view class="feed-avatar">
                                <text class="feed-check">✓</text>
                            </view>
                            <view class="feed-meta">
                                <text class="feed-name">{{ scan.studentName }}</text>
                                <text class="feed-id">{{ scan.universityStudentId }}</text>
                            </view>
                        </view>
                    </view>
                </view>
            </view>

            <view v-if="enlarged && displayState === 'qr'" class="qr-overlay" @click="enlarged = false">
                <view class="qr-overlay-card" @click.stop>
                    <view v-if="qrModules.length && !qrRenderError" class="qr-grid qr-grid-large">
                        <view v-for="(row, rowIndex) in qrModules" :key="rowIndex" class="qr-row">
                            <view
                                v-for="(module, moduleIndex) in row"
                                :key="`${rowIndex}-${moduleIndex}`"
                                class="qr-cell"
                                :class="{ 'qr-cell-dark': module.isBlack }"
                            />
                        </view>
                    </view>
                    <text class="qr-overlay-hint">Tap outside to close</text>
                </view>
            </view>

            <!-- MANUAL MARK CONFIRM -->
            <view v-if="showMarkConfirm && manualTarget" class="modal-overlay">
                <view class="modal-card">
                    <text class="modal-title">Mark Attendance?</text>
                    <text class="modal-body">
                        {{ manualTarget.name }} ({{ manualTarget.universityId }})
                        for Window {{ selectedWindowNumber ?? '' }} — counts as a QR scan.
                    </text>
                    <view v-if="alreadyMarkedAt" class="mark-info-box">
                        <text class="mark-info-text">Already marked at {{ formatMarkedAt(alreadyMarkedAt) }}.</text>
                    </view>
                    <view v-else-if="markError" class="error-box">
                        <text class="error-box-text">{{ markError }}</text>
                    </view>
                    <button
                        v-if="!alreadyMarkedAt"
                        class="gradient-btn"
                        :disabled="isMarking || !canManualMark"
                        @click="confirmManualMark"
                    >
                        {{ isMarking ? 'Marking…' : 'Mark Attendance' }}
                    </button>
                    <button class="outline-btn" :disabled="isMarking" @click="cancelManualMark">
                        {{ alreadyMarkedAt ? 'Close' : 'Cancel' }}
                    </button>
                </view>
            </view>

            <!-- END-SHIFT CONFIRM -->
            <view v-if="showEndConfirm" class="modal-overlay">
                <view class="modal-card">
                    <text class="modal-title">End Shift?</text>
                    <text class="modal-body">Are you sure? {{ totalScanCount }} students checked in so far.</text>
                    <button class="gradient-btn" @click="confirmEndShift">End Shift</button>
                    <button class="outline-btn" @click="cancelEndShift">Cancel</button>
                </view>
            </view>

            <!-- SHIFT SUMMARY -->
            <view v-if="showSummary" class="modal-overlay">
                <view class="modal-card">
                    <text class="modal-title">Shift Complete 🎉</text>
                    <text class="modal-body">{{ summaryScans }} check-ins · {{ summaryDuration }} minutes</text>
                    <button class="gradient-btn" @click="finishSummary">Done</button>
                </view>
            </view>
        </template>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.volunteer-shift-page {
    min-height: 100vh;
    background: linear-gradient(180deg, #fef2f2 0%, $background 50%, #f0fdf4 100%);
}

.hero-banner {
    padding: 10vh $spacing-lg 52px;
    text-align: center;
}

.primary-banner {
    background: $primary-gradient;
}

.hero-icon-container {
    width: 56px;
    height: 56px;
    background: rgba(255, 255, 255, 0.15);
    border-radius: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0 auto $spacing-sm;
}

.hero-emoji {
    font-size: 28px;
}

.hero-title {
    display: block;
    color: $text-on-primary;
    font-size: $h2-size;
    font-weight: $h2-weight;
    margin-bottom: 4px;
}

.hero-subtitle {
    display: block;
    color: rgba(255, 255, 255, 0.8);
    font-size: $body-md-size;
}

.status-card {
    background: $surface;
    border-radius: $radius-md;
    padding: $spacing-lg;
    margin: -28px $spacing-md 0;
    box-shadow: $shadow-ambient;
}

.loading-row {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: $spacing-md 0;
}

.spinner {
    width: 28px;
    height: 28px;
    border: 3px solid rgba(0, 0, 0, 0.12);
    border-top-color: $primary;
    border-radius: 50%;
    animation: spin 1s linear infinite;
}

.loading-text {
    font-size: $body-md-size;
    color: $text-secondary;
}

.error-box {
    background: #fef2f2;
    border-radius: $radius-md;
    padding: $spacing-md;
    margin-bottom: $spacing-md;
}

.error-box-text {
    font-size: $body-md-size;
    color: #b91c1c;
    line-height: 1.4;
}

.instructions {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
    margin-bottom: $spacing-lg;
}

.instruction-row {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
}

.instruction-icon {
    font-size: 20px;
}

.instruction-text {
    font-size: $body-md-size;
    color: $text-primary;
}

.gradient-btn {
    width: 100%;
    box-sizing: border-box;
    background: $button-gradient;
    color: $text-on-primary;
    border: none;
    border-radius: $radius-lg;
    padding: $spacing-md;
    font-size: $body-lg-size;
    font-weight: $body-lg-weight;
    box-shadow: $shadow-interactive;
    margin-top: $spacing-md;
}

.outline-btn {
    width: 100%;
    box-sizing: border-box;
    background: transparent;
    color: $text-secondary;
    border: 1px solid $border;
    border-radius: $radius-lg;
    padding: $spacing-md;
    font-size: $body-md-size;
    margin-top: $spacing-sm;
}

.shift-header {
    padding: $spacing-lg $spacing-md $spacing-sm;
}

.shift-title-block {
    min-width: 0;
}

// Mobile-first wrapper: stacked below 900px, side-by-side on desktop.
.shift-body {
    display: block;
}

.shift-main {
    display: block;
    min-width: 0;
}

.shift-activity {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
}

.shift-session {
    display: block;
    font-size: $body-md-size;
    color: $text-secondary;
    margin-top: 2px;
}

.shift-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: $spacing-sm;
    margin-top: $spacing-sm;
}

.window-pill {
    background: rgba(22, 163, 74, 0.12);
    border-radius: $radius-full;
    padding: 4px 14px;
}

.window-pill-text {
    font-size: $label-sm-size;
    color: $success;
    font-weight: 600;
}

.countdown-pill {
    background: rgba(22, 163, 74, 0.12);
    border-radius: $radius-full;
    padding: 4px 14px;
}

.countdown-text {
    font-size: $label-sm-size;
    color: $success;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}

.qr-section {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: $spacing-md;
}

.qr-card {
    background: #ffffff;
    border-radius: 20px;
    padding: 16px;
    box-shadow: $shadow-ambient;
}

.qr-grid {
    width: 240px;
    height: 240px;
    display: flex;
    flex-direction: column;
    background: #ffffff;
    padding: 6px;
    box-sizing: border-box;
}

.qr-grid-large {
    width: 300px;
    height: 300px;
}

.qr-row {
    display: flex;
    flex: 1;
}

.qr-cell {
    flex: 1;
    background: #ffffff;
}

.qr-cell-dark {
    background: #1a1a2e;
}

.qr-error {
    width: 240px;
    height: 240px;
    display: flex;
    align-items: center;
    justify-content: center;
}

.qr-error-text {
    color: $error;
    font-size: $body-md-size;
    text-align: center;
}

.countdown-row {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    margin-top: $spacing-md;
}

.countdown-label {
    font-size: $body-md-size;
    color: $text-secondary;
}

.qr-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.85);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 50;
}

.qr-overlay-card {
    background: #ffffff;
    border-radius: 20px;
    padding: 20px;
    text-align: center;
}

.qr-overlay-hint {
    display: block;
    margin-top: $spacing-sm;
    font-size: $body-md-size;
    color: $text-secondary;
}

.banner {
    margin: $spacing-sm $spacing-md 0;
    border-radius: $radius-md;
    padding: $spacing-sm $spacing-md;
}

.banner-text {
    display: block;
    font-size: $body-md-size;
    font-weight: 600;
    text-align: center;
}

.offline-banner {
    background: #fff7ed;
    border: 1px solid #fdba74;
}

.offline-banner .banner-text {
    color: #9a3412;
}

.drift-warn {
    background: #eff6ff;
    border: 1px solid #93c5fd;
}

.drift-warn .banner-text {
    color: #1d4ed8;
}

.drift-severe {
    background: #fef2f2;
    border: 1px solid #fca5a5;
}

.drift-severe .banner-text {
    color: #991b1b;
}

.end-shift-btn {
    margin-top: $spacing-sm;
    background: rgba(220, 38, 38, 0.08);
    color: #dc2626;
    border: 1px solid rgba(220, 38, 38, 0.3);
    border-radius: $radius-md;
    padding: 8px 16px;
    font-size: $body-md-size;
    font-weight: 600;
}

.state-card {
    background: $surface;
    border-radius: $radius-md;
    padding: $spacing-xl $spacing-lg;
    margin: $spacing-md;
    box-shadow: $shadow-ambient;
    text-align: center;
}

.upcoming-card {
    border: 2px solid #bfdbfe;
    background: #eff6ff;
}

.closed-card {
    border: 1px solid $border;
}

.state-emoji {
    font-size: 48px;
}

.state-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
    margin-top: $spacing-sm;
}

.state-subtitle {
    display: block;
    font-size: $body-md-size;
    color: $text-secondary;
    margin-top: $spacing-xs;
    line-height: 1.5;
}

.brightness-hint {
    display: block;
    margin-top: $spacing-sm;
    font-size: $label-sm-size;
    color: $text-hint;
}

// Hidden on purpose: only the >=900px kiosk layout swaps the QR hints for
// this live attendance meter. Mobile keeps its original, untouched look.
.attendance-progress {
    display: none;
}

.attendance-progress-head {
    display: flex;
    align-items: baseline;
    gap: 10px;
}

.attendance-progress-label {
    font-size: 15px;
    font-weight: 700;
    color: $text-primary;
}

.attendance-progress-count {
    flex: 1;
    text-align: center;
    font-size: 14px;
    color: $text-secondary;
    font-variant-numeric: tabular-nums;
}

.attendance-progress-percent {
    font-size: 26px;
    font-weight: 800;
    color: $primary;
    font-variant-numeric: tabular-nums;
    text-shadow: 0 0 14px rgba(230, 57, 70, 0.3);
}

.attendance-track {
    height: 12px;
    margin-top: $spacing-sm;
    border-radius: $radius-full;
    background: rgba(15, 23, 42, 0.08);
    box-shadow: inset 0 1px 3px rgba(15, 23, 42, 0.12);
    overflow: hidden;
}

.attendance-fill {
    position: relative;
    height: 100%;
    border-radius: $radius-full;
    // Static signature red→orange gradient, always rendered across the whole
    // bar. The moving highlight lives in ::after so it never reads as blocks.
    background: $button-gradient;
    box-shadow: 0 0 16px rgba(230, 57, 70, 0.95), 0 0 34px rgba(255, 140, 66, 0.6);
    overflow: hidden;
    transition: width 0.6s ease;
}

.attendance-fill::after {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    background: linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.6) 50%, transparent 100%);
    transform: translateX(-100%);
    animation: attendance-shimmer 2.5s ease-in-out infinite;
}

@keyframes attendance-shimmer {
    from {
        transform: translateX(-100%);
    }
    to {
        transform: translateX(100%);
    }
}

.feed-section {
    background: $surface;
    border-radius: $radius-md;
    margin: $spacing-md;
    padding: $spacing-md;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    min-height: 0;
}

.feed-list {
    min-height: 0;
    overflow-y: auto;
    max-height: 300px;
}

.feed-header {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding-bottom: $spacing-sm;
    border-bottom: 1px solid $divider;
}

.feed-title {
    font-size: $body-md-size;
    font-weight: 700;
    color: $text-primary;
    flex: 1;
}

.feed-count {
    background: rgba(230, 57, 70, 0.1);
    border-radius: 8px;
    padding: 2px 10px;
}

.feed-count-text {
    color: $primary;
    font-weight: 700;
    font-size: $label-sm-size;
}

.feed-refresh {
    background: transparent;
    border: 1px solid $border;
    border-radius: $radius-md;
    color: $text-secondary;
    font-size: $label-sm-size;
    padding: 4px 10px;
    margin: 0;
}

.manual-search {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    background: $background;
    border: 1px solid $border;
    border-radius: $radius-md;
    padding: 4px $spacing-sm;
    margin-bottom: $spacing-sm;
}

.manual-search-disabled {
    opacity: 0.6;
}

.manual-search-icon {
    font-size: 16px;
}

.manual-search-input {
    flex: 1;
    min-width: 0;
    height: 40px;
    font-size: $body-md-size;
    color: $text-primary;
    background: transparent;
    border: none;
}

.manual-search-clear {
    color: $text-secondary;
    font-size: 16px;
    padding: 0 4px;
}

.manual-search-hint {
    display: block;
    font-size: $label-sm-size;
    color: $text-hint;
    margin-bottom: $spacing-sm;
}

.manual-avatar {
    background: $primary;
}

.manual-mark-cta {
    font-size: $label-sm-size;
    font-weight: 700;
    color: $primary;
}

.mark-info-box {
    background: #eff6ff;
    border-radius: $radius-md;
    padding: $spacing-md;
    margin-top: $spacing-md;
}

.mark-info-text {
    font-size: $body-md-size;
    color: #1d4ed8;
    line-height: 1.4;
}

.feed-empty {
    text-align: center;
    padding: $spacing-lg 0;
}

.feed-empty-title {
    display: block;
    font-size: $body-md-size;
    font-weight: 600;
    color: $text-primary;
}

.feed-empty-subtitle {
    display: block;
    font-size: $body-md-size;
    color: $text-secondary;
    margin-top: 4px;
}

.feed-item {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: 10px 0;
    border-bottom: 1px solid $divider;
}

.feed-avatar {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #16a34a;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.feed-check {
    color: #ffffff;
    font-weight: 700;
}

.feed-meta {
    flex: 1;
}

.feed-name {
    display: block;
    font-size: $body-md-size;
    font-weight: 600;
    color: $text-primary;
}

.feed-id {
    display: block;
    font-size: $label-sm-size;
    color: $text-secondary;
}

.modal-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 60;
    padding: $spacing-lg;
    box-sizing: border-box;
}

.modal-card {
    background: $surface;
    border-radius: $radius-md;
    padding: $spacing-lg;
    width: 100%;
    max-width: 360px;
}

.modal-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
    margin-bottom: $spacing-xs;
}

.modal-body {
    display: block;
    font-size: $body-md-size;
    color: $text-secondary;
    line-height: 1.5;
}

@keyframes spin {
    to {
        transform: rotate(360deg);
    }
}

// Big screens (>=900px): kiosk-style QR view. The global 900px frame is
// lifted for this page (see App.vue + setFullscreenFrame), so the page owns
// the whole viewport: the QR is scaled as large as the screen allows on the
// left, and the scan feed runs the full height on the right.
// Everything below is desktop-only — the small-screen layout is untouched.
@media (min-width: 900px) {
    .volunteer-shift-page {
        display: flex;
        flex-direction: column;
        height: 100vh;
    }

    .status-card {
        max-width: 560px;
        margin-left: auto;
        margin-right: auto;
    }

    .banner {
        max-width: none;
        margin-left: 24px;
        margin-right: 24px;
    }

    .shift-header {
        max-width: none;
        margin: 0;
        padding: 16px 32px 0;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 20px;
    }

    .shift-activity {
        font-size: 26px;
    }

    .shift-session {
        font-size: 15px;
    }

    .shift-title-block {
        flex: 1;
    }

    .shift-meta {
        margin-top: 0;
        flex-shrink: 0;
    }

    .end-shift-btn {
        margin-top: 0;
        flex-shrink: 0;
    }

    .shift-body {
        flex: 1;
        display: flex;
        align-items: stretch;
        gap: 24px;
        max-width: none;
        width: 100%;
        margin: 0;
        padding: 8px 32px 12px;
        box-sizing: border-box;
        min-height: 0;
    }

    .shift-main {
        flex: 1 1 auto;
        display: flex;
        justify-content: center;
        align-items: center;
        min-width: 0;
        min-height: 0;
        border-radius: 28px;
        background: radial-gradient(circle at center, rgba(255, 255, 255, 0.8) 0%, rgba(255, 255, 255, 0) 62%);
    }

    .shift-main .qr-section,
    .shift-main .state-card {
        width: 100%;
    }

    .shift-main .state-card {
        margin: 0;
        align-self: center;
        max-width: 480px;
    }

    .qr-section {
        padding: 12px;
        justify-content: center;
    }

    .countdown-row,
    .brightness-hint {
        display: none;
    }

    .attendance-progress {
        display: block;
        width: 100%;
        max-width: 560px;
        margin-top: 16px;
    }

    .qr-card {
        padding: 12px;
        border-radius: 24px;
        box-shadow: 0 24px 70px rgba(15, 23, 42, 0.18);
    }

    // The feed takes just 20vw on the right, so the QR gets nearly the whole
    // screen. It is bounded only by the height left after the header chrome or
    // by the remaining width — no hard px ceiling.
    .qr-grid,
    .qr-error {
        width: min(72vh, calc(80vw - 160px));
        height: min(72vh, calc(80vw - 160px));
    }

    .qr-grid-large {
        width: min(88vh, 84vw);
        height: min(88vh, 84vw);
    }

    .feed-section {
        flex: 0 0 20vw;
        min-width: 0;
        margin: 0;
        align-self: stretch;
        height: auto;
        max-height: none;
        padding: 20px;
    }

    .feed-list {
        flex: 1;
        max-height: none;
    }

    .feed-item {
        padding: 12px 0;
    }
}
</style>
