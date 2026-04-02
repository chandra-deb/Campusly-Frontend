<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  ArrowRight01Icon,
  Building02Icon,
  CapRoundIcon,
  SquareLock02Icon,
  StudentCardIcon,
  UserIcon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import {
  getPendingVerificationStatus,
  startPendingVerification,
} from '@/app/core/services/pending-verification.service';
import { getPendingPasswordResetStatus } from '@/app/core/services/pending-password-reset.service';
import loginBackground from '@/static/login-background.png';

const authStore = useAuthStore();

const submitting = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const pendingVerificationStudentId = ref('');
const pendingPasswordResetStudentId = ref('');
const passwordVisible = ref(false);
const confirmPasswordVisible = ref(false);

const hasPendingVerification = computed(() =>
  Boolean(pendingVerificationStudentId.value),
);

const departmentOptions = [
  { text: 'Computer Science & Technology', value: 'CST' },
  { text: 'Internation Economics and Trade', value: 'IET' },
  { text: 'Artificial Intelligence', value: 'AI' },
  { text: 'Electronic Information Engineering', value: 'EIE' },
  { text: 'Others', value: 'OTHERS' },
] as const;

const yearOptions = [
  { text: 'Year 1', value: '1' },
  { text: 'Year 2', value: '2' },
  { text: 'Year 3', value: '3' },
  { text: 'Year 4', value: '4' },
] as const;

const departmentPickerOpen = ref(false);
const yearPickerOpen = ref(false);

const departmentColumns = [departmentOptions.map((d) => ({ ...d }))];
const yearColumns = [yearOptions.map((y) => ({ ...y }))];
const departmentPickerValue = ref<string[]>([]);
const yearPickerValue = ref<string[]>(['1']);

const formData = reactive({
  studentId: '',
  name: '',
  department: '',
  year: '1',
  password: '',
  confirmPassword: '',
});

watch(departmentPickerValue, (value) => {
  formData.department = value?.[0] ?? '';
}, { deep: true });

watch(yearPickerValue, (value) => {
  formData.year = value?.[0] ?? '';
}, { deep: true });

const departmentLabel = computed(() => {
  if (!formData.department) return '';
  return departmentOptions.find((d) => d.value === formData.department)?.text ?? '';
});

const yearLabel = computed(() => {
  if (!formData.year) return '';
  return yearOptions.find((y) => y.value === formData.year)?.text ?? '';
});

function extractStudentIdFromEmail(email: string): string {
  const match = /^(\d+)@nuist\.edu\.cn$/i.exec(email.trim());
  return match?.[1] ?? '';
}

function toStudentEmail(id: string): string {
  return `${id.trim()}@nuist.edu.cn`;
}

function buildVerifyEmailUrl(studentId: string): string {
  const route = toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL);
  return `${route}?studentId=${encodeURIComponent(studentId)}`;
}

function hydratePendingHint() {
  const pending = getPendingVerificationStatus();
  pendingVerificationStudentId.value = extractStudentIdFromEmail(pending.state?.email ?? '');
  const passwordResetPending = getPendingPasswordResetStatus();
  pendingPasswordResetStudentId.value = extractStudentIdFromEmail(passwordResetPending.state?.email ?? '');
}

function validate(): string | null {
  const id = formData.studentId.trim();
  if (!/^\d{5,50}$/.test(id)) return 'Student ID must be 5–50 digits';

  const name = formData.name.trim();
  if (name.length < 2 || name.length > 100) return 'Name must be 2–100 characters';

  if (!departmentOptions.some((d) => d.value === formData.department))
    return 'Please select a department';

  if (!yearOptions.some((y) => y.value === formData.year))
    return 'Please select your year';

  if (formData.password.length < 8 || formData.password.length > 72)
    return 'Password must be 8–72 characters';

  if (!/[A-Za-z]/.test(formData.password) || !/\d/.test(formData.password))
    return 'Password must include letters and numbers';

  if (formData.confirmPassword !== formData.password)
    return 'Passwords do not match';

  return null;
}

async function submitRegister() {
  if (submitting.value) return;

  const err = validate();
  if (err) {
    errorMessage.value = err;
    return;
  }

  const studentId = formData.studentId.trim();
  const email = toStudentEmail(studentId);

  submitting.value = true;
  errorMessage.value = '';

  try {
    await authStore.registerStudent({
      email,
      password: formData.password,
      name: formData.name.trim(),
      student_id: studentId,
      department: formData.department,
      year: Number(formData.year),
    });

    startPendingVerification(email);
    pendingVerificationStudentId.value = studentId;

    successMessage.value = 'Account created! Redirecting to verification…';

    setTimeout(() => {
      uni.redirectTo({ url: buildVerifyEmailUrl(studentId) });
    }, 600);
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Registration failed, please try again';
  } finally {
    submitting.value = false;
  }
}

function goToLogin() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.AUTH_LOGIN) });
}

function goToVerifyEmail() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL) });
}

function continuePasswordReset() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.AUTH_RESET_PASSWORD) });
}

function openDepartmentPicker() {
  departmentPickerOpen.value = true;
}

function onDepartmentConfirm(e: any) {
  const val = e?.value;
  if (Array.isArray(val) && val.length > 0) {
    departmentPickerValue.value = [val[0].value ?? val[0]];
  }
  departmentPickerOpen.value = false;
}

function onDepartmentCancel() {
  departmentPickerOpen.value = false;
}

function openYearPicker() {
  yearPickerOpen.value = true;
}

function onYearConfirm(e: any) {
  const val = e?.value;
  if (Array.isArray(val) && val.length > 0) {
    yearPickerValue.value = [val[0].value ?? val[0]];
  }
  yearPickerOpen.value = false;
}

function onYearCancel() {
  yearPickerOpen.value = false;
}

onLoad((options) => {
  const rawStudentId = typeof options?.studentId === 'string' ? options.studentId : '';
  const queryStudentId = decodeURIComponent(rawStudentId || '').trim();
  if (queryStudentId) {
    formData.studentId = queryStudentId;
  } else {
    const legacyRawEmail = typeof options?.email === 'string' ? options.email : '';
    const legacyEmail = decodeURIComponent(legacyRawEmail || '').trim();
    const legacyMatch = /^(\d+)@nuist\.edu\.cn$/i.exec(legacyEmail);
    if (legacyMatch?.[1]) {
      formData.studentId = legacyMatch[1];
    }
  }

  hydratePendingHint();
});
</script>

<template>
  <view class="page">
    <view class="page-hero">
      <view class="page-hero__image" :style="{ backgroundImage: `url(${loginBackground})` }" />
      <view class="page-hero__fade" />
    </view>

    <view class="ambient-glow" />

    <scroll-view class="page-scroll" scroll-y enhanced :bounces="false">
      <view class="page-inner">
        <!-- Header -->
        <view class="header">
          <section-label :pulse="true">Create account</section-label>

          <view class="headline-wrap">
            <text class="headline">Get</text>
            <text class="headline gradient-text">started</text>
          </view>

          <text class="subtitle">Register with your student ID to access activities and track your progress.</text>
        </view>

        <!-- Alerts -->
        <view v-if="pendingPasswordResetStudentId" class="alert alert--warning">
          <view class="alert-left">
            <view class="alert-dot alert-dot--warning" />
            <text class="alert-text">Password reset pending for {{ pendingPasswordResetStudentId }}</text>
          </view>
          <text class="alert-action" @click="continuePasswordReset">Continue →</text>
        </view>

        <view v-if="hasPendingVerification" class="alert alert--info">
          <view class="alert-left">
            <view class="alert-dot alert-dot--info" />
            <text class="alert-text">Verification pending for {{ pendingVerificationStudentId }}</text>
          </view>
          <text class="alert-action" @click="goToVerifyEmail">Continue →</text>
        </view>

        <!-- Form Card -->
        <app-card variant="elevated" padding="lg">
          <view class="form">
            <!-- Student ID -->
            <view class="field">
              <text class="field-label">Student ID</text>
              <app-input
                :modelValue="formData.studentId"
                @update:modelValue="formData.studentId = $event"
                type="number"
                placeholder="Enter your student ID"
                :maxlength="50"
              >
                <template #prefix>
                  <app-icon :icon="StudentCardIcon" :size="20" />
                </template>
              </app-input>
            </view>

            <!-- Full Name -->
            <view class="field">
              <text class="field-label">Full Name</text>
              <app-input
                :modelValue="formData.name"
                @update:modelValue="formData.name = $event"
                type="text"
                placeholder="Enter your full name"
                :maxlength="100"
              >
                <template #prefix>
                  <app-icon :icon="UserIcon" :size="20" />
                </template>
              </app-input>
            </view>

            <!-- Department -->
            <view class="field">
              <text class="field-label">Department</text>
              <view class="picker-trigger" @click="openDepartmentPicker">
                <view class="picker-icon">
                  <app-icon :icon="Building02Icon" :size="20" />
                </view>
                <text :class="['picker-text', !departmentLabel && 'picker-text--placeholder']">
                  {{ departmentLabel || 'Select your department' }}
                </text>
                <app-icon :icon="ArrowRight01Icon" :size="18" />
              </view>
            </view>

            <!-- Year -->
            <view class="field">
              <text class="field-label">Academic Year</text>
              <view class="picker-trigger" @click="openYearPicker">
                <view class="picker-icon">
                  <app-icon :icon="CapRoundIcon" :size="20" />
                </view>
                <text :class="['picker-text', !yearLabel && 'picker-text--placeholder']">
                  {{ yearLabel || 'Select your year' }}
                </text>
                <app-icon :icon="ArrowRight01Icon" :size="18" />
              </view>
            </view>

            <!-- Password -->
            <view class="field">
              <text class="field-label">Password</text>
              <app-input
                :modelValue="formData.password"
                @update:modelValue="formData.password = $event"
                type="text"
                :password="!passwordVisible"
                placeholder="At least 8 characters"
                :maxlength="72"
              >
              <template #prefix>
                <app-icon :icon="SquareLock02Icon" :size="20" />
              </template>
              <template #suffix>
                <view class="toggle-btn" @click.stop="passwordVisible = !passwordVisible">
                  <app-icon
                    :icon="ViewIcon"
                    :alt-icon="ViewOffSlashIcon"
                    :show-alt="!passwordVisible"
                    :size="20"
                  />
                </view>
              </template>
              </app-input>
            </view>

            <!-- Confirm Password -->
            <view class="field">
              <text class="field-label">Confirm Password</text>
              <app-input
                :modelValue="formData.confirmPassword"
                @update:modelValue="formData.confirmPassword = $event"
                type="text"
                :password="!confirmPasswordVisible"
                placeholder="Re-enter your password"
                :maxlength="72"
              >
              <template #prefix>
                <app-icon :icon="SquareLock02Icon" :size="20" />
              </template>
              <template #suffix>
                <view class="toggle-btn" @click.stop="confirmPasswordVisible = !confirmPasswordVisible">
                  <app-icon
                    :icon="ViewIcon"
                    :alt-icon="ViewOffSlashIcon"
                    :show-alt="!confirmPasswordVisible"
                    :size="20"
                  />
                </view>
              </template>
              </app-input>
            </view>
          </view>

          <!-- Error / Success -->
          <view v-if="errorMessage" class="message-box message-box--error">
            <text class="message-text message-text--error">{{ errorMessage }}</text>
          </view>

          <view v-if="successMessage" class="message-box message-box--success">
            <text class="message-text message-text--success">{{ successMessage }}</text>
          </view>

          <!-- Submit -->
          <app-button
            variant="primary"
            size="lg"
            :block="true"
            :loading="submitting"
            @click="submitRegister"
          >
            <text class="btn-label">Create account</text>
          </app-button>
        </app-card>

        <!-- Footer -->
        <view class="footer">
          <text class="footer-text">Already have an account?</text>
          <text class="footer-link" @click="goToLogin">Sign in</text>
        </view>
      </view>
    </scroll-view>

    <!-- Pickers -->
    <up-picker
      :show="departmentPickerOpen"
      :columns="departmentColumns"
      keyName="text"
      @confirm="onDepartmentConfirm"
      @cancel="onDepartmentCancel"
      @close="onDepartmentCancel"
    />

    <up-picker
      :show="yearPickerOpen"
      :columns="yearColumns"
      keyName="text"
      @confirm="onYearConfirm"
      @cancel="onYearCancel"
      @close="onYearCancel"
    />
  </view>
</template>

<style scoped>
.page {
  min-height: 100vh;
  background: var(--ds-background);
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.page-hero {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 980rpx;
  overflow: hidden;
  pointer-events: none;
}

.page-hero__image,
.page-hero__fade {
  position: absolute;
  inset: 0;
}

.page-hero__image {
  background-size: cover;
  background-position: center 18%;
  transform: scale(1.04);
}

.page-hero__fade {
  background:
    linear-gradient(180deg, rgba(127, 29, 29, 0.18) 0%, rgba(127, 29, 29, 0.08) 14%, rgba(250, 250, 250, 0.06) 32%, rgba(250, 250, 250, 0.42) 58%, rgba(250, 250, 250, 0.82) 78%, var(--ds-background) 100%);
}

.ambient-glow {
  position: absolute;
  top: -160rpx;
  left: -160rpx;
  width: 500rpx;
  height: 500rpx;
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
  position: relative;
  padding: 24rpx 20rpx 18rpx;
}

.header::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 32rpx;
  background:
    linear-gradient(180deg, rgba(255, 252, 252, 0.94) 0%, rgba(255, 252, 252, 0.88) 62%, rgba(255, 252, 252, 0.6) 100%);
  border: 1rpx solid rgba(255, 255, 255, 0.72);
  box-shadow: 0 14rpx 34rpx rgba(127, 29, 29, 0.08);
  backdrop-filter: blur(14px);
  pointer-events: none;
}

.header > * {
  position: relative;
  z-index: 1;
}

.headline-wrap {
  display: flex;
  flex-direction: row;
  align-items: baseline;
  flex-wrap: wrap;
  column-gap: 12rpx;
}

.headline {
  font-family: var(--ds-font-display);
  font-size: 68rpx;
  line-height: 1.15;
  color: var(--ds-foreground);
  letter-spacing: -0.01em;
  text-shadow: 0 2rpx 10rpx rgba(255, 255, 255, 0.22);
}

.subtitle {
  font-size: 24rpx;
  color: #334155;
  line-height: 1.55;
  font-weight: 500;
  max-width: 560rpx;
}

/* ── Alerts ────────────────────────────────────────────── */
.alert {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 20rpx 24rpx;
  border-radius: var(--ds-radius-md);
  gap: 16rpx;
}

.alert--warning {
  background: #FFFBEB;
  border: 2rpx solid rgba(245, 158, 11, 0.2);
}

.alert--info {
  background: rgba(220, 38, 38, 0.05);
  border: 2rpx solid rgba(220, 38, 38, 0.15);
}

.alert-left {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 12rpx;
  flex: 1;
}

.alert-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.alert-dot--warning {
  background: var(--ds-warning);
}

.alert-dot--info {
  background: var(--ds-accent);
}

.alert-text {
  font-size: 24rpx;
  color: var(--ds-foreground);
}

.alert-action {
  font-size: 24rpx;
  font-weight: 600;
  color: var(--ds-accent);
  flex-shrink: 0;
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
  letter-spacing: 0.01em;
}

.toggle-btn {
  width: 48rpx;
  height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ── Picker Trigger ────────────────────────────────────── */
.picker-trigger {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 104rpx;
  background: var(--ds-card);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-md);
  padding: 0 28rpx;
  gap: 16rpx;
  cursor: pointer;
}

.picker-trigger:active {
  background: var(--ds-muted);
}

.picker-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36rpx;
}

.picker-text {
  flex: 1;
  font-size: 28rpx;
  color: var(--ds-foreground);
}

.picker-text--placeholder {
  color: var(--ds-muted-foreground);
}

/* ── Messages ──────────────────────────────────────────── */
.message-box {
  border-radius: var(--ds-radius-sm);
  padding: 16rpx 20rpx;
  margin-bottom: 24rpx;
}

.message-box--error {
  background: #FEF2F2;
  border: 2rpx solid rgba(220, 38, 38, 0.15);
}

.message-box--success {
  background: #F0FDF4;
  border: 2rpx solid rgba(34, 197, 94, 0.2);
}

.message-text--error {
  font-size: 24rpx;
  color: var(--ds-error);
}

.message-text--success {
  font-size: 24rpx;
  color: var(--ds-success);
}

/* ── Button ────────────────────────────────────────────── */
.btn-label {
  color: var(--ds-accent-foreground);
  font-weight: 600;
}

/* ── Footer ────────────────────────────────────────────── */
.footer {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  padding: 16rpx 0 40rpx;
}

.footer-text {
  font-size: 28rpx;
  color: var(--ds-muted-foreground);
}

.footer-link {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-accent);
}
</style>
