<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  activateAttendanceWindow,
  createAttendanceWindow,
  deactivateAttendanceWindow,
  deleteAttendanceWindow,
  extendAttendanceWindow,
  getSessionWindows,
} from '@/app/data/api/activities.api';
import type { AttendanceMode, AttendanceWindowSummary } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDateTime } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const sessionId = ref<number | null>(null);
const windows = ref<AttendanceWindowSummary[]>([]);
const errorMessage = ref('');
const message = ref('');
const mode = ref<AttendanceMode>('STATIC_QR');
const liveDuration = ref('10');
const opensAt = ref('');
const closesAt = ref('');

async function loadWindows() {
  if (!sessionId.value) {
    return;
  }

  try {
    windows.value = await getSessionWindows(sessionId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load windows.';
  }
}

async function createWindow() {
  if (!sessionId.value) {
    return;
  }

  errorMessage.value = '';
  try {
    await createAttendanceWindow(sessionId.value, {
      attendance_mode: mode.value,
      is_live: !opensAt.value,
      duration_minutes: !opensAt.value ? Number(liveDuration.value || '10') : null,
      opens_at: opensAt.value || null,
      closes_at: closesAt.value || null,
    });
    message.value = 'Attendance window created.';
    await loadWindows();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to create the window.';
  }
}

async function updateWindowState(windowId: number, action: 'activate' | 'deactivate' | 'extend' | 'delete') {
  try {
    if (action === 'activate') {
      await activateAttendanceWindow(windowId);
    } else if (action === 'deactivate') {
      await deactivateAttendanceWindow(windowId);
    } else if (action === 'extend') {
      await extendAttendanceWindow(windowId, 10);
    } else {
      await deleteAttendanceWindow(windowId);
    }

    await loadWindows();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to update the window.';
  }
}

function openAnalytics() {
  if (!activityId.value || !sessionId.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_SESSION_ANALYTICS)}?activityId=${activityId.value}&sessionId=${sessionId.value}`,
  });
}

function openVolunteers() {
  if (!activityId.value || !sessionId.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_VOLUNTEERS)}?activityId=${activityId.value}&sessionId=${sessionId.value}`,
  });
}

onLoad((query) => {
  const parsedActivityId = Number(query?.activityId ?? '');
  const parsedSessionId = Number(query?.sessionId ?? '');
  activityId.value = Number.isFinite(parsedActivityId) && parsedActivityId > 0 ? parsedActivityId : null;
  sessionId.value = Number.isFinite(parsedSessionId) && parsedSessionId > 0 ? parsedSessionId : null;
  void loadWindows();
});
</script>

<template>
  <role-shell title="Attendance Windows" subtitle="Create live or scheduled windows, then monitor them from analytics." roleLabel="President">
    <template #actions>
      <app-button variant="secondary" size="sm" @click="openAnalytics">Analytics</app-button>
      <app-button variant="ghost" size="sm" @click="openVolunteers">Volunteers</app-button>
    </template>

    <state-banner v-if="message" tone="success" title="Window updated" :message="message" />
    <state-banner v-if="errorMessage" tone="danger" title="Window action failed" :message="errorMessage" />

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Create window</text>
        <scroll-view scroll-x>
          <view class="ds-chip-row">
            <view
              v-for="item in ['STATIC_QR', 'VOLUNTEER']"
              :key="item"
              class="ds-chip"
              :style="mode === item ? 'background:#0052FF;color:#fff;border-color:#0052FF;' : ''"
              @click="mode = item as AttendanceMode"
            >
              <text>{{ item }}</text>
            </view>
          </view>
        </scroll-view>
        <app-input :modelValue="liveDuration" @update:modelValue="liveDuration = $event" type="number" placeholder="Live duration in minutes (leave schedule fields empty for live)" />
        <app-input :modelValue="opensAt" @update:modelValue="opensAt = $event" placeholder="Scheduled opens_at (ISO string)" />
        <app-input :modelValue="closesAt" @update:modelValue="closesAt = $event" placeholder="Scheduled closes_at (ISO string)" />
        <app-button variant="primary" size="md" :block="true" @click="createWindow">Create window</app-button>
      </view>
    </app-card>

    <empty-state v-if="!windows.length" title="No windows yet" message="Create the first attendance window for this session." />

    <view v-else class="ds-card-list">
      <app-card v-for="window in windows" :key="window.id" variant="default" padding="md">
        <view class="ds-page-stack">
          <text class="ds-kv__value">Window {{ window.window_number }} · {{ window.attendance_mode }}</text>
          <text class="ds-subtitle">{{ formatDateTime(window.opens_at) }} to {{ formatDateTime(window.closes_at) }}</text>
          <text class="ds-subtitle">QR token: {{ window.qr_token }}</text>
          <app-button variant="secondary" size="sm" :block="true" @click="updateWindowState(window.id, window.is_active ? 'deactivate' : 'activate')">
            {{ window.is_active ? 'Deactivate' : 'Activate' }}
          </app-button>
          <app-button variant="ghost" size="sm" :block="true" @click="updateWindowState(window.id, 'extend')">Extend by 10 minutes</app-button>
          <app-button variant="ghost" size="sm" :block="true" @click="updateWindowState(window.id, 'delete')">Delete window</app-button>
        </view>
      </app-card>
    </view>
  </role-shell>
</template>
