<script setup lang="ts">
import { ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { getVolunteerHomeWindow } from '@/app/data/api/activities.api';
import type { VolunteerHomeWindowResponse } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDateTime } from '@/app/core/utils/formatters';

const data = ref<VolunteerHomeWindowResponse | null>(null);
const errorMessage = ref('');

async function loadVolunteerWindow() {
  try {
    data.value = await getVolunteerHomeWindow();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load volunteer assignment.';
  }
}

function openShift() {
  if (!data.value?.session_id) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${data.value.session_id}`,
  });
}

onShow(() => {
  void loadVolunteerWindow();
});
</script>

<template>
  <role-shell title="Volunteer Quick Access" subtitle="Jump into your active or upcoming volunteer assignment." roleLabel="Volunteer" :showBack="false">
    <state-banner v-if="errorMessage" tone="danger" title="Volunteer access unavailable" :message="errorMessage" />

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">{{ data?.activity_title || 'No assignment' }}</text>
        <text class="ds-subtitle">{{ data?.message || 'Volunteer assignments will appear here when a president has scheduled you.' }}</text>
        <text v-if="data?.window" class="ds-subtitle">
          Window {{ data.window.id }} · {{ formatDateTime(data.window.starts_at) }} to {{ formatDateTime(data.window.ends_at) }}
        </text>
        <app-button v-if="data?.session_id" variant="primary" size="lg" :block="true" @click="openShift">Open live shift</app-button>
      </view>
    </app-card>
  </role-shell>
</template>
