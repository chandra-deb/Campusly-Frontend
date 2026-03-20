<script setup lang="ts">
import { computed } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const authStore = useAuthStore();
const isAuthenticated = computed(() => authStore.isAuthenticated.value);

function redirectAuthenticatedUser() {
  authStore.hydrateSession();

  if (!authStore.isAuthenticated.value) {
    return;
  }

  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
  });
}

onLoad(() => {
  redirectAuthenticatedUser();
});

onShow(() => {
  redirectAuthenticatedUser();
});

function goToLogin() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
  });
}

function goToRegister() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.AUTH_REGISTER),
  });
}

function goToProtectedHome() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
  });
}
</script>

<template>
  <view class="index-page">
    <text class="title">Student Core Auth Foundation</text>
    <text class="status">
      Authenticated: {{ isAuthenticated ? 'yes' : 'no' }}
    </text>

    <up-button type="primary" @click="goToProtectedHome">Open protected student page</up-button>
    <up-button plain @click="goToLogin">Open login page</up-button>
    <up-button plain @click="goToRegister">Open registration page</up-button>
  </view>
</template>

<style scoped>
.index-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 24rpx;
  padding: 32rpx;
}

.title {
  font-size: 40rpx;
  font-weight: 700;
}

.status {
  font-size: 28rpx;
  color: #475569;
}
</style>
