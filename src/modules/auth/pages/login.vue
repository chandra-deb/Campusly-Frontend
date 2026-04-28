<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, isValidInternalRoute, toPageUrl } from '@/app/routes/app-routes';
import { getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { getPendingPasswordResetStatus } from '@/app/core/services/pending-password-reset.service';

const authStore = useAuthStore();

const studentId = ref('');
const password = ref('');
const loading = ref(false);
const errorMessage = ref('');
const returnUrl = ref('');
const pendingStudentId = ref('');
const pendingPasswordResetStudentId = ref('');

function extractStudentIdFromEmail(email: string): string {
  const match = /^(\d+)@nuist\.edu\.cn$/i.exec(email.trim());
  return match?.[1] ?? '';
}

function toStudentEmail(id: string): string {
  return `${id.trim()}@nuist.edu.cn`;
}

onLoad((query) => {
  if (typeof query?.returnUrl === 'string') {
    const decoded = decodeURIComponent(query.returnUrl);
    returnUrl.value = isValidInternalRoute(decoded) ? decoded : '';
  }

  const verificationEmail = getPendingVerificationStatus().state?.email ?? '';
  const resetEmail = getPendingPasswordResetStatus().state?.email ?? '';
  pendingStudentId.value = extractStudentIdFromEmail(verificationEmail);
  pendingPasswordResetStudentId.value = extractStudentIdFromEmail(resetEmail);
});

function goToRegister() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.AUTH_REGISTER),
  });
}

function goToVerifyEmail() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL),
  });
}

function goToForgotPassword() {
  const query = studentId.value.trim() ? `?studentId=${encodeURIComponent(studentId.value.trim())}` : '';
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.AUTH_FORGOT_PASSWORD)}${query}`,
  });
}

function continuePasswordReset() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.AUTH_RESET_PASSWORD),
  });
}

async function submitLogin() {
  if (loading.value) {
    return;
  }

  errorMessage.value = '';
  loading.value = true;

  try {
    const id = studentId.value.trim();
    if (!/^\d+$/.test(id)) {
      errorMessage.value = 'Please enter a valid student ID';
      return;
    }

    await authStore.login(toStudentEmail(id), password.value);
    uni.redirectTo({
      url: returnUrl.value || toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
    });
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Login failed';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <view class="login-page">
    <view class="login-card">
      <text class="login-title">Student Login</text>
      <view v-if="pendingPasswordResetStudentId" class="password-reset-reminder">
        <text class="password-reset-reminder-text">Password reset is pending for student ID {{ pendingPasswordResetStudentId }}. Continue resetting your password.</text>
        <up-button size="small" plain @click="continuePasswordReset">Continue password reset</up-button>
      </view>
      <!-- TODO: Temporarily hidden verification reminder (re-enable later when verification is required)
      <view v-if="pendingStudentId" class="verify-reminder">
        <text class="verify-reminder-text">Verification is pending for student ID {{ pendingStudentId }}. Continue on the verify page.</text>
        <up-button size="small" plain @click="goToVerifyEmail">Continue verification</up-button>
      </view>
      -->
      <up-input
        v-model="studentId"
        placeholder="Enter your student ID"
        type="text"
        inputType="number"
        clearable
        border="surround"
      />
      <up-input
        v-model="password"
        placeholder="Enter your password"
        type="password"
        clearable
        border="surround"
      />
      <view class="forgot-password-link">
        <text @click="goToForgotPassword" class="link-text">Forgot your password?</text>
      </view>
      <text v-if="errorMessage" class="error-text">{{ errorMessage }}</text>
      <up-button type="primary" :loading="loading" @click="submitLogin">Sign in</up-button>
      <up-button plain @click="goToRegister">Create student account</up-button>
    </view>
  </view>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32rpx;
  background: #f5f7fa;
}

.login-card {
  width: 100%;
  max-width: 680rpx;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 32rpx;
  border-radius: 24rpx;
  background: #ffffff;
  box-shadow: 0 12rpx 40rpx rgba(15, 23, 42, 0.08);
}

.login-title {
  font-size: 36rpx;
  font-weight: 600;
}

.error-text {
  color: #dc2626;
  font-size: 24rpx;
}

.verify-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
}

.verify-reminder-text {
  color: #1e3a8a;
  font-size: 24rpx;
  line-height: 1.4;
}

.password-reset-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: #fef3c7;
  border: 1px solid #fcd34d;
}

.password-reset-reminder-text {
  color: #92400e;
  font-size: 24rpx;
  line-height: 1.4;
}

.forgot-password-link {
  display: flex;
  justify-content: flex-end;
}

.link-text {
  color: #1d4ed8;
  font-size: 24rpx;
  text-decoration: underline;
  cursor: pointer;
}
</style>
