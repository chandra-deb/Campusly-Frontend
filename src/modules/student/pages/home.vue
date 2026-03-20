<script setup lang="ts">
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const authStore = useAuthStore();

function handleTabChange(tabIndex: number | string) {
  if (tabIndex === 0 || tabIndex === '0') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
    });
    return;
  }

  if (tabIndex === 1 || tabIndex === '1') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
    });
  }
}

function logout() {
  authStore.logout();
  uni.reLaunch({
    url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
  });
}
</script>

<template>
  <view class="student-home">
    <view class="profile-card">
      <view class="profile-header">
        <up-avatar icon="account-fill" size="44" randomBgColor />
        <view class="profile-meta">
          <text class="profile-title">Profile</text>
          <text class="profile-subtitle">Manage your account session</text>
        </view>
      </view>
      <up-button type="error" :plain="true" @click="logout">Logout</up-button>
    </view>

    <up-tabbar
      :value="2"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#1d4ed8"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Activity" icon="list-dot" :name="0" />
      <up-tabbar-item text="Progress" icon="clock" :name="1" />
      <up-tabbar-item text="Profile" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped>
.student-home {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 32rpx;
  background: linear-gradient(180deg, #f6fbff 0%, #eef3f8 100%);
}

.profile-card {
  display: flex;
  flex-direction: column;
  gap: 28rpx;
  background: #ffffff;
  border-radius: 20rpx;
  padding: 24rpx;
  box-shadow: 0 10rpx 30rpx rgba(15, 23, 42, 0.08);
}

.profile-header {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.profile-meta {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.profile-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #0f172a;
}

.profile-subtitle {
  font-size: 24rpx;
  color: #64748b;
}
</style>
