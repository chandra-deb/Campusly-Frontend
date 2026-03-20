<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, isValidInternalRoute, toPageUrl } from '@/app/routes/app-routes';

const authStore = useAuthStore();

const email = ref('');
const password = ref('');
const loading = ref(false);
const errorMessage = ref('');
const returnUrl = ref('');

onLoad((query) => {
  if (typeof query?.returnUrl === 'string') {
    const decoded = decodeURIComponent(query.returnUrl);
    returnUrl.value = isValidInternalRoute(decoded) ? decoded : '';
  }
});

function goToRegister() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.AUTH_REGISTER),
  });
}

async function submitLogin() {
  if (loading.value) {
    return;
  }

  errorMessage.value = '';
  loading.value = true;

  try {
    await authStore.login(email.value.trim(), password.value);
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
      <up-input v-model="email" placeholder="Email" type="text" clearable />
      <up-input v-model="password" placeholder="Password" type="password" clearable />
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
</style>
