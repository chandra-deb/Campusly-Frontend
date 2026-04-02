<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { StudentCardIcon } from '@hugeicons/core-free-icons';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { startPendingPasswordReset, clearPendingPasswordReset } from '@/app/core/services/pending-password-reset.service';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const toastRef = ref<any>(null);
const submitting = ref(false);
const studentId = ref('');

function toStudentEmail(id: string): string {
  return `${id.trim()}@nuist.edu.cn`;
}

const isFormValid = computed(() => {
  const value = studentId.value.trim();
  return /^\d+$/.test(value);
});

function showToast(message: string, type: ToastType = 'default') {
  toastRef.value?.show({
    type,
    message,
  });
}

async function requestResetCode() {
  if (submitting.value) {
    return;
  }

  const id = studentId.value.trim();
  if (!id) {
    showToast('Please enter your student ID', 'error');
    return;
  }

  if (!/^\d+$/.test(id)) {
    showToast('Student ID must contain numbers only', 'error');
    return;
  }

  const email = toStudentEmail(id);

  submitting.value = true;

  try {
    await authStore.forgotPassword(email);
    startPendingPasswordReset(email);
    showToast('If this student account is registered, a reset code has been sent', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: toPageUrl(APP_ROUTES.AUTH_RESET_PASSWORD),
      });
    }, 600);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to request reset code, please try again';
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

onLoad((options) => {
  clearPendingPasswordReset();
  const rawStudentId = typeof options?.studentId === 'string' ? options.studentId : '';
  if (rawStudentId) {
    try {
      studentId.value = decodeURIComponent(rawStudentId);
    } catch {
      studentId.value = rawStudentId;
    }
    return;
  }

  const legacyRawEmail = typeof options?.email === 'string' ? options.email : '';
  if (legacyRawEmail) {
    const decoded = decodeURIComponent(legacyRawEmail);
    const match = /^(\d+)@nuist\.edu\.cn$/i.exec(decoded.trim());
    if (match?.[1]) {
      studentId.value = match[1];
    }
  }
});

onUnmounted(() => {
  // Clean up if needed
});
</script>

<template>
  <view class="page">
    <up-toast ref="toastRef" />
    <view class="ambient-glow" />

    <view class="page-inner">
      <!-- Header -->
      <view class="header">
        <section-label>Password reset</section-label>

        <view class="headline-wrap">
          <text class="headline">Forgot your </text>
          <text class="headline gradient-text">password?</text>
        </view>

        <text class="subtitle">Enter your student ID and we'll send you a code to reset your password.</text>
      </view>

      <!-- Form Card -->
      <app-card variant="elevated" padding="lg">
        <view class="form">
          <view class="field">
            <text class="field-label">Student ID</text>
            <app-input
              :modelValue="studentId"
              @update:modelValue="studentId = $event"
              type="number"
              placeholder="Enter your student ID"
            >
              <template #prefix>
                <app-icon :icon="StudentCardIcon" :size="20" />
              </template>
            </app-input>
          </view>
        </view>

        <view class="actions">
          <app-button
            variant="primary"
            size="lg"
            :block="true"
            :loading="submitting"
            :disabled="!isFormValid || submitting"
            @click="requestResetCode"
          >
            <text class="btn-label">Send reset code</text>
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
  </view>
</template>

<style scoped>
.page {
  min-height: 100vh;
  background: var(--ds-background);
  position: relative;
}

.ambient-glow {
  position: absolute;
  top: -120rpx;
  right: -80rpx;
  width: 400rpx;
  height: 400rpx;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(220, 38, 38, 0.05) 0%, transparent 70%);
  pointer-events: none;
}

.page-inner {
  padding: 160rpx 40rpx 80rpx;
  display: flex;
  flex-direction: column;
  gap: 32rpx;
  animation: ds-fade-in-up 0.7s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.header {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  margin-bottom: 8rpx;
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

.form {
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

.actions {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.btn-label {
  color: var(--ds-accent-foreground);
  font-weight: 600;
}

.btn-label-ghost {
  color: var(--ds-muted-foreground);
  font-weight: 500;
}
</style>
