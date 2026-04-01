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

    <app-card variant="featured" padding="md" class="president-hero">
      <view class="president-hero__content">
        <view class="president-hero__eyebrow">
          <view class="president-hero__eyebrow-dot" />
          <text>Window control</text>
        </view>
        <view class="ds-page-stack">
          <text class="president-hero__title">Open the right attendance lane for this session.</text>
          <text class="president-hero__subtitle">Choose live or scheduled timing first, then keep the current windows under tight control.</text>
        </view>
        <view class="president-hero__stats">
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Windows</text>
            <text class="president-hero__stat-value">{{ windows.length }}</text>
          </view>
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Active</text>
            <text class="president-hero__stat-value">{{ windows.filter((item) => item.is_active).length }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <app-card variant="featured" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="calendar" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Create window</text>
            <text class="president-panel__text">Leave the schedule fields empty to create a live window from the duration input.</text>
          </view>
        </view>
        <scroll-view scroll-x class="president-scroll-row">
          <view class="president-scroll-row__content">
            <view
              v-for="item in ['STATIC_QR', 'VOLUNTEER']"
              :key="item"
              :class="['president-select-chip', mode === item && 'president-select-chip--active']"
              @click="mode = item as AttendanceMode"
            >
              <text>{{ item }}</text>
            </view>
          </view>
        </scroll-view>
        <view class="president-form-section">
          <text class="president-form-section__label">Live duration</text>
          <app-input :modelValue="liveDuration" @update:modelValue="liveDuration = $event" type="number" placeholder="Live duration in minutes" />
        </view>
        <view class="president-form-section">
          <text class="president-form-section__label">Opens at</text>
          <app-input :modelValue="opensAt" @update:modelValue="opensAt = $event" placeholder="Scheduled opens_at (ISO string)" />
        </view>
        <view class="president-form-section">
          <text class="president-form-section__label">Closes at</text>
          <app-input :modelValue="closesAt" @update:modelValue="closesAt = $event" placeholder="Scheduled closes_at (ISO string)" />
        </view>
        <app-button variant="primary" size="md" :block="true" @click="createWindow">Create window</app-button>
      </view>
    </app-card>

    <empty-state v-if="!windows.length" title="No windows yet" message="Create the first attendance window for this session." />

    <view v-else class="president-list">
      <app-card v-for="window in windows" :key="window.id" variant="default" padding="md">
        <view class="president-list-card">
          <view class="president-list-card__title-row">
            <text class="president-list-card__title">Window {{ window.window_number }}</text>
            <text :class="['president-badge', window.is_active ? 'president-badge--success' : 'president-badge--muted']">
              {{ window.is_active ? 'Active' : 'Closed' }}
            </text>
          </view>
          <view class="president-list-card__meta">
            <text class="president-badge president-badge--muted">{{ window.attendance_mode }}</text>
            <text class="president-badge president-badge--muted">{{ formatDateTime(window.opens_at) }}</text>
          </view>
          <text class="president-list-card__caption">{{ formatDateTime(window.opens_at) }} to {{ formatDateTime(window.closes_at) }}</text>
          <text class="president-list-card__caption">QR token: {{ window.qr_token }}</text>
          <view class="president-list-card__actions">
            <app-button variant="secondary" size="sm" :block="true" @click="updateWindowState(window.id, window.is_active ? 'deactivate' : 'activate')">
            {{ window.is_active ? 'Deactivate' : 'Activate' }}
            </app-button>
            <app-button variant="ghost" size="sm" :block="true" @click="updateWindowState(window.id, 'extend')">Extend by 10 minutes</app-button>
            <app-button variant="ghost" size="sm" :block="true" @click="updateWindowState(window.id, 'delete')">Delete window</app-button>
          </view>
        </view>
      </app-card>
    </view>
  </role-shell>
</template>
