<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { checkAttendanceEligibility, markAttendance } from '@/app/data/api/activities.api';
import type { AttendanceMarkRequest } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDateTime } from '@/app/core/utils/formatters';

type FlowMode = 'standard' | 'volunteer';
type PageState = 'loading' | 'challenge' | 'success' | 'error';

const pageState = ref<PageState>('loading');
const flowMode = ref<FlowMode>('standard');
const token = ref('');
const volunteerPayload = ref<AttendanceMarkRequest | null>(null);
const errorMessage = ref('');
const successMessage = ref('');
const markedAt = ref<string | null>(null);
const verifiedBy = ref<string | null>(null);
const challengeAnswer = ref('');
const leftOperand = ref(0);
const rightOperand = ref(0);

function buildChallenge() {
  leftOperand.value = Math.floor(Math.random() * 9) + 1;
  rightOperand.value = Math.floor(Math.random() * 9) + 1;
  challengeAnswer.value = '';
}

function parseVolunteerPayload(query: Record<string, unknown>): AttendanceMarkRequest | null {
  const windowId = Number(query.w ?? '');
  const volunteerId = Number(query.v ?? '');
  const shortToken = typeof query.k === 'string' ? query.k : '';

  if (!windowId || !volunteerId || !shortToken) {
    return null;
  }

  return {
    type: 'volunteer',
    window_id: windowId,
    volunteer_id: volunteerId,
    token: shortToken,
  };
}

async function resolveFlow(query: Record<string, unknown>) {
  const type = typeof query.t === 'string' ? query.t : '';
  const directToken = typeof query.token === 'string' ? query.token : '';
  const shortToken = typeof query.k === 'string' ? query.k : '';

  flowMode.value = type === 'v' ? 'volunteer' : 'standard';
  token.value = directToken || shortToken;

  if (flowMode.value === 'volunteer') {
    volunteerPayload.value = parseVolunteerPayload(query);

    if (!volunteerPayload.value) {
      pageState.value = 'error';
      errorMessage.value = 'Invalid volunteer QR payload.';
      return;
    }

    buildChallenge();
    pageState.value = 'challenge';
    return;
  }

  if (!token.value) {
    pageState.value = 'error';
    errorMessage.value = 'Missing attendance token.';
    return;
  }

  try {
    const eligibility = await checkAttendanceEligibility(token.value);

    if (eligibility.status === 'ready') {
      buildChallenge();
      pageState.value = 'challenge';
      return;
    }

    if (eligibility.status === 'completed') {
      pageState.value = 'success';
      successMessage.value = eligibility.message || 'Attendance was already recorded.';
      markedAt.value = eligibility.marked_at;
      return;
    }

    pageState.value = 'error';
    errorMessage.value = eligibility.message || `Attendance status: ${eligibility.status}`;
  } catch (error) {
    pageState.value = 'error';
    errorMessage.value = error instanceof Error ? error.message : 'Unable to verify attendance.';
  }
}

async function submitAttendance() {
  const numericAnswer = Number(challengeAnswer.value);
  if (numericAnswer !== leftOperand.value + rightOperand.value) {
    errorMessage.value = 'Incorrect math answer. Please try again.';
    return;
  }

  pageState.value = 'loading';
  errorMessage.value = '';

  try {
    const payload = volunteerPayload.value ?? { token: token.value };
    const result = await markAttendance(payload);
    pageState.value = 'success';
    successMessage.value = result.message;
    markedAt.value = result.marked_at;
    verifiedBy.value = result.verified_by;
  } catch (error) {
    pageState.value = 'error';
    errorMessage.value = error instanceof Error ? error.message : 'Attendance could not be marked.';
  }
}

function openMyActivities() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST) });
}

function openActivities() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST) });
}

onLoad((query = {}) => {
  void resolveFlow(query as Record<string, unknown>);
});

const challengePrompt = computed(() => `${leftOperand.value} + ${rightOperand.value}`);
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <app-topbar
        title="Attendance"
        roleLabel="Student"
        navRole="student"
        :backFallback="APP_ROUTES.STUDENT_PROGRESS_LIST"
      />

      <section-label pulse>Attendance</section-label>
      <text class="ds-title">Attendance check</text>
      <text class="ds-subtitle">
        {{ flowMode === 'volunteer' ? 'Volunteer-verified attendance flow.' : 'Standard QR attendance flow.' }}
      </text>

      <app-card variant="featured" padding="md">
        <view class="ds-page-stack">
          <up-loading-icon v-if="pageState === 'loading'" mode="circle" color="#DC2626" size="34" :show="true" />

          <template v-else-if="pageState === 'challenge'">
            <state-banner
              tone="info"
              title="Quick verification puzzle"
              message="Solve this before we submit your attendance. This adds a light anti-bot check."
            />
            <text class="ds-kv__value">{{ challengePrompt }}</text>
            <app-input :modelValue="challengeAnswer" @update:modelValue="challengeAnswer = $event" type="number" placeholder="Enter the answer" />
            <state-banner v-if="errorMessage" tone="danger" title="Check failed" :message="errorMessage" />
            <app-button variant="primary" size="lg" :block="true" @click="submitAttendance">Mark attendance</app-button>
          </template>

          <template v-else-if="pageState === 'success'">
            <state-banner
              tone="success"
              title="Attendance confirmed"
              :message="successMessage || 'Attendance recorded successfully.'"
            />
            <view class="ds-kv">
              <text class="ds-kv__label">Marked at</text>
              <text class="ds-kv__value">{{ formatDateTime(markedAt) }}</text>
            </view>
            <view v-if="verifiedBy" class="ds-kv">
              <text class="ds-kv__label">Verified by</text>
              <text class="ds-kv__value">{{ verifiedBy }}</text>
            </view>
            <app-button variant="primary" size="lg" :block="true" @click="openMyActivities">Open My Activities</app-button>
          </template>

          <template v-else>
            <state-banner
              tone="danger"
              title="Attendance unavailable"
              :message="errorMessage || 'This QR code could not be used.'"
            />
            <app-button variant="secondary" size="lg" :block="true" @click="openActivities">Back to activities</app-button>
          </template>
        </view>
      </app-card>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>
