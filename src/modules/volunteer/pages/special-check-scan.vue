<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { onHide, onLoad, onShow } from '@dcloudio/uni-app';
import { Html5Qrcode } from 'html5-qrcode';
import { ApiError } from '@/app/data/api/http.client';
import {
    getVolunteerSpecialStatus,
    markSpecialManually,
    scanSpecialQr,
    searchSpecialCheckStudents,
} from '@/app/data/api/special-checks.api';
import {
    extractSpecialCheckMessage,
    scanStatusTone,
    type ScanResult,
    type SpecialCheckStudent,
    type VolunteerSpecialStatus,
} from '@/app/data/models/special-check.models';

type ScanPhase = 'loading' | 'ready' | 'no-permission' | 'error';
type ScanTab = 'scan' | 'manual';

const STATUS_POLL_INTERVAL_MS = 3000;
const RESULT_BANNER_AUTO_DISMISS_MS = 6000;
const MANUAL_SEARCH_DEBOUNCE_MS = 300;
const MANUAL_SEARCH_MIN_CHARS = 2;
const MANUAL_SEARCH_LIMIT = 20;

const isVisible = ref(false);

const phase = ref<ScanPhase>('loading');
const errorMessage = ref('');
const status = ref<VolunteerSpecialStatus | null>(null);
const activityTitle = ref('Special Check');
const totalMarked = ref(0);
const windowOpen = ref(false);

const activeTab = ref<ScanTab>('scan');
const cameraError = ref(false);
const cameraNotice = ref('Camera unavailable — mark manually instead.');
const scannerStarting = ref(false);

const resultBanner = ref<ScanResult | null>(null);
const resultBannerTone = computed((): 'success' | 'info' => scanStatusTone(resultBanner.value?.status ?? ''));

const manualQuery = ref('');
const manualResults = ref<SpecialCheckStudent[]>([]);
const manualSearching = ref(false);
const manualSearchError = ref('');
const manualTarget = ref<SpecialCheckStudent | null>(null);
const isMarking = ref(false);
const markError = ref('');

const activityId = ref<number | null>(null);

let statusPollTimer: ReturnType<typeof setInterval> | null = null;
let bannerTimer: ReturnType<typeof setTimeout> | null = null;
let manualDebounce: ReturnType<typeof setTimeout> | null = null;
let manualSearchSeq = 0;
let busy = false;
let scanner: Html5Qrcode | null = null;
const scanError = ref('');

const manualActive = computed((): boolean => manualQuery.value.trim().length >= MANUAL_SEARCH_MIN_CHARS);
const manualSearchPlaceholder = computed((): string => 'Search by student number or name');
const manualSearchHint = computed((): string =>
    manualQuery.value.trim().length < MANUAL_SEARCH_MIN_CHARS ? 'Type at least 2 characters to search.' : '',
);

// --- Result banner (MARKED green / ALREADY_MARKED neutral info, auto-dismiss) ---

function applyScanResult(result: ScanResult): void {
    resultBanner.value = result;
    if (bannerTimer !== null) {
        clearTimeout(bannerTimer);
        bannerTimer = null;
    }
    bannerTimer = setTimeout(() => {
        resultBanner.value = null;
    }, RESULT_BANNER_AUTO_DISMISS_MS);
    // Marks move the headline count — resync through the same poll path.
    void loadStatus();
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

// --- Scanner lifecycle (html5-qrcode v2, single instance, busy-locked decode) ---

async function startScanner(): Promise<void> {
    if (scanner || scannerStarting.value || cameraError.value) {
        return;
    }
    // The reader container only exists while the scan tab is mounted; never
    // attempt a start from another tab (e.g. a status-poll refresh while the
    // volunteer is on the manual tab) — that would throw on the missing node and
    // flip the screen into the camera-error fallback.
    if (activeTab.value !== 'scan') {
        return;
    }
    scannerStarting.value = true;
    try {
        // The container element must exist in the DOM before start() runs — it
        // stays mounted for the whole open/scan state (spinner overlays via CSS),
        // so a late start() never races an unmount.
        await nextTick();
        const instance = new Html5Qrcode('special-check-qr-reader');
        scanner = instance;
        await scanner.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: 250 },
            async (decodedText: string) => {
                await handleScan(decodedText);
            },
            () => {},
        );
        cameraError.value = false;
    } catch {
        // Camera unavailable / permission denied / no camera — fall back to manual.
        cameraError.value = true;
        activeTab.value = 'manual';
        cameraNotice.value = 'Camera unavailable — mark manually instead.';
    } finally {
        scannerStarting.value = false;
    }
}

async function stopScanner(): Promise<void> {
    const instance = scanner;
    scanner = null;
    if (!instance) {
        return;
    }
    try {
        await instance.stop();
    } catch {
        // Already stopped / stopped before cleanup — nothing to release.
    }
    try {
        instance.clear();
    } catch {
        // Best-effort cleanup only.
    }
}

async function handleScan(decodedText: string): Promise<void> {
    if (busy) {
        return;
    }
    busy = true;
    scanError.value = '';
    try {
        // The decoded text is the raw student QR payload — posted verbatim as
        // qr_payload, with no parsing or re-encoding on the client.
        const result = await scanSpecialQr(activityId.value ?? 0, decodedText);
        applyScanResult(result);
    } catch (error) {
        const scanErrorMessage =
            error instanceof ApiError
                ? extractSpecialCheckMessage(error.data)
                : error instanceof Error
                  ? error.message
                  : '';
        // A 400 means the window closed (or the QR went stale) mid-scan.
        if (error instanceof ApiError && error.statusCode === 400) {
            await stopScanner();
            void loadStatus();
        }
        // Every scan failure (expired QR, window closed, network…) surfaces the
        // server message verbatim; the 400 additionally refreshes window state.
        scanError.value = scanErrorMessage;
    } finally {
        busy = false;
    }
}

// --- Status load + 3s poll while visible ---

async function loadStatus(): Promise<void> {
    const id = activityId.value;
    if (id == null) {
        phase.value = 'error';
        errorMessage.value = 'Missing activity id.';
        return;
    }
    try {
        const response = await getVolunteerSpecialStatus(id);
        status.value = response;
        activityTitle.value = response.activityTitle;
        totalMarked.value = response.totalMarked;
        windowOpen.value = response.windowOpen;
        phase.value = 'ready';
        if (statusPollTimer === null && isVisible.value) {
            startStatusPoll();
        }
        if (response.windowOpen) {
            await startScanner();
        } else {
            await stopScanner();
        }
    } catch (error) {
        if (error instanceof ApiError && (error.statusCode === 403 || error.statusCode === 404)) {
            phase.value = 'no-permission';
            return;
        }
        phase.value = 'error';
        errorMessage.value =
            error instanceof ApiError
                ? extractSpecialCheckMessage(error.data)
                : error instanceof Error
                  ? error.message
                  : '';
        if (!errorMessage.value) {
            errorMessage.value = 'Unable to load Special Check right now.';
        }
    }
}

function startStatusPoll(): void {
    stopStatusPoll();
    // Poll only while the page is visible — an in-flight request that resolves
    // after onHide must not re-arm the interval.
    if (!isVisible.value) {
        return;
    }
    statusPollTimer = setInterval(() => {
        void loadStatus();
    }, STATUS_POLL_INTERVAL_MS);
}

function stopStatusPoll(): void {
    if (statusPollTimer !== null) {
        clearInterval(statusPollTimer);
        statusPollTimer = null;
    }
}

// --- Manual marking fallback ---

function closeManualSearch(): void {
    if (manualDebounce !== null) {
        clearTimeout(manualDebounce);
        manualDebounce = null;
    }
    manualQuery.value = '';
    manualResults.value = [];
    manualSearchError.value = '';
    manualSearching.value = false;
    manualSearchSeq += 1;
}

async function runManualSearch(query: string): Promise<void> {
    const id = activityId.value;
    if (id == null) {
        return;
    }
    manualSearchSeq += 1;
    const seq = manualSearchSeq;
    manualSearching.value = true;
    manualSearchError.value = '';
    try {
        const response = await searchSpecialCheckStudents(id, query, MANUAL_SEARCH_LIMIT);
        if (seq !== manualSearchSeq) {
            return;
        }
        manualResults.value = response.results;
    } catch (error) {
        if (seq !== manualSearchSeq) {
            return;
        }
        manualResults.value = [];
        manualSearchError.value = error instanceof ApiError ? extractSpecialCheckMessage(error.data) : 'Search failed.';
    } finally {
        if (seq === manualSearchSeq) {
            manualSearching.value = false;
        }
    }
}

watch(
    activeTab,
    (tab) => {
        // Leaving the scan tab stops the camera stream; returning restarts it
        // against a freshly mounted reader node.
        if (tab === 'manual') {
            void stopScanner();
        } else if (tab === 'scan') {
            void startScanner();
        }
    },
);

watch(
    manualQuery,
    (value) => {
        if (manualDebounce !== null) {
            clearTimeout(manualDebounce);
            manualDebounce = null;
        }
        const query = value.trim();
        if (query.length < MANUAL_SEARCH_MIN_CHARS) {
            // Below the 2-char floor: never fire a request, just drop stale state.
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
    },
);

function requestManualMark(student: SpecialCheckStudent): void {
    manualTarget.value = student;
    markError.value = '';
    uni.showModal({
        title: 'Mark as Special?',
        content: `Mark ${student.name} as Special?`,
        success: (result) => {
            if (result.confirm) {
                confirmManualMark();
            }
        },
    });
}

function confirmManualMark(): void {
    const student = manualTarget.value;
    if (!student || isMarking.value) {
        return;
    }
    isMarking.value = true;
    markError.value = '';
    void (async () => {
        try {
            const result = await markSpecialManually(activityId.value ?? 0, student.universityId);
            applyScanResult(result);
        } catch (error) {
            markError.value = error instanceof ApiError ? extractSpecialCheckMessage(error.data) : 'Could not mark Special. Please try again.';
        } finally {
            isMarking.value = false;
        }
    })();
}

// --- Lifecycle hooks ---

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
    const parsedActivityId = parseNumberParam(query as Record<string, unknown>, 'activityId');
    activityId.value = parsedActivityId;
    if (!parsedActivityId) {
        phase.value = 'error';
        errorMessage.value = 'Missing activity id.';
        return;
    }
    void loadStatus();
});

onShow(() => {
    // Poll only while the screen is visible and in an actionable state; refresh
    // immediately so a stale open/closed state is never shown for up to 3s.
    isVisible.value = true;
    if (phase.value === 'ready') {
        void loadStatus();
        startStatusPoll();
    }
});

onHide(() => {
    isVisible.value = false;
    stopStatusPoll();
});

onUnmounted(() => {
    stopStatusPoll();
    if (manualDebounce !== null) {
        clearTimeout(manualDebounce);
        manualDebounce = null;
    }
    if (bannerTimer !== null) {
        clearTimeout(bannerTimer);
        bannerTimer = null;
    }
    void stopScanner();
});
</script>

<template>
    <view class="special-check-scan-page">
        <!-- LOADING -->
        <view v-if="phase === 'loading'" class="state-card loading-card">
            <view class="loading-row">
                <view class="spinner" />
                <text class="loading-text">Checking Special Check…</text>
            </view>
        </view>

        <!-- NO PERMISSION -->
        <view v-else-if="phase === 'no-permission'" class="state-card">
            <text class="state-emoji">🔒</text>
            <text class="state-title">No Permission</text>
            <text class="state-subtitle">You are not allowed to run a Special Check for this activity.</text>
        </view>

        <!-- ERROR -->
        <view v-else-if="phase === 'error'" class="state-card">
            <text class="state-emoji">⚠️</text>
            <text class="state-title">Special Check Unavailable</text>
            <text class="error-box-text">{{ errorMessage }}</text>
        </view>

        <!-- READY -->
        <template v-else>
            <view class="content-wrap">
                <view class="page-header">
                    <view class="page-header-copy">
                        <text class="page-title">{{ activityTitle }}</text>
                        <text class="page-subtitle">Special Check · {{ totalMarked }} marked</text>
                    </view>
                </view>

                <!-- RESULT BANNER -->
                <view v-if="resultBanner" class="result-banner" :class="resultBannerTone">
                    <text class="result-banner-title">Marked Special</text>
                    <text class="result-banner-message">{{ resultBanner.message }}</text>
                    <text v-if="resultBanner.markedAt" class="result-banner-meta">
                        Marked at {{ formatMarkedAt(resultBanner.markedAt) }}{{ resultBanner.markedByName ? ` by ${resultBanner.markedByName}` : '' }}
                    </text>
                </view>

                <!-- SCAN RESULT / ERROR -->
                <view v-if="scanError" class="error-box">
                    <text class="error-box-text">{{ scanError }}</text>
                </view>

                <!-- CLOSED -->
                <view v-if="!windowOpen" class="state-card closed-card">
                    <text class="state-emoji">🚪</text>
                    <text class="state-title">Special Check Closed</text>
                    <text class="state-subtitle">The special check window is currently closed. {{ totalMarked }} marked so far.</text>
                </view>

                <!-- OPEN: tabs + active pane -->
                <template v-else>
                    <view class="tab-row">
                        <button
                            class="tab-btn"
                            :class="{ 'tab-btn-active': activeTab === 'scan' }"
                            @click="activeTab = 'scan'"
                        >
                            Scan
                        </button>
                        <button
                            class="tab-btn"
                            :class="{ 'tab-btn-active': activeTab === 'manual' }"
                            @click="activeTab = 'manual'"
                        >
                            Mark as Special
                        </button>
                    </view>

                    <!-- SCAN PANE -->
                    <view v-if="activeTab === 'scan'" class="pane">
                        <view v-if="!cameraError" class="scanner-frame">
                            <view id="special-check-qr-reader" class="scanner-container" />
                            <view v-if="scannerStarting" class="scanner-loading">
                                <view class="spinner" />
                                <text class="loading-text">Starting camera…</text>
                            </view>
                        </view>
                        <view v-else class="camera-notice">{{ cameraNotice }}</view>
                    </view>

                    <!-- MANUAL PANE -->
                    <view v-else class="pane">
                        <view v-if="cameraError" class="camera-notice">{{ cameraNotice }}</view>

                        <view class="manual-search">
                            <text class="manual-search-icon">🔎</text>
                            <input
                                v-model="manualQuery"
                                class="manual-search-input"
                                type="text"
                                :placeholder="manualSearchPlaceholder"
                                confirm-type="search"
                            />
                            <text v-if="manualActive" class="manual-search-clear" @click="closeManualSearch">✕</text>
                        </view>
                        <text v-if="manualSearchHint" class="manual-hint">{{ manualSearchHint }}</text>

                        <view v-if="markError" class="error-box">
                            <text class="error-box-text">{{ markError }}</text>
                        </view>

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
                            @click="requestManualMark(student)"
                        >
                            <view class="feed-avatar manual-avatar">
                                <text class="feed-check">＋</text>
                            </view>
                            <view class="feed-meta">
                                <text class="feed-name">{{ student.name }}</text>
                                <text class="feed-id">{{ student.universityId }} · {{ student.department }} · Year {{ student.year }}</text>
                            </view>
                            <text class="manual-mark-cta">Mark</text>
                        </view>
                    </view>
                </template>
            </view>
        </template>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.special-check-scan-page {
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
    align-items: center;
    text-align: center;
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

.error-box {
    background: #fef2f2;
    border-radius: $radius-md;
    padding: $spacing-md;
}

.error-box-text {
    font-size: $body-md-size;
    color: #b91c1c;
    line-height: 1.5;
}

.state-emoji {
    font-size: 40px;
}

.state-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
}

.state-subtitle {
    display: block;
    font-size: $body-md-size;
    color: $text-secondary;
    line-height: 1.5;
}

.closed-card {
    background: $card;
    border: 1px solid $divider;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: $spacing-sm;
}

.result-banner {
    background: $surface;
    border-radius: $radius-lg;
    padding: $spacing-md;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: 4px;
    border-left: 4px solid $info;
}

.result-banner.success {
    border-left-color: $success;
}

.result-banner.info {
    border-left-color: $info;
}

.result-banner-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
}

.result-banner.success .result-banner-title {
    color: $success;
}

.result-banner.info .result-banner-title {
    color: $info;
}

.result-banner-message {
    display: block;
    font-size: $body-md-size;
    color: $text-primary;
    line-height: 1.5;
}

.result-banner-meta {
    display: block;
    font-size: $label-sm-size;
    color: $text-secondary;
}

.tab-row {
    display: flex;
    gap: $spacing-sm;
}

.tab-btn {
    flex: 1;
    box-sizing: border-box;
    height: 44px;
    border-radius: $radius-md;
    border: 1px solid $border;
    background: $surface;
    color: $text-secondary;
    font-size: $body-md-size;
    font-weight: 600;
}

.tab-btn-active {
    background: $primary-gradient;
    border-color: transparent;
    color: $text-on-primary;
}

.pane {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.scanner-frame {
    position: relative;
    background: $surface;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    justify-content: center;
}

.scanner-container {
    width: 100%;
    max-width: 320px;
    height: 300px;
    border-radius: $radius-md;
    overflow: hidden;
    background: #ffffff;
}

.scanner-loading {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: $surface;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: $spacing-sm;
}

.camera-notice {
    background: $surface;
    border: 1px solid $border;
    border-radius: $radius-md;
    padding: $spacing-md;
    text-align: center;
}

.manual-search {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    background: $background;
    border: 1px solid $border;
    border-radius: $radius-md;
    padding: 4px $spacing-sm;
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

.manual-hint {
    display: block;
    font-size: $label-sm-size;
    color: $text-hint;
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

.feed-item:last-child {
    border-bottom: none;
}

.manual-result {
    cursor: pointer;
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

.manual-avatar {
    background: $primary;
}

.feed-check {
    color: #ffffff;
    font-weight: 700;
}

.feed-meta {
    flex: 1;
    min-width: 0;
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

.manual-mark-cta {
    font-size: $label-sm-size;
    font-weight: 700;
    color: $primary;
}

@keyframes special-check-spin {
    to {
        transform: rotate(360deg);
    }
}
</style>
