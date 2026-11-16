<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import UQRCode from 'uqrcodejs';
import { ApiError } from '@/app/data/api/http.client';
import { activateMySpecialQr, getMySpecialCheckHistory } from '@/app/data/api/special-checks.api';
import {
    extractSpecialCheckMessage,
    type ActivateSpecialQr,
    type MySpecialChecksList,
} from '@/app/data/models/special-check.models';
import {
    SPECIAL_QR_INTERVAL_SECONDS,
    specialQrInterval,
    specialQrPayload,
    specialQrRemainingSeconds,
    specialQrToken,
} from '@/app/core/crypto/special-check';
import { useAuthStore } from '@/app/store/auth.store';

type SpecialCheckPhase = 'loading' | 'active' | 'error';

/** QR canvas size in px (~260px per the design spec). */
const QR_SIZE = 260;

const phase = ref<SpecialCheckPhase>('loading');
const errorMessage = ref('');
const activityId = ref<number | null>(null);
const qr = ref<ActivateSpecialQr | null>(null);
const history = ref<MySpecialChecksList | null>(null);
const historyLoading = ref(false);
const historyError = ref('');
const secretKey = ref('');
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
let disposed = false;
let activationGeneration = 0;
let renderGeneration = 0;
let historyGeneration = 0;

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

async function loadHistory(): Promise<void> {
    if (disposed) return;
    const generation = ++historyGeneration;
    historyLoading.value = true;
    historyError.value = '';
    try {
        const response = await getMySpecialCheckHistory();
        if (disposed || generation !== historyGeneration) return;
        history.value = response;
    } catch (error) {
        if (disposed || generation !== historyGeneration) return;
        historyError.value = (error instanceof ApiError ? extractSpecialCheckMessage(error.data) :
            error instanceof Error ? error.message : '') || 'Unable to load history.';
    } finally {
        if (!disposed && generation === historyGeneration) historyLoading.value = false;
    }
}

function formatMarkedAt(value: string): string {
    if (!value) {
        return '';
    }
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) {
        return value;
    }
    const date = new Date(parsed);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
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

onLoad((query = {}) => {
    void loadHistory();
    const parsedActivityId = parseNumberParam(query as Record<string, unknown>, 'activityId');
    activityId.value = parsedActivityId;
    if (!parsedActivityId) {
        phase.value = 'error';
        errorMessage.value = 'Missing activity id.';
        return;
    }
    void loadQr();
});

onUnmounted(() => {
    disposed = true;
    activationGeneration += 1;
    renderGeneration += 1;
    historyGeneration += 1;
    stopRotationTimer();
    secretKey.value = '';
    qr.value = null;
    currentQrPayload.value = '';
    qrModules.value = [];
    history.value = null;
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

        <!-- ACTIVE -->
        <template v-else>
            <view class="content-wrap">
                <view class="page-header">
                    <view class="page-header-copy">
                        <text class="page-title">Special Check</text>
                        <text class="page-subtitle">{{ activityTitle }}</text>
                    </view>
                </view>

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
                    <view v-else-if="qrRenderError" class="qr-error">
                        <text class="qr-error-text">Special Check QR failed to render — refresh to retry</text>
                    </view>
                    <text class="qr-student">{{ studentDisplayName }}</text>
                    <text class="qr-student-id">University ID {{ studentDisplayId }}</text>
                    <text class="countdown-text">Refreshes in {{ remainingSeconds }}s</text>
                    <text class="qr-instruction">Show this QR to a volunteer</text>
                    <up-button
                        plain
                        type="primary"
                        size="small"
                        :disabled="isRefreshing"
                        @click="refreshNow"
                    >
                        Refresh now
                    </up-button>
                    <text class="qr-hint">Don't use a screenshot — the code changes every 30s</text>
                    <text class="qr-explainer">An organizer-only flag for this activity</text>
                </view>
            </view>

        </template>

        <view class="history-card">
            <text class="section-title">My Special Check history</text>
            <text v-if="historyLoading" class="history-empty">Loading history…</text>
            <view v-else-if="historyError" class="error-box">
                <text class="error-box-text">{{ historyError }}</text>
                <up-button size="small" @click="loadHistory">Retry history</up-button>
            </view>
            <view v-if="history && history.checks.length" class="history-list">
                <view v-for="(check, index) in history.checks" :key="index" class="history-item">
                    <view class="history-main">
                        <text class="history-activity">{{ check.activityTitle }}</text>
                        <text class="history-meta">{{ formatMarkedAt(check.markedAt) }} · {{ check.method }}</text>
                    </view>
                    <view class="history-badge">
                        <text class="history-badge-text">Marked Special</text>
                    </view>
                </view>
            </view>
            <text v-else-if="!historyLoading && !historyError" class="history-empty">No special checks yet.</text>
        </view>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.special-check-qr-page {
    min-height: 100vh;
    background: $background;
    padding: $spacing-lg $container-margin calc($spacing-lg + env(safe-area-inset-bottom));
    box-sizing: border-box;
}

.content-wrap {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.page-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: $spacing-sm;
}

.page-header-copy {
    min-width: 0;
}

.page-title {
    display: block;
    font-size: $h2-size;
    font-weight: $h2-weight;
    color: $text-primary;
}

.page-subtitle {
    display: block;
    margin-top: 2px;
    font-size: $body-md-size;
    color: $text-secondary;
}

.state-card {
    background: $card;
    border-radius: $radius-lg;
    padding: $spacing-lg;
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
    background: $surface;
    border-radius: $radius-xl;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    align-items: center;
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

.qr-student {
    display: block;
    margin-top: $spacing-md;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
}

.qr-student-id {
    display: block;
    margin-top: 2px;
    font-size: $label-sm-size;
    color: $text-secondary;
}

.countdown-text {
    display: block;
    margin-top: $spacing-sm;
    font-size: $body-lg-size;
    font-weight: $body-lg-weight;
    color: $text-primary;
    font-variant-numeric: tabular-nums;
}

.qr-instruction {
    display: block;
    margin-top: $spacing-sm;
    font-size: $body-md-size;
    color: $text-secondary;
    text-align: center;
}

.qr-hint {
    display: block;
    margin-top: $spacing-sm;
    font-size: $label-sm-size;
    color: $text-hint;
    text-align: center;
}

.qr-explainer {
    display: block;
    margin-top: $spacing-xs;
    font-size: $label-sm-size;
    color: $text-hint;
    text-align: center;
}

.history-card {
    background: $surface;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.section-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
    line-height: $h3-line;
}

.history-list {
    display: flex;
    flex-direction: column;
}

.history-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-sm;
    padding: $spacing-sm 0;
    border-bottom: 1px solid $divider;
}

.history-item:last-child {
    border-bottom: none;
}

.history-main {
    min-width: 0;
}

.history-activity {
    display: block;
    font-size: $body-md-size;
    font-weight: 600;
    color: $text-primary;
}

.history-meta {
    display: block;
    margin-top: 2px;
    font-size: $label-sm-size;
    color: $text-secondary;
}

.history-badge {
    flex-shrink: 0;
    background: rgba(76, 175, 80, 0.12);
    border-radius: $radius-full;
    padding: 4px 14px;
}

.history-badge-text {
    display: block;
    font-size: $label-sm-size;
    font-weight: 600;
    color: $success;
}

.history-empty {
    display: block;
    font-size: $body-md-size;
    color: $text-hint;
    text-align: center;
    padding: $spacing-sm 0;
}

@keyframes special-check-spin {
    to {
        transform: rotate(360deg);
    }
}
</style>
