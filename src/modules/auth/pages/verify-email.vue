<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import AuthShell from '../components/auth-shell.vue';
import { useAuthStore } from '@/app/store/auth.store';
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
const mailboxOpening = ref(false);
const countdown = ref(0);
const verificationCountdown = ref(0);
const accessState = ref<'checking' | 'ready' | 'tampered' | 'missing'>('checking');

const formData = reactive({
  verifyCode: '',
});

function extractStudentIdFromEmail(value: string): string {
  const match = /^(\d+)@nuist\.edu\.cn$/i.exec(value.trim());
  return match?.[1] ?? value;
}

const isReadyState = computed(() => accessState.value === 'ready');
const isCheckingState = computed(() => accessState.value === 'checking');
const hasBlockedState = computed(() => accessState.value === 'tampered' || accessState.value === 'missing');
const blockMessage = computed(() => {
  if (accessState.value === 'tampered') {
    return `This verification link student ID does not match the pending account (${maskedStudentId.value}). Please restart registration.`;
  }

  return 'Verification session is missing. Please register again.';
});

const maskedStudentId = computed(() => {
  const studentId = extractStudentIdFromEmail(email.value.trim());
  if (studentId.length <= 2) {
    return `${studentId[0] ?? ''}*`;
  }

  const prefix = studentId.slice(0, 2);
  const hidden = '*'.repeat(Math.max(studentId.length - 2, 2));
  return `${prefix}${hidden}`;
});

let countdownTimer: ReturnType<typeof setInterval> | null = null;

function showToast(message: string, type: ToastType = 'default') {
  toastRef.value?.show({
    type,
    message,
  });
}

function openMailbox() {
  if (mailboxOpening.value) {
    return;
  }

  mailboxOpening.value = true;
  const mailboxUrl = 'https://mail.nuist.edu.cn';
  if (typeof plus !== 'undefined' && plus.runtime?.openURL) {
    plus.runtime.openURL(mailboxUrl, () => {
      mailboxOpening.value = false;
      uni.showToast({ title: 'Could not open browser', icon: 'none' });
    });
    return;
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(mailboxUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  mailboxOpening.value = false;
}

onShow(() => {
  mailboxOpening.value = false;
});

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

  if (countdownTimer) {
    clearInterval(countdownTimer);
  }

  countdownTimer = setInterval(() => {
    syncPendingState();
  }, 1000);
}

function canResendCode(): boolean {
  if (!isReadyState.value) {
    return false;
  }

  const pending = getPendingVerificationStatus();
  return Boolean(email.value.trim()) && !sendingCode.value && pending.resendRemainingSeconds === 0;
}

async function resendCode() {
  if (!isReadyState.value) {
    showToast('Verification session is blocked. Please restart registration.', 'error');
    return;
  }

  if (!canResendCode()) {
    return;
  }

  sendingCode.value = true;

  try {
    const response = await authStore.resendVerification(email.value.trim());
    showToast(response.message || 'Verification code sent', 'success');
    setPendingVerificationResendCooldown();
    syncPendingState();
    formData.verifyCode = '';
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send code, please retry';
    showToast(message, 'error');
  } finally {
    sendingCode.value = false;
  }
}

async function verifyAndFinish() {
  if (!isReadyState.value) {
    showToast('Verification session is blocked. Please restart registration.', 'error');
    return;
  }

  if (submitting.value) {
    return;
  }

  if (!email.value.trim()) {
    showToast('Missing student account. Please register again.', 'error');
    return;
  }

  if (verificationCountdown.value <= 0) {
    showToast('This verification code has expired. Please resend and try again.', 'error');
    return;
  }

  const code = formData.verifyCode.trim();
  if (!/^\d{6}$/.test(code)) {
    showToast('Please enter a valid 6-digit verification code', 'error');
    return;
  }

  submitting.value = true;

  try {
    const response = await authStore.verifyEmail(email.value.trim(), code);
    clearPendingVerification();
    showToast(response.message || 'Verification successful. Please sign in.', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
      });
    }, 600);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Verification failed, please try again';
    showToast(message, 'error');
  } finally {
    submitting.value = false;
  }
}

function goToLogin() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
  });
}

function restartRegistration() {
  const currentEmail = email.value.trim();
  const currentStudentId = extractStudentIdFromEmail(currentEmail);
  clearPendingVerification();
  formData.verifyCode = '';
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
    email.value = legacyQueryEmail;
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.AUTH_REGISTER),
    });
    return;
  }

  email.value = pending.state.email;
  const pendingStudentId = extractStudentIdFromEmail(pending.state.email);
  if (queryStudentId && queryStudentId !== pendingStudentId) {
    accessState.value = 'tampered';
    showToast('Student ID in link does not match your pending account.', 'error');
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
  <AuthShell title="Verify your account" :subtitle="`Enter the 6-digit code sent to student ID ${maskedStudentId}@nuist.edu.cn`">
    <up-toast ref="toastRef" />

    <view v-if="!isCheckingState" class="verify-body">
      <text v-if="hasBlockedState" class="verify-blocked">{{ blockMessage }}</text>
      <text v-if="!hasBlockedState && verificationCountdown > 0" class="verify-countdown">Code expires in {{ verificationCountdown }}s</text>
      <text v-else-if="!hasBlockedState" class="verify-expired">Code expired. Request a new code to continue.</text>

      <up-button
        v-if="!hasBlockedState"
        class="mailbox-link"
        type="primary"
        :loading="mailboxOpening"
        loadingText="Opening mailbox..."
        :disabled="mailboxOpening"
        @click="openMailbox"
      >
        <view class="mailbox-label">Click to Open Mailbox to Get Your Verification Code</view>
      </up-button>

      <up-form :model="formData" labelPosition="top">
        <up-form-item label="Verification Code" required>
          <up-input
            v-model="formData.verifyCode"
            type="number"
            clearable
            maxlength="6"
            placeholder="Enter 6-digit code"
            border="surround"
          />
        </up-form-item>
      </up-form>

      <up-button
        type="primary"
        :loading="submitting"
        :disabled="verificationCountdown <= 0 || hasBlockedState || !/^\d{6}$/.test(formData.verifyCode.trim())"
        @click="verifyAndFinish"
      >
        Verify account
      </up-button>
      <up-button plain :disabled="!canResendCode()" :loading="sendingCode" @click="resendCode">
        {{ countdown > 0 ? `Resend code in ${countdown}s` : 'Resend code' }}
      </up-button>
      <up-button v-if="verificationCountdown <= 0 || hasBlockedState" plain type="warning" @click="restartRegistration">
        Start over registration
      </up-button>
      <up-button plain @click="goToLogin">Back to login</up-button>
    </view>
  </AuthShell>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.verify-body {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.verify-countdown {
  font-size: 24rpx;
  color: $primary;
}

.verify-expired {
  font-size: 24rpx;
  color: $error;
}

.verify-blocked {
  font-size: 24rpx;
  color: $warning;
}

.mailbox-link {
  display: block;
  width: 100%;
  box-sizing: border-box;
  min-height: 80rpx;
  height: auto;
  padding: 24rpx 32rpx;
  border-radius: 16rpx;
  background: $button-gradient;
  color: #fff !important;
  font-size: 28rpx;
  font-weight: 700;
  line-height: 1.4;
  text-align: center;
  box-shadow: $shadow-interactive;
}

.mailbox-label {
  display: block;
  width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.4;
  text-align: center;
}

.mailbox-link :deep(.u-button__loading-text) {
  white-space: normal;
  line-height: 1.4;
  text-align: center;
}
</style>
