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
      <app-card variant="featured" padding="md" class="president-hero">
        <view class="president-hero__content">
          <view class="president-hero__eyebrow">
            <view class="president-hero__eyebrow-dot" />
            <text>{{ data.activity_name }}</text>
          </view>
          <view class="ds-page-stack">
            <text class="president-hero__title">Window {{ data.window_number }} scan coverage.</text>
            <text class="president-hero__subtitle">{{ formatDateTime(data.opens_at) }} to {{ formatDateTime(data.closes_at) }}</text>
          </view>
          <view class="president-hero__stats">
            <view class="president-hero__stat">
              <text class="president-hero__stat-label">Scanned</text>
              <text class="president-hero__stat-value">{{ data.total_scanned }}</text>
            </view>
            <view class="president-hero__stat">
              <text class="president-hero__stat-label">Missing</text>
              <text class="president-hero__stat-value">{{ data.total_registered - data.total_scanned }}</text>
            </view>
          </view>
        </view>
      </app-card>

      <view class="president-list">
        <app-card v-for="student in data.students" :key="student.student_id" variant="default" padding="md">
          <view class="president-list-card">
            <view class="president-list-card__title-row">
              <text class="president-list-card__title">{{ student.name }}</text>
              <text :class="['president-badge', student.scanned ? 'president-badge--success' : 'president-badge--warning']">
                {{ student.scanned ? 'Scanned' : 'Missing' }}
              </text>
            </view>
            <text class="president-list-card__caption">{{ student.student_number }}</text>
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
