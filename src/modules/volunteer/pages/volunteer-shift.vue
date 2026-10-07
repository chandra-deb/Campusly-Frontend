<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import QRCode from 'qrcode';
import { ApiError } from '@/app/data/api/http.client';
import { startVolunteerShift } from '@/app/data/api/volunteer.api';
import {
    ROTATION_INTERVAL_SECONDS,
    currentInterval,
    volunteerToken,
} from '@/app/core/crypto/hmac';
import {
    buildVolunteerAttendanceLink,
    resolveQrBaseUrl,
} from '@/app/core/utils/attendance-links';
import type { ActiveWindow, VolunteerShiftInfo } from '@/app/data/models/volunteer.models';
import { isWindowOpen, shouldDisplayWindow } from '@/app/data/models/volunteer.models';

type ShiftPhase = 'pre' | 'starting' | 'active' | 'error';

const QR_CANVAS_SIZE = 248;
const QR_CANVAS_SIZE_LARGE = 320;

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
const enlarged = ref(false);

const qrCanvas = ref<HTMLCanvasElement | null>(null);
const qrCanvasLarge = ref<HTMLCanvasElement | null>(null);

let rotationTimer: ReturnType<typeof setInterval> | null = null;
let lastInterval = -1;

const activityTitle = computed(() => shiftInfo.value?.activityTitle ?? 'Activity');
const sessionNumber = computed(() => shiftInfo.value?.sessionNumber ?? 1);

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

async function renderQrCanvases(): Promise<void> {
    if (!currentQrUrl.value) {
        return;
    }
    await nextTick();
    qrRenderError.value = false;
    const targets: Array<{ el: HTMLCanvasElement | null; size: number }> = [
        { el: qrCanvas.value, size: QR_CANVAS_SIZE },
        ...(enlarged.value ? [{ el: qrCanvasLarge.value, size: QR_CANVAS_SIZE_LARGE }] : []),
    ];
    for (const target of targets) {
        if (!target.el) {
            continue;
        }
        try {
            await QRCode.toCanvas(target.el, currentQrUrl.value, {
                width: target.size,
                margin: 2,
                errorCorrectionLevel: 'M',
                color: { dark: '#1A1A2E', light: '#FFFFFF' },
            });
        } catch {
            qrRenderError.value = true;
        }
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
    await renderQrCanvases();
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
    if (next && next.id !== selectedWindowId.value) {
        selectedWindowId.value = next.id;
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
        void onTick();
    }
}

watch(enlarged, (isOpen) => {
    if (isOpen && currentQrUrl.value) {
        void renderQrCanvases();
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
        startRotationTimer();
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

function goBack(): void {
    uni.navigateBack();
}

onLoad((query = {}) => {
    const safeQuery = query as Record<string, unknown>;
    const raw = safeQuery.sessionId ?? safeQuery.session_id ?? safeQuery.w;
    const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number(raw);
    sessionId.value = Number.isFinite(parsed) ? (parsed as number) : null;
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                onVisibilityReturn();
            }
        });
    }
});

onUnmounted(() => {
    stopRotationTimer();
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
            <view class="shift-header">
                <view class="shift-title-block">
                    <text class="shift-activity">{{ activityTitle }}</text>
                    <text class="shift-session">Session {{ sessionNumber }}</text>
                </view>
                <view v-if="windowBadge" class="window-pill">
                    <text class="window-pill-text">{{ windowBadge }}</text>
                </view>
            </view>

            <view class="qr-section" @click="enlarged = true">
                <view class="qr-card">
                    <canvas
                        v-show="!qrRenderError"
                        ref="qrCanvas"
                        :width="QR_CANVAS_SIZE"
                        :height="QR_CANVAS_SIZE"
                        class="qr-canvas"
                    />
                    <view v-if="qrRenderError" class="qr-error">
                        <text class="qr-error-text">QR failed to render. Reopening…</text>
                    </view>
                </view>
                <view class="countdown-row">
                    <view class="countdown-ring">
                        <text class="countdown-number">{{ secondsLeft }}</text>
                    </view>
                    <text class="countdown-label">New code in {{ secondsLeft }}s · tap QR to enlarge</text>
                </view>
            </view>

            <view v-if="enlarged" class="qr-overlay" @click="enlarged = false">
                <view class="qr-overlay-card" @click.stop>
                    <canvas
                        ref="qrCanvasLarge"
                        :width="QR_CANVAS_SIZE_LARGE"
                        :height="QR_CANVAS_SIZE_LARGE"
                        class="qr-canvas-large"
                    />
                    <text class="qr-overlay-hint">Tap outside to close</text>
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

.qr-canvas {
    width: 240px;
    height: 240px;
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

.qr-canvas-large {
    width: 300px;
    height: 300px;
}

.qr-overlay-hint {
    display: block;
    margin-top: $spacing-sm;
    font-size: $body-md-size;
    color: $text-secondary;
}

@keyframes spin {
    to {
        transform: rotate(360deg);
    }
}
</style>
