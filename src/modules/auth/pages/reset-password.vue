<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  Coupon01Icon,
  SquareLock02Icon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import {
  clearPendingPasswordReset,
  getPendingPasswordResetStatus,
  setPendingPasswordResetResendCooldown,
} from '@/app/core/services/pending-password-reset.service';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const toastRef = ref<any>(null);
const email = ref('');
const submitting = ref(false);
const sendingCode = ref(false);
const countdown = ref(0);
const resetCountdown = ref(0);
const accessState = ref<'checking' | 'ready' | 'tampered' | 'missing'>('checking');
const isPasswordVisible = ref(false);
const isConfirmVisible = ref(false);

const formData = reactive({
  resetCode: '',
  password: '',
  confirmPassword: '',
});

function extractStudentIdFromEmail(value: string): string {
  const match = /^(\d+)@nuist\.edu\.cn$/i.exec(value.trim());
  return match?.[1] ?? value;
}

const isReadyState = computed(() => accessState.value === 'ready');
const isCheckingState = computed(() => accessState.value === 'checking');
const hasBlockedState = computed(() => accessState.value === 'tampered' || accessState.value === 'missing');
const blockMessage = computed(() => {
  if (accessState.value === 'tampered') {
    return `This reset link student ID does not match the pending password reset (${maskedStudentId.value}). Please restart the process.`;
  }

  return 'Password reset session is missing. Please request a new reset code.';
});

const maskedStudentId = computed(() => {
  const studentId = extractStudentIdFromEmail(email.value.trim());
  if (studentId.length <= 2) {
    return `${studentId[0] ?? ''}*`;
  }

  const prefix = studentId.slice(0, 2);
  const hidden = '*'.repeat(Math.max(studentId.length - 2, 2));
  return `${prefix}${hidden}`;
});

const isPasswordValid = computed(() => {
  const pass = formData.password.trim();
  return pass.length >= 8;
});

const isConfirmPasswordValid = computed(() => {
  const pass = formData.password.trim();
  const confirm = formData.confirmPassword.trim();
  return confirm.length > 0 && pass === confirm;
});

const isFormValid = computed(() => {
  return (
    isReadyState.value &&
    formData.resetCode.length === 6 &&
    isPasswordValid.value &&
    isConfirmPasswordValid.value &&
    resetCountdown.value > 0
  );
});

let countdownTimer: ReturnType<typeof setInterval> | null = null;

function showToast(message: string, type: ToastType = 'default') {
  toastRef.value?.show({
    type,
    message,
  });
}

function syncPendingState() {
  const pending = getPendingPasswordResetStatus();
  if (!email.value && pending.state?.email) {
    email.value = pending.state.email;
  }

  countdown.value = pending.resendRemainingSeconds;
  resetCountdown.value = pending.remainingSeconds;
}

function startStateSyncTimer() {
  syncPendingState();

  if (countdownTimer) {
    clearInterval(countdownTimer);
  }

  countdownTimer = setInterval(() => {
    syncPendingState();
  }, 1000);
}

function canResendCode(): boolean {
  if (!isReadyState.value) {
    return false;
  }

  const pending = getPendingPasswordResetStatus();
  return Boolean(email.value.trim()) && !sendingCode.value && pending.resendRemainingSeconds === 0;
}

async function resendCode() {
  if (!isReadyState.value) {
    showToast('Password reset session is blocked. Please restart.', 'error');
    return;
  }

  if (!canResendCode()) {
    return;
  }

  sendingCode.value = true;

  try {
    const response = await authStore.forgotPassword(email.value.trim());
    showToast(response.message || 'Reset code sent', 'success');
    setPendingPasswordResetResendCooldown();
    syncPendingState();
    formData.resetCode = '';
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send code, please retry';
    showToast(message, 'error');
  } finally {
    sendingCode.value = false;
  }
}

async function resetPassword() {
  if (!isReadyState.value) {
    showToast('Password reset session is blocked. Please restart.', 'error');
    return;
  }

  if (submitting.value) {
    return;
  }

  if (!email.value.trim()) {
    showToast('Missing student account. Please restart.', 'error');
    return;
  }

  if (resetCountdown.value <= 0) {
    showToast('This reset code has expired. Please request a new one.', 'error');
    return;
  }

  const code = formData.resetCode.trim();
  if (!/^\d{6}$/.test(code)) {
    showToast('Please enter a valid 6-digit reset code', 'error');
    return;
  }

  if (!isPasswordValid.value) {
    showToast('Password must be at least 8 characters', 'error');
    return;
  }

  if (!isConfirmPasswordValid.value) {
    showToast('Passwords do not match', 'error');
    return;
  }

  submitting.value = true;

  try {
    const response = await authStore.resetPassword(
      email.value.trim(),
      code,
      formData.password.trim()
    );
    clearPendingPasswordReset();
    showToast(response.message || 'Password reset successful. Please sign in.', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
      });
    }, 600);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Password reset failed, please try again';
    showToast(message, 'error');
  } finally {
    submitting.value = false;
  }
}

function goToLogin() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
  });
}

function restartPasswordReset() {
  const currentEmail = email.value.trim();
  const currentStudentId = extractStudentIdFromEmail(currentEmail);
  clearPendingPasswordReset();
  formData.resetCode = '';
  formData.password = '';
  formData.confirmPassword = '';
  const query = currentStudentId ? `?studentId=${encodeURIComponent(currentStudentId)}` : '';
  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.AUTH_FORGOT_PASSWORD)}${query}`,
  });
}

onLoad(() => {
  accessState.value = 'checking';

  const pending = getPendingPasswordResetStatus();

  if (!pending.state?.email) {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.AUTH_FORGOT_PASSWORD),
    });
    return;
  }

  email.value = pending.state.email;
  accessState.value = 'ready';
  startStateSyncTimer();
});

onUnmounted(() => {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
});
</script>

<template>
  <view class="page">
    <up-toast ref="toastRef" />
    <view class="ambient-glow" />

    <scroll-view class="page-scroll" scroll-y enhanced :bounces="false">
      <view class="page-inner">
        <!-- Header -->
        <view class="header">
          <section-label>Reset password</section-label>

          <view class="headline-wrap">
            <text class="headline">New </text>
            <text class="headline gradient-text">password</text>
          </view>

          <text class="subtitle">
            Enter the 6-digit code sent to {{ maskedStudentId }}@nuist.edu.cn and choose a new password.
          </text>
        </view>

        <!-- Blocked -->
        <view v-if="hasBlockedState" class="blocked-card">
          <text class="blocked-text">{{ blockMessage }}</text>
          <app-button variant="secondary" size="sm" @click="restartPasswordReset">
            <text class="blocked-btn-text">Start over</text>
          </app-button>
        </view>

        <!-- Timer / Expired -->
        <view v-if="!hasBlockedState && !isCheckingState" class="status-row">
          <view v-if="resetCountdown > 0" class="timer-badge">
            <view class="timer-dot" />
            <text class="timer-text">Code expires in {{ resetCountdown }}s</text>
          </view>
          <view v-else class="timer-badge timer-badge--expired">
            <text class="timer-text timer-text--expired">Code expired — request a new one</text>
          </view>
        </view>

        <!-- Form Card -->
        <app-card v-if="!isCheckingState && !hasBlockedState" variant="elevated" padding="lg">
          <view class="form">
            <!-- Reset Code -->
            <view class="field">
              <text class="field-label">Reset Code</text>
              <app-input
                :modelValue="formData.resetCode"
                @update:modelValue="formData.resetCode = $event"
                type="number"
                placeholder="Enter 6-digit code"
                :maxlength="6"
              >
                <template #prefix>
                  <app-icon :icon="Coupon01Icon" :size="20" />
                </template>
              </app-input>
            </view>

            <!-- New Password -->
            <view class="field">
              <text class="field-label">New Password</text>
              <app-input
                :modelValue="formData.password"
                @update:modelValue="formData.password = $event"
                type="text"
                :password="!isPasswordVisible"
                placeholder="At least 8 characters"
              >
                <template #prefix>
                  <app-icon :icon="SquareLock02Icon" :size="20" />
                </template>
                <template #suffix>
                  <view class="toggle-btn" @click.stop="isPasswordVisible = !isPasswordVisible">
                    <app-icon
                      :icon="ViewIcon"
                      :alt-icon="ViewOffSlashIcon"
                      :show-alt="!isPasswordVisible"
                      :size="20"
                    />
                  </view>
                </template>
              </app-input>
              <text v-if="formData.password && !isPasswordValid" class="validation-hint">
                Password must be at least 8 characters
              </text>
            </view>

            <!-- Confirm Password -->
            <view class="field">
              <text class="field-label">Confirm Password</text>
              <app-input
                :modelValue="formData.confirmPassword"
                @update:modelValue="formData.confirmPassword = $event"
                type="text"
                :password="!isConfirmVisible"
                placeholder="Re-enter your password"
              >
                <template #prefix>
                  <app-icon :icon="SquareLock02Icon" :size="20" />
                </template>
                <template #suffix>
                  <view class="toggle-btn" @click.stop="isConfirmVisible = !isConfirmVisible">
                    <app-icon
                      :icon="ViewIcon"
                      :alt-icon="ViewOffSlashIcon"
                      :show-alt="!isConfirmVisible"
                      :size="20"
                    />
                  </view>
                </template>
              </app-input>
              <text v-if="formData.confirmPassword && !isConfirmPasswordValid" class="validation-hint">
                Passwords do not match
              </text>
            </view>
          </view>

          <view class="actions">
            <app-button
              variant="primary"
              size="lg"
              :block="true"
              :loading="submitting"
              :disabled="!isFormValid"
              @click="resetPassword"
            >
              <text class="btn-label">Reset password</text>
            </app-button>

            <app-button
              variant="secondary"
              size="md"
              :block="true"
              :loading="sendingCode"
              :disabled="!canResendCode()"
              @click="resendCode"
            >
              <text class="btn-label-secondary">
                {{ countdown > 0 ? `Resend code in ${countdown}s` : 'Resend code' }}
              </text>
            </app-button>

            <app-button
              variant="ghost"
              size="md"
              :block="true"
              @click="goToLogin"
            >
              <text class="btn-label-ghost">← Back to login</text>
            </app-button>
          </view>
        </app-card>
      </view>
    </scroll-view>
  </view>
</template>

<style scoped>
.page {
  min-height: 100vh;
  background: var(--ds-background);
  position: relative;
  display: flex;
  flex-direction: column;
}

.ambient-glow {
  position: absolute;
  top: -160rpx;
  left: -120rpx;
  width: 480rpx;
  height: 480rpx;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(220, 38, 38, 0.05) 0%, transparent 70%);
  pointer-events: none;
}

.page-scroll {
  flex: 1;
}

.page-inner {
  padding: 140rpx 40rpx 80rpx;
  display: flex;
  flex-direction: column;
  gap: 28rpx;
  animation: ds-fade-in-up 0.7s cubic-bezier(0.16, 1, 0.3, 1) both;
}

/* ── Header ────────────────────────────────────────────── */
.header {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  margin-bottom: 4rpx;
}

.headline-wrap {
  display: flex;
  flex-direction: row;
  align-items: baseline;
  flex-wrap: wrap;
}

.headline {
  font-family: var(--ds-font-display);
  font-size: 64rpx;
  line-height: 1.15;
  color: var(--ds-foreground);
  letter-spacing: -0.02em;
}

.subtitle {
  font-size: 28rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.6;
}

/* ── Status ────────────────────────────────────────────── */
.status-row {
  display: flex;
  flex-direction: row;
}

.timer-badge {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  padding: 10rpx 20rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(220, 38, 38, 0.06);
  border: 2rpx solid rgba(220, 38, 38, 0.15);
}

.timer-badge--expired {
  background: #FEF2F2;
  border-color: rgba(220, 38, 38, 0.15);
}

.timer-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--ds-accent);
  animation: ds-pulse 2s infinite;
}

.timer-text {
  font-size: 24rpx;
  color: var(--ds-accent);
  font-weight: 500;
}

.timer-text--expired {
  color: var(--ds-error);
}

/* ── Blocked ───────────────────────────────────────────── */
.blocked-card {
  background: #FEF2F2;
  border: 2rpx solid rgba(220, 38, 38, 0.15);
  border-radius: var(--ds-radius-lg);
  padding: 32rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.blocked-text {
  font-size: 26rpx;
  color: var(--ds-error);
  line-height: 1.5;
}

.blocked-btn-text {
  color: var(--ds-foreground);
  font-weight: 500;
}

/* ── Form ──────────────────────────────────────────────── */
.form {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  margin-bottom: 32rpx;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.field-label {
  font-size: 24rpx;
  font-weight: 600;
  color: var(--ds-foreground);
}

.validation-hint {
  font-size: 22rpx;
  color: var(--ds-error);
}

.toggle-btn {
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ── Actions ───────────────────────────────────────────── */
.actions {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.btn-label {
  color: var(--ds-accent-foreground);
  font-weight: 600;
}

.btn-label-secondary {
  color: var(--ds-foreground);
  font-weight: 500;
}

.btn-label-ghost {
  color: var(--ds-muted-foreground);
  font-weight: 500;
}
</style>
