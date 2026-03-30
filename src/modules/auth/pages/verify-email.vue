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
  <view class="verify-page">
    <up-toast ref="toastRef" />

    <view v-if="!isCheckingState" class="verify-card">
      <text class="verify-title">Verify your account</text>
      <text class="verify-subtitle">Enter the 6-digit code sent to student ID {{ maskedStudentId }}@nuist.edu.cn</text>
      <text v-if="hasBlockedState" class="verify-blocked">{{ blockMessage }}</text>
      <text v-if="!hasBlockedState && verificationCountdown > 0" class="verify-countdown">Code expires in {{ verificationCountdown }}s</text>
      <text v-else-if="!hasBlockedState" class="verify-expired">Code expired. Request a new code to continue.</text>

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

      <up-button type="primary" :loading="submitting" :disabled="verificationCountdown <= 0 || hasBlockedState" @click="verifyAndFinish">Verify account</up-button>
      <up-button plain :disabled="!canResendCode()" :loading="sendingCode" @click="resendCode">
        {{ countdown > 0 ? `Resend code in ${countdown}s` : 'Resend code' }}
      </up-button>
      <up-button v-if="verificationCountdown <= 0 || hasBlockedState" plain type="warning" @click="restartRegistration">
        Start over registration
      </up-button>
      <up-button plain @click="goToLogin">Back to login</up-button>
    </view>
  </view>
</template>

<style scoped>
.verify-page {
  min-height: 100vh;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 32rpx;
  background: linear-gradient(180deg, #eef6ff 0%, #f8fbff 60%, #ffffff 100%);
}

.verify-card {
  width: 100%;
  max-width: 700rpx;
  background: #ffffff;
  border-radius: 28rpx;
  padding: 36rpx;
  box-shadow: 0 14rpx 40rpx rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.verify-title {
  font-size: 38rpx;
  font-weight: 700;
  color: #0f172a;
}

.verify-subtitle {
  font-size: 24rpx;
  color: #475569;
}

.verify-countdown {
  font-size: 24rpx;
  color: #1d4ed8;
}

.verify-expired {
  font-size: 24rpx;
  color: #b91c1c;
}

.verify-blocked {
  font-size: 24rpx;
  color: #9a3412;
}
</style>
