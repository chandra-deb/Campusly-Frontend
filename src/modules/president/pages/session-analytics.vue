<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getSessionAttendanceStats } from '@/app/data/api/activities.api';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type { SessionAttendanceStatsResponse } from '@/app/data/models/activity.models';
import { formatDateTime, formatPercentage } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const sessionId = ref<number | null>(null);
const data = ref<SessionAttendanceStatsResponse | null>(null);
const errorMessage = ref('');

async function loadStats() {
  if (!activityId.value || !sessionId.value) {
    return;
  }

  try {
    data.value = await getSessionAttendanceStats(activityId.value, sessionId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load analytics.';
  }
}

function openWindow(windowId: number) {
  if (!activityId.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_WINDOW_DETAIL)}?activityId=${activityId.value}&windowId=${windowId}`,
  });
}

onLoad((query) => {
  const parsedActivityId = Number(query?.activityId ?? '');
  const parsedSessionId = Number(query?.sessionId ?? '');
  activityId.value = Number.isFinite(parsedActivityId) && parsedActivityId > 0 ? parsedActivityId : null;
  sessionId.value = Number.isFinite(parsedSessionId) && parsedSessionId > 0 ? parsedSessionId : null;
  void loadStats();
});
</script>

<template>
  <role-shell title="Session Analytics" subtitle="Aggregate attendance by window, then drill into the missing students." roleLabel="President">
    <state-banner v-if="errorMessage" tone="danger" title="Analytics unavailable" :message="errorMessage" />

    <template v-if="data">
      <app-card variant="featured" padding="md" class="president-hero">
        <view class="president-hero__content">
          <view class="president-hero__eyebrow">
            <view class="president-hero__eyebrow-dot" />
            <text>{{ data.activity_name }}</text>
          </view>
          <view class="ds-page-stack">
            <text class="president-hero__title">Session {{ data.session_number }} attendance performance.</text>
            <text class="president-hero__subtitle">{{ formatDateTime(data.start_time) }} to {{ formatDateTime(data.end_time) }}</text>
          </view>
          <view class="president-hero__stats">
            <view class="president-hero__stat">
              <text class="president-hero__stat-label">Complete</text>
              <text class="president-hero__stat-value">{{ data.completion_stats.completed_all_windows }}</text>
            </view>
            <view class="president-hero__stat">
              <text class="president-hero__stat-label">Partial</text>
              <text class="president-hero__stat-value">{{ data.completion_stats.completed_some_windows }}</text>
            </view>
          </view>
        </view>
      </app-card>

      <view class="ds-grid ds-grid--two">
        <stat-card label="Registered" :value="data.total_registered" />
        <stat-card label="Windows" :value="data.total_windows" accent />
      </view>

      <app-card variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__title-wrap">
            <view class="president-panel__icon">
              <up-icon name="grid" size="22" color="currentColor" />
            </view>
            <view>
              <text class="president-panel__title">Completion breakdown</text>
              <text class="president-panel__text">
            Completed all windows: {{ data.completion_stats.completed_all_windows }} · Partial: {{ data.completion_stats.completed_some_windows }}
              </text>
            </view>
          </view>
        </view>
      </app-card>

      <view class="president-list">
        <app-card v-for="window in data.windows" :key="window.window_id" variant="default" padding="md">
          <view class="president-list-card">
            <view class="president-list-card__title-row">
              <text class="president-list-card__title">Window {{ window.window_number }}</text>
              <text :class="['president-badge', window.is_active ? 'president-badge--success' : 'president-badge--muted']">
                {{ window.is_active ? 'Active' : 'Closed' }}
              </text>
            </view>
            <text class="president-list-card__caption">{{ formatPercentage(window.scan_percentage) }} scanned · {{ window.total_scanned }} total</text>
            <text class="president-list-card__caption">{{ formatDateTime(window.opens_at) }} to {{ formatDateTime(window.closes_at) }}</text>
            <app-button variant="secondary" size="md" :block="true" @click="openWindow(window.window_id)">Open window detail</app-button>
          </view>
        </app-card>
      </view>
    </template>
  </role-shell>
</template>
