<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import {
  clearPendingVerification,
  getPendingVerificationStatus,
  setPendingVerificationResendCooldown,
  startPendingVerification,
} from '@/app/core/services/pending-verification.service';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const toastRef = ref<any>(null);
const email = ref('');
const submitting = ref(false);
const sendingCode = ref(false);
const countdown = ref(0);
const verificationCountdown = ref(0);

const formData = reactive({
  verifyCode: '',
});

const maskedEmail = computed(() => {
  const value = email.value.trim();
  if (!value.includes('@')) {
    return value;
  }

  const [local, domain] = value.split('@');
  if (!local || !domain) {
    return value;
  }

  if (local.length <= 2) {
    return `${local[0] ?? ''}*@${domain}`;
  }

  const prefix = local.slice(0, 2);
  const hidden = '*'.repeat(Math.max(local.length - 2, 2));
  return `${prefix}${hidden}@${domain}`;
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
  const pending = getPendingVerificationStatus();
  return Boolean(email.value.trim()) && !sendingCode.value && pending.resendRemainingSeconds === 0;
}

async function resendCode() {
  if (!canResendCode()) {
    return;
  }

  sendingCode.value = true;

  try {
    const response = await authStore.resendVerification(email.value.trim());
    showToast(response.message || 'Verification code sent', 'success');
    startPendingVerification(email.value.trim());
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
  if (submitting.value) {
    return;
  }

  if (!email.value.trim()) {
    showToast('Missing email. Please register again.', 'error');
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
  clearPendingVerification();
  formData.verifyCode = '';
  const query = currentEmail ? `?email=${encodeURIComponent(currentEmail)}` : '';
  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.AUTH_REGISTER)}${query}`,
  });
}

onLoad((options) => {
  const rawEmail = typeof options?.email === 'string' ? options.email : '';
  const queryEmail = decodeURIComponent(rawEmail || '').trim();

  if (queryEmail) {
    email.value = queryEmail;
    startPendingVerification(queryEmail);
  }

  if (!email.value) {
    email.value = getPendingVerificationStatus().state?.email ?? '';
  }

  const initialCooldownRaw = typeof options?.cooldown === 'string' ? options.cooldown : '0';
  const initialCooldown = Number(initialCooldownRaw);
  if (Number.isInteger(initialCooldown) && initialCooldown > 0) {
    setPendingVerificationResendCooldown(Date.now() - (60 - initialCooldown) * 1000);
  }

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

    <view class="verify-card">
      <text class="verify-title">Verify your email</text>
      <text class="verify-subtitle">Enter the 6-digit code sent to {{ maskedEmail }}</text>
      <text v-if="verificationCountdown > 0" class="verify-countdown">Code expires in {{ verificationCountdown }}s</text>
      <text v-else class="verify-expired">Code expired. Request a new code to continue.</text>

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

      <up-button type="primary" :loading="submitting" :disabled="verificationCountdown <= 0" @click="verifyAndFinish">Verify email</up-button>
      <up-button plain :disabled="!canResendCode()" :loading="sendingCode" @click="resendCode">
        {{ countdown > 0 ? `Resend code in ${countdown}s` : 'Resend code' }}
      </up-button>
      <up-button v-if="verificationCountdown <= 0" plain type="warning" @click="restartRegistration">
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
</style>
