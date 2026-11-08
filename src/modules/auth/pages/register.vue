<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import AuthShell from '../components/auth-shell.vue';
import { useAuthStore } from '@/app/store/auth.store';
import { getPendingVerificationStatus, startPendingVerification } from '@/app/core/services/pending-verification.service';
import { getPendingPasswordResetStatus } from '@/app/core/services/pending-password-reset.service';
import {
  PHONE_COUNTRY_CODE_LABEL,
  PHONE_FORMAT_HINT,
  parsePhoneInput,
  toApiPhone,
} from '@/app/core/utils/phone';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const formRef = ref<any | null>(null);
const toastRef = ref<any | null>(null);
const submitting = ref(false);
const accountAlreadyExists = ref(false);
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
  phone: '',
});

function onPhoneInput(value: string) {
  formData.phone = (value ?? '').replace(/\D/g, '').slice(0, 13);
}

/**
 * u-input keeps its own innerValue, so updating the model alone leaves letters
 * visible in the field. `formatter` runs before the component writes back, which
 * is the only hook that keeps the displayed text and the model in agreement.
 */
function formatPhoneInput(value: string): string {
  return (value ?? '').replace(/\D/g, '').slice(0, 13);
}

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
      validator: (_rule: unknown, value: string) => /^\d{12}$/.test((value ?? '').trim()),
      message: 'Student ID must be exactly 12 digits',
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
  // Optional: empty is fine, but a filled field must parse into a usable number.
  phone: [
    {
      validator: (_rule: unknown, value: string) => !(value ?? '').trim() || parsePhoneInput(value).ok,
      message: PHONE_FORMAT_HINT,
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

function isExistingAccountError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return /database error|database operation failed/i.test(message);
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

  accountAlreadyExists.value = false;

  // Form validation (if form validation disabled, fallback to basic checks)
  const isValid = await formRef.value?.validate?.();
  if (!isValid) {
    return; // Form component will show toast errors
  }

  const studentId = formData.studentId.trim();
  if (!/^\d{12}$/.test(studentId)) {
    showToast('Student ID must be exactly 12 digits', 'error');
    return;
  }
  const email = toStudentEmail(studentId);

  // Registration does not enforce the 14-character rule server-side, so a bad
  // number would be stored as-is and silently never receive SMS. Validate here.
  const rawPhone = formData.phone.trim();
  let phone: string | null = null;
  if (rawPhone) {
    const parsed = parsePhoneInput(rawPhone);
    if (!parsed.ok) {
      showToast(parsed.message, 'error');
      return;
    }
    phone = toApiPhone(rawPhone);
    if (!phone) {
      showToast(parsed.message || PHONE_FORMAT_HINT, 'error');
      return;
    }
  }

  submitting.value = true;

  try {
    await authStore.registerStudent({
      email,
      password: formData.password,
      name: formData.name.trim(),
      student_id: studentId,
      department: formData.department,
      year: Number(formData.year),
      // Omit entirely when the student left it blank.
      ...(phone ? { phone } : {}),
    });

    startPendingVerification(email);
    pendingVerificationStudentId.value = studentId;

    showToast('Account created. Enter the verification code sent to your student email.', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: buildVerifyEmailUrl(studentId),
      });
    }, 500);
  } catch (error) {
    if (isExistingAccountError(error)) {
      accountAlreadyExists.value = true;
      return;
    }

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

function goToForgotPassword() {
  const studentId = formData.studentId.trim();
  const query = studentId ? `?studentId=${encodeURIComponent(studentId)}` : '';
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.AUTH_FORGOT_PASSWORD)}${query}`,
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
  <AuthShell title="Student Registration" subtitle="Create your account to join campus activities">
    <up-toast ref="toastRef" />

    <view v-if="pendingPasswordResetStudentId" class="password-reset-reminder">
      <text class="password-reset-reminder-text">Password reset is pending for student ID {{ pendingPasswordResetStudentId }}. Continue resetting your password.</text>
      <up-button size="small" plain @click="continuePasswordReset">Continue password reset</up-button>
    </view>

    <up-popup v-model:show="accountAlreadyExists" mode="center" round="16" closeable>
      <view class="account-exists-reminder">
        <text class="account-exists-reminder-text">You already have an account with this student ID. Sign in or reset your password to continue.</text>
        <up-button size="small" type="primary" @click="goToLogin">Sign in</up-button>
        <up-button size="small" plain @click="goToForgotPassword">Forgot your password?</up-button>
      </view>
    </up-popup>

    <view v-if="hasPendingVerification" class="verify-reminder">
      <text class="verify-reminder-text">Verification is still pending for student ID {{ pendingVerificationStudentId }}. You can continue from the verify page.</text>
      <up-button size="small" plain @click="goToVerifyEmail">Go to verify page</up-button>
    </view>

    <up-form ref="formRef" :model="formData" :rules="rules" labelPosition="top">
        <up-form-item label="Student ID" prop="studentId" required>
          <up-input
            v-model="formData.studentId"
            type="text"
            inputType="number"
            maxlength="12"
            clearable
            placeholder="Enter your student ID"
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

        <up-form-item label="Phone Number (optional)" prop="phone">
          <view class="phone-field">
            <view class="phone-input-row">
              <view class="phone-prefix">
                <text class="phone-prefix-text">{{ PHONE_COUNTRY_CODE_LABEL }}</text>
              </view>
              <up-input
                :modelValue="formData.phone"
                type="text"
                inputType="number"
                maxlength="13"
                clearable
                placeholder="15301593392"
                border="surround"
                customStyle="flex: 1;"
                :formatter="formatPhoneInput"
                @update:modelValue="onPhoneInput"
              />
            </view>
            <text class="phone-field-hint">
              If you want to receive important notifications by SMS, please add your phone number.
            </text>
          </view>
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
  </AuthShell>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.verify-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: rgba($info, 0.12);
  border: 1px solid rgba($info, 0.5);
}

.verify-reminder-text {
  color: $text-primary;
  font-size: 24rpx;
  line-height: 1.4;
}

.password-reset-reminder {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 20rpx;
  background: rgba($warning, 0.12);
  border: 1px solid rgba($warning, 0.5);
}

.password-reset-reminder-text {
  color: $text-primary;
  font-size: 24rpx;
  line-height: 1.4;
}

.account-exists-reminder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  width: 620rpx;
  max-width: calc(100vw - 80rpx);
  padding: 20rpx;
  box-sizing: border-box;
  border-radius: 20rpx;
  background: rgba($warning, 0.12);
  border: 1px solid rgba($warning, 0.5);
}

.account-exists-reminder-text {
  color: $text-primary;
  font-size: 24rpx;
  line-height: 1.4;
  text-align: center;
}

.phone-field {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  width: 100%;
}

.phone-input-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  width: 100%;
}

.phone-prefix {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  height: 70rpx;
  padding: 0 20rpx;
  border: 1px solid $divider;
  border-radius: 10rpx;
  background: #f7f7f8;
}

.phone-prefix-text {
  color: $text-primary;
  font-size: 26rpx;
  font-weight: 700;
}

.phone-field-hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 21rpx;
  line-height: 1.4;
}
</style>