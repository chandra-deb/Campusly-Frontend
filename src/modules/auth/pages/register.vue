<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { getPendingVerificationStatus, startPendingVerification } from '@/app/core/services/pending-verification.service';
import { getPendingPasswordResetStatus } from '@/app/core/services/pending-password-reset.service';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const formRef = ref<any | null>(null);
const toastRef = ref<any | null>(null);
const submitting = ref(false);
const pendingVerificationStudentId = ref('');
const pendingPasswordResetStudentId = ref('');

const hasPendingVerification = computed(() => Boolean(pendingVerificationStudentId.value));

const departmentOptions = [
  { text: 'Computer Science & Technology', value: 'CST' },
  { text: 'Internation Economics and Trade', value: 'IET' },
  { text: 'Artificial Intelligence', value: 'AI' },
  { text: 'Electronic Information Engineering', value: 'EIE' },
  { text: 'Others', value: 'OTHERS' },
] as const;

const departmentColumns = [departmentOptions];
const departmentPickerValue = ref<string[]>([]);

const yearOptions = [
  { text: '1', value: '1' },
  { text: '2', value: '2' },
  { text: '3', value: '3' },
  { text: '4', value: '4' },
] as const;

const yearColumns = [yearOptions];
const yearPickerValue = ref<string[]>(['1']);

const formData = reactive({
  studentId: '',
  name: '',
  department: '',
  year: '1',
  password: '',
  confirmPassword: '',
});

watch(
  departmentPickerValue,
  (value) => {
    formData.department = value?.[0] ?? '';
  },
  { deep: true }
);

watch(
  yearPickerValue,
  (value) => {
    formData.year = value?.[0] ?? '';
  },
  { deep: true }
);

const rules = {
  studentId: [
    {
      required: true,
      message: 'Please enter your student ID',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule: unknown, value: string) => /^\d+$/.test((value ?? '').trim()),
      message: 'Student ID must contain numbers only',
      trigger: ['blur', 'change'],
    },
  ],
  name: [
    {
      required: true,
      message: 'Please enter your full name',
      trigger: ['blur', 'change'],
    },
    {
      min: 2,
      max: 255,
      message: 'Name length must be 2-255 characters',
      trigger: ['blur', 'change'],
    },
  ],
  department: [
    {
      required: true,
      message: 'Please select your department',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule: unknown, value: string) => departmentOptions.some((option) => option.value === value),
      message: 'Please select a valid department',
      trigger: ['blur', 'change'],
    },
  ],
  year: [
    {
      required: true,
      message: 'Please select current year',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule: unknown, value: string) => yearOptions.some((option) => option.value === value),
      message: 'Please select a valid year (1-4)',
      trigger: ['blur', 'change'],
    },
  ],
  password: [
    {
      required: true,
      message: 'Please enter your password',
      trigger: ['blur', 'change'],
    },
    {
      min: 8,
      message: 'Password must be at least 8 characters',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule: unknown, value: string) => /[A-Za-z]/.test(value ?? '') && /\d/.test(value ?? ''),
      message: 'Password must include letters and numbers',
      trigger: ['blur', 'change'],
    },
  ],
  confirmPassword: [
    {
      required: true,
      message: 'Please confirm your password',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule: unknown, value: string) => value === formData.password,
      message: 'Passwords do not match',
      trigger: ['blur', 'change'],
    },
  ],
};

function showToast(message: string, type: ToastType = 'default') {
  toastRef.value?.show?.({
    type,
    message,
  });
}

function extractStudentIdFromEmail(email: string): string {
  const match = /^(\d+)@nuist\.edu\.cn$/i.exec(email.trim());
  return match?.[1] ?? '';
}

function toStudentEmail(id: string): string {
  return `${id.trim()}@nuist.edu.cn`;
}

function buildVerifyEmailUrl(studentId: string): string {
  const route = toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL);
  const params = `studentId=${encodeURIComponent(studentId)}`;
  return `${route}?${params}`;
}

function hydratePendingHint() {
  const pending = getPendingVerificationStatus();
  pendingVerificationStudentId.value = extractStudentIdFromEmail(pending.state?.email ?? '');
  const passwordResetPending = getPendingPasswordResetStatus();
  pendingPasswordResetStudentId.value = extractStudentIdFromEmail(passwordResetPending.state?.email ?? '');
}

async function submitRegister() {
  if (submitting.value) {
    return;
  }

  // Form validation (if form validation disabled, fallback to basic checks)
  const isValid = await formRef.value?.validate?.();
  if (!isValid) {
    return; // Form component will show toast errors
  }

  const studentId = formData.studentId.trim();
  if (!/^\d+$/.test(studentId)) {
    showToast('Student ID must contain numbers only', 'error');
    return;
  }
  const email = toStudentEmail(studentId);

  submitting.value = true;

  try {
    await authStore.registerStudent({
      email,
      password: formData.password,
      name: formData.name.trim(),
      student_id: studentId,
      department: formData.department,
      year: Number(formData.year),
    });

    // TODO: Temporarily redirecting to login page instead of verification
    // Previous implementation (to be re-enabled later):
    // startPendingVerification(email);
    // pendingVerificationStudentId.value = studentId;
    // showToast('Account created. Enter the verification code sent to your student email.', 'success');
    // setTimeout(() => {
    //   uni.redirectTo({
    //     url: buildVerifyEmailUrl(studentId),
    //   });
    // }, 500);

    showToast('Account created. You can now log in.', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
      });
    }, 500);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Registration failed, please try again';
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

function goToVerifyEmail() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL),
  });
}

function continuePasswordReset() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.AUTH_RESET_PASSWORD),
  });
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
  <view class="register-page">
    <up-toast ref="toastRef" />

    <view class="register-card">
      <text class="register-title">Student Registration</text>
      <text class="register-subtitle">Create your account first. We will send a verification code to your student email.</text>

      <view v-if="pendingPasswordResetStudentId" class="password-reset-reminder">
        <text class="password-reset-reminder-text">Password reset is pending for student ID {{ pendingPasswordResetStudentId }}. Continue resetting your password.</text>
        <up-button size="small" plain @click="continuePasswordReset">Continue password reset</up-button>
      </view>

      <view v-if="hasPendingVerification" class="verify-reminder">
        <text class="verify-reminder-text">Verification is still pending for student ID {{ pendingVerificationStudentId }}. You can continue from the verify page.</text>
        <up-button size="small" plain @click="goToVerifyEmail">Go to verify page</up-button>
      </view>

      <up-form ref="formRef" :model="formData" :rules="rules" errorType="toast" labelPosition="top">
        <up-form-item label="Student ID" prop="studentId" required>
          <up-input
            v-model="formData.studentId"
            type="number"
            clearable
            placeholder="e.g. 2023123456"
            border="surround"
          />
        </up-form-item>

        <up-form-item label="Full Name" prop="name" required>
          <up-input
            v-model="formData.name"
            type="text"
            clearable
            placeholder="Your full name"
            border="surround"
          />
        </up-form-item>

        <up-form-item label="Department" prop="department" required>
          <up-picker
            v-model="departmentPickerValue"
            hasInput
            :columns="departmentColumns"
            keyName="text"
            valueName="value"
            title="Select Department"
            placeholder="Select your department"
            :inputProps="{ readonly: true, border: 'surround' }"
          />
        </up-form-item>

        <up-form-item label="Academic Year (1-4)" prop="year" required>
          <up-picker
            v-model="yearPickerValue"
            hasInput
            :columns="yearColumns"
            keyName="text"
            valueName="value"
            title="Select Academic Year"
            placeholder="Select your year"
            :inputProps="{ readonly: true, border: 'surround' }"
          />
        </up-form-item>

        <up-form-item label="Password" prop="password" required>
          <up-input
            v-model="formData.password"
            type="password"
            clearable
            placeholder="At least 8 chars with letters and numbers"
            border="surround"
          />
        </up-form-item>

        <up-form-item label="Confirm Password" prop="confirmPassword" required>
          <up-input
            v-model="formData.confirmPassword"
            type="password"
            clearable
            placeholder="Re-enter password"
            border="surround"
          />
        </up-form-item>
      </up-form>

      <up-button type="primary" :loading="submitting" @click="submitRegister">Create account and continue</up-button>
      <up-button plain :disabled="submitting" @click="goToLogin">Back to login</up-button>
    </view>
  </view>
</template>

<style scoped>
.register-page {
  min-height: 100vh;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 32rpx;
  background: linear-gradient(180deg, #eef6ff 0%, #f8fbff 60%, #ffffff 100%);
}

.register-card {
  width: 100%;
  max-width: 700rpx;
  background: #ffffff;
  border-radius: 28rpx;
  padding: 36rpx;
  box-shadow: 0 14rpx 40rpx rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.register-title {
  font-size: 38rpx;
  font-weight: 700;
  color: #0f172a;
}

.register-subtitle {
  font-size: 24rpx;
  color: #475569;
}

.verify-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
}

.verify-reminder-text {
  color: #1e3a8a;
  font-size: 24rpx;
  line-height: 1.4;
}

.password-reset-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: #fef3c7;
  border: 1px solid #fcd34d;
}

.password-reset-reminder-text {
  color: #92400e;
  font-size: 24rpx;
  line-height: 1.4;
}
</style>