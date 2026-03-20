<script setup lang="ts">
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const authStore = useAuthStore();

function logout() {
  authStore.logout();
  uni.reLaunch({
    url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
  });
}
</script>

<template>
  <view class="student-home">
    <text class="headline">Student Home</text>
    <text>You are authenticated and passed auth middleware.</text>
    <up-button type="error" @click="logout">Logout</up-button>
  </view>
</template>

<style scoped>
.student-home {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  justify-content: center;
  padding: 32rpx;
}

.headline {
  font-size: 40rpx;
  font-weight: 600;
}
</style>
