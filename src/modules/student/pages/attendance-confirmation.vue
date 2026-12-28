<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { ApiError } from '@/app/data/api/http.client';
import type {
  AttendanceCheckResponse,
  AttendanceEligibilityStatus,
  AttendanceMarkResponse,
  VolunteerAttendanceMarkRequest,
} from '@/app/data/models/activity.models';
import {
  extractActivityErrorCode,
  extractActivityErrorMessage,
} from '@/app/data/models/activity.models';
import {
  checkStudentAttendanceEligibility,
  confirmStudentAttendanceByToken,
  confirmStudentAttendanceByVolunteer,
} from '@/app/data/repositories/student-activities.repository';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { scanQrCode } from '@/app/core/services/native-scanner.service';
import { parseAttendanceScanQuery } from '@/app/core/utils/attendance-links';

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
const errorCode = ref('');
const alreadyMarkedNotice = ref(false);
const roleLabel = ref<string | null>(null);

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

function setError(message: string, code = '') {
  pageState.value = 'error';
  alreadyMarkedNotice.value = false;
  errorMessage.value = message;
  errorCode.value = code;
}

const ROLE_CHECKIN_ERROR_CODES = [
  'ROLE_NOT_ELIGIBLE_FOR_SESSION',
  'CANCELLED_FROM_EVENT',
  'ALREADY_IN_OTHER_ROLE',
  'VOLUNTEER_VERIFICATION_REQUIRED',
];

function roleCheckInErrorMessage(code: string): string {
  switch (code) {
    case 'ROLE_NOT_ELIGIBLE_FOR_SESSION':
      return 'Your role is not eligible for this session. Check the session schedule for a session assigned to your role.';
    case 'CANCELLED_FROM_EVENT':
      return 'You were removed from this event by an organizer and cannot check in.';
    case 'ALREADY_IN_OTHER_ROLE':
      return 'You already have an active role in this event. Only one active role is allowed.';
    case 'VOLUNTEER_VERIFICATION_REQUIRED':
      return "A volunteer must verify this check-in. Scan the QR code shown on the volunteer's phone.";
    default:
      return '';
  }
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

function readApiErrorCode(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return '';
  }
  return extractActivityErrorCode(error.data);
}

function readApiError(error: unknown): string {
  if (error instanceof ApiError) {
    const mappedRoleMessage = roleCheckInErrorMessage(extractActivityErrorCode(error.data));
    if (mappedRoleMessage) {
      return mappedRoleMessage;
    }
    const extracted = extractActivityErrorMessage(error, '');
    if (extracted) {
      return extracted;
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

function applyApiError(error: unknown) {
  setError(readApiError(error), readApiErrorCode(error));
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
    applyApiError(error);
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

function applyMarkSuccess(result: AttendanceMarkResponse) {
  alreadyMarkedNotice.value = false;
  errorCode.value = '';
  const matchedRoleLabel = result.role_label?.trim() || null;
  roleLabel.value = matchedRoleLabel;
  successMessage.value = matchedRoleLabel ? `Checked in · ${matchedRoleLabel}` : result.message;
  verifiedBy.value = result.verified_by ?? null;
  sessionNumber.value = result.session_number ?? null;
  windowNumber.value = result.window_number ?? null;
  markedAt.value = result.marked_at ?? new Date().toISOString();
  pageState.value = 'completed';
}

async function onConfirmAttendance() {
  if (pageState.value !== 'ready') {
    return;
  }

  pageState.value = 'submitting';
  errorMessage.value = '';
  errorCode.value = '';

  try {
    if (flowMode.value === 'volunteer') {
      if (!volunteerPayload.value) {
        throw new Error('Missing volunteer payload.');
      }

      const result = await confirmStudentAttendanceByVolunteer(volunteerPayload.value);
      applyMarkSuccess(result);
      return;
    }

    const result = await confirmStudentAttendanceByToken(token.value);
    applyMarkSuccess(result);
  } catch (error) {
    if (isAlreadyMarkedAttendanceError(error)) {
      alreadyMarkedNotice.value = true;
      successMessage.value = 'Attendance was already marked for this window.';
      markedAt.value = markedAt.value ?? new Date().toISOString();
      pageState.value = 'completed';
      return;
    }

    applyApiError(error);
  }
}

async function retryFlow() {
  errorMessage.value = '';
  errorCode.value = '';

  if (flowMode.value === 'standard') {
    await resolveStandardEligibility();
    return;
  }

  resolveVolunteerReadiness();
}

let nativeRescanInFlight = false;

async function rescan() {
  // On Android app-plus, launch the native scanner directly from this settled
  // page so no page-transition WebView can cover __uniappscan.
  if (typeof plus !== 'undefined') {
    if (nativeRescanInFlight) return;
    nativeRescanInFlight = true;
    try {
      const outcome = await scanQrCode();
      if (outcome.status === 'success') {
        const query = parseAttendanceScanQuery(outcome.text);
        if (!query) {
          uni.showToast({
            title: "That code is not a valid attendance QR. Point at the QR on your volunteer's phone.",
            icon: 'none',
            duration: 3000,
          });
          return;
        }
        uni.redirectTo({
          url: `${toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION)}?${query}`,
        });
      } else if (outcome.status === 'error') {
        uni.showToast({ title: outcome.message, icon: 'none', duration: 3000 });
      }
    } finally {
      nativeRescanInFlight = false;
    }
    return;
  }

  // Re-open the camera directly instead of asking the student to navigate
  // back. The scanner is the single place that turns a fresh QR into a
  // confirmation, so this keeps recovery to one tap for both QR flows.
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_SCAN),
  });
}

function goToProgressList() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
  });
}

function goToActivities() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_HOME),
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
/**
 * QR codes rotate every few seconds, so an expired/invalid QR usually just
 * means the student scanned a stale frame. Show a reassuring explanation so
 * they re-scan instead of asking the volunteer to regenerate anything.
 * Covers both "expired" and "invalid QR/token" variants returned by the API.
 */
const isExpiredQrError = computed(() => {
  const message = errorMessage.value.toLowerCase();
  const mentionsQr = message.includes('qr') || message.includes('token');
  return message.includes('expired') || (message.includes('invalid') && mentionsQr);
});
const isRoleCheckInError = computed(() =>
  ROLE_CHECKIN_ERROR_CODES.includes(errorCode.value),
);
const roleSuggestionText = computed(() => {
  switch (errorCode.value) {
    case 'ROLE_NOT_ELIGIBLE_FOR_SESSION':
      return 'Check the session schedule for a session assigned to your role.';
    case 'CANCELLED_FROM_EVENT':
      return 'Contact the organizer if you think this was a mistake.';
    case 'ALREADY_IN_OTHER_ROLE':
      return 'Open your active role in the app before checking in again.';
    case 'VOLUNTEER_VERIFICATION_REQUIRED':
      return "Scan the QR code shown on the volunteer's phone.";
    default:
      return 'Contact your activity organizer for help.';
  }
});
const rescanHintText = computed(() =>
  isRoleCheckInError.value ? '' : 'Most attendance issues are fixed by a fresh scan.',
);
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
    <view v-if="isLoading || isSubmitting" class="overlay-gradient">
      <view class="overlay-loader">
        <view class="spinner" />
        <text class="loader-title">{{ isSubmitting ? 'Marking attendance' : 'Checking Eligibility' }}</text>
        <text class="loader-subtitle">Please wait...</text>
      </view>
    </view>

    <view v-else class="confirmation-scroll">
      <!-- === READY STATE === -->
      <template v-if="isReady">
        <view class="hero-banner primary-banner">
          <view class="hero-icon-container">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </view>
          <text class="hero-title">{{ pageTitle }}</text>
          <text class="hero-subtitle">{{ infoMessage }}</text>
          <view class="hero-badge">{{ badgeText }}</view>
        </view>

        <view class="status-card">
          <view class="activity-row" v-if="activityId">
            <view class="activity-icon-box">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
            </view>
            <view class="activity-info">
              <text class="activity-name">Activity #{{ activityId }}</text>
              <text class="activity-flow">{{ flowMode }} flow</text>
            </view>
          </view>

          <button class="gradient-btn" @click="onConfirmAttendance">Confirm Attendance</button>
          <button class="outline-btn" @click="goToActivities">Back to Activities</button>
        </view>
      </template>

      <!-- === COMPLETED STATE === -->
      <template v-else-if="isCompleted">
        <view class="hero-banner success-banner">
          <view class="hero-icon-container">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" class="checkmark-path"/>
            </svg>
          </view>
          <text class="hero-title">{{ pageTitle }}</text>
          <text class="hero-subtitle">{{ successMessage }}</text>
        </view>

        <view class="status-card receipt-card">
          <view class="receipt-divider">
            <text class="receipt-label">Attendance Receipt</text>
          </view>

          <view class="receipt-rows" v-if="activityId">
            <view class="receipt-row">
              <text class="receipt-key">Activity</text>
              <text class="receipt-value">#{{ activityId }}</text>
            </view>
          </view>
          <view class="receipt-rows">
            <view class="receipt-row">
              <text class="receipt-key">Confirmed At</text>
              <text class="receipt-value">{{ displayMarkedAt }}</text>
            </view>
            <view class="receipt-row" v-if="sessionNumber">
              <text class="receipt-key">Session</text>
              <text class="receipt-value">{{ sessionNumber }}</text>
            </view>
            <view class="receipt-row" v-if="windowNumber">
              <text class="receipt-key">Window</text>
              <text class="receipt-value">{{ windowNumber }}</text>
            </view>
            <view class="receipt-row" v-if="roleLabel">
              <text class="receipt-key">Role</text>
              <text class="receipt-value">{{ roleLabel }}</text>
            </view>
            <view class="receipt-row" v-if="verifiedBy">
              <text class="receipt-key">Verified By</text>
              <view class="receipt-value-verified">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
                <text>{{ verifiedBy }}</text>
              </view>
            </view>
          </view>

          <button class="gradient-btn" @click="goToProgressList">Open My Progress</button>
          <button class="outline-btn" @click="goToActivities">Back to Activities</button>
        </view>

        <view class="confetti-container">
          <view class="confetti-particle cp1" />
          <view class="confetti-particle cp2" />
          <view class="confetti-particle cp3" />
          <view class="confetti-particle cp4" />
          <view class="confetti-particle cp5" />
        </view>
      </template>

      <!-- === ERROR STATE === -->
      <template v-else-if="isError">
        <view class="hero-banner error-banner">
          <view class="hero-icon-container">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <line x1="15" y1="9" x2="9" y2="15"/>
              <line x1="9" y1="9" x2="15" y2="15"/>
            </svg>
          </view>
          <text class="hero-title">{{ pageTitle }}</text>
          <text class="hero-subtitle">Something went wrong</text>
        </view>

        <view class="status-card">
          <view class="error-box">
            <text class="error-box-label">Error Details</text>
            <text class="error-box-text">{{ errorMessage }}</text>
          </view>

          <!-- A rotated QR has one fix, so skip the generic "What You Can Do"
               list and its caption here — that was too much to read on a phone. -->
          <view v-if="!isExpiredQrError" class="suggestions-box">
            <text class="suggestions-label">What You Can Do</text>
            <text class="suggestion-item">Contact your activity organizer</text>
            <text v-if="isRoleCheckInError" class="suggestion-item">{{ roleSuggestionText }}</text>
            <text v-else class="suggestion-item">Try scanning the QR code again</text>
          </view>

          <view v-if="isExpiredQrError" class="expired-notice">
            <text class="expired-notice-label">About expired QR codes</text>
            <text class="expired-notice-text">Attendance QR codes refresh every few seconds, so the code you scanned may have already expired. Just scan the QR currently on display again.</text>
          </view>

          <button class="rescan-btn" @click="rescan">
            <svg class="rescan-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
              <polyline points="21 3 21 9 15 9"/>
            </svg>
            <text>Scan QR Code Again</text>
          </button>
          <text v-if="!isExpiredQrError" class="rescan-hint">{{ rescanHintText }}</text>
        </view>
      </template>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

// =============================================================================
// Page Container
// =============================================================================

.attendance-confirmation-page {
  min-height: 100vh;
  background: linear-gradient(180deg, #fef2f2 0%, $background 50%, #f0fdf4 100%);
}

// =============================================================================
// Loading / Submitting Fullscreen Overlay
// =============================================================================

.overlay-gradient {
  min-height: 100vh;
  background: $primary-gradient;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(#{$spacing-xl} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-xl calc(#{$spacing-xl} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  box-sizing: border-box;
}

.overlay-loader {
  text-align: center;
}

.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid rgba(255, 255, 255, 0.25);
  border-top-color: $text-on-primary;
  border-radius: 50%;
  margin: 0 auto $spacing-lg;
  animation: spin 1s linear infinite;
}

.loader-title {
  display: block;
  color: $text-on-primary;
  font-size: $h2-size;
  font-weight: $h2-weight;
  margin-bottom: $spacing-xs;
}

.loader-subtitle {
  display: block;
  color: rgba(255, 255, 255, 0.75);
  font-size: $body-md-size;
}

// =============================================================================
// Scrollable Content
// =============================================================================

.confirmation-scroll {
  min-height: 100vh;
}

// =============================================================================
// Hero Banner
// =============================================================================

.hero-banner {
  padding: calc(12vh + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-lg 52px;
  text-align: center;
}

.primary-banner {
  background: $primary-gradient;
}

.success-banner {
  background: linear-gradient(135deg, #16a34a, #22c55e);
}

.error-banner {
  background: linear-gradient(135deg, #dc2626, #f87171);
}

.hero-icon-container {
  width: 56px;
  height: 56px;
  background: rgba(255, 255, 255, 0.15);
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto $spacing-sm;
}

.hero-title {
  display: block;
  color: $text-on-primary;
  font-size: $h2-size;
  font-weight: $h2-weight;
  margin-bottom: 4px;
}

.hero-subtitle {
  display: block;
  color: rgba(255, 255, 255, 0.8);
  font-size: $body-md-size;
  margin-bottom: 0;
}

.hero-badge {
  display: inline-block;
  margin-top: 10px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: $radius-full;
  padding: 4px 14px;
  font-size: $label-sm-size;
  color: $text-on-primary;
  font-weight: 500;
}

// =============================================================================
// Status Card
// =============================================================================

.status-card {
  background: $surface;
  border-radius: $radius-md;
  padding: $spacing-lg;
  margin: -28px $spacing-md 0;
  box-shadow: $shadow-ambient;
}

.activity-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: $spacing-sm 0;
  border-bottom: 1px solid $divider;
  margin-bottom: $spacing-lg;
}

.activity-icon-box {
  width: 40px;
  height: 40px;
  background: $primary-gradient;
  border-radius: $radius-md;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.activity-info {
  flex: 1;
}

.activity-name {
  display: block;
  font-size: $body-md-size;
  font-weight: 600;
  color: $text-primary;
}

.activity-flow {
  display: block;
  font-size: $label-sm-size;
  color: $text-secondary;
  margin-top: 2px;
}

// =============================================================================
// Buttons
// =============================================================================

.gradient-btn {
  width: 100%;
  box-sizing: border-box;
  background: $button-gradient;
  color: $text-on-primary;
  border: none;
  border-radius: $radius-lg;
  padding: $spacing-md;
  font-size: $body-lg-size;
  font-weight: $body-lg-weight;
  box-shadow: $shadow-interactive;
  margin-top: $spacing-md;
  cursor: pointer;
}
.gradient-btn:active {
  opacity: 0.9;
  transform: scale(0.98);
}

.outline-btn {
  width: 100%;
  box-sizing: border-box;
  background: transparent;
  color: $text-secondary;
  border: 1px solid $border;
  border-radius: $radius-lg;
  padding: $spacing-md;
  font-size: $body-md-size;
  margin-top: $spacing-sm;
  cursor: pointer;
}
.outline-btn:active {
  opacity: 0.8;
}

// =============================================================================
// Receipt Card (Completed State)
// =============================================================================

.receipt-card {
  padding-top: $spacing-lg;
}

.receipt-divider {
  text-align: center;
  border-bottom: 2px dashed $divider;
  padding-bottom: $spacing-md;
  margin-bottom: $spacing-sm;
}

.receipt-label {
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  letter-spacing: $label-bold-letter;
  color: $text-hint;
  text-transform: uppercase;
  display: block;
}

.receipt-rows {
  padding: 0;
}

.receipt-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid $divider;
  animation: fadeInUp 0.4s ease-out both;
}
.receipt-row:nth-child(1) { animation-delay: 0.1s; }
.receipt-row:nth-child(2) { animation-delay: 0.2s; }
.receipt-row:nth-child(3) { animation-delay: 0.3s; }
.receipt-row:nth-child(4) { animation-delay: 0.4s; }
.receipt-row:nth-child(5) { animation-delay: 0.5s; }

.receipt-key {
  font-size: $body-md-size;
  color: $text-secondary;
}

.receipt-value {
  font-size: $body-md-size;
  font-weight: 600;
  color: $text-primary;
}

.receipt-value-verified {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: $body-md-size;
  font-weight: 600;
  color: $success;
}

// =============================================================================
// Error State
// =============================================================================

.error-box {
  background: #fef2f2;
  border-radius: $radius-md;
  padding: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.error-box-label {
  font-size: $body-md-size;
  font-weight: 600;
  color: #991b1b;
  display: block;
}

.error-box-text {
  font-size: $body-md-size;
  color: #b91c1c;
  line-height: 1.4;
  display: block;
}

.suggestions-box {
  margin-top: $spacing-md;
  padding: $spacing-sm $spacing-md;
  background: $surface-container-low;
  border-radius: $radius-md;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.suggestions-label {
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  color: $text-secondary;
  margin-bottom: 4px;
  display: block;
}

.suggestion-item {
  font-size: $body-md-size;
  color: $text-secondary;
  display: block;
  padding-left: 8px;
}
.suggestion-item::before {
  content: '• ';
  color: $primary;
}

// The key guidance for a rotated QR: a short, highlighted callout with a
// heading so it reads as the most important thing on this screen.
.expired-notice {
  margin-top: $spacing-md;
  padding: $spacing-sm $spacing-md;
  background: #fff8e1;
  border-left: 4px solid $warning;
  border-radius: $radius-sm;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.expired-notice-label {
  font-size: $body-md-size;
  font-weight: 600;
  color: #a05a00;
  display: block;
}

.expired-notice-text {
  font-size: $body-md-size;
  color: #7a4a00;
  line-height: 1.5;
  display: block;
}

// Primary recovery action: deliberately louder than the other buttons so a
// frustrated student's eye goes here first rather than to the system Back.
.rescan-btn {
  width: 100%;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: $spacing-xs;
  margin-top: $spacing-lg;
  padding: $spacing-md;
  border: none;
  border-radius: $radius-lg;
  background: linear-gradient(90deg, #e63946, #ff8c42, #ffb020);
  color: $text-on-primary;
  font-size: $body-lg-size;
  font-weight: 700;
  box-shadow: 0 8px 20px rgba(230, 57, 70, 0.3);
  cursor: pointer;
  animation: rescanPulse 2s ease-in-out infinite;
}
.rescan-btn:active {
  opacity: 0.92;
  transform: scale(0.98);
}

.rescan-icon {
  flex-shrink: 0;
}

.rescan-hint {
  display: block;
  text-align: center;
  margin-top: $spacing-sm;
  font-size: $label-sm-size;
  color: $text-hint;
}

@keyframes rescanPulse {
  0%, 100% { box-shadow: 0 8px 20px rgba(230, 57, 70, 0.3); }
  50% { box-shadow: 0 10px 28px rgba(230, 57, 70, 0.55); }
}

// =============================================================================
// Checkmark Animation
// =============================================================================

.checkmark-path {
  stroke-dasharray: 30;
  stroke-dashoffset: 30;
  animation: drawCheck 0.5s ease-out 0.2s forwards;
}

@keyframes drawCheck {
  to { stroke-dashoffset: 0; }
}

// =============================================================================
// Confetti
// =============================================================================

.confetti-container {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: hidden;
  z-index: 10;
}

.confetti-particle {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  opacity: 0.7;
  animation: confettiFall 3s ease-in-out infinite;
}

.cp1 {
  background: #FFD700;
  top: 20%;
  left: 10%;
  animation-delay: 0s;
}

.cp2 {
  background: $primary;
  top: 25%;
  left: 30%;
  width: 6px;
  height: 6px;
  animation-delay: 0.5s;
}

.cp3 {
  background: #22c55e;
  top: 15%;
  left: 55%;
  width: 10px;
  height: 10px;
  animation-delay: 1s;
}

.cp4 {
  background: $secondary;
  top: 30%;
  left: 75%;
  width: 7px;
  height: 7px;
  animation-delay: 1.5s;
}

.cp5 {
  background: $primary;
  top: 22%;
  left: 88%;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  animation-delay: 0.8s;
}

@keyframes confettiFall {
  0% {
    transform: translateY(0) rotate(0deg) scale(1);
    opacity: 0.7;
  }
  50% {
    opacity: 0.5;
  }
  100% {
    transform: translateY(100vh) rotate(720deg) scale(0.5);
    opacity: 0;
  }
}

// =============================================================================
// Shared Animations
// =============================================================================

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
