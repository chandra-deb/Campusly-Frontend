<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { onHide, onShow } from '@dcloudio/uni-app';
import { Html5Qrcode } from 'html5-qrcode';
import { parseAttendanceScanQuery } from '@/app/core/utils/attendance-links';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const isVisible = ref(false);
const mounted = ref(false);
const disposed = ref(false);
const cameraError = ref(false);
const scannerStarting = ref(false);
const scanError = ref('');
/** Set once a valid QR is handled so a repeat decode cannot mark twice. */
const handled = ref(false);

// Single scanner instance with a generation guard: hide/unmount invalidates
// callbacks immediately, while the transition chain releases the camera only
// after a pending start/permission request has settled.
const scannerEligible = computed(
    () => mounted.value && !disposed.value && isVisible.value && !cameraError.value && !handled.value,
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
            instance = new Html5Qrcode('attendance-qr-reader');
            scanner = instance;
            await instance.start(
                { facingMode: 'environment' },
                { fps: 10 },
                (decodedText: string) => {
                    if (scanner === instance && generation === scannerGeneration && scannerEligible.value) {
                        void handleScan(decodedText);
                    }
                },
                () => {},
            );
            started = true;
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

async function handleScan(decodedText: string): Promise<void> {
    if (!scannerEligible.value || handled.value) {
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

function retry(): void {
    cameraError.value = false;
    scanError.value = '';
    void startScanner();
}

function goBack(): void {
    uni.navigateBack();
}

watch(scannerEligible, (eligible) => {
    if (eligible) {
        void startScanner();
    } else {
        void stopScanner();
    }
}, { flush: 'sync' });

onMounted(() => { mounted.value = true; });
onShow(() => {
    if (!disposed.value) {
        isVisible.value = true;
    }
});
onHide(() => {
    isVisible.value = false;
    scanError.value = '';
});
onUnmounted(() => {
    disposed.value = true;
    mounted.value = false;
    isVisible.value = false;
    void stopScanner();
});
</script>

<template>
    <view class="attendance-scan-page">
        <view class="scan-hero">
            <text class="hero-title">Scan attendance QR</text>
            <text class="hero-subtitle">Point your camera at the QR code shown by your volunteer to check in.</text>
        </view>
        <view class="qr-card">
            <view v-if="!cameraError" id="attendance-qr-reader" class="scanner-container" />
            <view v-if="scannerStarting" class="scanner-loading">
                <text class="loading-text">Starting camera…</text>
            </view>
            <view v-if="cameraError" class="camera-notice">
                <text class="camera-notice-text">Camera unavailable — allow camera access to scan the volunteer's QR.</text>
                <button class="retry-btn" @click="retry">Retry</button>
            </view>
        </view>
        <view v-if="scanError" class="scan-error" role="alert">
            <text class="scan-error-text">{{ scanError }}</text>
        </view>
        <text class="scan-hint">Keep the whole QR inside the frame — it refreshes every few seconds.</text>
        <button class="back-btn" @click="goBack">Back</button>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.attendance-scan-page {
    min-height: 100vh;
    background: $background;
    padding-bottom: $spacing-lg;
    box-sizing: border-box;
}

.scan-hero {
    padding: $spacing-lg $spacing-md $spacing-md;
    text-align: center;
}

.hero-title {
    display: block;
    font-size: $h2-size;
    font-weight: $h2-weight;
    color: $text-primary;
}

.hero-subtitle {
    display: block;
    margin-top: $spacing-xs;
    font-size: $body-md-size;
    color: $text-secondary;
    line-height: 1.5;
}

.qr-card {
    position: relative;
    width: 100%;
    box-sizing: border-box;
    background: #000000;
}

.scanner-container {
    width: 100%;
    height: 50vh;
    overflow: hidden;
    background: #000000;
}

.scanner-loading,
.camera-notice {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: $spacing-sm;
    padding: $spacing-md;
    box-sizing: border-box;
    background: #ffffff;
}

.loading-text,
.camera-notice-text,
.scan-error-text,
.scan-hint {
    font-size: $body-md-size;
    color: $text-secondary;
    text-align: center;
    line-height: 1.5;
}

.retry-btn,
.back-btn {
    min-height: 44px;
    margin-top: $spacing-sm;
    padding: 0 $spacing-lg;
    border-radius: $radius-lg;
    background: $button-gradient;
    color: $text-on-primary;
    font-size: $body-md-size;
}

.back-btn {
    display: block;
    width: calc(100% - #{$spacing-md * 2});
    margin: $spacing-md $spacing-md 0;
}

.scan-error {
    margin: $spacing-sm $spacing-md 0;
    padding: $spacing-sm $spacing-md;
    border-radius: $radius-md;
    background: #fef2f2;
}

.scan-error-text {
    color: #991b1b;
    font-weight: 600;
}

.scan-hint {
    display: block;
    margin: $spacing-sm $spacing-md 0;
}

@media (min-width: 900px) {
    .scanner-container,
    .camera-notice {
        max-width: 640px;
        margin: 0 auto;
    }
}
</style>
