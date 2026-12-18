<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { onHide, onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { Html5Qrcode } from 'html5-qrcode';
import { scanQrCode } from '@/app/core/services/native-scanner.service';
import { ApiError } from '@/app/data/api/http.client';
import {
    getVolunteerSpecialStatus,
    markSpecialManually,
    previewSpecialQr,
    scanSpecialQr,
    searchSpecialCheckStudents,
} from '@/app/data/api/special-checks.api';
import {
    extractSpecialCheckMessage,
    type ScanResult,
    type SpecialCheckStudent,
    type VolunteerSpecialStatus,
} from '@/app/data/models/special-check.models';

type ScanPhase = 'loading' | 'ready' | 'no-permission' | 'error';

/** APP-PLUS uses the native scanner; H5 keeps the html5-qrcode preview. */
const isAppPlus = typeof plus !== 'undefined';

/** One row of the local "Recently Marked" feed — built from this device's marks. */
interface MarkedEntry {
    universityId: string;
    name: string;
    markedAt: string;
}

const STATUS_POLL_INTERVAL_MS = 3000;
const MANUAL_SEARCH_DEBOUNCE_MS = 300;
const MANUAL_SEARCH_MIN_CHARS = 2;
const MANUAL_SEARCH_LIMIT = 20;

const isVisible = ref(false);
const mounted = ref(false);
const disposed = ref(false);

const phase = ref<ScanPhase>('loading');
const errorMessage = ref('');
const status = ref<VolunteerSpecialStatus | null>(null);
const activityTitle = ref('Special Check');
const totalMarked = ref(0);
const windowOpen = ref(false);

const cameraError = ref(false);
const cameraNotice = ref('Camera unavailable — mark manually instead.');
const scannerStarting = ref(false);

// Recently marked feed (session-local: volunteers cannot read the activity-wide list).
const recentMarks = ref<MarkedEntry[]>([]);

const manualQuery = ref('');
const manualResults = ref<SpecialCheckStudent[]>([]);
const manualSearching = ref(false);
const manualSearchError = ref('');
const manualTarget = ref<SpecialCheckStudent | null>(null);
const showMarkConfirm = ref(false);
const isMarking = ref(false);
const markError = ref('');

// The confirmation modal is shared by manual entry and QR scanning. For a scan,
// `scanPayload` holds the exact decoded QR text (posted verbatim on Confirm) and
// `confirmSource` distinguishes which mutation to run.
type ConfirmSource = 'manual' | 'scan';
const confirmSource = ref<ConfirmSource>('manual');
const scanPayload = ref('');
const alreadyMarkedAt = ref('');

const activityId = ref<number | null>(null);

let statusPollTimer: ReturnType<typeof setInterval> | null = null;
let manualDebounce: ReturnType<typeof setTimeout> | null = null;
let manualSearchSeq = 0;
const scanBusy = ref(false);
let scanner: Html5Qrcode | null = null;
let scannerTransition: Promise<void> = Promise.resolve();
let scannerGeneration = 0;
let statusSequence = 0;
let statusRequests = 0;
let needsRevalidation = false;
let nativeScanInFlight = false;
let returningFromNativeScan = false;
const scanError = ref('');
const actionable = computed(() => mounted.value && !disposed.value && isVisible.value &&
    phase.value === 'ready' && windowOpen.value && status.value?.isOnShift === true);
// While the "Mark as Special?" ask popup is open the camera is released; the
// existing watcher stops/clears the reader and restarts a fresh one on close.
const scannerEligible = computed(() => actionable.value && !cameraError.value && !showMarkConfirm.value);
const actionBusy = computed(() => scanBusy.value || isMarking.value);

const isOnShift = computed((): boolean => status.value?.isOnShift === true);
/** Marking is only possible while the president's window is open and on shift. */
const canMark = computed((): boolean => phase.value === 'ready' && windowOpen.value && isOnShift.value);
const canManualMark = computed((): boolean => canMark.value && !actionBusy.value);

const visibleMarks = computed((): MarkedEntry[] => recentMarks.value.slice(0, 10));

const manualActive = computed((): boolean => manualQuery.value.trim().length >= MANUAL_SEARCH_MIN_CHARS);

const manualSearchPlaceholder = computed((): string => {
    if (phase.value !== 'ready') {
        return 'Search by student number or name';
    }
    if (!isOnShift.value) {
        return 'Start your shift to mark';
    }
    if (!windowOpen.value) {
        return 'No open window to mark';
    }
    return 'Search by student number or name';
});

const manualSearchHint = computed((): string => {
    if (phase.value !== 'ready') {
        return '';
    }
    if (!isOnShift.value) {
        return 'Start your volunteer shift to run a Special Check.';
    }
    if (!windowOpen.value) {
        return 'Manual entry works only while the special check window is open.';
    }
    return '';
});

// --- Result feedback (matches the shift page: toast + feed row) ---

function applyScanResult(result: ScanResult): void {
    if (disposed.value || !isVisible.value) return;
    const student = result.student;
    if (result.status === 'MARKED' && student?.universityId) {
        const entry: MarkedEntry = {
            universityId: student.universityId,
            name: student.name,
            markedAt: result.markedAt,
        };
        recentMarks.value = [
            entry,
            ...recentMarks.value.filter((mark) => mark.universityId !== entry.universityId),
        ].slice(0, 10);
    }
    uni.showToast({
        title: result.message || 'Marked Special',
        icon: result.status === 'MARKED' ? 'success' : 'none',
    });
    // Marks move the headline count — resync through the same poll path.
    void loadStatus();
}

function studentSubtitle(student: SpecialCheckStudent): string {
    const parts = [student.universityId];
    if (student.department) {
        parts.push(student.department);
    }
    if (student.year > 0) {
        parts.push(`Year ${student.year}`);
    }
    return parts.join(' · ');
}

// --- Scanner lifecycle (html5-qrcode v2, single instance, busy-locked decode) ---

async function startScanner(): Promise<void> {
    const generation = scannerGeneration;
    scannerTransition = scannerTransition.then(async () => {
        if (!scannerEligible.value || generation !== scannerGeneration || scanner) return;
        scannerStarting.value = true;
        let instance: Html5Qrcode | null = null;
        let started = false;
        try {
            await nextTick();
            if (!scannerEligible.value || generation !== scannerGeneration) return;
            instance = new Html5Qrcode('special-check-qr-reader');
            scanner = instance;
            await instance.start(
                { facingMode: 'environment' },
                {
                    fps: 10,
                    // No `qrbox`: html5-qrcode throws from getShadedRegionBounds()
                    // when the box is larger than the video surface (the old fixed
                    // 250px box did exactly that on a 240px surface), leaving the
                    // camera previewing but foreverScan() never started. Decoding
                    // the whole frame also means everything visible is scannable,
                    // even when the preview is clipped to the card.
                },
                async (decodedText: string) => {
                    if (scanner === instance && generation === scannerGeneration && scannerEligible.value) {
                        await handleScan(decodedText);
                    }
                },
                () => {},
            );
            started = true;
        } catch {
            if (scannerEligible.value && generation === scannerGeneration) {
                cameraError.value = true;
                cameraNotice.value = 'Camera unavailable — mark manually instead.';
            }
        } finally {
            // html5-qrcode cannot stop while start/permission is pending. Keep
            // ownership until it settles, then clean this exact canceled owner.
            if (instance && (!started || !scannerEligible.value || generation !== scannerGeneration)) {
                await releaseScanner(instance);
            }
            if (!disposed.value) scannerStarting.value = false;
        }
    });
    return scannerTransition;
}

async function releaseScanner(instance: Html5Qrcode): Promise<void> {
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
    if (scanner === instance) scanner = null;
}

function stopScanner(): Promise<void> {
    // Invalidate callbacks/startup immediately; release ownership only after all
    // previously queued start/stop operations have completed.
    scannerGeneration += 1;
    scannerTransition = scannerTransition.then(async () => {
        if (scanner) await releaseScanner(scanner);
    });
    return scannerTransition;
}

async function handleScan(decodedText: string, source: 'web' | 'native' = 'web'): Promise<void> {
    if (disposed.value || actionBusy.value) {
        return;
    }
    if (source === 'web' ? !scannerEligible.value : !canMark.value) {
        return;
    }
    const generation = scannerGeneration;
    scanBusy.value = true;
    scanError.value = '';
    try {
        // Resolve the QR into student detail first — NO mark is created here.
        // The raw decoded text is sent verbatim, with no client-side parsing.
        const preview = await previewSpecialQr(activityId.value ?? 0, decodedText);
        if (disposed.value || generation !== scannerGeneration) return;
        if (source === 'web' ? !scannerEligible.value : !canMark.value) return;
        // Opening the ask popup flips `scannerEligible` to false synchronously,
        // so the existing watcher stops/releases the camera while it is open.
        scanPayload.value = decodedText;
        manualTarget.value = preview.student;
        confirmSource.value = 'scan';
        alreadyMarkedAt.value = preview.status === 'ALREADY_MARKED' ? preview.markedAt : '';
        markError.value = '';
        showMarkConfirm.value = true;
    } catch (error) {
        if (disposed.value || generation !== scannerGeneration) return;
        if (source === 'web' ? !scannerEligible.value : !canMark.value) return;
        const scanErrorMessage =
            error instanceof ApiError
                ? extractSpecialCheckMessage(error.data)
                : error instanceof Error
                  ? error.message
                  : '';
        // A 400 means the window closed (or the QR went stale) mid-scan.
        if (error instanceof ApiError && error.statusCode === 400) {
            // Leave eligibility while revalidating so an open response also
            // restarts a fresh reader (an expired QR need not mean closure).
            phase.value = 'loading';
            void loadStatus();
        }
        // Every scan failure (expired QR, window closed, network…) surfaces the
        // server message verbatim; the 400 additionally refreshes window state.
        scanError.value = scanErrorMessage;
    } finally {
        if (!disposed.value) scanBusy.value = false;
    }
}

/** Android path: native camera scan feeding the same preview/confirm flow. */
async function runNativeScan(): Promise<void> {
    if (!canMark.value || actionBusy.value || disposed.value) {
        return;
    }
    nativeScanInFlight = true;
    scanBusy.value = true;
    scanError.value = '';
    try {
        const outcome = await scanQrCode({ hint: "Point at the student's QR code." });
        if (disposed.value) {
            return;
        }
        if (outcome.status === 'success') {
            // handleScan has its own busy guard; release ours first or it
            // would reject the result as "already scanning". Note that opening
            // the native camera overlay fires `onHide`, so do not drop the
            // result if `onShow` has not yet restored `isVisible`.
            scanBusy.value = false;
            await handleScan(outcome.text, 'native');
        } else if (outcome.status === 'error') {
            scanError.value = `${outcome.message} — allow camera access and try again.`;
        }
        // A cancel returns to this page; the button stays available.
    } finally {
        nativeScanInFlight = false;
        if (!disposed.value) {
            scanBusy.value = false;
        }
    }
}

// --- Status load + 3s poll while visible ---

async function loadStatus(): Promise<void> {
    if (disposed.value) return;
    const sequence = ++statusSequence;
    const id = activityId.value;
    if (id == null) {
        phase.value = 'error';
        errorMessage.value = 'Missing activity id.';
        return;
    }
    statusRequests += 1;
    try {
        const response = await getVolunteerSpecialStatus(id);
        if (disposed.value || sequence !== statusSequence) return;
        errorMessage.value = '';
        status.value = response;
        activityTitle.value = response.activityTitle;
        totalMarked.value = response.totalMarked;
        windowOpen.value = response.windowOpen;
        phase.value = 'ready';
        if (statusPollTimer === null && isVisible.value) {
            startStatusPoll();
        }
    } catch (error) {
        if (disposed.value || sequence !== statusSequence) return;
        errorMessage.value = error instanceof ApiError ? extractSpecialCheckMessage(error.data) : '';
        stopStatusPoll();
        if (error instanceof ApiError && (error.statusCode === 403 || error.statusCode === 404)) {
            phase.value = 'no-permission';
            if (!errorMessage.value) {
                errorMessage.value = 'You are not allowed to run a Special Check for this activity.';
            }
            return;
        }
        phase.value = 'error';
        if (!errorMessage.value) {
            errorMessage.value =
                error instanceof ApiError
                    ? error.message
                    : error instanceof Error
                      ? error.message
                      : 'Unable to load Special Check right now.';
        }
        if (!errorMessage.value) {
            errorMessage.value = 'Unable to load Special Check right now.';
        }
    } finally {
        statusRequests -= 1;
    }
}

function startStatusPoll(): void {
    stopStatusPoll();
    // Poll only while the page is visible — an in-flight request that resolves
    // after onHide must not re-arm the interval.
    if (!isVisible.value || disposed.value) {
        return;
    }
    statusPollTimer = setInterval(() => {
        // Do not let a slow network make each poll supersede the one before it.
        // Explicit refreshes (including post-mutation) always issue a new load.
        if (statusRequests === 0) void loadStatus();
    }, STATUS_POLL_INTERVAL_MS);
}

function stopStatusPoll(): void {
    if (statusPollTimer !== null) {
        clearInterval(statusPollTimer);
        statusPollTimer = null;
    }
}

function manualRefresh(): void {
    scanError.value = '';
    void loadStatus();
    uni.stopPullDownRefresh();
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
    if (id == null || disposed.value || !isVisible.value) {
        return;
    }
    manualSearchSeq += 1;
    const seq = manualSearchSeq;
    manualSearching.value = true;
    manualSearchError.value = '';
    try {
        const response = await searchSpecialCheckStudents(id, query, MANUAL_SEARCH_LIMIT);
        if (disposed.value || !isVisible.value || seq !== manualSearchSeq) {
            return;
        }
        manualResults.value = response.results;
    } catch (error) {
        if (disposed.value || !isVisible.value || seq !== manualSearchSeq) {
            return;
        }
        manualResults.value = [];
        manualSearchError.value = error instanceof ApiError ? extractSpecialCheckMessage(error.data) : 'Search failed.';
    } finally {
        if (!disposed.value && seq === manualSearchSeq) {
            manualSearching.value = false;
        }
    }
}

watch(scannerEligible, (eligible) => {
    // The native scanner owns the camera on APP; never open html5-qrcode there.
    if (isAppPlus) {
        return;
    }
    if (eligible) void startScanner();
    else void stopScanner();
}, { flush: 'sync' });

watch(
    manualQuery,
    (value) => {
        if (disposed.value) return;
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

/** Department / year shown under the name in the confirm popup (ID is in the body). */
function studentDetail(student: SpecialCheckStudent): string {
    const parts: string[] = [];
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
    return Number.isFinite(parsed)
        ? new Date(parsed).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : value;
}

function resetMarkConfirm(): void {
    showMarkConfirm.value = false;
    manualTarget.value = null;
    confirmSource.value = 'manual';
    scanPayload.value = '';
    alreadyMarkedAt.value = '';
    markError.value = '';
}

function selectStudent(student: SpecialCheckStudent): void {
    if (!actionable.value || actionBusy.value) return;
    manualTarget.value = student;
    confirmSource.value = 'manual';
    scanPayload.value = '';
    alreadyMarkedAt.value = '';
    markError.value = '';
    showMarkConfirm.value = true;
}

function cancelMark(): void {
    if (isMarking.value) {
        return;
    }
    resetMarkConfirm();
}

async function confirmMark(): Promise<void> {
    const student = manualTarget.value;
    const source = confirmSource.value;
    if (!student || !actionable.value || actionBusy.value || alreadyMarkedAt.value) {
        return;
    }
    isMarking.value = true;
    markError.value = '';
    try {
        // A scan reuses the SAME raw payload the preview validated; a manual
        // mark uses the university ID string. The server always re-validates.
        const result = source === 'scan'
            ? await scanSpecialQr(activityId.value ?? 0, scanPayload.value)
            : await markSpecialManually(activityId.value ?? 0, student.universityId);
        if (disposed.value || !isVisible.value) return;
        resetMarkConfirm();
        if (source === 'manual') {
            closeManualSearch();
        }
        applyScanResult(result);
    } catch (error) {
        if (disposed.value || !isVisible.value) return;
        // A 400 while confirming (window closed / QR went stale) revalidates
        // context, matching the preview failure path.
        if (error instanceof ApiError && error.statusCode === 400) {
            phase.value = 'loading';
            void loadStatus();
        }
        markError.value = error instanceof ApiError
            ? extractSpecialCheckMessage(error.data) || 'Could not mark Special. Please try again.'
            : 'Could not mark Special. Please try again.';
    } finally {
        if (!disposed.value) isMarking.value = false;
    }
}

// --- Lifecycle hooks ---

function goBack(): void {
    uni.navigateBack();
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
    if (disposed.value) return;
    if (nativeScanInFlight || returningFromNativeScan) {
        returningFromNativeScan = false;
        isVisible.value = true;
        if (phase.value === 'ready' && statusPollTimer === null) {
            startStatusPoll();
        }
        return;
    }
    const shouldReload = needsRevalidation || phase.value !== 'loading';
    needsRevalidation = false;
    if (shouldReload) phase.value = 'loading';
    isVisible.value = true;
    if (shouldReload) {
        void loadStatus();
    }
});

onHide(() => {
    isVisible.value = false;
    stopStatusPoll();
    if (nativeScanInFlight) {
        // The native scanner overlay covers this page temporarily; keep the
        // loaded window state intact so the returned QR payload is processed.
        returningFromNativeScan = true;
        return;
    }
    needsRevalidation = true;
    closeManualSearch();
    resetMarkConfirm();
});

onPullDownRefresh(() => {
    manualRefresh();
});

onMounted(() => { mounted.value = true; });

onUnmounted(() => {
    disposed.value = true;
    mounted.value = false;
    isVisible.value = false;
    statusSequence += 1;
    manualSearchSeq += 1;
    stopStatusPoll();
    if (manualDebounce !== null) {
        clearTimeout(manualDebounce);
        manualDebounce = null;
    }
    void stopScanner();
});
</script>

<template>
    <view class="special-check-scan-page">
        <!-- PRE: LOADING / NO PERMISSION / ERROR -->
        <template v-if="phase !== 'ready'">
            <view class="hero-banner primary-banner">
                <view class="hero-icon-container">
                    <text class="hero-emoji">🎯</text>
                </view>
                <text class="hero-title">
                    {{ phase === 'loading' ? 'Special Check' : phase === 'no-permission' ? 'No Permission' : 'Special Check Unavailable' }}
                </text>
                <text class="hero-subtitle">Your phone scans a student's rotating QR code to mark them special for this activity.</text>
            </view>

            <view class="status-card">
                <view v-if="phase === 'loading'" class="loading-row">
                    <view class="spinner" />
                    <text class="loading-text">Checking Special Check…</text>
                </view>

                <view v-if="phase === 'error' || phase === 'no-permission'" class="error-box">
                    <text class="error-box-text">
                        {{ errorMessage || 'You are not allowed to run a Special Check for this activity.' }}
                    </text>
                </view>

                <view v-if="phase !== 'loading'" class="instructions">
                    <view class="instruction-row">
                        <text class="instruction-icon">📸</text>
                        <text class="instruction-text">Scan the student's QR with your camera</text>
                    </view>
                    <view class="instruction-row">
                        <text class="instruction-icon">🔄</text>
                        <text class="instruction-text">Student QR rotates every 30 seconds</text>
                    </view>
                    <view class="instruction-row">
                        <text class="instruction-icon">🔎</text>
                        <text class="instruction-text">No QR? Search the student by number or name</text>
                    </view>
                </view>

                <button v-if="phase !== 'loading'" class="gradient-btn" @click="loadStatus">Try again</button>
                <button v-if="phase !== 'loading'" class="outline-btn" @click="goBack">Back</button>
            </view>
        </template>

        <!-- READY -->
        <template v-else>
            <view class="shift-body">
                <view class="shift-main">
                    <!-- NOT ON SHIFT -->
                    <view v-if="!isOnShift" class="state-card closed-card">
                        <text class="state-emoji">🚪</text>
                        <text class="state-title">Shift Required</text>
                        <text class="state-subtitle">Start your volunteer shift to run a Special Check.</text>
                        <button class="gradient-btn" @click="goBack">Back</button>
                    </view>

                    <!-- WINDOW CLOSED -->
                    <view v-else-if="!windowOpen" class="state-card closed-card">
                        <text class="state-emoji">🏁</text>
                        <text class="state-title">Special Check Closed</text>
                        <text class="state-subtitle">The special check window is currently closed. {{ totalMarked }} marked so far.</text>
                        <button class="gradient-btn" @click="goBack">Back</button>
                    </view>

                    <!-- SCANNER -->
                    <view v-else class="qr-section">
                        <view v-if="isAppPlus" class="native-scan-card">
                            <text class="native-scan-title">Scan a student QR</text>
                            <text class="native-camera-note">Allow camera access when Android asks.</text>
                            <button class="gradient-btn" :disabled="actionBusy" @click="runNativeScan">
                                {{ scanBusy ? 'Opening camera…' : 'Scan student QR' }}
                            </button>
                        </view>
                        <view v-if="!isAppPlus" class="qr-card">
                            <view v-if="!cameraError" id="special-check-qr-reader" class="scanner-container" />
                            <view v-if="scannerStarting" class="scanner-loading">
                                <view class="spinner" />
                                <text class="loading-text">Starting camera…</text>
                            </view>
                            <view v-if="cameraError" class="camera-notice">
                                <text class="camera-notice-text">{{ cameraNotice }}</text>
                            </view>
                        </view>
                        <view v-if="scanError" class="banner drift-severe">
                            <text class="banner-text">{{ scanError }}</text>
                        </view>
                    </view>
                </view>

                <!-- MARK FEED + MANUAL ENTRY -->
                <view class="feed-section">
                    <!-- Manual-entry search sits on top of the marked-student list -->
                    <view class="manual-search" :class="{ 'manual-search-disabled': !canMark }">
                        <text class="manual-search-icon">🔎</text>
                        <input
                            v-model="manualQuery"
                            class="manual-search-input"
                            type="text"
                            :disabled="!canMark"
                            :placeholder="manualSearchPlaceholder"
                            confirm-type="search"
                        />
                        <text v-if="manualActive" class="manual-search-clear" @click="closeManualSearch">✕</text>
                    </view>
                    <text v-if="!canMark && manualSearchHint" class="manual-search-hint">{{ manualSearchHint }}</text>

                    <view class="feed-header">
                        <text class="feed-title">{{ manualActive ? 'Registered Students' : 'Recently Marked' }}</text>
                        <view v-if="!manualActive" class="feed-count">
                            <text class="feed-count-text">{{ totalMarked }}</text>
                        </view>
                        <button v-if="!manualActive" class="feed-refresh" @click="manualRefresh">Refresh</button>
                    </view>

                    <!-- SEARCH RESULTS: replaces the marked feed while searching -->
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

                    <!-- MARKED FEED -->
                    <view v-else class="feed-list">
                        <view v-if="!visibleMarks.length" class="feed-empty">
                            <text class="feed-empty-title">No marks yet</text>
                            <text class="feed-empty-subtitle">Students you mark special will appear here</text>
                        </view>
                        <view v-for="mark in visibleMarks" :key="mark.universityId" class="feed-item">
                            <view class="feed-avatar">
                                <text class="feed-check">✓</text>
                            </view>
                            <view class="feed-meta">
                                <text class="feed-name">{{ mark.name }}</text>
                                <text class="feed-id">{{ mark.universityId }}</text>
                            </view>
                        </view>
                    </view>
                </view>
            </view>

            <!-- MARK CONFIRM — shared by manual entry and QR scanning -->
            <view v-if="showMarkConfirm && manualTarget" class="modal-overlay">
                <view class="modal-card">
                    <text class="modal-title">Mark as Special?</text>
                    <text class="modal-body">
                        {{ manualTarget.name }} ({{ manualTarget.universityId }})
                        — an organizer-only flag for this activity.
                    </text>
                    <text v-if="studentDetail(manualTarget)" class="modal-detail">{{ studentDetail(manualTarget) }}</text>
                    <view v-if="alreadyMarkedAt" class="mark-info-box">
                        <text class="mark-info-text">Already marked at {{ formatMarkedAt(alreadyMarkedAt) }}.</text>
                    </view>
                    <view v-else-if="markError" class="error-box">
                        <text class="error-box-text">{{ markError }}</text>
                    </view>
                    <button
                        v-if="!alreadyMarkedAt"
                        class="gradient-btn"
                        :disabled="isMarking || !actionable"
                        @click="confirmMark"
                    >
                        {{ isMarking ? 'Marking…' : 'Mark as Special' }}
                    </button>
                    <button class="outline-btn" :disabled="isMarking" @click="cancelMark">
                        {{ alreadyMarkedAt ? 'Close' : 'Cancel' }}
                    </button>
                </view>
            </view>
        </template>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.special-check-scan-page {
    min-height: 100vh;
    background: linear-gradient(180deg, #fef2f2 0%, $background 50%, #f0fdf4 100%);
}

.hero-banner {
    padding: calc(10vh + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-lg 52px;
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

// Mobile-first wrapper: stacked below 900px, side-by-side on desktop.
.shift-body {
    display: block;
    padding-top: var(--app-safe-top, env(safe-area-inset-top, 0px));
    padding-bottom: var(--app-safe-bottom, env(safe-area-inset-bottom, 0px));
}

.shift-main {
    display: block;
    min-width: 0;
}

.qr-section {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0;
}

// APP-PLUS native scanner entry point (Android camera permission is native).
.native-scan-card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: $spacing-sm;
    padding: $spacing-lg;
    box-sizing: border-box;
    background: #ffffff;
}

.native-scan-title {
    font-size: $h3-size;
    font-weight: 700;
    color: $text-primary;
    text-align: center;
}

.native-camera-note {
    font-size: $body-md-size;
    color: $text-secondary;
    text-align: center;
}

// Edge-to-edge camera preview pinned to the top of the screen.
.qr-card {
    position: relative;
    width: 100%;
    box-sizing: border-box;
    background: #000000;
}

.scanner-container {
    width: 100%;
    height: 45vh;
    overflow: hidden;
    background: #000000;
}

.scanner-loading {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: #ffffff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: $spacing-sm;
}

.camera-notice {
    width: 100%;
    height: 45vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: $spacing-md;
    box-sizing: border-box;
    background: #ffffff;
}

.camera-notice-text {
    font-size: $body-md-size;
    color: $text-secondary;
    text-align: center;
    line-height: 1.5;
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

.drift-severe {
    background: #fef2f2;
    border: 1px solid #fca5a5;
}

.drift-severe .banner-text {
    color: #991b1b;
}

.state-card {
    background: $surface;
    border-radius: $radius-md;
    padding: $spacing-xl $spacing-lg;
    margin: $spacing-md;
    box-shadow: $shadow-ambient;
    text-align: center;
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

.modal-detail {
    display: block;
    font-size: $label-sm-size;
    color: $text-hint;
    margin-top: 4px;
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

@keyframes spin {
    to {
        transform: rotate(360deg);
    }
}

// Big screens (>=900px): mirror the shift page — scanner left, feed right.
@media (min-width: 900px) {
    .special-check-scan-page {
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
        padding: 0;
        justify-content: flex-start;
    }

    .scanner-container {
        max-width: none;
        height: 45vh;
    }

    .camera-notice {
        max-width: none;
        height: 45vh;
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
