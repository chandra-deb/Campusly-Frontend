<script setup lang="ts">
import { reactive, ref } from 'vue';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';

type ToastType = 'default' | 'error' | 'success' | 'loading';

const authStore = useAuthStore();

const formRef = ref<any>(null);
const toastRef = ref<any>(null);
const submitting = ref(false);

const formData = reactive({
  email: '',
  name: '',
  studentId: '',
  department: '',
  year: '1',
  phone: '',
  password: '',
  confirmPassword: '',
});

const rules = {
  email: [
    {
      required: true,
      message: 'Please enter your student email',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule: unknown, value: string) => /^\d+@nuist\.edu\.cn$/i.test((value ?? '').trim()),
      message: 'Use NUIST email format: numbers@nuist.edu.cn',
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
  studentId: [
    {
      required: true,
      message: 'Please enter your student ID',
      trigger: ['blur', 'change'],
    },
    {
      min: 5,
      max: 50,
      message: 'Student ID length must be 5-50 characters',
      trigger: ['blur', 'change'],
    },
  ],
  department: [
    {
      required: true,
      message: 'Please enter your department',
      trigger: ['blur', 'change'],
    },
    {
      min: 2,
      max: 255,
      message: 'Department length must be 2-255 characters',
      trigger: ['blur', 'change'],
    },
  ],
  year: [
    {
      required: true,
      message: 'Please enter current year',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule: unknown, value: string) => {
        const year = Number(value);
        return Number.isInteger(year) && year >= 1 && year <= 10;
      },
      message: 'Year must be an integer between 1 and 10',
      trigger: ['blur', 'change'],
    },
  ],
  phone: [
    {
      required: true,
      message: 'Please enter your phone number',
      trigger: ['blur', 'change'],
    },
    {
      min: 3,
      max: 20,
      message: 'Phone length must be 3-20 characters',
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
  toastRef.value?.show({
    type,
    message,
  });
}

function buildVerifyEmailUrl(email: string): string {
  const route = toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL);
  const params = `email=${encodeURIComponent(email)}&cooldown=60`;
  return `${route}?${params}`;
}

async function submitRegister() {
  if (submitting.value) {
    return;
  }

  const email = formData.email.trim();
  if (!/^\d+@nuist\.edu\.cn$/i.test(email)) {
    showToast('Email must be numbers@nuist.edu.cn', 'error');
    return;
  }

  if (!formData.name.trim()) {
    showToast('Please enter your full name', 'error');
    return;
  }

  if (!formData.studentId.trim()) {
    showToast('Please enter your student ID', 'error');
    return;
  }

  if (!formData.department.trim()) {
    showToast('Please enter your department', 'error');
    return;
  }

  const year = Number(formData.year);
  if (!Number.isInteger(year) || year < 1 || year > 10) {
    showToast('Year must be an integer between 1 and 10', 'error');
    return;
  }

  if (!formData.phone.trim()) {
    showToast('Please enter your phone number', 'error');
    return;
  }

  if (formData.password.length < 8 || !/[A-Za-z]/.test(formData.password) || !/\d/.test(formData.password)) {
    showToast('Password must be 8+ chars with letters and numbers', 'error');
    return;
  }

  if (formData.confirmPassword !== formData.password) {
    showToast('Passwords do not match', 'error');
    return;
  }

  submitting.value = true;

  try {
    await authStore.registerStudent({
      email,
      password: formData.password,
      name: formData.name.trim(),
      student_id: formData.studentId.trim(),
      department: formData.department.trim(),
      year,
      phone: formData.phone.trim(),
    });

    showToast('Account created. Enter the email verification code to continue.', 'success');
    setTimeout(() => {
      uni.redirectTo({
        url: buildVerifyEmailUrl(email),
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
</script>

<template>
  <view class="register-page">
    <up-toast ref="toastRef" />

    <view class="register-card">
      <text class="register-title">Student Registration</text>
      <text class="register-subtitle">Create your account first. We will send a verification code to your email.</text>

      <up-form ref="formRef" :model="formData" :rules="rules" errorType="toast" labelPosition="top">
        <up-form-item label="Student Email" prop="email" required>
          <up-input
            v-model="formData.email"
            type="text"
            clearable
            placeholder="e.g. 2023123456@nuist.edu.cn"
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

        <up-form-item label="Student ID" prop="studentId" required>
          <up-input
            v-model="formData.studentId"
            type="text"
            clearable
            placeholder="Your student ID"
            border="surround"
          />
        </up-form-item>

        <up-form-item label="Department" prop="department" required>
          <up-input
            v-model="formData.department"
            type="text"
            clearable
            placeholder="Your department"
            border="surround"
          />
        </up-form-item>

        <up-form-item label="Academic Year (1-10)" prop="year" required>
          <up-input
            v-model="formData.year"
            type="number"
            clearable
            placeholder="e.g. 1"
            border="surround"
          />
        </up-form-item>

        <up-form-item label="Phone" prop="phone" required>
          <up-input
            v-model="formData.phone"
            type="text"
            clearable
            placeholder="Your phone number"
            border="surround"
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
      <up-button plain @click="goToLogin">Back to login</up-button>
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
</style>