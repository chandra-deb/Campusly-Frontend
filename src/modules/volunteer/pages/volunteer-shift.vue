<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import UQRCode from 'uqrcodejs';
import { ApiError } from '@/app/data/api/http.client';
import {
    endVolunteerShift,
    getVolunteerRecentScans,
    startVolunteerShift,
} from '@/app/data/api/volunteer.api';
import {
    ROTATION_INTERVAL_SECONDS,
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
    VolunteerScan,
    VolunteerShiftInfo,
} from '@/app/data/models/volunteer.models';
import {
    detectClockDrift,
    isWindowExpired,
    isWindowOpen,
    latestScanTimestamp,
    shouldDisplayWindow,
} from '@/app/data/models/volunteer.models';

type ShiftPhase = 'pre' | 'starting' | 'active' | 'error';

const QR_SIZE = 248;

const sessionId = ref<number | null>(null);
const phase = ref<ShiftPhase>('pre');
const errorMessage = ref('');
const canTakeOver = ref(false);

// In-memory shift secrets — never persisted, never logged.
const secretKey = ref('');
const studentId = ref(0);
const localSyncMs = ref(0);
const shiftInfo = ref<VolunteerShiftInfo | null>(null);
const selectedWindowId = ref(0);
const currentQrUrl = ref('');
const secondsLeft = ref(ROTATION_INTERVAL_SECONDS);
const qrRenderError = ref(false);
const qrModules = ref<UQRCodeModule[][]>([]);
const enlarged = ref(false);

// Live scan feed (Task 5).
const scans = ref<VolunteerScan[]>([]);
const totalScanCount = ref(0);
const freshScanKeys = ref<Set<string>>(new Set());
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

const activityTitle = computed(() => shiftInfo.value?.activityTitle ?? 'Activity');
const sessionNumber = computed(() => shiftInfo.value?.sessionNumber ?? 1);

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
    if (!windows.length) {
        return 'qr';
    }
    if (windows.length > 0 && windows.every((w) => isWindowExpired(w))) {
        return 'closed';
    }
    const window = selectedWindow.value;
    if (window && !isWindowOpen(window)) {
        return 'upcoming';
    }
    return 'qr';
});

const upcomingHint = computed(() => {
    const window = selectedWindow.value;
    if (!window) {
        return 'Window will open soon';
    }
    const ms = Date.parse(window.opensAt) - Date.now();
    const mins = Math.max(0, Math.round(ms / 60000));
    if (mins < 1) {
        return 'Attendance starts in under a minute';
    }
    return `Attendance starts in ${mins} minute${mins === 1 ? '' : 's'}`;
});

function scanKey(scan: VolunteerScan): string {
    return `${scan.universityStudentId}|${scan.scannedAt}`;
}

function isFreshScan(scan: VolunteerScan): boolean {
    return freshScanKeys.value.has(scanKey(scan));
}

function readErrorCode(error: unknown): string {
    if (error instanceof ApiError && typeof error.data === 'object' && error.data !== null) {
        const code = (error.data as { error_code?: unknown }).error_code;
        return typeof code === 'string' ? code : '';
    }
    return '';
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

function currentBaseUrl(): string {
    const configured = (import.meta.env.VITE_ATTENDANCE_PUBLIC_BASE_URL as string | undefined) ?? '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return resolveQrBaseUrl(configured, origin);
}

function pickDisplayWindow(windows: ActiveWindow[]): ActiveWindow | null {
    const displayable = windows.filter((w) => shouldDisplayWindow(w, windows));
    return displayable.find((w) => isWindowOpen(w)) ?? displayable[0] ?? null;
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
    if (current && shouldDisplayWindow(current, windows)) {
        return;
    }
    const next = pickDisplayWindow(windows);
    // Auto-switch if the displayable window changed.
    // A new window means a new feed: reset cursor + list so early check-ins
    // in the new window (older than the previous cursor) are not skipped.
    if (next && next.id !== selectedWindowId.value) {
        selectedWindowId.value = next.id;
        lastScanTimestamp.value = null;
        scans.value = [];
        freshScanKeys.value = new Set();
        void fetchScans();
        void refreshQr();
    }
}

async function onTick(): Promise<void> {
    const nowSec = Date.now() / 1000;
    secondsLeft.value = ROTATION_INTERVAL_SECONDS - Math.floor(nowSec % ROTATION_INTERVAL_SECONDS);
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
            const fresh = new Set<string>();
            let added = 0;
            for (const scan of response.scans) {
                const key = scanKey(scan);
                fresh.add(key);
                const exists = scans.value.some((s) => scanKey(s) === key);
                if (!exists) {
                    scans.value.unshift(scan);
                    added += 1;
                }
            }
            // Keep newest-first order.
            scans.value.sort((a, b) => (a.scannedAt < b.scannedAt ? 1 : -1));
            freshScanKeys.value = fresh;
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
        localSyncMs.value = Date.now();
        shiftInfo.value = info;
        const window = pickDisplayWindow(info.activeWindows);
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

onLoad((query = {}) => {
    const safeQuery = query as Record<string, unknown>;
    const raw = safeQuery.sessionId ?? safeQuery.session_id ?? safeQuery.w;
    const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number(raw);
    sessionId.value = Number.isFinite(parsed) ? (parsed as number) : null;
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

onPullDownRefresh(() => {
    manualRefresh();
});

onUnmounted(() => {
    stopRotationTimer();
    stopFeedPolling();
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
                <view v-if="windowBadge && displayState === 'qr'" class="window-pill">
                    <text class="window-pill-text">{{ windowBadge }}</text>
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
                    </view>
                </view>

                <!-- SCAN FEED -->
                <view class="feed-section">
                    <view class="feed-header">
                        <text class="feed-title">Recent Check-ins</text>
                        <view class="feed-count">
                            <text class="feed-count-text">{{ totalScanCount }}</text>
                        </view>
                        <button class="feed-refresh" @click="manualRefresh">Refresh</button>
                    </view>
                    <view class="feed-list">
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
    border-radius: $radius-xl;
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

.window-pill {
    display: inline-block;
    margin-top: $spacing-sm;
    background: rgba(22, 163, 74, 0.12);
    border-radius: $radius-full;
    padding: 4px 14px;
}

.window-pill-text {
    font-size: $label-sm-size;
    color: $success;
    font-weight: 600;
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

.countdown-ring {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    border: 3px solid $primary;
    display: flex;
    align-items: center;
    justify-content: center;
    background: $surface;
}

.countdown-number {
    font-size: $body-md-size;
    font-weight: 700;
    color: $primary;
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
    border-radius: $radius-xl;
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

.feed-section {
    background: $surface;
    border-radius: $radius-xl;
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

.feed-new {
    background: rgba(22, 163, 74, 0.15);
    border-radius: 4px;
    padding: 2px 6px;
}

.feed-new-text {
    color: #16a34a;
    font-size: 10px;
    font-weight: 700;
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
    border-radius: $radius-xl;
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

// Big screens (>=900px): mirror Flutter volunteer_qr_view desktop layout —
// QR left (flex 5, up to ~380px), scan feed right (flex 4, scrollable).
@media (min-width: 900px) {
    .volunteer-shift-page {
        display: flex;
        flex-direction: column;
    }

    .status-card {
        max-width: 560px;
        margin-left: auto;
        margin-right: auto;
    }

    .banner {
        max-width: 1120px;
        margin-left: auto;
        margin-right: auto;
    }

    .shift-header {
        max-width: 1120px;
        margin: 0 auto;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: $spacing-md;
    }

    .shift-title-block {
        flex: 1;
    }

    .window-pill {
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
        align-items: center;
        gap: $spacing-md;
        max-width: 1120px;
        width: 100%;
        margin: 0 auto;
        padding: $spacing-md $spacing-md $spacing-lg;
        box-sizing: border-box;
    }

    .shift-main {
        flex: 5;
        display: flex;
        justify-content: center;
        align-items: center;
        min-width: 0;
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
        padding: $spacing-md;
        justify-content: center;
    }

    .qr-grid,
    .qr-error {
        width: clamp(240px, 30vw, 380px);
        height: clamp(240px, 30vw, 380px);
    }

    .qr-grid-large {
        width: 360px;
        height: 360px;
    }

    .feed-section {
        flex: 4;
        min-width: 0;
        margin: 0;
        align-self: center;
        height: 560px;
        max-height: calc(100vh - 220px);
    }

    .feed-list {
        flex: 1;
        max-height: none;
    }
}
</style>
