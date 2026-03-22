<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { ApiError } from '@/app/data/api/http.client';
import type {
  AttendanceCheckResponse,
  AttendanceEligibilityStatus,
  VolunteerAttendanceMarkRequest,
} from '@/app/data/models/activity.models';
import {
  checkStudentAttendanceEligibility,
  confirmStudentAttendanceByToken,
  confirmStudentAttendanceByVolunteer,
} from '@/app/data/repositories/student-activities.repository';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

type AttendanceFlowMode = 'standard' | 'volunteer';
type AttendancePageState = 'loading' | 'ready' | 'submitting' | 'completed' | 'error';

const pageState = ref<AttendancePageState>('loading');
const flowMode = ref<AttendanceFlowMode>('standard');
const activityId = ref<number | null>(null);
const source = ref('wechat-qr');
const token = ref('');
const volunteerPayload = ref<VolunteerAttendanceMarkRequest | null>(null);
const markedAt = ref<string | null>(null);
const verifiedBy = ref<string | null>(null);
const sessionNumber = ref<number | null>(null);
const windowNumber = ref<number | null>(null);
const successMessage = ref('Attendance recorded successfully.');
const infoMessage = ref('Confirm to record your attendance.');
const errorMessage = ref('');
const alreadyMarkedNotice = ref(false);

function getStringParam(query: Record<string, unknown>, key: string): string {
  const value = query[key];

  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    const first = value[0];
    return typeof first === 'string' ? first : '';
  }

  return '';
}

function parseNumberParam(query: Record<string, unknown>, key: string): number | null {
  const parsed = Number.parseInt(getStringParam(query, key), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDisplayDate(value: string | null): string {
  if (!value) {
    return new Date().toLocaleString();
  }

  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    return value;
  }

  return new Date(parsed).toLocaleString();
}

function mapStatusToMessage(status: AttendanceEligibilityStatus, fallback?: string | null): string {
  if (fallback) {
    return fallback;
  }

  if (status === 'window_closed') {
    return 'The attendance window has closed.';
  }

  if (status === 'window_not_open') {
    return 'Attendance is not open yet.';
  }

  if (status === 'not_enrolled') {
    return 'You are not registered for this activity.';
  }

  if (status === 'invalid_token') {
    return 'Invalid or expired QR code.';
  }

  return 'Unable to process this attendance request.';
}

function setError(message: string) {
  pageState.value = 'error';
  alreadyMarkedNotice.value = false;
  errorMessage.value = message;
}

function readApiPayloadText(error: ApiError): string {
  if (typeof error.data === 'object' && error.data !== null) {
    const maybeMessage = (error.data as { message?: unknown }).message;
    const maybeDetail = (error.data as { detail?: unknown }).detail;

    if (typeof maybeMessage === 'string' && maybeMessage.trim()) {
      return maybeMessage;
    }

    if (typeof maybeDetail === 'string' && maybeDetail.trim()) {
      return maybeDetail;
    }
  }

  return '';
}

function isAlreadyMarkedAttendanceError(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }

  if (![400, 409, 422].includes(error.statusCode)) {
    return false;
  }

  const payloadText = readApiPayloadText(error);
  const fullText = `${error.message} ${payloadText}`.toLowerCase();
  return /already\s+(marked|recorded)|attendance\s+for\s+this\s+window/.test(fullText);
}

function readApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (typeof error.data === 'object' && error.data !== null) {
      const maybeMessage = (error.data as { detail?: unknown; message?: unknown }).message;
      const maybeDetail = (error.data as { detail?: unknown; message?: unknown }).detail;

      if (typeof maybeMessage === 'string' && maybeMessage.trim()) {
        return maybeMessage;
      }

      if (typeof maybeDetail === 'string' && maybeDetail.trim()) {
        return maybeDetail;
      }
    }

    if (error.message) {
      return error.message;
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Something went wrong. Please try again.';
}

async function resolveStandardEligibility() {
  if (!token.value) {
    setError('Invalid QR code. No token found.');
    return;
  }

  pageState.value = 'loading';

  try {
    const response: AttendanceCheckResponse = await checkStudentAttendanceEligibility(token.value);

    if (response.status === 'ready') {
      infoMessage.value = 'Confirm to mark your attendance.';
      pageState.value = 'ready';
      return;
    }

    if (response.status === 'completed') {
      successMessage.value = response.message ?? 'Attendance has already been marked.';
      markedAt.value = response.marked_at ?? new Date().toISOString();
      pageState.value = 'completed';
      return;
    }

    setError(mapStatusToMessage(response.status, response.message));
  } catch (error) {
    setError(readApiError(error));
  }
}

function resolveVolunteerReadiness() {
  if (!volunteerPayload.value) {
    setError('Invalid volunteer QR code parameters.');
    return;
  }

  infoMessage.value = 'Confirm to mark attendance verified by volunteer QR.';
  pageState.value = 'ready';
}

function parseMode(query: Record<string, unknown>) {
  const type = getStringParam(query, 't');
  const directToken = getStringParam(query, 'token');

  if (type === 'v') {
    const windowId = parseNumberParam(query, 'w');
    const volunteerId = parseNumberParam(query, 'v');
    const volunteerToken = getStringParam(query, 'k');

    if (!windowId || !volunteerId || !volunteerToken) {
      setError('Invalid volunteer QR code. Missing required values.');
      return;
    }

    flowMode.value = 'volunteer';
    volunteerPayload.value = {
      type: 'volunteer',
      window_id: windowId,
      volunteer_id: volunteerId,
      token: volunteerToken,
    };
    token.value = volunteerToken;
    resolveVolunteerReadiness();
    return;
  }

  const shortType = getStringParam(query, 't');
  const shortToken = getStringParam(query, 'k');

  if (directToken) {
    token.value = directToken;
  } else if ((shortType === 's' || shortType === 'r') && shortToken) {
    token.value = shortToken;
  }

  flowMode.value = 'standard';
  resolveStandardEligibility();
}

async function onConfirmAttendance() {
  if (pageState.value !== 'ready') {
    return;
  }

  pageState.value = 'submitting';
  errorMessage.value = '';

  try {
    if (flowMode.value === 'volunteer') {
      if (!volunteerPayload.value) {
        throw new Error('Missing volunteer payload.');
      }

      const result = await confirmStudentAttendanceByVolunteer(volunteerPayload.value);
      alreadyMarkedNotice.value = false;
      successMessage.value = result.message;
      verifiedBy.value = result.verified_by ?? null;
      sessionNumber.value = result.session_number ?? null;
      windowNumber.value = result.window_number ?? null;
      markedAt.value = result.marked_at ?? new Date().toISOString();
      pageState.value = 'completed';
      return;
    }

    const result = await confirmStudentAttendanceByToken(token.value);
    alreadyMarkedNotice.value = false;
    successMessage.value = result.message;
    verifiedBy.value = result.verified_by ?? null;
    sessionNumber.value = result.session_number ?? null;
    windowNumber.value = result.window_number ?? null;
    markedAt.value = result.marked_at ?? new Date().toISOString();
    pageState.value = 'completed';
  } catch (error) {
    if (isAlreadyMarkedAttendanceError(error)) {
      alreadyMarkedNotice.value = true;
      successMessage.value = 'Attendance was already marked for this window.';
      markedAt.value = markedAt.value ?? new Date().toISOString();
      pageState.value = 'completed';
      return;
    }

    setError(readApiError(error));
  }
}

async function retryFlow() {
  errorMessage.value = '';

  if (flowMode.value === 'standard') {
    await resolveStandardEligibility();
    return;
  }

  resolveVolunteerReadiness();
}

function goToProgressList() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
  });
}

function goToActivities() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
  });
}

onLoad((query = {}) => {
  const safeQuery = query as Record<string, unknown>;
  activityId.value = parseNumberParam(safeQuery, 'activityId');

  const parsedSource = getStringParam(safeQuery, 'source');
  source.value = parsedSource || 'wechat-qr';

  parseMode(safeQuery);
});

const isLoading = computed(() => pageState.value === 'loading');
const isReady = computed(() => pageState.value === 'ready');
const isSubmitting = computed(() => pageState.value === 'submitting');
const isCompleted = computed(() => pageState.value === 'completed');
const isError = computed(() => pageState.value === 'error');
const pageTitle = computed(() => {
  if (isCompleted.value) {
    if (alreadyMarkedNotice.value) {
      return 'Attendance Already Marked';
    }

    return 'Attendance Confirmed';
  }

  if (isError.value) {
    return 'Unable to Mark Attendance';
  }

  if (flowMode.value === 'volunteer') {
    return 'Volunteer Attendance Check';
  }

  return 'Attendance Check';
});
const badgeText = computed(() => (flowMode.value === 'volunteer' ? 'Volunteer QR' : 'Standard QR'));
const displayMarkedAt = computed(() => toDisplayDate(markedAt.value));
</script>

<template>
  <view class="attendance-confirmation-page">
    <up-loading-page :loading="isLoading || isSubmitting" :loading-text="isSubmitting ? 'Marking attendance' : 'Checking attendance'" />

    <view v-if="!isLoading && !isSubmitting" class="confirm-card">
      <view class="heading-row">
        <up-tag :text="badgeText" type="primary" size="mini" plain />
        <text class="source-chip">{{ source }}</text>
      </view>

      <up-icon
        v-if="isCompleted"
        name="checkmark-circle-fill"
        color="#16a34a"
        size="56"
      />
      <up-icon
        v-else-if="isError"
        name="close-circle-fill"
        color="#ef4444"
        size="56"
      />
      <up-icon
        v-else
        name="clock-fill"
        color="#0284c7"
        size="56"
      />

      <text class="confirm-title">{{ pageTitle }}</text>

      <text v-if="isReady" class="confirm-message">{{ infoMessage }}</text>
      <text v-if="isCompleted" class="confirm-message">{{ successMessage }}</text>
      <text v-if="isError" class="confirm-message error">{{ errorMessage }}</text>

      <view class="meta-list">
        <text v-if="activityId" class="meta-item">Activity ID: {{ activityId }}</text>
        <text class="meta-item">Flow: {{ flowMode }}</text>
        <text v-if="isCompleted" class="meta-item">Confirmed At: {{ displayMarkedAt }}</text>
        <text v-if="isCompleted && verifiedBy" class="meta-item">Verified By: {{ verifiedBy }}</text>
        <text
          v-if="isCompleted && sessionNumber && windowNumber"
          class="meta-item"
        >
          Session {{ sessionNumber }} • Window {{ windowNumber }}
        </text>
      </view>

      <up-button v-if="isReady" type="primary" @click="onConfirmAttendance">Confirm Attendance</up-button>
      <up-button v-if="isError" type="primary" @click="retryFlow">Retry</up-button>
      <up-button v-if="isCompleted" type="primary" @click="goToProgressList">Open My Progress</up-button>

      <up-button plain @click="goToActivities">Back to Activities</up-button>
    </view>
  </view>
</template>

<style scoped>
.attendance-confirmation-page {
  min-height: 100vh;
  padding: 28rpx;
  background: linear-gradient(180deg, #eef8ff 0%, #f8fafc 50%, #ecfeff 100%);
}

.confirm-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  align-items: flex-start;
  box-shadow: 0 10rpx 30rpx rgba(15, 23, 42, 0.08);
}

.heading-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.source-chip {
  font-size: 20rpx;
  color: #475569;
  background: #f1f5f9;
  border-radius: 999rpx;
  padding: 6rpx 12rpx;
}

.confirm-title {
  font-size: 34rpx;
  font-weight: 700;
  color: #14532d;
}

.confirm-message {
  font-size: 25rpx;
  color: #166534;
}

.confirm-message.error {
  color: #b91c1c;
}

.meta-list {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  background: #f8fafc;
  border-radius: 14rpx;
  padding: 16rpx;
}

.meta-item {
  font-size: 23rpx;
  color: #334155;
}
</style>
