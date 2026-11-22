<template>
  <view class="join-page">
    <up-loading-page v-if="status === 'joining'" :loading="true" loading-text="Joining discussion" />

    <view v-else class="join-card">
      <view class="join-icon"><up-icon name="chat" size="34" color="#ffffff" /></view>
      <text class="join-title">{{ title }}</text>
      <text v-if="detail" class="join-copy">{{ detail }}</text>
      <view v-if="canRetry" class="primary-btn" role="button" @click="join"><text>Try again</text></view>
      <view v-if="status === 'joined'" class="primary-btn" role="button" @click="openRoom"><text>Open discussion</text></view>
      <text class="join-foot">Joining a discussion never registers you for the activity.</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { joinDiscussion } from '@/app/data/api/discussion.api';
import { ApiError } from '@/app/data/api/http.client';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const status = ref<'idle' | 'joining' | 'joined' | 'error'>('idle');
const detail = ref('');
const token = ref('');
const manage = ref(false);
const joined = ref<{ activityId: number; roomId: string } | null>(null);

const title = computed(() => {
    if (status.value === 'joining') return 'Joining discussion';
    if (status.value === 'joined') return 'You are in';
    return 'Discussion unavailable';
});
const canRetry = computed(() => status.value === 'error' && Boolean(token.value));

function tokenFromHash(): string {
    if (typeof window === 'undefined') return '';
    const hash = window.location.hash;
    const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
    return new URLSearchParams(query).get('token') ?? '';
}

onLoad((options) => {
    token.value = String(options?.token ?? tokenFromHash() ?? '');
    manage.value = options?.manage === '1';
    if (token.value) void join();
    else {
        status.value = 'error';
        detail.value = 'This invitation link is incomplete. Ask the president for a fresh link.';
    }
});

async function join(): Promise<void> {
    if (!token.value || status.value === 'joining') return;
    status.value = 'joining';
    detail.value = '';
    try {
        joined.value = await joinDiscussion(token.value);
        token.value = '';
        status.value = 'joined';
        openRoom();
    } catch (failure) {
        status.value = 'error';
        if (failure instanceof ApiError && failure.statusCode === 404) {
            token.value = '';
            detail.value = 'This invitation is invalid or the discussion has been permanently deleted.';
        } else if (failure instanceof ApiError && failure.statusCode === 422) {
            token.value = '';
            detail.value = 'This invitation link is malformed. Ask the president for a fresh link.';
        } else {
            detail.value = failure instanceof Error ? failure.message : 'Could not join the discussion.';
        }
    }
}

function openRoom(): void {
    if (!joined.value) return;
    const query = `activityId=${joined.value.activityId}&roomId=${encodeURIComponent(joined.value.roomId)}`
        + (manage.value ? '&manage=1' : '');
    uni.redirectTo({ url: `${toPageUrl(APP_ROUTES.DISCUSSION_ROOM)}?${query}` });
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

.join-card {
  background: $surface;
  border-radius: 32rpx;
  padding: 56rpx 36rpx;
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

.join-title { font-size: 40rpx; font-weight: 800; color: $text-primary; }
.join-copy { font-size: 26rpx; color: $text-secondary; line-height: 1.6; margin: 24rpx 0 32rpx; }
.join-foot { font-size: 22rpx; color: $text-hint; margin-top: 24rpx; }

.primary-btn {
  width: 100%;
  border-radius: 999rpx;
  padding: 24rpx 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: $primary-gradient;
  text { color: #fff; font-size: 28rpx; font-weight: 700; }
}
</style>
