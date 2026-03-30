<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getWindowAttendanceStats } from '@/app/data/api/activities.api';
import type { WindowAttendanceStatsResponse } from '@/app/data/models/activity.models';
import { formatDateTime } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const windowId = ref<number | null>(null);
const data = ref<WindowAttendanceStatsResponse | null>(null);
const errorMessage = ref('');

async function loadWindow() {
  if (!activityId.value || !windowId.value) {
    return;
  }

  try {
    data.value = await getWindowAttendanceStats(activityId.value, windowId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load window detail.';
  }
}

onLoad((query) => {
  const parsedActivityId = Number(query?.activityId ?? '');
  const parsedWindowId = Number(query?.windowId ?? '');
  activityId.value = Number.isFinite(parsedActivityId) && parsedActivityId > 0 ? parsedActivityId : null;
  windowId.value = Number.isFinite(parsedWindowId) && parsedWindowId > 0 ? parsedWindowId : null;
  void loadWindow();
});
</script>

<template>
  <role-shell title="Window Detail" subtitle="Review who scanned and who is still missing from this attendance window." roleLabel="President">
    <state-banner v-if="errorMessage" tone="danger" title="Window detail unavailable" :message="errorMessage" />

    <template v-if="data">
      <app-card variant="elevated" padding="md">
        <view class="ds-page-stack">
          <text class="ds-kv__value">Window {{ data.window_number }}</text>
          <text class="ds-subtitle">{{ formatDateTime(data.opens_at) }} to {{ formatDateTime(data.closes_at) }}</text>
          <text class="ds-subtitle">{{ data.total_scanned }}/{{ data.total_registered }} scanned</text>
        </view>
      </app-card>

      <view class="ds-card-list">
        <app-card v-for="student in data.students" :key="student.student_id" variant="default" padding="md">
          <view class="ds-page-stack">
            <text class="ds-kv__value">{{ student.name }}</text>
            <text class="ds-subtitle">{{ student.student_number }}</text>
            <state-banner
              :tone="student.scanned ? 'success' : 'warning'"
              :title="student.scanned ? 'Scanned' : 'Missing'"
              :message="student.scanned ? formatDateTime(student.scanned_at) : 'No scan recorded for this window.'"
            />
          </view>
        </app-card>
      </view>
    </template>
  </role-shell>
</template>
