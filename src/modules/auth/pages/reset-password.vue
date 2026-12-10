<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import AuthShell from '../components/auth-shell.vue';
import { useAuthStore } from '@/app/store/auth.store';
import {
  clearPendingPasswordReset,
  getPendingPasswordResetStatus,
  setPendingPasswordResetResendCooldown,
} from '@/app/core/services/pending-password-reset.service';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const toastRef = ref<any>(null);
const email = ref('');
const submitting = ref(false);
const sendingCode = ref(false);
const mailboxOpening = ref(false);
const countdown = ref(0);
const resetCountdown = ref(0);
const accessState = ref<'checking' | 'ready' | 'tampered' | 'missing'>('checking');
const isPasswordVisible = ref(false);
const isConfirmVisible = ref(false);

const formData = reactive({
  resetCode: '',
  password: '',
  confirmPassword: '',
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
    return `This reset link student ID does not match the pending password reset (${maskedStudentId.value}). Please restart the process.`;
  }

  return 'Password reset session is missing. Please request a new reset code.';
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

const isPasswordValid = computed(() => {
  const pass = formData.password.trim();
  return pass.length >= 8;
});

const isConfirmPasswordValid = computed(() => {
  const pass = formData.password.trim();
  const confirm = formData.confirmPassword.trim();
  return confirm.length > 0 && pass === confirm;
});

const isFormValid = computed(() => {
  return (
    isReadyState.value &&
    formData.resetCode.length === 6 &&
    isPasswordValid.value &&
    isConfirmPasswordValid.value &&
    resetCountdown.value > 0
  );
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
  const pending = getPendingPasswordResetStatus();
  if (!email.value && pending.state?.email) {
    email.value = pending.state.email;
  }

  countdown.value = pending.resendRemainingSeconds;
  resetCountdown.value = pending.remainingSeconds;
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

  const pending = getPendingPasswordResetStatus();
  return Boolean(email.value.trim()) && !sendingCode.value && pending.resendRemainingSeconds === 0;
}

async function resendCode() {
  if (!isReadyState.value) {
    showToast('Password reset session is blocked. Please restart.', 'error');
    return;
  }

  if (!canResendCode()) {
    return;
  }

  sendingCode.value = true;

  try {
    const response = await authStore.forgotPassword(email.value.trim());
    showToast(response.message || 'Reset code sent', 'success');
    setPendingPasswordResetResendCooldown();
    syncPendingState();
    formData.resetCode = '';
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send code, please retry';
    showToast(message, 'error');
  } finally {
    sendingCode.value = false;
  }
}

async function resetPassword() {
  if (!isReadyState.value) {
    showToast('Password reset session is blocked. Please restart.', 'error');
    return;
  }

  if (submitting.value) {
    return;
  }

  if (!email.value.trim()) {
    showToast('Missing student account. Please restart.', 'error');
    return;
  }

  if (resetCountdown.value <= 0) {
    showToast('This reset code has expired. Please request a new one.', 'error');
    return;
  }

  const code = formData.resetCode.trim();
  if (!/^\d{6}$/.test(code)) {
    showToast('Please enter a valid 6-digit reset code', 'error');
    return;
  }

  if (!isPasswordValid.value) {
    showToast('Password must be at least 8 characters', 'error');
    return;
  }

  if (!isConfirmPasswordValid.value) {
    showToast('Passwords do not match', 'error');
    return;
  }

  submitting.value = true;

  try {
    const response = await authStore.resetPassword(
      email.value.trim(),
      code,
      formData.password.trim()
    );
    clearPendingPasswordReset();
    showToast(response.message || 'Password reset successful. Please sign in.', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
      });
    }, 600);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Password reset failed, please try again';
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

function restartPasswordReset() {
  const currentEmail = email.value.trim();
  const currentStudentId = extractStudentIdFromEmail(currentEmail);
  clearPendingPasswordReset();
  formData.resetCode = '';
  formData.password = '';
  formData.confirmPassword = '';
  const query = currentStudentId ? `?studentId=${encodeURIComponent(currentStudentId)}` : '';
  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.AUTH_FORGOT_PASSWORD)}${query}`,
  });
}

onLoad(() => {
  accessState.value = 'checking';

  const pending = getPendingPasswordResetStatus();

  if (!pending.state?.email) {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.AUTH_FORGOT_PASSWORD),
    });
    return;
  }

  email.value = pending.state.email;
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
  <AuthShell title="Reset your password" :subtitle="`Enter the 6-digit code sent to student ID ${maskedStudentId}@nuist.edu.cn`">
    <up-toast ref="toastRef" />

    <view v-if="!isCheckingState" class="reset-body">
      <text v-if="hasBlockedState" class="reset-blocked">{{ blockMessage }}</text>
      <text v-if="!hasBlockedState && resetCountdown > 0" class="reset-countdown">Code expires in {{ resetCountdown }}s</text>
      <text v-else-if="!hasBlockedState" class="reset-expired">Code expired. Request a new code to continue.</text>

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
        <up-form-item label="Reset Code" required>
          <up-input
            v-model="formData.resetCode"
            type="number"
            clearable
            maxlength="6"
            placeholder="Enter 6-digit code"
            border="surround"
          />
        </up-form-item>

        <up-form-item label="New Password" required>
          <up-input
            v-model="formData.password"
            :type="isPasswordVisible ? 'text' : 'password'"
            clearable
            placeholder="At least 8 characters"
            border="surround"
            :suffixIcon="isPasswordVisible ? 'eye' : 'eye-off'"
            @click-suffix-icon="isPasswordVisible = !isPasswordVisible"
          />
          <text v-if="formData.password && !isPasswordValid" class="validation-error">
            Password must be at least 8 characters
          </text>
        </up-form-item>

        <up-form-item label="Confirm Password" required>
          <up-input
            v-model="formData.confirmPassword"
            :type="isConfirmVisible ? 'text' : 'password'"
            clearable
            placeholder="Confirm your password"
            border="surround"
            :suffixIcon="isConfirmVisible ? 'eye' : 'eye-off'"
            @click-suffix-icon="isConfirmVisible = !isConfirmVisible"
          />
          <text v-if="formData.confirmPassword && !isConfirmPasswordValid" class="validation-error">
            Passwords do not match
          </text>
        </up-form-item>
      </up-form>

      <up-button type="primary" :loading="submitting" :disabled="!isFormValid || hasBlockedState" @click="resetPassword">
        Reset Password
      </up-button>
      <up-button plain :disabled="!canResendCode()" :loading="sendingCode" @click="resendCode">
        {{ countdown > 0 ? `Resend code in ${countdown}s` : 'Resend code' }}
      </up-button>
      <up-button v-if="resetCountdown <= 0 || hasBlockedState" plain type="warning" @click="restartPasswordReset">
        Start over
      </up-button>
      <up-button plain @click="goToLogin">Back to login</up-button>
    </view>
  </AuthShell>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.reset-body {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.reset-countdown {
  font-size: 24rpx;
  color: $primary;
}

.reset-expired {
  font-size: 24rpx;
  color: $error;
}

.reset-blocked {
  font-size: 24rpx;
  color: $warning;
}

.validation-error {
  font-size: 20rpx;
  color: $error;
  margin-top: 8rpx;
  display: block;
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
