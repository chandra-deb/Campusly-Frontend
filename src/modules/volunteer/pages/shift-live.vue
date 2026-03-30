<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onUnload } from '@dcloudio/uni-app';
import {
  checkVolunteerTimeSync,
  endVolunteerShift,
  getVolunteerScans,
  getVolunteerShiftStatus,
  startVolunteerShift,
} from '@/app/data/api/activities.api';
import type { StartShiftResponse, VolunteerScansListResponse, VolunteerShiftStatusResponse } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDateTime, formatDurationMinutes } from '@/app/core/utils/formatters';

const sessionId = ref<number | null>(null);
const shift = ref<StartShiftResponse | null>(null);
const status = ref<VolunteerShiftStatusResponse | null>(null);
const scans = ref<VolunteerScansListResponse | null>(null);
const errorMessage = ref('');
const syncWarning = ref('');
const selectedWindowId = ref<number | null>(null);
let statusTimer: ReturnType<typeof setInterval> | null = null;
let scanTimer: ReturnType<typeof setInterval> | null = null;

async function loadShift() {
  if (!sessionId.value) {
    return;
  }

  try {
    const sync = await checkVolunteerTimeSync(sessionId.value, {
      client_timestamp: Math.floor(Date.now() / 1000),
    });
    syncWarning.value = sync.warning || sync.hint || '';

    shift.value = await startVolunteerShift(sessionId.value);
    selectedWindowId.value = shift.value.active_windows[0]?.id ?? null;
    await refreshStatus();
    await refreshScans();
    statusTimer = setInterval(() => {
      void refreshStatus();
    }, 10000);
    scanTimer = setInterval(() => {
      void refreshScans();
    }, 3000);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to start volunteer shift.';
  }
}

async function refreshStatus() {
  if (!sessionId.value) {
    return;
  }

  status.value = await getVolunteerShiftStatus(sessionId.value);
}

async function refreshScans() {
  if (!sessionId.value || !selectedWindowId.value) {
    return;
  }

  scans.value = await getVolunteerScans(sessionId.value, selectedWindowId.value, scans.value?.server_time);
}

async function stopShift() {
  if (!sessionId.value) {
    return;
  }

  try {
    const response = await endVolunteerShift(sessionId.value);
    uni.redirectTo({
      url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SUMMARY)}?message=${encodeURIComponent(response.message)}&duration=${response.stats.duration_minutes ?? ''}&scans=${response.stats.total_scans}`,
    });
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to end shift.';
  }
}

onLoad((query) => {
  const parsedId = Number(query?.sessionId ?? '');
  sessionId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadShift();
});

onUnload(() => {
  if (statusTimer) {
    clearInterval(statusTimer);
  }

  if (scanTimer) {
    clearInterval(scanTimer);
  }
});

const secretPreview = computed(() => (shift.value?.secret_key ? `${shift.value.secret_key.slice(0, 8)}…` : 'Unavailable'));
</script>

<template>
  <role-shell title="Volunteer Shift" subtitle="Monitor your active verification assignment, clock sync, and recent scans." roleLabel="Volunteer">
    <state-banner v-if="syncWarning" tone="warning" title="Clock drift warning" :message="syncWarning" />
    <state-banner v-if="errorMessage" tone="danger" title="Shift unavailable" :message="errorMessage" />

    <app-card v-if="shift" variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">{{ shift.activity_title }}</text>
        <text class="ds-subtitle">Session {{ shift.session_number }} · Secret {{ secretPreview }}</text>
        <text class="ds-subtitle">This build starts and monitors the shift. Rotating QR rendering still requires crypto-specific follow-up.</text>
        <scroll-view scroll-x>
          <view class="ds-chip-row">
            <view
              v-for="window in shift.active_windows"
              :key="window.id"
              class="ds-chip"
              :style="selectedWindowId === window.id ? 'background:#0052FF;color:#fff;border-color:#0052FF;' : ''"
              @click="selectedWindowId = window.id"
            >
              <text>Window {{ window.window_number }}</text>
            </view>
          </view>
        </scroll-view>
      </view>
    </app-card>

    <app-card v-if="status" variant="default" padding="md">
      <view class="ds-grid ds-grid--two">
        <stat-card label="On shift" :value="status.is_on_shift ? 'Yes' : 'No'" />
        <stat-card label="Duration" :value="formatDurationMinutes(status.shift_duration_minutes)" />
        <stat-card label="Total scans" :value="status.total_scans" accent />
        <stat-card label="Last minute" :value="status.scans_last_minute" />
      </view>
    </app-card>

    <app-card v-if="scans" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Recent scans</text>
        <empty-state v-if="!scans.scans.length" title="No scans yet" message="Keep the shift open while students verify attendance." />
        <view v-else class="ds-card-list">
          <view v-for="scan in scans.scans" :key="`${scan.university_student_id}-${scan.scanned_at}`" class="ds-page-stack">
            <text class="ds-kv__value">{{ scan.student_name }}</text>
            <text class="ds-subtitle">{{ scan.university_student_id }} · {{ formatDateTime(scan.scanned_at) }}</text>
            <view class="ds-divider" />
          </view>
        </view>
      </view>
    </app-card>

    <app-button v-if="shift" variant="primary" size="lg" :block="true" @click="stopShift">End shift</app-button>
  </role-shell>
</template>
