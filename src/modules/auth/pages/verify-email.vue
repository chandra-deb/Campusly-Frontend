<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { appendQueryToPath } from '@/app/core/utils/query-string';
import {
  clearPendingVerification,
  getPendingVerificationStatus,
  setPendingVerificationResendCooldown,
} from '@/app/core/services/pending-verification.service';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const toastRef = ref<any>(null);
const email = ref('');
const submitting = ref(false);
const sendingCode = ref(false);
const countdown = ref(0);
const verificationCountdown = ref(0);
const accessState = ref<'checking' | 'ready' | 'tampered' | 'missing'>('checking');

const codeDigits = ref(['', '', '', '', '', '']);

function extractStudentIdFromEmail(value: string): string {
  const match = /^(\d+)@nuist\.edu\.cn$/i.exec(value.trim());
  return match?.[1] ?? value;
}

const isReadyState = computed(() => accessState.value === 'ready');
const isCheckingState = computed(() => accessState.value === 'checking');
const hasBlockedState = computed(() => accessState.value === 'tampered' || accessState.value === 'missing');
const blockMessage = computed(() => {
  if (accessState.value === 'tampered') {
    return `Student ID mismatch. Please restart registration.`;
  }
  return 'Session expired. Please register again.';
});

const maskedStudentId = computed(() => {
  const studentId = extractStudentIdFromEmail(email.value.trim());
  if (studentId.length <= 2) return `${studentId[0] ?? ''}*`;
  const prefix = studentId.slice(0, 2);
  const hidden = '*'.repeat(Math.max(studentId.length - 2, 2));
  return `${prefix}${hidden}`;
});

const fullCode = computed(() => codeDigits.value.join(''));
const codeValid = computed(() => /^\d{6}$/.test(fullCode.value));
const canVerify = computed(() => isReadyState.value && codeValid.value && verificationCountdown.value > 0);

let countdownTimer: ReturnType<typeof setInterval> | null = null;

function showToast(message: string, type: ToastType = 'default') {
  toastRef.value?.show({ type, message });
}

function syncPendingState() {
  const pending = getPendingVerificationStatus();
  if (!email.value && pending.state?.email) {
    email.value = pending.state.email;
  }
  countdown.value = pending.resendRemainingSeconds;
  verificationCountdown.value = pending.remainingSeconds;
}

function startStateSyncTimer() {
  syncPendingState();
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = setInterval(() => syncPendingState(), 1000);
}

function canResendCode(): boolean {
  if (!isReadyState.value) return false;
  const pending = getPendingVerificationStatus();
  return Boolean(email.value.trim()) && !sendingCode.value && pending.resendRemainingSeconds === 0;
}

function onDigitInput(index: number, event: any) {
  const value = event.detail?.value ?? '';
  const digit = value.replace(/\D/g, '').slice(-1);
  codeDigits.value[index] = digit;
}

async function resendCode() {
  if (!isReadyState.value) {
    showToast('Session blocked. Please restart registration.', 'error');
    return;
  }
  if (!canResendCode()) return;

  sendingCode.value = true;

  try {
    const response = await authStore.resendVerification(email.value.trim());
    showToast(response.message || 'Verification code sent', 'success');
    setPendingVerificationResendCooldown();
    syncPendingState();
    codeDigits.value = ['', '', '', '', '', ''];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send code';
    showToast(message, 'error');
  } finally {
    sendingCode.value = false;
  }
}

async function verifyAndFinish() {
  if (!isReadyState.value) {
    showToast('Session blocked. Please restart registration.', 'error');
    return;
  }
  if (submitting.value) return;
  if (!email.value.trim()) {
    showToast('Missing account. Please register again.', 'error');
    return;
  }
  if (verificationCountdown.value <= 0) {
    showToast('Code expired. Please resend.', 'error');
    return;
  }
  if (!codeValid.value) {
    showToast('Please enter a valid 6-digit code', 'error');
    return;
  }

  submitting.value = true;

  try {
    const response = await authStore.verifyEmail(email.value.trim(), fullCode.value);
    clearPendingVerification();
    showToast(response.message || 'Verification successful!', 'success');
    setTimeout(() => {
      uni.redirectTo({ url: toPageUrl(APP_ROUTES.AUTH_LOGIN) });
    }, 600);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Verification failed';
    showToast(message, 'error');
  } finally {
    submitting.value = false;
  }
}

function goBack() {
  uni.navigateBack({ delta: 1 });
}

function goToLogin() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.AUTH_LOGIN) });
}

function restartRegistration() {
  const currentEmail = email.value.trim();
  const currentStudentId = extractStudentIdFromEmail(currentEmail);
  clearPendingVerification();
  codeDigits.value = ['', '', '', '', '', ''];
  const query = currentStudentId ? `?studentId=${encodeURIComponent(currentStudentId)}` : '';
  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.AUTH_REGISTER)}${query}`,
  });
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

onLoad((options) => {
  accessState.value = 'checking';

  const rawStudentId = typeof options?.studentId === 'string' ? options.studentId : '';
  const queryStudentIdFromParam = safeDecode(rawStudentId || '').trim();
  const legacyRawEmail = typeof options?.email === 'string' ? options.email : '';
  const legacyQueryEmail = safeDecode(legacyRawEmail || '').trim();
  const queryStudentIdFromLegacyEmail = extractStudentIdFromEmail(legacyQueryEmail);
  const queryStudentId = queryStudentIdFromParam || queryStudentIdFromLegacyEmail;
  const pending = getPendingVerificationStatus();

  if (!pending.state?.email) {
    uni.redirectTo({
      url: appendQueryToPath(toPageUrl(APP_ROUTES.AUTH_REGISTER), {
        studentId: queryStudentId || undefined,
      }),
    });
    return;
  }

  email.value = pending.state.email;
  const pendingStudentId = extractStudentIdFromEmail(pending.state.email);
  if (queryStudentId && queryStudentId !== pendingStudentId) {
    accessState.value = 'tampered';
    showToast('Student ID mismatch.', 'error');
    syncPendingState();
    return;
  }

  accessState.value = 'ready';
  startStateSyncTimer();
});

onUnmounted(() => {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
});
</script>

<template>
  <view class="page">
    <up-toast ref="toastRef" />
    <view class="ambient-glow" />

    <!-- Back button -->
    <view class="back-btn" @click="goBack">
      <text class="back-arrow">←</text>
    </view>

    <view class="page-inner">
      <!-- Header -->
      <view class="header">
        <section-label align="center" :pulse="true">Verification</section-label>

        <view class="headline-wrap">
          <text class="headline">Check your </text>
          <text class="headline gradient-text">email</text>
        </view>

        <view class="email-row">
          <text class="subtitle">Enter the 6-digit code sent to</text>
          <text class="email-value">{{ maskedStudentId }}@nuist.edu.cn</text>
        </view>
      </view>

      <!-- Blocked -->
      <view v-if="hasBlockedState" class="blocked-card">
        <view class="blocked-dot" />
        <text class="blocked-text">{{ blockMessage }}</text>
        <view class="blocked-action" @click="restartRegistration">
          <text class="blocked-link">Start over →</text>
        </view>
      </view>

      <!-- Code Section -->
      <view v-if="!isCheckingState && !hasBlockedState" class="code-section">
        <view class="code-boxes">
          <view
            v-for="(digit, index) in codeDigits"
            :key="index"
            :class="['code-box', digit && 'code-box--filled']"
          >
            <input
              class="code-input"
              :value="digit"
              type="number"
              :maxlength="1"
              @input="(e) => onDigitInput(index, e)"
            />
          </view>
        </view>

        <!-- Timer -->
        <view v-if="verificationCountdown > 0" class="timer">
          <view class="timer-dot" />
          <text class="timer-text">Code expires in {{ verificationCountdown }}s</text>
        </view>
        <view v-else class="timer timer--expired">
          <text class="timer-text timer-text--expired">Code expired</text>
        </view>

        <!-- Resend -->
        <view class="resend-section">
          <text class="resend-label">Didn't get the code?</text>
          <text
            :class="['resend-link', !canResendCode() && 'resend-link--disabled']"
            @click="resendCode"
          >
            {{ countdown > 0 ? `Resend in ${countdown}s` : 'Resend code' }}
          </text>
        </view>
      </view>

      <!-- Loading -->
      <view v-if="isCheckingState" class="loading-section">
        <view class="spinner spinner--accent" />
        <text class="loading-text">Loading...</text>
      </view>
    </view>

    <!-- Bottom Button -->
    <view v-if="!isCheckingState && !hasBlockedState" class="bottom-section">
      <app-button
        variant="primary"
        size="lg"
        :block="true"
        :loading="submitting"
        :disabled="!canVerify"
        @click="verifyAndFinish"
      >
        <text class="btn-label">Verify</text>
      </app-button>
    </view>
  </view>
</template>

<style scoped>
.page {
  min-height: 100vh;
  background: var(--ds-card);
  display: flex;
  flex-direction: column;
  position: relative;
}

.ambient-glow {
  position: absolute;
  top: -100rpx;
  right: -100rpx;
  width: 400rpx;
  height: 400rpx;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(220, 38, 38, 0.04) 0%, transparent 70%);
  pointer-events: none;
}

/* ── Back ──────────────────────────────────────────────── */
.back-btn {
  position: absolute;
  top: 100rpx;
  left: 32rpx;
  width: 80rpx;
  height: 80rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ds-muted);
  border-radius: 50%;
  z-index: 10;
  transition: background 0.2s ease;
}

.back-btn:active {
  background: var(--ds-border);
}

.back-arrow {
  font-size: 36rpx;
  color: var(--ds-foreground);
}

/* ── Page Inner ────────────────────────────────────────── */
.page-inner {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 200rpx 48rpx 0;
  animation: ds-fade-in-up 0.7s cubic-bezier(0.16, 1, 0.3, 1) both;
}

/* ── Header ────────────────────────────────────────────── */
.header {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  margin-bottom: 48rpx;
}

.headline-wrap {
  display: flex;
  flex-direction: row;
  align-items: baseline;
  justify-content: center;
  flex-wrap: wrap;
}

.headline {
  font-family: var(--ds-font-display);
  font-size: 60rpx;
  line-height: 1.15;
  color: var(--ds-foreground);
}

.email-row {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4rpx;
}

.subtitle {
  font-size: 28rpx;
  color: var(--ds-muted-foreground);
}

.email-value {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-foreground);
}

/* ── Blocked ───────────────────────────────────────────── */
.blocked-card {
  background: #FEF2F2;
  border: 2rpx solid rgba(220, 38, 38, 0.15);
  border-radius: var(--ds-radius-lg);
  padding: 32rpx;
  text-align: center;
  width: 100%;
  max-width: 560rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
}

.blocked-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: var(--ds-error);
  margin-bottom: 4rpx;
}

.blocked-text {
  font-size: 26rpx;
  color: var(--ds-error);
}

.blocked-link {
  font-size: 26rpx;
  font-weight: 600;
  color: var(--ds-accent);
}

/* ── Code ──────────────────────────────────────────────── */
.code-section {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 28rpx;
}

.code-boxes {
  display: flex;
  flex-direction: row;
  justify-content: center;
  gap: 16rpx;
}

.code-box {
  width: 88rpx;
  height: 108rpx;
  background: var(--ds-muted);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.code-box--filled {
  border-color: var(--ds-accent);
  background: rgba(220, 38, 38, 0.04);
}

.code-input {
  width: 100%;
  height: 100%;
  text-align: center;
  font-family: var(--ds-font-mono);
  font-size: 40rpx;
  font-weight: 700;
  color: var(--ds-foreground);
  background: transparent;
}

/* ── Timer ─────────────────────────────────────────────── */
.timer {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10rpx;
}

.timer-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--ds-accent);
  animation: ds-pulse 2s infinite;
}

.timer-text {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

.timer-text--expired {
  color: var(--ds-error);
}

/* ── Resend ────────────────────────────────────────────── */
.resend-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8rpx;
}

.resend-label {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

.resend-link {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-accent);
}

.resend-link--disabled {
  color: var(--ds-muted-foreground);
  opacity: 0.6;
}

/* ── Loading ───────────────────────────────────────────── */
.loading-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
}

.loading-text {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

/* ── Spinner ───────────────────────────────────────────── */
.spinner {
  width: 40rpx;
  height: 40rpx;
  border: 4rpx solid rgba(255, 255, 255, 0.3);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: ds-spin 0.8s linear infinite;
}

.spinner--accent {
  width: 56rpx;
  height: 56rpx;
  border-color: var(--ds-border);
  border-top-color: var(--ds-accent);
}

/* ── Bottom ────────────────────────────────────────────── */
.bottom-section {
  padding: 32rpx 48rpx 60rpx;
}

.btn-label {
  color: var(--ds-accent-foreground);
  font-weight: 600;
}
</style>
