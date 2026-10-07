<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import AuthShell from '../components/auth-shell.vue';
import { APP_ROUTES, isValidInternalRoute, toPageUrl } from '@/app/routes/app-routes';
import { getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { getPendingPasswordResetStatus } from '@/app/core/services/pending-password-reset.service';

const authStore = useAuthStore();

const studentId = ref('');
const password = ref('');
const loading = ref(false);
const errorMessage = ref('');
const errorField = ref<'studentId' | 'password' | ''>('');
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
  errorField.value = '';
  loading.value = true;

  try {
    const id = studentId.value.trim();
    if (!/^\d+$/.test(id)) {
      errorMessage.value = 'Please enter a valid student ID';
      errorField.value = 'studentId';
      return;
    }

    await authStore.login(toStudentEmail(id), password.value);
    uni.redirectTo({
      url: returnUrl.value || toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
    });
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Login failed';
    errorField.value = 'password';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AuthShell title="Student Login" subtitle="Welcome back — sign in to join campus activities">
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
    <view class="gradient-input-shell">
      <up-input
        v-model="studentId"
        placeholder="Enter your student ID"
        type="text"
        inputType="number"
        clearable
        border="none"
      />
    </view>
    <text v-if="errorMessage && errorField === 'studentId'" class="field-error">{{ errorMessage }}</text>
    <view class="gradient-input-shell">
      <up-input
        v-model="password"
        placeholder="Enter your password"
        type="password"
        clearable
        border="none"
      />
    </view>
    <text v-if="errorMessage && errorField === 'password'" class="field-error">{{ errorMessage }}</text>
    <view class="forgot-password-link">
      <text @click="goToForgotPassword" class="link-text">Forgot your password?</text>
    </view>
    <up-button type="primary" :loading="loading" @click="submitLogin">Sign in</up-button>
    <up-button plain @click="goToRegister">Create student account</up-button>
  </AuthShell>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.field-hint {
  color: $text-hint;
  font-size: 24rpx;
}

.field-error {
  color: $error;
  font-size: 24rpx;
}

.forgot-password-link {
  display: flex;
  justify-content: flex-end;
}

.link-text {
  color: $primary;
  font-size: 24rpx;
  cursor: pointer;
}

.password-reset-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: rgba($warning, 0.12);
  border: 1px solid rgba($warning, 0.5);
}

.password-reset-reminder-text {
  color: $text-primary;
  font-size: 24rpx;
  line-height: 1.4;
}

.verify-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: rgba($info, 0.12);
  border: 1px solid rgba($info, 0.5);
}

.verify-reminder-text {
  color: $text-primary;
  font-size: 24rpx;
  line-height: 1.4;
}
</style>
