<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, isValidInternalRoute, toPageUrl } from '@/app/routes/app-routes';
import { getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { getPendingPasswordResetStatus } from '@/app/core/services/pending-password-reset.service';
import { resolveAuthenticatedHomeRoute } from '@/app/routes/auth-flow.resolver';

const authStore = useAuthStore();

const identifier = ref('');
const password = ref('');
const loading = ref(false);
const errorMessage = ref('');
const returnUrl = ref('');

const pendingEmail = computed(() => getPendingVerificationStatus().state?.email ?? '');
const resetEmail = computed(() => getPendingPasswordResetStatus().state?.email ?? '');

function normalizeLoginEmail(value: string): string {
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return `${trimmed}@nuist.edu.cn`;
  }

  return trimmed;
}

onLoad((query) => {
  if (typeof query?.returnUrl === 'string') {
    const decoded = decodeURIComponent(query.returnUrl);
    returnUrl.value = isValidInternalRoute(decoded) ? decoded : '';
  }
});

function goToRegister() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.AUTH_REGISTER) });
}

function goToVerifyEmail() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL) });
}

function goToForgotPassword() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.AUTH_FORGOT_PASSWORD) });
}

async function submitLogin() {
  if (loading.value) {
    return;
  }

  loading.value = true;
  errorMessage.value = '';

  try {
    const email = normalizeLoginEmail(identifier.value);

    if (!email || !password.value.trim()) {
      errorMessage.value = 'Enter your email or student ID, then your password.';
      return;
    }

    await authStore.login(email, password.value);
    await authStore.hydrateSessionFromServer();

    uni.redirectTo({
      url:
        returnUrl.value ||
        toPageUrl(resolveAuthenticatedHomeRoute(authStore.user.value, authStore.effectiveRoleMode.value)),
    });
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Login failed.';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <section-label pulse>Sign In</section-label>
      <text class="ds-title">Welcome back</text>
      <text class="ds-subtitle">
        Use your campus email or numeric student ID. Admin and president accounts use the same login.
      </text>

      <state-banner
        v-if="pendingEmail"
        tone="warning"
        title="Email verification pending"
        :message="`${pendingEmail} still needs verification before normal login.`"
      >
        <template #action>
          <app-button variant="ghost" size="sm" @click="goToVerifyEmail">Continue verification</app-button>
        </template>
      </state-banner>

      <state-banner
        v-if="resetEmail"
        tone="info"
        title="Password reset in progress"
        :message="`A reset code was requested for ${resetEmail}.`"
      />

      <app-card variant="elevated" padding="md">
        <view class="ds-page-stack">
          <view class="ds-kv">
            <text class="ds-kv__label">Email or Student ID</text>
            <app-input
              :modelValue="identifier"
              @update:modelValue="identifier = $event"
              placeholder="e.g. 20231234 or user@nuist.edu.cn"
            />
          </view>

          <view class="ds-kv">
            <text class="ds-kv__label">Password</text>
            <app-input
              :modelValue="password"
              @update:modelValue="password = $event"
              :password="true"
              placeholder="Enter your password"
            />
          </view>

          <state-banner
            v-if="errorMessage"
            tone="danger"
            title="Unable to sign in"
            :message="errorMessage"
          />

          <app-button variant="primary" size="lg" :block="true" :loading="loading" @click="submitLogin">
            Sign in
          </app-button>

          <view class="ds-row">
            <text class="ds-subtitle ds-link-text" @click="goToForgotPassword">Forgot password?</text>
            <text class="ds-subtitle ds-link-text" @click="goToRegister">Create account</text>
          </view>
        </view>
      </app-card>
    </view>
  </view>
</template>
