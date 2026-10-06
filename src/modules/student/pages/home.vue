<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { ApiError } from '@/app/data/api/http.client';
import type { CompetitionProfile } from '@/app/data/models/competition-profile.model';
import {
  fetchStudentCompetitionProfiles,
  linkCompetitionProfile,
} from '@/app/data/repositories/competition-profiles.repository';

const authStore = useAuthStore();

const competitionProfiles = ref<CompetitionProfile[]>([]);
const isLoadingProfiles = ref(false);
const showAddModal = ref(false);
const isSubmitting = ref(false);

const handleInput = ref('');

async function loadCompetitionProfiles() {
  isLoadingProfiles.value = true;
  try {
    competitionProfiles.value = await fetchStudentCompetitionProfiles();
  } catch (error) {
    console.error('Failed to load competition profiles:', error);
    uni.showToast({ title: 'Failed to load profiles', icon: 'fail' });
  } finally {
    isLoadingProfiles.value = false;
  }
}

function openAddModal() {
  handleInput.value = '';
  showAddModal.value = true;
}

async function submitCompetitionProfile() {
  const trimmedHandle = handleInput.value.trim();
  if (!trimmedHandle) {
    uni.showToast({ title: 'Please enter your handle', icon: 'none' });
    return;
  }

  isSubmitting.value = true;
  try {
    const result = await linkCompetitionProfile({
      platform: 'HACKERRANK',
      handle: trimmedHandle,
    });

    const existingIndex = competitionProfiles.value.findIndex(
      (p) => p.platform === result.platform,
    );
    if (existingIndex >= 0) {
      competitionProfiles.value[existingIndex] = result;
    } else {
      competitionProfiles.value.push(result);
    }

    showAddModal.value = false;
    uni.showToast({ title: 'Profile saved', icon: 'success' });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.statusCode === 409) {
        uni.showToast({ title: 'Handle already claimed', icon: 'error' });
      } else {
        uni.showToast({ title: error.message || 'Failed to save', icon: 'none' });
      }
    } else {
      uni.showToast({ title: 'Failed to save profile', icon: 'error' });
    }
  } finally {
    isSubmitting.value = false;
  }
}

function getPlatformLabel(_platform: string): string {
  return 'HackerRank';
}

function getPlatformIcon(_platform: string): string {
  return 'checkmark-circle';
}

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

onMounted(() => {
  loadCompetitionProfiles();
});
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

    <view class="competition-card">
      <view class="competition-header">
        <view class="competition-title-row">
          <text class="competition-title">Competition Profiles</text>
          <up-button
            type="primary"
            size="small"
            :plain="true"
            icon="plus"
            @click="openAddModal"
          >
            Add
          </up-button>
        </view>
        <text class="competition-subtitle">
          Link your handles for activity verification
        </text>
      </view>

      <view v-if="isLoadingProfiles" class="competition-loading">
        <up-loading-icon mode="circle" />
      </view>

      <view v-else-if="competitionProfiles.length === 0" class="competition-empty">
        <up-empty mode="list" text="No profiles linked yet" />
      </view>

      <view v-else class="competition-list">
        <view
          v-for="profile in competitionProfiles"
          :key="profile.platform"
          class="competition-item"
        >
          <view class="competition-item-left">
            <up-icon :name="getPlatformIcon(profile.platform)" size="20" color="#666666" />
            <view class="competition-item-info">
              <text class="competition-item-platform">
                {{ getPlatformLabel(profile.platform) }}
              </text>
              <text class="competition-item-handle">{{ profile.handle }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <up-popup
      v-model:show="showAddModal"
      mode="bottom"
      round="16"
      :closeable="true"
      :close-icon-pos="'top-right'"
    >
      <view class="add-modal">
        <text class="add-modal-title">HackerRank Handle</text>

        <view class="form-item">
          <text class="form-label">Handle</text>
          <up-input
            v-model="handleInput"
            placeholder="Enter your HackerRank handle"
            clearable
            border="surround"
          />
        </view>

        <up-button
          type="primary"
          :loading="isSubmitting"
          @click="submitCompetitionProfile"
        >
          Save
        </up-button>
      </view>
    </up-popup>

    <up-tabbar
      :value="2"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Activity" icon="list-dot" :name="0" />
      <up-tabbar-item text="Progress" icon="clock" :name="1" />
      <up-tabbar-item text="Profile" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.student-home {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 32rpx;
  background: $background;
  padding-bottom: 160rpx;
}

.profile-card {
  display: flex;
  flex-direction: column;
  gap: 28rpx;
  background: #ffffff;
  border-radius: $radius-xl;
  padding: 24rpx;
  box-shadow: $shadow-ambient;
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
  color: $text-primary;
}

.profile-subtitle {
  font-size: 24rpx;
  color: $text-secondary;
}

.competition-card {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  background: #ffffff;
  border-radius: $radius-xl;
  padding: 24rpx;
  box-shadow: $shadow-ambient;
}

.competition-header {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.competition-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.competition-title {
  font-size: 30rpx;
  font-weight: 700;
  color: $text-primary;
}

.competition-subtitle {
  font-size: 24rpx;
  color: $text-secondary;
}

.competition-loading {
  display: flex;
  justify-content: center;
  padding: 40rpx 0;
}

.competition-empty {
  padding: 20rpx 0;
}

.competition-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.competition-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx;
  background: $surface-container-low;
  border-radius: 12rpx;
}

.competition-item-left {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.competition-item-info {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.competition-item-platform {
  font-size: 26rpx;
  font-weight: 600;
  color: $text-primary;
}

.competition-item-handle {
  font-size: 24rpx;
  color: $text-secondary;
}

.add-modal {
  display: flex;
  flex-direction: column;
  gap: 32rpx;
  padding: 32rpx;
}

.add-modal-title {
  font-size: 34rpx;
  font-weight: 700;
  color: $text-primary;
  text-align: center;
}

.form-item {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.form-label {
  font-size: 26rpx;
  font-weight: 600;
  color: $text-primary;
}

</style>