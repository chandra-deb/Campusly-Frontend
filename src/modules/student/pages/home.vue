<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { ApiError } from '@/app/data/api/http.client';
import type { CompetitionProfile } from '@/app/data/models/competition-profile.model';
import {
  fetchStudentCompetitionProfiles,
  linkCompetitionProfile,
} from '@/app/data/repositories/competition-profiles.repository';
import { getMyVolunteerWindow } from '@/app/data/api/volunteer.api';
import type { VolunteerHomeWindowResponse } from '@/app/data/models/volunteer.models';
import {
  hasActiveVolunteerWindow,
  isVolunteerWindowReady,
} from '@/app/data/models/volunteer.models';
import { meRequest } from '@/app/data/api/auth.api';
import { getActivePresidentRole, type OrgRoleSummary } from '@/app/data/models/president.models';
import { startPendingVerification } from '@/app/core/services/pending-verification.service';
import type { AuthMeResponse } from '@/app/data/models/auth.models';

const volunteerWindow = ref<VolunteerHomeWindowResponse | null>(null);
const presidentRole = ref<OrgRoleSummary | null>(null);
const account = ref<AuthMeResponse | null>(null);
const isSendingVerification = ref(false);
const showPresidentCard = computed(() => presidentRole.value !== null);

const needsEmailVerification = computed(() => account.value?.email_verified === false);

async function loadAccount() {
  try {
    const response = await meRequest();
    account.value = response;
    presidentRole.value = getActivePresidentRole(response.organization_roles);
  } catch {
    account.value = null;
    presidentRole.value = null;
  }
}

function openPresidentArea() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST) });
}

const showVolunteerCard = computed(() =>
  hasActiveVolunteerWindow(
    volunteerWindow.value ?? ({ status: 'none' } as VolunteerHomeWindowResponse),
  ),
);

const volunteerCardTitle = computed(() => {
  const window = volunteerWindow.value;
  const activity = window?.activityTitle ? `${window.activityTitle}` : '';
  const session = window?.sessionNumber ? `Session ${window.sessionNumber}` : '';
  const state = window && isVolunteerWindowReady(window) ? 'Active now' : volunteerCountdown.value;
  return [activity, session, state].filter(Boolean).join(' · ');
});

const volunteerCountdown = computed(() => {
  const startsAt = volunteerWindow.value?.window?.startsAt;
  if (!startsAt) {
    return 'Opens soon';
  }
  const mins = Math.max(0, Math.round((Date.parse(startsAt) - Date.now()) / 60000));
  if (mins < 1) {
    return 'Opens in under a minute';
  }
  return `Opens in ${mins}m`;
});

async function loadVolunteerWindow() {
  try {
    const response = await getMyVolunteerWindow();
    volunteerWindow.value = hasActiveVolunteerWindow(response) ? response : null;
  } catch {
    // Background entry check — any failure hides the card silently.
    volunteerWindow.value = null;
  }
}

function openVolunteerShift() {
  const sessionId = volunteerWindow.value?.sessionId;
  if (!sessionId) {
    return;
  }
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}`,
  });
}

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

async function startEmailVerification() {
  const email = account.value?.email?.trim();
  if (!email || isSendingVerification.value) {
    return;
  }

  isSendingVerification.value = true;

  try {
    const response = await authStore.resendVerification(email);
    startPendingVerification(email);
    uni.showToast({
      title: response.message || 'Verification code sent',
      icon: 'success',
    });
    setTimeout(() => {
      uni.navigateTo({
        url: toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL),
      });
    }, 400);
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Failed to send verification code',
      icon: 'none',
    });
  } finally {
    isSendingVerification.value = false;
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
  loadVolunteerWindow();
  loadAccount();
});

// navigateBack from the shift page does not remount — refresh on show so the
// card never goes stale (e.g. "Active now" after the shift ended).
onShow(() => {
  loadVolunteerWindow();
  loadAccount();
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
      <view v-if="needsEmailVerification" class="verification-banner">
        <view class="verification-copy">
          <text class="verification-title">Email not verified</text>
          <text class="verification-hint">Verify your student email to secure your account.</text>
        </view>
        <up-button
          type="warning"
          size="small"
          :loading="isSendingVerification"
          @click="startEmailVerification"
        >
          Verify email
        </up-button>
      </view>
      <up-button type="error" :plain="true" @click="logout">Logout</up-button>
    </view>

    <view v-if="showVolunteerCard" class="volunteer-card">
      <view class="volunteer-info">
        <text class="volunteer-kicker">Volunteer duty · Attendance checking</text>
        <text class="volunteer-title">{{ volunteerCardTitle }}</text>
        <text class="volunteer-hint">Show your QR — students scan it to check in.</text>
      </view>
      <button class="volunteer-open-btn" @click="openVolunteerShift">Show attendance QR</button>
    </view>

    <view v-if="showPresidentCard" class="volunteer-card president-card">
      <view class="volunteer-info">
        <text class="volunteer-kicker">Manage organization · President</text>
        <text class="volunteer-title">{{ presidentRole?.org_name }}</text>
        <text class="volunteer-hint">Manage activities, sessions, attendance, and registrations.</text>
      </view>
      <button class="volunteer-open-btn" @click="openPresidentArea">Manage</button>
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

.verification-banner {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 20rpx;
  background: #fff8e6;
  border: 1rpx solid #f7d98b;
  border-radius: $radius-md;
}

.verification-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.verification-title {
  font-size: 26rpx;
  font-weight: 700;
  color: $text-primary;
}

.verification-hint {
  font-size: 22rpx;
  line-height: 1.4;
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

.volunteer-card {
  display: flex;
  align-items: center;
  gap: 20rpx;
  background: $primary-gradient;
  border-radius: $radius-xl;
  padding: 24rpx;
  box-shadow: $shadow-ambient;
}

.volunteer-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.volunteer-kicker {
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.8);
}

.volunteer-title {
  font-size: 26rpx;
  font-weight: 600;
  color: #ffffff;
  line-height: 1.4;
}

.volunteer-hint {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.85);
  line-height: 1.4;
}

.volunteer-open-btn {
  flex-shrink: 0;
  background: #ffffff;
  color: $primary;
  border: none;
  border-radius: $radius-md;
  padding: 12rpx 28rpx;
  font-size: 26rpx;
  font-weight: 700;
  margin: 0;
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