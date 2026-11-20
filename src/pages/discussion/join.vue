<template>
  <view class="join-page">
    <!-- Mock-only scenario switcher: lets reviewers see every state without a backend. -->
    <view class="demo-bar">
      <text class="demo-title">MOCK · Join link state</text>
      <view class="demo-options">
        <view
          v-for="option in scenarios"
          :key="option.value"
          class="demo-chip"
          :class="{ 'demo-chip--active': scenario === option.value }"
          @click="scenario = option.value"
        >{{ option.label }}</view>
      </view>
    </view>

    <view class="join-card">
      <view class="join-icon"><up-icon name="chat" size="34" color="#ffffff" /></view>

      <template v-if="scenario === 'valid'">
        <text class="join-title">Activity discussion</text>
        <text class="join-activity">{{ activity.title }}</text>
        <view class="token-row">
          <text class="token-label">Invitation</text>
          <text class="token-value">{{ maskedToken }}</text>
        </view>
        <text class="join-copy">
          Joining is open to any signed-in student with this link. It does not register you for the activity.
        </text>
        <view class="primary-btn" role="button" @click="join">
          <text>Join the discussion</text>
        </view>
        <text class="join-foot">You will be able to read and send messages right away.</text>
      </template>

      <template v-else-if="scenario === 'invalid'">
        <text class="join-title">This link is invalid</text>
        <text class="join-copy">The invitation could not be recognised. Ask the president for a fresh link from the activity announcement.</text>
      </template>

      <template v-else-if="scenario === 'deleted'">
        <text class="join-title">Discussion unavailable</text>
        <text class="join-copy">This group has been permanently removed by the president. The activity and its records are unchanged.</text>
      </template>

      <template v-else-if="scenario === 'unavailable'">
        <text class="join-title">Discussion temporarily unavailable</text>
        <text class="join-copy">The discussion is being prepared. The activity is fine — try again in a moment.</text>
        <view class="secondary-btn" role="button" @click="scenario = 'valid'"><text>Retry</text></view>
      </template>

      <template v-else>
        <text class="join-title">Sign in to join</text>
        <text class="join-copy">You need to be signed in with your student account before following this link. In the real app the auth guard sends you to login and brings you back here.</text>
        <view class="secondary-btn" role="button" @click="showLoginHint"><text>Continue to login</text></view>
      </template>
    </view>

    <view class="mock-note">
      <text>Mock prototype · no API calls · data lives only on this screen</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type { MockRole } from '@/modules/discussion/mocks/mock-discussion';
import { MOCK_ACTIVITY } from '@/modules/discussion/mocks/mock-discussion';

const scenarios = [
    { value: 'valid', label: 'Valid link' },
    { value: 'invalid', label: 'Invalid' },
    { value: 'deleted', label: 'Deleted' },
    { value: 'unavailable', label: 'Not ready' },
    { value: 'signed-out', label: 'Signed out' },
] as const;

type Scenario = typeof scenarios[number]['value'];

const scenario = ref<Scenario>('valid');
const token = ref('');
const role = ref<MockRole>('student');
const activity = MOCK_ACTIVITY;

const maskedToken = computed(() => {
    const value = token.value || 'd4a9…c72f';
    return value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
});

onLoad((options) => {
    token.value = String(options?.token ?? '');
    role.value = options?.role === 'president' ? 'president' : 'student';
    if (options?.state === 'invalid') scenario.value = 'invalid';
    if (options?.state === 'deleted') scenario.value = 'deleted';
    if (options?.state === 'unavailable') scenario.value = 'unavailable';
    if (options?.state === 'signed-out') scenario.value = 'signed-out';
});

function join() {
    uni.navigateTo({
        url: `${toPageUrl(APP_ROUTES.DISCUSSION_ROOM)}?activityId=${activity.id}&role=${role.value}`,
    });
}

function showLoginHint() {
    uni.showToast({ title: 'Mock: login redirect would happen here', icon: 'none' });
}
</script>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.join-page {
  min-height: 100vh;
  background: $background;
  padding: 32rpx;
  box-sizing: border-box;
}

.demo-bar {
  background: rgba(24, 24, 24, 0.86);
  border-radius: 20rpx;
  padding: 20rpx;
  margin-bottom: 32rpx;
}

.demo-title {
  color: #ffd700;
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 1rpx;
}

.demo-options {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 14rpx;
}

.demo-chip {
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 22rpx;

  &--active { background: $primary; }
}

.join-card {
  background: $surface;
  border-radius: 32rpx;
  padding: 48rpx 36rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  box-shadow: 0 12rpx 40rpx rgba(0, 0, 0, 0.06);
}

.join-icon {
  width: 112rpx;
  height: 112rpx;
  border-radius: 32rpx;
  background: $primary-gradient;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 28rpx;
}

.join-title {
  font-size: 40rpx;
  font-weight: 800;
  color: $text-primary;
}

.join-activity {
  font-size: 26rpx;
  color: $primary-dark;
  margin-top: 8rpx;
  font-weight: 600;
}

.token-row {
  margin-top: 32rpx;
  width: 100%;
  background: $background;
  border-radius: 16rpx;
  padding: 20rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.token-label { font-size: 24rpx; color: $text-hint; }
.token-value { font-size: 24rpx; color: $text-secondary; font-family: monospace; }

.join-copy {
  font-size: 26rpx;
  color: $text-secondary;
  line-height: 1.6;
  margin: 28rpx 0 36rpx;
}

.join-foot {
  font-size: 22rpx;
  color: $text-hint;
  margin-top: 20rpx;
}

.primary-btn, .secondary-btn {
  width: 100%;
  border-radius: 999rpx;
  padding: 24rpx 0;
  display: flex;
  align-items: center;
  justify-content: center;

  text { font-size: 28rpx; font-weight: 700; }
}

.primary-btn {
  background: $primary-gradient;
  color: #fff;
  box-shadow: 0 10rpx 24rpx rgba(230, 57, 70, 0.25);
}

.secondary-btn {
  background: #fff;
  color: $primary;
  border: 2rpx solid $primary;
}

.mock-note {
  margin-top: 32rpx;
  text-align: center;
  font-size: 20rpx;
  color: $text-hint;
}
</style>
