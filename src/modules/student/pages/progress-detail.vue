<script setup lang="ts">
import { ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivityAttendanceProgress } from '@/app/data/api/activities.api';
import type { AttendanceProgressResponse } from '@/app/data/models/activity.models';
import { APP_ROUTES } from '@/app/routes/app-routes';
import { formatDateTime, formatPercentage } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const progress = ref<AttendanceProgressResponse | null>(null);
const isLoading = ref(false);
const errorMessage = ref('');

async function loadProgress(stopRefresh = false) {
  if (!activityId.value || isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    progress.value = await getActivityAttendanceProgress(activityId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load progress detail.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

onLoad((query) => {
  const parsedId = Number(query?.activityId ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadProgress();
});

onPullDownRefresh(() => {
  void loadProgress(true);
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <app-topbar
        :title="progress?.activity_title || 'Progress detail'"
        roleLabel="Student"
        navRole="student"
        :backFallback="APP_ROUTES.STUDENT_PROGRESS_LIST"
      />

      <section-label pulse>Attendance</section-label>
      <text class="ds-title">{{ progress?.activity_title || 'Progress detail' }}</text>
      <text class="ds-subtitle">Review session completion, window scans, and stamp status.</text>

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Unable to load progress"
        :message="errorMessage"
      />

      <up-skeleton v-if="isLoading && !progress" rows="6" title :loading="true" />

      <template v-else-if="progress">
        <view class="ds-grid ds-grid--two">
          <stat-card label="Completed sessions" :value="`${progress.completed_sessions}/${progress.total_sessions}`" />
          <stat-card label="Windows attended" :value="`${progress.attended_windows}/${progress.total_windows}`" accent />
        </view>

        <state-banner
          v-if="progress.stamp_status"
          tone="info"
          title="Stamp status"
          :message="`Earned ${progress.stamp_status.total_stamps_earned} · Pending ${progress.stamp_status.total_stamps_pending}`"
        />

        <app-card variant="default" padding="md">
          <view class="ds-page-stack">
            <text class="ds-kv__value">Sessions</text>
            <view v-for="session in progress.sessions" :key="session.session_id" class="ds-page-stack">
              <text class="ds-kv__value">
                Session {{ session.session_number }} · {{ formatPercentage((session.attended_windows / Math.max(session.total_windows, 1)) * 100) }}
              </text>
              <text class="ds-subtitle">
                {{ formatDateTime(session.start_time) }} to {{ formatDateTime(session.end_time) }}
              </text>
              <view class="ds-chip-row">
                <text
                  v-for="window in session.windows"
                  :key="window.window_id"
                  class="ds-chip"
                  :style="window.attended ? 'background:rgba(34,197,94,0.12);border-color:rgba(34,197,94,0.24);color:#166534;' : 'background:rgba(220,38,38,0.06);border-color:rgba(220,38,38,0.12);color:#991B1B;'"
                >
                  <text>
                    Window {{ window.window_number }} ·
                    {{ window.attended ? formatDateTime(window.scanned_at) : 'Missed' }}
                  </text>
                </text>
              </view>
              <view class="ds-divider" />
            </view>
          </view>
        </app-card>
      </template>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>
