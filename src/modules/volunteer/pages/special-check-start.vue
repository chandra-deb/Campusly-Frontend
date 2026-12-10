<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { onHide, onLoad, onShow } from '@dcloudio/uni-app';
import { ApiError } from '@/app/data/api/http.client';
import { endVolunteerShift, startVolunteerShift } from '@/app/data/api/volunteer.api';
import { useCurrentAssignment } from '@/modules/volunteer/composables/use-current-assignment';
import { currentAssignmentIdentity } from '@/app/data/models/volunteer-current-assignment.models';
import { extractErrorCode } from '@/app/data/models/volunteer.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

type StartPhase = 'loading' | 'ready' | 'closed' | 'error' | 'uncertain';

const NOT_AVAILABLE = 'Your current assignment is no longer available. Return to Home and retry.';
const WINDOW_CLOSED = 'The Special Check window is closed. Ask the president to open it, then refresh.';
const NAV_CLEANED = 'Could not open the scanner. Your shift was ended; please try again.';
const NAV_UNCERTAIN =
  'The scanner could not be opened and we could not confirm your shift was ended. Check with an organizer before starting again.';

const phase = ref<StartPhase>('loading');
const isStarting = ref(false);
const activityId = ref<number | null>(null);
const sessionId = ref<number | null>(null);
const sessionNumber = ref(1);
const activityTitle = ref('Special Check');
const errorMessage = ref('');

const { data, load } = useCurrentAssignment();

let startedSessionId: number | null = null;
let cleanupAttempted = false;
let disposed = false;
let navigated = false;

function parseNumberParam(query: Record<string, unknown>, key: string): number | null {
  const value = query[key];
  let raw: string | number | undefined;
  if (typeof value === 'string') raw = value;
  else if (typeof value === 'number') raw = value;
  else if (Array.isArray(value) && typeof value[0] === 'string') raw = value[0];
  if (raw === undefined) return null;
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function matchesCurrentAssignment(): boolean {
  const a = data.value.assignment;
  return !!a && currentAssignmentIdentity(a) === `${activityId.value}:${sessionId.value}`;
}

async function refresh(): Promise<void> {
  await load();
  if (!matchesCurrentAssignment()) {
    phase.value = 'error';
    errorMessage.value = NOT_AVAILABLE;
    return;
  }
  const a = data.value.assignment!;
  activityTitle.value = a.activityTitle;
  sessionNumber.value = a.sessionNumber;
  if (!a.specialCheckWindowOpen) {
    phase.value = 'closed';
    errorMessage.value = WINDOW_CLOSED;
    return;
  }
  phase.value = 'ready';
  errorMessage.value = '';
}

/** At most one best-effort end for this flow's started session. */
async function endStartedShiftOnce(): Promise<boolean> {
  const sid = startedSessionId;
  if (sid == null) return true;
  if (cleanupAttempted) return false;
  cleanupAttempted = true;
  try {
    await endVolunteerShift(sid);
    startedSessionId = null;
    return true;
  } catch {
    return false;
  }
}

async function start(): Promise<void> {
  if (phase.value !== 'ready' || isStarting.value) return;
  if (activityId.value == null || sessionId.value == null) return;
  isStarting.value = true;
  try {
    // Re-check immediately before the explicit Start action.
    await load();
    if (!matchesCurrentAssignment()) {
      phase.value = 'error';
      errorMessage.value = NOT_AVAILABLE;
      return;
    }
    const a = data.value.assignment!;
    if (!a.specialCheckWindowOpen) {
      phase.value = 'closed';
      errorMessage.value = WINDOW_CLOSED;
      return;
    }

    const sid = sessionId.value;
    try {
      await startVolunteerShift(sid);
    } catch (error) {
      const alreadyOnShift =
        error instanceof ApiError && extractErrorCode(error.data) === 'ALREADY_ON_SHIFT';
      if (!alreadyOnShift) {
        phase.value = 'error';
        errorMessage.value =
          error instanceof ApiError ? error.message || 'Could not start your shift' : 'Could not start your shift';
        return;
      }
    }

    startedSessionId = sid;
    // Each newly started shift gets its own single cleanup attempt; a previous
    // retry's guard must not suppress cleanup for this one.
    cleanupAttempted = false;
    activityTitle.value = a.activityTitle;
    sessionNumber.value = a.sessionNumber;
    if (disposed) {
      void endStartedShiftOnce();
      return;
    }
    uni.navigateTo({
      url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_SCAN)}?activityId=${activityId.value}&sessionId=${sid}`,
      success: () => {
        startedSessionId = null;
        navigated = true;
      },
      fail: () => {
        void endStartedShiftOnce().then((ok) => {
          phase.value = ok ? 'ready' : 'uncertain';
          errorMessage.value = ok ? NAV_CLEANED : NAV_UNCERTAIN;
        });
      },
    });
  } finally {
    isStarting.value = false;
  }
}

function back(): void {
  uni.navigateBack();
}

onLoad(async (query = {}) => {
  const q = query as Record<string, unknown>;
  activityId.value = parseNumberParam(q, 'activityId');
  sessionId.value = parseNumberParam(q, 'sessionId');
  if (activityId.value == null || sessionId.value == null) {
    phase.value = 'error';
    errorMessage.value = NOT_AVAILABLE;
    return;
  }
  await refresh();
});

onShow(() => {
  // Returning from the scanner: refresh so the volunteer can retry with the
  // current assignment.
  if (navigated) {
    navigated = false;
    void refresh();
  }
});

onHide(() => {
  // Deliberately no cleanup here: hiding can be a permission prompt or app
  // backgrounding, neither of which means the volunteer left the flow.
});

onUnmounted(() => {
  disposed = true;
  if (startedSessionId != null) void endStartedShiftOnce();
});
</script>

<template>
  <view class="special-check-start-page">
    <view class="hero-banner primary-banner">
      <text class="hero-title">Start Special Check</text>
      <text class="hero-subtitle">{{ activityTitle }} · Session {{ sessionNumber }}</text>
    </view>

    <view class="status-card">
      <view v-if="phase === 'loading'" class="loading-row">
        <view class="spinner" />
        <text class="loading-text">Checking Special Check…</text>
      </view>

      <view v-else class="state-copy">
        <text class="state-title">
          {{ phase === 'ready' ? 'Ready to scan' : phase === 'closed' ? 'Window closed' : phase === 'uncertain' ? 'Shift status uncertain' : 'Unavailable' }}
        </text>
        <text v-if="errorMessage" class="error-box-text">{{ errorMessage }}</text>
      </view>

      <view class="notice">
        <text class="notice-text">
          Starting a Special Check also controls the attendance QR for this session. Returning to attendance requires starting its shift again.
        </text>
      </view>

      <button class="gradient-btn" :disabled="phase !== 'ready' || isStarting" @click="start">
        {{ isStarting ? 'Starting…' : 'Start shift' }}
      </button>
      <button v-if="phase === 'closed' || phase === 'error'" class="outline-btn" @click="refresh">
        Refresh
      </button>
      <button class="outline-btn" @click="back">Back</button>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.special-check-start-page {
  min-height: 100vh;
  background: linear-gradient(180deg, #fef2f2 0%, $background 50%, #f0fdf4 100%);
}

.hero-banner {
  padding: calc(10vh + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-lg 52px;
  text-align: center;
}

.primary-banner {
  background: $primary-gradient;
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
}

.status-card {
  background: $surface;
  border-radius: $radius-md;
  padding: $spacing-lg;
  margin: -28px $spacing-md 0;
  box-shadow: $shadow-ambient;
}

.loading-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: $spacing-md 0;
}

.spinner {
  width: 28px;
  height: 28px;
  border: 3px solid rgba(0, 0, 0, 0.12);
  border-top-color: $primary;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.loading-text {
  font-size: $body-md-size;
  color: $text-secondary;
}

.state-copy {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin-bottom: $spacing-md;
}

.state-title {
  display: block;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.error-box-text {
  display: block;
  font-size: $body-md-size;
  color: #b91c1c;
  line-height: 1.4;
}

.notice {
  background: #fff8e8;
  border: 1rpx solid #f7d98b;
  border-radius: $radius-md;
  padding: $spacing-md;
  margin-bottom: $spacing-md;
}

.notice-text {
  display: block;
  font-size: $body-md-size;
  color: #7c5b15;
  line-height: 1.5;
}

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
}

.gradient-btn[disabled] {
  opacity: 0.6;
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
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
