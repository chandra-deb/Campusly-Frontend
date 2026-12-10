<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { onHide, onShow } from '@dcloudio/uni-app';
import { Html5Qrcode, Html5QrcodeSupportedFormats, type CameraCapabilities } from 'html5-qrcode';
import { parseAttendanceScanQuery } from '@/app/core/utils/attendance-links';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { scanQrCode } from '@/app/core/services/native-scanner.service';

// APP-PLUS exposes the native 5+ runtime; H5 browsers do not. The native
// scanner handles the Android runtime permission prompt itself.
const isAppPlus = typeof plus !== 'undefined';

const isVisible = ref(false);
const mounted = ref(false);
const disposed = ref(false);
const cameraError = ref(false);
const scannerStarting = ref(false);
const scanError = ref('');
const nativeBusy = ref(false);
const nativeError = ref('');
const nativeLaunched = ref(false);
/** Set once a valid QR is handled so a repeat decode cannot mark twice. */
const handled = ref(false);
/** Set when leaving the page so a lifecycle re-show cannot restart the camera. */
const leaving = ref(false);
let cancelNativeReadyWait: (() => void) | null = null;

interface AppWebviewLike {
    isVisible?: () => boolean;
    addEventListener?: (event: string, listener: () => void) => void;
    removeEventListener?: (event: string, listener: () => void) => void;
}

function getCurrentAppWebview(): AppWebviewLike | null {
    if (typeof getCurrentPages !== 'function') {
        return null;
    }
    const pages = getCurrentPages();
    const current = pages[pages.length - 1] as { $getAppWebview?: () => AppWebviewLike } | undefined;
    return current?.$getAppWebview?.() ?? null;
}

/**
 * On Android app-plus, uni-app fires `onShow` synchronously during `registerPage`
 * and schedules `webview.show()` ~100ms later (plus transition duration). Calling
 * `uni.scanCode()` earlier opens `__uniappscan` first, and then this WebView
 * slides in on top of the live camera. Wait until this WebView's native `show`
 * event completes before auto-launching the native scanner.
 */
function waitForNativePageReady(): Promise<boolean> {
    const webview = getCurrentAppWebview();
    if (!webview) {
        return Promise.resolve(true);
    }
    if (typeof webview.isVisible === 'function' && webview.isVisible()) {
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                cancelNativeReadyWait = null;
                resolve(true);
            }, 450);
            cancelNativeReadyWait = () => {
                clearTimeout(timer);
                cancelNativeReadyWait = null;
                resolve(false);
            };
        });
    }
    const addListener = webview.addEventListener;
    if (typeof addListener !== 'function') {
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                cancelNativeReadyWait = null;
                resolve(true);
            }, 450);
            cancelNativeReadyWait = () => {
                clearTimeout(timer);
                cancelNativeReadyWait = null;
                resolve(false);
            };
        });
    }
    return new Promise((resolve) => {
        let settled = false;
        let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
        let settleTimer: ReturnType<typeof setTimeout> | null = null;
        const cleanup = () => {
            if (fallbackTimer !== null) {
                clearTimeout(fallbackTimer);
                fallbackTimer = null;
            }
            if (settleTimer !== null) {
                clearTimeout(settleTimer);
                settleTimer = null;
            }
            webview.removeEventListener?.('show', onShown);
            cancelNativeReadyWait = null;
        };
        const onShown = () => {
            if (settled) return;
            settled = true;
            if (fallbackTimer !== null) {
                clearTimeout(fallbackTimer);
                fallbackTimer = null;
            }
            webview.removeEventListener?.('show', onShown);
            // Let Android finish committing this WebView's z-order before
            // __uniappscan opens above it.
            settleTimer = setTimeout(() => {
                settleTimer = null;
                cancelNativeReadyWait = null;
                resolve(true);
            }, 60);
        };
        cancelNativeReadyWait = () => {
            if (settled && settleTimer === null) return;
            settled = true;
            cleanup();
            resolve(false);
        };
        addListener.call(webview, 'show', onShown);
        if (typeof webview.isVisible === 'function' && webview.isVisible()) {
            onShown();
            return;
        }
        fallbackTimer = setTimeout(onShown, 600);
    });
}

// Camera zoom is optional: Chromium on Android exposes it, iOS/Firefox do not.
type ZoomFeature = ReturnType<CameraCapabilities['zoomFeature']>;
const zoomSupported = ref(false);
const zoomFactor = ref(1);
const zoomMin = ref(1);
const zoomMax = ref(1);
const zoomBusy = ref(false);
/** Button steps are fixed so ± always moves by a predictable amount. */
const ZOOM_STEP = 0.5;
/** Actually negotiated stream size, read back from the camera — not the ideal request. */
const actualResolution = ref('');
const lastPresetZoom = ref(1);
let pinchStartDistance = 0;
let pinchStartZoom = 1;
let lastTapAt = 0;
let zoomFeature: ZoomFeature | null = null;

function zoomFromPinch(startZoom: number, ratio: number): number {
    if (!Number.isFinite(ratio) || ratio <= 0) {
        return startZoom;
    }
    return Math.round(startZoom * ratio * 10) / 10;
}

function touchDistance(touches: TouchList): number {
    const a = touches[0];
    const b = touches[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function onTouchStart(event: TouchEvent): void {
    if (!zoomSupported.value) return;
    if (event.touches.length === 2) {
        pinchStartDistance = touchDistance(event.touches);
        pinchStartZoom = zoomFactor.value;
        return;
    }
    if (event.touches.length === 1) {
        const now = Date.now();
        if (now - lastTapAt < 300) {
            void toggleZoomPreset();
            lastTapAt = 0;
        } else {
            lastTapAt = now;
        }
    }
}

async function onTouchMove(event: TouchEvent): Promise<void> {
    if (!zoomSupported.value || event.touches.length !== 2 || pinchStartDistance <= 0) return;
    const ratio = touchDistance(event.touches) / pinchStartDistance;
    await applyZoom(zoomFromPinch(pinchStartZoom, ratio));
}

function onTouchEnd(event: TouchEvent): void {
    if (event.touches.length < 2) {
        pinchStartDistance = 0;
    }
}

/**
 * A downward swipe on this full-screen camera view would make the mobile
 * browser reload the page mid-scan. Opt out of native overscroll refresh for
 * exactly as long as the scanner is visible (see App.vue for the style).
 */
function setPullRefreshDisabled(active: boolean): void {
    if (typeof document === 'undefined') {
        return;
    }
    document.documentElement.classList.toggle('attendance-scan-no-pull', active);
}

function readCameraResolution(instance: Html5Qrcode): void {
    actualResolution.value = '';
    try {
        const settings = instance.getRunningTrackSettings();
        const width = settings?.width;
        const height = settings?.height;
        if (Number.isFinite(width) && Number.isFinite(height)) {
            actualResolution.value = `${Math.round(width as number)}×${Math.round(height as number)}`;
        }
    } catch {
        // Resolution is informational only — never disturb the scanner.
    }
}

function resetZoom(): void {
    zoomFeature = null;
    zoomSupported.value = false;
    zoomFactor.value = 1;
    zoomMin.value = 1;
    zoomMax.value = 1;
    zoomBusy.value = false;
    lastPresetZoom.value = 1;
    pinchStartDistance = 0;
    lastTapAt = 0;
}

function clampZoom(value: number): number {
    return Math.min(zoomMax.value, Math.max(zoomMin.value, value));
}

function configureZoom(instance: Html5Qrcode): void {
    resetZoom();
    try {
        const feature = instance.getRunningTrackCameraCapabilities().zoomFeature();
        if (!feature.isSupported()) {
            return;
        }
        const min = feature.min();
        const max = feature.max();
        if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
            return;
        }
        zoomFeature = feature;
        zoomMin.value = min;
        zoomMax.value = max;
        const current = feature.value();
        zoomFactor.value = Number.isFinite(current) ? clampZoom(current as number) : min;
        zoomSupported.value = true;
    } catch {
        // Zoom is a nice-to-have; scanning must still work without it.
        resetZoom();
    }
}

async function applyZoom(value: number): Promise<void> {
    const feature = zoomFeature;
    if (!feature || zoomBusy.value) {
        return;
    }
    const next = clampZoom(Math.round(value * 10) / 10);
    if (next === zoomFactor.value) {
        return;
    }
    zoomBusy.value = true;
    try {
        await feature.apply(next);
        zoomFactor.value = next;
    } catch {
        // Device refused this level — keep the last confirmed factor.
    } finally {
        if (!disposed.value) {
            zoomBusy.value = false;
        }
    }
}

async function changeZoom(direction: -1 | 1): Promise<void> {
    await applyZoom(zoomFactor.value + direction * ZOOM_STEP);
}

async function toggleZoomPreset(): Promise<void> {
    if (zoomFactor.value > zoomMin.value) {
        lastPresetZoom.value = zoomFactor.value;
        await applyZoom(zoomMin.value);
    } else {
        const fallback = lastPresetZoom.value > zoomMin.value
            ? lastPresetZoom.value
            : zoomMin.value + ZOOM_STEP;
        await applyZoom(fallback);
    }
}

// Single scanner instance with a generation guard: hide/unmount invalidates
// callbacks immediately, while the transition chain releases the camera only
// after a pending start/permission request has settled.
const scannerEligible = computed(
    () => mounted.value && !disposed.value && isVisible.value && !cameraError.value && !handled.value && !leaving.value,
);

let scanner: Html5Qrcode | null = null;
let scannerTransition: Promise<void> = Promise.resolve();
let scannerGeneration = 0;

async function startScanner(): Promise<void> {
    const generation = scannerGeneration;
    scannerTransition = scannerTransition.then(async () => {
        if (!scannerEligible.value || generation !== scannerGeneration || scanner) {
            return;
        }
        scannerStarting.value = true;
        let instance: Html5Qrcode | null = null;
        let started = false;
        try {
            await nextTick();
            if (!scannerEligible.value || generation !== scannerGeneration) {
                return;
            }
            // Only the attendance QR format is ever expected — skipping the
            // rest keeps the decode loop cheap and avoids false candidates.
            instance = new Html5Qrcode('attendance-qr-reader', {
                formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
                verbose: false,
            });
            scanner = instance;
            await instance.start(
                { facingMode: 'environment' },
                {
                    fps: 15,
                    disableFlip: true, // rear camera is never mirrored
                    // Passing videoConstraints REPLACES the constraints derived
                    // from the first argument, so facingMode must be repeated
                    // here or we silently fall back to the front camera.
                    // All values are "ideal": unsupported devices simply keep
                    // their defaults rather than failing to open the camera.
                    videoConstraints: {
                        facingMode: { ideal: 'environment' },
                        width: { ideal: 3840 },
                        height: { ideal: 2160 },
                        // Browsers support focusMode, but TypeScript's DOM lib
                        // does not declare it on MediaTrackConstraints yet.
                        focusMode: { ideal: 'continuous' },
                    } as MediaTrackConstraints,
                },
                (decodedText: string) => {
                    if (scanner === instance && generation === scannerGeneration && scannerEligible.value) {
                        void handleScan(decodedText);
                    }
                },
                () => {},
            );
            started = true;
            configureZoom(instance);
            readCameraResolution(instance);
        } catch {
            if (scannerEligible.value && generation === scannerGeneration) {
                cameraError.value = true;
            }
        } finally {
            if (instance && (!started || !scannerEligible.value || generation !== scannerGeneration)) {
                await releaseScanner(instance);
            }
            if (!disposed.value) {
                scannerStarting.value = false;
            }
        }
    });
    return scannerTransition;
}

async function releaseScanner(instance: Html5Qrcode): Promise<void> {
    try {
        await instance.stop();
    } catch {
        // Already stopped — nothing to release.
    }
    try {
        instance.clear();
    } catch {
        // Best-effort cleanup only.
    }
    if (scanner === instance) {
        scanner = null;
    }
    actualResolution.value = '';
    resetZoom();
}

function stopScanner(): Promise<void> {
    scannerGeneration += 1;
    scannerTransition = scannerTransition.then(async () => {
        if (scanner) {
            await releaseScanner(scanner);
        }
    });
    return scannerTransition;
}

async function handleScan(decodedText: string, source: 'web' | 'native' = 'web'): Promise<void> {
    if (handled.value || disposed.value || leaving.value) {
        return;
    }
    // Web continuous frames must stop the moment the page hides; native one-shot
    // scans trigger `onHide` while the camera overlay is open and often resolve
    // right before `onShow` restores `isVisible`.
    if (source === 'web' && !scannerEligible.value) {
        return;
    }
    const query = parseAttendanceScanQuery(decodedText);
    if (!query) {
        scanError.value = 'That code is not a valid attendance QR. Point at the QR on your volunteer\'s phone.';
        return;
    }
    // Flipping handled stops the camera via the watcher before we navigate.
    handled.value = true;
    scanError.value = '';
    uni.redirectTo({
        url: `${toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION)}?${query}`,
    });
}

/** Android path: hand the camera to the native scanner, then reuse handleScan. */
async function runNativeScan(): Promise<void> {
    if (nativeBusy.value || handled.value || leaving.value || disposed.value) {
        return;
    }
    nativeBusy.value = true;
    nativeError.value = '';
    scanError.value = '';
    try {
        const outcome = await scanQrCode();
        if (disposed.value || leaving.value || handled.value) {
            return;
        }
        if (outcome.status === 'success') {
            void handleScan(outcome.text, 'native');
        } else if (outcome.status === 'error') {
            nativeError.value = `${outcome.message} — allow camera access and try again.`;
        }
        // A cancel simply returns to this page; the button remains available.
    } finally {
        if (!disposed.value) {
            nativeBusy.value = false;
        }
    }
}

function retry(): void {
    cameraError.value = false;
    scanError.value = '';
    void startScanner();
}

function goBack(): void {
    if (leaving.value) {
        return;
    }
    cancelNativeReadyWait?.();
    // Freeze eligibility first: the sync watcher stops/releases the camera
    // before navigation, so a re-show during the transition cannot start a
    // second reader and leave it running on a page the student has left.
    leaving.value = true;
    // `navigateBack` depends on a previous history entry. This page is also
    // reachable directly (deep links / reload), where it bounces to the app
    // root instead of leaving. Always land on Home so Back really exits.
    uni.reLaunch({
        url: toPageUrl(APP_ROUTES.STUDENT_HOME),
    });
}

watch(scannerEligible, (eligible) => {
    // The native scanner owns the camera on APP; never open html5-qrcode there.
    if (isAppPlus) {
        return;
    }
    if (eligible) {
        void startScanner();
    } else {
        void stopScanner();
    }
}, { flush: 'sync' });

onMounted(() => { mounted.value = true; });
onShow(async () => {
    setPullRefreshDisabled(true);
    if (!disposed.value) {
        isVisible.value = true;
    }
    // Launch once on first entry; returning from the native camera must not
    // immediately reopen it. The on-screen button covers further scans.
    if (isAppPlus && !nativeLaunched.value && !disposed.value) {
        nativeLaunched.value = true;
        await nextTick();
        const ready = await waitForNativePageReady();
        if (ready && !disposed.value && !leaving.value && !handled.value) {
            void runNativeScan();
        }
    }
});
onHide(() => {
    setPullRefreshDisabled(false);
    isVisible.value = false;
    if (!nativeBusy.value) {
        scanError.value = '';
    }
});
onUnmounted(() => {
    cancelNativeReadyWait?.();
    setPullRefreshDisabled(false);
    disposed.value = true;
    mounted.value = false;
    isVisible.value = false;
    void stopScanner();
});
</script>

<template>
    <!-- Edge-to-edge camera feed: the whole viewport is the scannable area. -->
    <view class="attendance-scan-page">
        <view
            v-if="!isAppPlus"
            class="qr-card"
            @touchstart="onTouchStart"
            @touchmove="onTouchMove"
            @touchend="onTouchEnd"
            @touchcancel="onTouchEnd"
        >
            <view v-if="!cameraError" id="attendance-qr-reader" class="scanner-container" />
            <view v-if="scannerStarting" class="scanner-loading">
                <text class="loading-text">Starting camera…</text>
            </view>
            <view v-if="cameraError" class="camera-notice">
                <text class="camera-notice-text">Camera unavailable — allow camera access to scan the volunteer's QR.</text>
                <button class="retry-btn" @click="retry">Retry</button>
            </view>
        </view>
        <!-- APP-PLUS: native camera + Android permission prompt. -->
        <view v-if="isAppPlus" class="native-scan-panel">
            <text class="native-scan-title">Scan the volunteer's QR</text>
            <text class="native-camera-note">Allow camera access when Android asks.</text>
            <button class="retry-btn" :disabled="nativeBusy" @click="runNativeScan">
                {{ nativeBusy ? 'Opening camera…' : (nativeError ? 'Try again' : 'Scan QR code') }}
            </button>
            <text v-if="nativeError" class="native-scan-error">{{ nativeError }}</text>
        </view>
        <!-- Floating controls stay above the camera without shrinking the preview. -->
        <view v-if="scanError" class="scan-error" role="alert">
            <text class="scan-error-text">{{ scanError }}</text>
        </view>
        <text class="scan-hint">Keep the whole QR inside the frame — it refreshes every few seconds.</text>
        <button class="back-btn" @click="goBack">Back</button>
        <text v-if="actualResolution" class="resolution-chip">{{ actualResolution }}</text>
        <!-- Shown only on devices whose camera actually exposes a zoom control. -->
        <view v-if="zoomSupported" class="zoom-control">
            <!-- Always rendered at a fixed size so the pill never jumps. -->
            <button
                class="zoom-btn zoom-reset"
                hover-class="zoom-btn--pressed"
                :hover-stay-time="80"
                :disabled="zoomFactor <= zoomMin"
                aria-label="Reset zoom"
                @click="applyZoom(zoomMin)"
            ><up-icon name="reload" size="16" color="#ffffff" /></button>
            <button
                class="zoom-btn"
                hover-class="zoom-btn--pressed"
                :hover-stay-time="80"
                :disabled="zoomFactor <= zoomMin"
                aria-label="Zoom out"
                @click="changeZoom(-1)"
            >−</button>
            <text class="zoom-value">{{ zoomFactor.toFixed(1) }}×</text>
            <button
                class="zoom-btn"
                hover-class="zoom-btn--pressed"
                :hover-stay-time="80"
                :disabled="zoomFactor >= zoomMax"
                aria-label="Zoom in"
                @click="changeZoom(1)"
            >+</button>
        </view>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

// The page and the preview both fill the viewport: every pixel the camera sees
// is scannable, which is what students need for a quick check-in.
.attendance-scan-page {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    overflow: hidden;
    box-sizing: border-box;
    background: #000000;
}

.qr-card {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    background: #000000;
    // The page owns pinch/double-tap; leave no pan gesture for the browser to
    // interpret as pull-to-refresh or native pinch-zoom.
    touch-action: none;
}

.scanner-container {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #000000;
}

.scanner-loading,
.camera-notice {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: $spacing-sm;
    padding: $spacing-md;
    box-sizing: border-box;
    background: #ffffff;
}

.native-scan-panel {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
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

.native-scan-error {
    font-size: $body-md-size;
    color: #991b1b;
    text-align: center;
}

.retry-btn:disabled {
    opacity: 0.5;
}

.loading-text,
.camera-notice-text,
.scan-error-text {
    font-size: $body-md-size;
    color: $text-secondary;
    text-align: center;
    line-height: 1.5;
}

.retry-btn {
    min-height: 44px;
    margin-top: $spacing-sm;
    padding: 0 $spacing-lg;
    border-radius: $radius-lg;
    background: $button-gradient;
    color: $text-on-primary;
    font-size: $body-md-size;
}

// Floating controls: translucent so the camera stays readable, but always on
// top of the feed so students can exit and see guidance at a glance.
.back-btn {
    position: absolute;
    top: calc(var(--app-safe-top, env(safe-area-inset-top, 0px)) + #{$spacing-md});
    left: $spacing-md;
    z-index: 20;
    min-height: 44px;
    margin: 0;
    padding: 0 $spacing-lg;
    border-radius: $radius-full;
    background: rgba(0, 0, 0, 0.55);
    color: #ffffff;
    font-size: $body-md-size;
}

// Deliberately faint: a diagnostic, not a UI element students need to read.
.resolution-chip {
    position: absolute;
    top: calc(var(--app-safe-top, env(safe-area-inset-top, 0px)) + #{$spacing-md});
    right: $spacing-md;
    z-index: 20;
    padding: 2px 8px;
    border-radius: $radius-full;
    background: rgba(0, 0, 0, 0.35);
    color: rgba(255, 255, 255, 0.55);
    font-size: $label-sm-size;
    line-height: 1.4;
}

// Vertical pill on the right edge, clear of the bottom hint and Back. Its
// children never come and go, so the centred pill cannot jump in size.
.zoom-control {
    position: absolute;
    top: 50%;
    right: $spacing-md;
    transform: translateY(-50%);
    z-index: 20;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-xs;
    padding: $spacing-xs;
    border-radius: $radius-full;
    background: rgba(0, 0, 0, 0.55);
}

// Signature gradient on every zoom button. Only out-of-range buttons dim —
// never all of them because a zoom is in flight, which read as two presses.
.zoom-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: $radius-full;
    background: $primary-gradient;
    color: #ffffff;
    font-size: $h3-size;
    line-height: 1;
    box-shadow: 0 4px 12px rgba($primary, 0.3);
}

.zoom-btn--pressed {
    filter: brightness(1.15);
}

.zoom-btn:disabled {
    opacity: 0.45;
    box-shadow: none;
}

.zoom-value {
    color: #ffffff;
    font-size: $label-sm-size;
    line-height: 1.4;
}

.scan-error {
    position: absolute;
    left: $spacing-md;
    right: $spacing-md;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 128rpx);
    z-index: 20;
    padding: $spacing-sm $spacing-md;
    border-radius: $radius-md;
    background: #fef2f2;
    text-align: center;
}

.scan-error-text {
    color: #991b1b;
    font-weight: 600;
}

.scan-hint {
    position: absolute;
    left: $spacing-md;
    right: $spacing-md;
    bottom: calc(env(safe-area-inset-bottom, 0px) + #{$spacing-lg});
    z-index: 20;
    display: block;
    padding: $spacing-sm $spacing-md;
    border-radius: $radius-full;
    background: rgba(0, 0, 0, 0.55);
    color: #ffffff;
    font-size: $body-md-size;
    text-align: center;
    line-height: 1.5;
}
</style>
