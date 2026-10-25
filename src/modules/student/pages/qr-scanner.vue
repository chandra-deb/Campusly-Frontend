<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { Html5Qrcode } from 'html5-qrcode';

const readerId = 'campusly-qr-reader';
const scanner = ref<Html5Qrcode | null>(null);
const scanResult = ref('');
const scannerError = ref('');
const isStarting = ref(true);

async function stopScanner() {
  if (!scanner.value) {
    return;
  }

  try {
    await scanner.value.stop();
    scanner.value.clear();
  } catch (error) {
    console.warn('Failed to stop QR scanner:', error);
  } finally {
    scanner.value = null;
  }
}

async function startScanner() {
  await stopScanner();
  scanResult.value = '';
  scannerError.value = '';
  isStarting.value = true;

  const instance = new Html5Qrcode(readerId);
  scanner.value = instance;

  try {
    await instance.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: 250 },
      async (decodedText) => {
        scanResult.value = decodedText;
        await stopScanner();
      },
      () => undefined,
    );
  } catch (error) {
    scannerError.value = 'Camera access is unavailable. Check your browser permission and try again.';
    console.warn('Failed to start QR scanner:', error);
    scanner.value = null;
  } finally {
    isStarting.value = false;
  }
}

function goBack() {
  uni.navigateBack();
}

onMounted(() => {
  void nextTick(startScanner);
});

onUnmounted(() => {
  void stopScanner();
});
</script>

<template>
  <view class="scanner-page">
    <view class="scanner-toolbar">
      <button class="back-button" aria-label="Go back" @click="goBack">
        <up-icon name="arrow-left" color="#252525" size="22" />
      </button>
      <text class="scanner-title">Scan QR Code</text>
      <view class="toolbar-spacer" />
    </view>

    <view class="scanner-intro">
      <text class="scanner-kicker">QUICK SCAN</text>
      <text class="scanner-heading">Point your camera at a QR code</text>
      <text class="scanner-help">The scanned text will appear below.</text>
    </view>

    <view class="reader-shell">
      <view :id="readerId" class="reader" />
      <view v-if="isStarting" class="reader-state">
        <up-loading-icon mode="circle" color="#ffffff" />
        <text>Starting camera...</text>
      </view>
      <view v-else-if="scannerError" class="reader-state reader-state-error">
        <up-icon name="camera" color="#ffffff" size="28" />
        <text>{{ scannerError }}</text>
        <button class="retry-button" @click="startScanner">Try again</button>
      </view>
    </view>

    <view v-if="scanResult" class="result-card">
      <text class="result-label">SCANNED RESULT</text>
      <text class="result-value" selectable>{{ scanResult }}</text>
      <button class="scan-again-button" @click="startScanner">Scan another</button>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.scanner-page {
  min-height: 100vh;
  padding: 24rpx 24rpx 56rpx;
  background: #f7f7f8;
}

.scanner-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 72rpx;
}

.back-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72rpx;
  height: 72rpx;
  margin: 0;
  padding: 0;
  border: 1rpx solid #e4e4e7;
  border-radius: 14rpx;
  background: #ffffff;
}

.back-button::after,
.retry-button::after,
.scan-again-button::after {
  border: 0;
}

.scanner-title {
  color: $text-primary;
  font-size: 32rpx;
  font-weight: 700;
}

.toolbar-spacer {
  width: 72rpx;
}

.scanner-intro {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 48rpx 8rpx 28rpx;
}

.scanner-kicker,
.result-label {
  color: $primary;
  font-size: 20rpx;
  font-weight: 800;
  letter-spacing: 2rpx;
}

.scanner-heading {
  color: $text-primary;
  font-size: 40rpx;
  font-weight: 800;
  line-height: 1.15;
}

.scanner-help {
  color: $text-secondary;
  font-size: 24rpx;
}

.reader-shell {
  position: relative;
  overflow: hidden;
  min-height: 520rpx;
  border-radius: 28rpx;
  background: #171717;
  box-shadow: 0 16rpx 36rpx rgba(24, 24, 27, 0.14);
}

.reader {
  width: 100%;
  min-height: 520rpx;
}

.reader :deep(video) {
  display: block;
  width: 100% !important;
  height: 520rpx !important;
  object-fit: cover;
}

.reader :deep(#html5-qrcode-button-camera-start),
.reader :deep(#html5-qrcode-button-camera-stop),
.reader :deep(#html5-qrcode-button-camera-permission) {
  display: none;
}

.reader :deep(img) {
  display: none;
}

.reader-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18rpx;
  padding: 48rpx;
  background: rgba(23, 23, 23, 0.78);
  color: #ffffff;
  font-size: 24rpx;
  text-align: center;
}

.reader-state-error {
  gap: 20rpx;
}

.retry-button,
.scan-again-button {
  min-width: 220rpx;
  height: 68rpx;
  margin: 4rpx 0 0;
  border: 0;
  border-radius: 12rpx;
  background: #ffffff;
  color: $primary;
  font-size: 24rpx;
  font-weight: 700;
}

.result-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  margin-top: 24rpx;
  padding: 24rpx;
  border: 1rpx solid #eeeeef;
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 12rpx 32rpx rgba(24, 24, 27, 0.06);
}

.result-value {
  overflow-wrap: anywhere;
  color: $text-primary;
  font-size: 28rpx;
  line-height: 1.45;
}

.scan-again-button {
  width: 100%;
  margin-top: 8rpx;
  background: $primary;
  color: #ffffff;
}
</style>