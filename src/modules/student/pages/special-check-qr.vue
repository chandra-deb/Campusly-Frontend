<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onHide, onLoad, onShow } from '@dcloudio/uni-app';
import UQRCode from 'uqrcodejs';
import { ApiError } from '@/app/data/api/http.client';
import { activateMySpecialQr, getMySpecialCheckHistory } from '@/app/data/api/special-checks.api';
import {
    extractSpecialCheckMessage,
    findSpecialCheckForActivity,
    type ActivateSpecialQr,
    type MySpecialCheck,
} from '@/app/data/models/special-check.models';
import {
    SPECIAL_QR_INTERVAL_SECONDS,
    specialQrInterval,
    specialQrPayload,
    specialQrRemainingSeconds,
    specialQrToken,
} from '@/app/core/crypto/special-check';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

type SpecialCheckPhase = 'loading' | 'active' | 'recognized' | 'error';

/** QR canvas size in px (~260px per the design spec). */
const QR_SIZE = 260;
/** How often we re-check `/me/special-checks` while the page is open. */
const RECOGNITION_POLL_INTERVAL_MS = 1000;

const phase = ref<SpecialCheckPhase>('loading');
const errorMessage = ref('');
const activityId = ref<number | null>(null);
const qr = ref<ActivateSpecialQr | null>(null);
const secretKey = ref('');
const recognizedTitle = ref('');
const serverTimeSec = ref(0);
const localSyncMs = ref(0);
const nowMs = ref(Date.now());
const currentInterval = ref(0);
const remainingSeconds = ref(0);
const qrModules = ref<UQRCodeModule[][]>([]);
const qrRenderError = ref(false);
const isRefreshing = ref(false);
const currentQrPayload = ref('');

const authStore = useAuthStore();

const studentDisplayName = computed(() => authStore.user.value?.name?.trim() || 'Student');
const studentDisplayId = computed(
    () => authStore.user.value?.student_id ?? authStore.user.value?.student_profile?.student_id ?? 'Unknown ID',
);

const activityTitle = computed(() => qr.value?.activityTitle || 'Special Check');

let rotationTimer: ReturnType<typeof setInterval> | null = null;
let recognitionTimer: ReturnType<typeof setInterval> | null = null;
let disposed = false;
let activationGeneration = 0;
let renderGeneration = 0;
let recognitionGeneration = 0;
let recognitionCheckInFlight = false;

function stopRotationTimer(): void {
    if (rotationTimer !== null) {
        clearInterval(rotationTimer);
        rotationTimer = null;
    }
}

function startRotationTimer(): void {
    stopRotationTimer();
    if (disposed || phase.value !== 'active') return;
    rotationTimer = setInterval(() => {
        void tickRotation();
    }, 1000);
}

function stopRecognitionPoll(): void {
    if (recognitionTimer !== null) {
        clearInterval(recognitionTimer);
        recognitionTimer = null;
    }
}

function startRecognitionPoll(): void {
    stopRecognitionPoll();
    if (disposed || phase.value !== 'active') return;
    recognitionTimer = setInterval(() => {
        void handleRecognitionCheck();
    }, RECOGNITION_POLL_INTERVAL_MS);
}

/**
 * One read of the student's special-check history. A matching entry means a
 * volunteer has marked them for this activity. Failures are swallowed: a
 * flaky request must not disturb the QR or stop the poll.
 */
async function fetchMyRecognition(): Promise<MySpecialCheck | null> {
    if (disposed || recognitionCheckInFlight) return null;
    recognitionCheckInFlight = true;
    const generation = ++recognitionGeneration;
    try {
        const response = await getMySpecialCheckHistory();
        if (disposed || generation !== recognitionGeneration) return null;
        return findSpecialCheckForActivity(response, activityId.value);
    } catch {
        return null;
    } finally {
        if (generation === recognitionGeneration) recognitionCheckInFlight = false;
    }
}

/** Poll callback: recognize the student the moment their mark shows up. */
async function handleRecognitionCheck(): Promise<void> {
    const check = await fetchMyRecognition();
    if (check && !disposed && phase.value === 'active') {
        onRecognized(check);
    }
}

function onRecognized(check: MySpecialCheck): void {
    recognitionGeneration += 1;
    stopRotationTimer();
    stopRecognitionPoll();
    secretKey.value = '';
    qr.value = null;
    currentQrPayload.value = '';
    qrModules.value = [];
    recognizedTitle.value = check.activityTitle;
    phase.value = 'recognized';
}

function goProgress(): void {
    const title = recognizedTitle.value || activityTitle.value;
    uni.navigateTo({
        url: `${toPageUrl(APP_ROUTES.STUDENT_PROGRESS_DETAIL)}?activityId=${activityId.value}&title=${encodeURIComponent(title)}`,
    });
}

function goHome(): void {
    uni.navigateTo({
        url: toPageUrl(APP_ROUTES.STUDENT_ME),
    });
}

/** 1s visual tick: advance the local clock, recompute countdown, rotate on slot change. */
async function tickRotation(): Promise<void> {
    if (disposed || isRefreshing.value || phase.value !== 'active') {
        return;
    }
    nowMs.value = Date.now();
    const serverSec = serverTimeSec.value + (nowMs.value - localSyncMs.value) / 1000;
    const interval = specialQrInterval(serverSec);
    remainingSeconds.value = specialQrRemainingSeconds(
        serverTimeSec.value,
        localSyncMs.value,
        nowMs.value,
        SPECIAL_QR_INTERVAL_SECONDS,
    );
    if (interval !== currentInterval.value) {
        currentInterval.value = interval;
        await rotateQr();
    }
}

/** Derive the token from the server-anchored interval and re-render the QR. */
async function rotateQr(): Promise<void> {
    const activeQr = qr.value;
    if (disposed || !activeQr || !secretKey.value) {
        return;
    }
    const activation = activationGeneration;
    const render = ++renderGeneration;
    const interval = currentInterval.value;
    const isCurrent = () => !disposed && activation === activationGeneration && render === renderGeneration &&
        interval === currentInterval.value;
    try {
        const token = await specialQrToken(secretKey.value, activeQr.studentId, activeQr.activityId, interval);
        if (!isCurrent()) return;
        currentQrPayload.value = specialQrPayload(activeQr.studentId, activeQr.activityId, token);
        renderQrCode();
    } catch {
        if (!isCurrent()) return;
        currentQrPayload.value = '';
        qrModules.value = [];
        qrRenderError.value = true;
    }
}

function renderQrCode(): void {
    if (!currentQrPayload.value) {
        return;
    }
    try {
        const qrCode = new UQRCode();
        qrCode.data = currentQrPayload.value;
        qrCode.size = QR_SIZE;
        qrCode.margin = 2;
        qrCode.foregroundColor = '#1A1A2E';
        qrCode.backgroundColor = '#FFFFFF';
        qrCode.make();
        qrModules.value = qrCode.modules;
        qrRenderError.value = false;
    } catch {
        qrModules.value = [];
        qrRenderError.value = true;
    }
}

async function loadQr(): Promise<void> {
    if (disposed || !activityId.value) return;
    const generation = ++activationGeneration;
    renderGeneration += 1;
    stopRotationTimer();
    // Refresh invalidates the previous server secret: never keep showing its QR
    // while activation or a replacement HMAC is pending.
    secretKey.value = '';
    qr.value = null;
    currentQrPayload.value = '';
    qrModules.value = [];
    phase.value = 'loading';
    isRefreshing.value = true;
    errorMessage.value = '';
    try {
        const response = await activateMySpecialQr(activityId.value ?? 0);
        if (disposed || generation !== activationGeneration) return;
        qr.value = response;
        secretKey.value = response.secretKey;
        serverTimeSec.value = response.serverTime;
        localSyncMs.value = Date.now();
        nowMs.value = Date.now();
        currentInterval.value = specialQrInterval(serverTimeSec.value);
        remainingSeconds.value = specialQrRemainingSeconds(
            serverTimeSec.value,
            localSyncMs.value,
            nowMs.value,
            SPECIAL_QR_INTERVAL_SECONDS,
        );
        await rotateQr();
        if (disposed || generation !== activationGeneration) return;
        phase.value = 'active';
        startRotationTimer();
    } catch (error) {
        if (disposed || generation !== activationGeneration) return;
        stopRotationTimer();
        stopRecognitionPoll();
        phase.value = 'error';
        errorMessage.value =
            error instanceof ApiError
                ? extractSpecialCheckMessage(error.data)
                : error instanceof Error
                    ? error.message
                    : '';
        if (!errorMessage.value) {
            errorMessage.value = 'Unable to activate your Special Check right now.';
        }
    } finally {
        if (!disposed && generation === activationGeneration) isRefreshing.value = false;
    }
}

async function refreshNow(): Promise<void> {
    // Shared retry/refresh entry: re-calls `my-qr` (fresh secret invalidates the
    // old QR) and is a no-op while a request is already in flight.
    if (disposed || isRefreshing.value) {
        return;
    }
    await loadQr();
}

function parseNumberParam(query: Record<string, unknown>, key: string): number | null {
    const value = query[key];
    let raw: string | number | undefined;
    if (typeof value === 'string') {
        raw = value;
    } else if (typeof value === 'number') {
        raw = value;
    } else if (Array.isArray(value) && typeof value[0] === 'string') {
        raw = value[0];
    }
    if (raw === undefined) {
        return null;
    }
    const parsed = Number.parseInt(String(raw), 10);
    return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Check for an existing mark before activating the QR: a student can only be
 * marked once per activity, so a reopened page goes straight to recognition.
 */
async function initialize(): Promise<void> {
    const check = await fetchMyRecognition();
    if (disposed) return;
    if (check) {
        onRecognized(check);
        return;
    }
    await loadQr();
    if (!disposed && phase.value === 'active') startRecognitionPoll();
}

onLoad((query = {}) => {
    const parsedActivityId = parseNumberParam(query as Record<string, unknown>, 'activityId');
    activityId.value = parsedActivityId;
    if (!parsedActivityId) {
        phase.value = 'error';
        errorMessage.value = 'Missing activity id.';
        return;
    }
    void initialize();
});

onShow(() => {
    // onShow may fire before initialize() reaches the active phase; this is a
    // no-op until then and idempotent afterwards.
    if (!disposed) startRecognitionPoll();
});

onHide(() => {
    stopRecognitionPoll();
});

onUnmounted(() => {
    disposed = true;
    activationGeneration += 1;
    renderGeneration += 1;
    recognitionGeneration += 1;
    stopRotationTimer();
    stopRecognitionPoll();
    secretKey.value = '';
    qr.value = null;
    currentQrPayload.value = '';
    qrModules.value = [];
    recognizedTitle.value = '';
});
</script>

<template>
    <view class="special-check-qr-page">
        <!-- LOADING -->
        <view v-if="phase === 'loading'" class="state-card loading-card">
            <view class="loading-row">
                <view class="spinner" />
                <text class="loading-text">Preparing your Special Check…</text>
            </view>
        </view>

        <!-- ERROR -->
        <template v-else-if="phase === 'error'">
            <view class="state-card error-card">
                <text class="state-title">Special Check Unavailable</text>
                <text class="error-box-text">{{ errorMessage }}</text>
                <text class="state-subtitle">Ask the president to open Special Check</text>
                <up-button type="primary" size="small" :disabled="isRefreshing" @click="refreshNow">Try again</up-button>
            </view>
        </template>

        <!-- RECOGNIZED -->
        <template v-else-if="phase === 'recognized'">
            <view class="recognition-overlay">
                <view class="spotlight">
                    <view class="check-ring">
                        <text class="check-glyph">✓</text>
                    </view>
                </view>
                <text class="recognition-title">You are recognized as Special!</text>
                <text class="recognition-subtitle">{{ recognizedTitle || activityTitle }}</text>
                <text class="recognition-hint">An organizer-only flag for this activity</text>
                <up-button type="primary" class="recognition-cta" @click="goProgress">View my progress</up-button>
                <up-button plain type="primary" class="recognition-home" @click="goHome">Go home</up-button>
            </view>
        </template>

        <!-- ACTIVE -->
        <template v-else>
            <view class="qr-layout">
                <view class="qr-hero">
                    <text class="hero-title">Special Check</text>
                    <text class="hero-subtitle">{{ activityTitle }}</text>
                </view>

                <view class="content-wrap">
                    <view class="qr-card">
                        <view class="qr-panel">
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
                            <view v-else-if="qrRenderError" class="qr-error">
                                <text class="qr-error-text">Could not display your QR — please reopen this page.</text>
                            </view>
                        </view>

                        <view class="student-block">
                            <text class="qr-student">{{ studentDisplayName }}</text>
                            <text class="qr-student-id">University ID {{ studentDisplayId }}</text>
                        </view>

                        <view class="countdown-pill">
                            <text class="countdown-text">Refreshes in {{ remainingSeconds }}s</text>
                        </view>
                        <text class="qr-instruction">Show this QR to a volunteer</text>
                    </view>
                </view>
            </view>
        </template>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.special-check-qr-page {
    min-height: 100vh;
    background: linear-gradient(180deg, rgba(230, 57, 70, 0.1) 0%, $background 42%);
    font-family: $font-family;
    padding-bottom: calc($spacing-lg + env(safe-area-inset-bottom));
    box-sizing: border-box;
}

.qr-layout {
    min-height: calc(100vh - $spacing-lg - env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
}

.qr-hero {
    background: $primary-gradient;
    border-radius: 0 0 $radius-xl $radius-xl;
    padding: calc(#{$spacing-xl} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $container-margin calc($spacing-xl + $spacing-lg);
    box-shadow: 0 8px 24px rgba(230, 57, 70, 0.18);
}

.hero-title {
    display: block;
    font-size: $h1-size;
    font-weight: $h1-weight;
    color: $text-on-primary;
}

.hero-subtitle {
    display: block;
    margin-top: 4rpx;
    font-size: $body-md-size;
    color: rgba(255, 255, 255, 0.85);
}

.content-wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0 $container-margin;
    margin-top: -$spacing-xl;
}

.state-card {
    background: $card;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    margin: calc(#{$spacing-lg} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $container-margin 0;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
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
    animation: special-check-spin 1s linear infinite;
}

.loading-text {
    font-size: $body-md-size;
    color: $text-secondary;
}

.error-card {
    background: $card;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.state-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
}

.error-box-text {
    display: block;
    font-size: $body-md-size;
    color: $error;
    line-height: 1.5;
}

.state-subtitle {
    display: block;
    font-size: $body-md-size;
    color: $text-secondary;
}

.qr-card {
    width: 100%;
    max-width: 720px;
    background: $surface;
    border-radius: $radius-xl;
    padding: $spacing-md;
    box-shadow: $shadow-elevated;
    display: flex;
    flex-direction: column;
    align-items: center;
    box-sizing: border-box;
}

.qr-panel {
    background: #ffffff;
    border: 1px solid $divider;
    border-radius: $radius-lg;
    padding: $spacing-xs;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.04);
}

.qr-grid {
    width: 260px;
    height: 260px;
    display: flex;
    flex-direction: column;
    background: #ffffff;
    padding: 8px;
    box-sizing: border-box;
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
    width: 260px;
    height: 260px;
    display: flex;
    align-items: center;
    justify-content: center;
}

.qr-error-text {
    color: $error;
    font-size: $body-md-size;
    text-align: center;
}

.student-block {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-top: $spacing-md;
}

.qr-student {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
    text-align: center;
}

.qr-student-id {
    display: block;
    margin-top: 2px;
    font-size: $label-sm-size;
    color: $text-secondary;
    text-align: center;
}

.countdown-pill {
    margin-top: $spacing-md;
    background: rgba(230, 57, 70, 0.08);
    border-radius: $radius-full;
    padding: $spacing-xs $spacing-lg;
}

.countdown-text {
    display: block;
    font-size: $body-lg-size;
    font-weight: $body-lg-weight;
    color: $primary;
    font-variant-numeric: tabular-nums;
    text-align: center;
}

.qr-instruction {
    display: block;
    margin-top: $spacing-md;
    font-size: $body-md-size;
    color: $text-secondary;
    text-align: center;
}

.recognition-overlay {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: $spacing-lg;
    box-sizing: border-box;
    text-align: center;
    gap: $spacing-sm;
}

.spotlight {
    width: 220px;
    height: 220px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: $spacing-lg;
    background: radial-gradient(circle, rgba(76, 175, 80, 0.28) 0%, rgba(76, 175, 80, 0.08) 45%, transparent 70%);
    animation: recognition-glow 2.4s ease-in-out infinite;
}

.check-ring {
    width: 112px;
    height: 112px;
    border-radius: 50%;
    background: linear-gradient(135deg, #4caf50 0%, #2e7d32 100%);
    box-shadow: 0 0 0 12px rgba(76, 175, 80, 0.14), 0 18px 40px rgba(46, 125, 50, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
    animation: recognition-pop 600ms cubic-bezier(0.18, 1.4, 0.4, 1) both;
}

.check-glyph {
    color: #ffffff;
    font-size: 64px;
    font-weight: 700;
    line-height: 1;
}

.recognition-title {
    display: block;
    font-size: $h2-size;
    font-weight: $h2-weight;
    color: $text-primary;
    line-height: 1.3;
}

.recognition-subtitle {
    display: block;
    font-size: $body-lg-size;
    font-weight: 600;
    color: $success;
}

.recognition-hint {
    display: block;
    font-size: $label-sm-size;
    color: $text-hint;
}

.recognition-cta {
    width: 100%;
    max-width: 320px;
    margin-top: $spacing-lg;
}

.recognition-home {
    width: 100%;
    max-width: 320px;
}

@keyframes recognition-glow {
    0%,
    100% {
        transform: scale(1);
        opacity: 0.85;
    }
    50% {
        transform: scale(1.12);
        opacity: 1;
    }
}

@keyframes recognition-pop {
    0% {
        transform: scale(0.4);
        opacity: 0;
    }
    100% {
        transform: scale(1);
        opacity: 1;
    }
}

@keyframes special-check-spin {
    to {
        transform: rotate(360deg);
    }
}

@media (max-width: 360px) {
    .qr-grid,
    .qr-error {
        width: 220px;
        height: 220px;
    }
}
</style>
