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
      <view class="ds-grid ds-grid--two">
        <stat-card label="Registered" :value="data.total_registered" />
        <stat-card label="Windows" :value="data.total_windows" accent />
      </view>

      <app-card variant="default" padding="md">
        <view class="ds-page-stack">
          <text class="ds-kv__value">Session {{ data.session_number }}</text>
          <text class="ds-subtitle">{{ formatDateTime(data.start_time) }} to {{ formatDateTime(data.end_time) }}</text>
          <text class="ds-subtitle">
            Completed all windows: {{ data.completion_stats.completed_all_windows }} · Partial: {{ data.completion_stats.completed_some_windows }}
          </text>
        </view>
      </app-card>

      <view class="ds-card-list">
        <app-card v-for="window in data.windows" :key="window.window_id" variant="default" padding="md">
          <view class="ds-page-stack">
            <text class="ds-kv__value">Window {{ window.window_number }}</text>
            <text class="ds-subtitle">{{ formatPercentage(window.scan_percentage) }} scanned · {{ window.total_scanned }} total</text>
            <app-button variant="secondary" size="md" :block="true" @click="openWindow(window.window_id)">Open window detail</app-button>
          </view>
        </app-card>
      </view>
    </template>
  </role-shell>
</template>
