<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { startPendingPasswordReset, clearPendingPasswordReset } from '@/app/core/services/pending-password-reset.service';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const toastRef = ref<any>(null);
const submitting = ref(false);
const email = ref('');

const isFormValid = computed(() => {
  const value = email.value.trim();
  return value.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
});

function showToast(message: string, type: ToastType = 'default') {
  toastRef.value?.show({
    type,
    message,
  });
}

async function requestResetCode() {
  if (submitting.value) {
    return;
  }

  const trimmedEmail = email.value.trim();
  if (!trimmedEmail) {
    showToast('Please enter your email address', 'error');
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    showToast('Please enter a valid email address', 'error');
    return;
  }

  submitting.value = true;

  try {
    await authStore.forgotPassword(trimmedEmail);
    startPendingPasswordReset(trimmedEmail);
    showToast('If this email is registered, a reset code has been sent', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: toPageUrl(APP_ROUTES.AUTH_RESET_PASSWORD),
      });
    }, 600);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to request reset code, please try again';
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

onLoad((options) => {
  clearPendingPasswordReset();
  const rawEmail = typeof options?.email === 'string' ? options.email : '';
  if (rawEmail) {
    try {
      email.value = decodeURIComponent(rawEmail);
    } catch {
      email.value = rawEmail;
    }
  }
});

onUnmounted(() => {
  // Clean up if needed
});
</script>

<template>
  <view class="forgot-page">
    <up-toast ref="toastRef" />

    <view class="forgot-card">
      <text class="forgot-title">Forgot Your Password?</text>
      <text class="forgot-subtitle">Enter your email address and we'll send you a code to reset your password</text>

      <up-form labelPosition="top">
        <up-form-item label="Email Address" required>
          <up-input
            v-model="email"
            type="text"
            clearable
            placeholder="Enter your email"
            border="surround"
            inputType="email"
          />
        </up-form-item>
      </up-form>

      <up-button type="primary" :loading="submitting" :disabled="!isFormValid || submitting" @click="requestResetCode">
        Send Reset Code
      </up-button>
      <up-button plain @click="goToLogin">Back to login</up-button>
    </view>
  </view>
</template>

<style scoped>
.forgot-page {
  min-height: 100vh;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 32rpx;
  background: linear-gradient(180deg, #eef6ff 0%, #f8fbff 60%, #ffffff 100%);
}

.forgot-card {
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

.forgot-title {
  font-size: 38rpx;
  font-weight: 700;
  color: #0f172a;
}

.forgot-subtitle {
  font-size: 24rpx;
  color: #475569;
}
</style>
