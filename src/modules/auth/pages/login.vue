<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { SquareLock02Icon, StudentCardIcon } from '@hugeicons/core-free-icons';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, isValidInternalRoute, toPageUrl } from '@/app/routes/app-routes';
import { getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { getPendingPasswordResetStatus } from '@/app/core/services/pending-password-reset.service';
import { resolveAuthenticatedHomeRoute } from '@/app/routes/auth-flow.resolver';
import loginBackground from '@/static/login-background.png';
import appLogo from '@/static/logo-blue.svg';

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
  <view class="login-page">
    <view class="login-page__shell">
      <view class="login-page__hero">
        <view class="login-page__hero-art" :style="{ backgroundImage: `url(${loginBackground})` }" />
        <view class="login-page__hero-scrim" />
        <view class="login-page__hero-logo-wrap">
          <image class="login-page__hero-logo" :src="appLogo" mode="aspectFit" />
        </view>
      </view>

      <view class="login-page__sheet">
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

        <view class="login-page__fields">
          <view class="login-page__field">
            <text class="login-page__field-label">Email or Student ID</text>
            <app-input
              :modelValue="identifier"
              @update:modelValue="identifier = $event"
              placeholder="20231234 or user@nuist.edu.cn"
            >
              <template #prefix>
                <view class="login-page__field-prefix">
                  <app-icon :icon="StudentCardIcon" :size="20" />
                </view>
              </template>
            </app-input>
          </view>

          <view class="login-page__field">
            <view class="login-page__field-head">
              <text class="login-page__field-label">Password</text>
              <text class="login-page__field-link" @click="goToForgotPassword">Forgot?</text>
            </view>
            <app-input
              :modelValue="password"
              @update:modelValue="password = $event"
              :password="true"
              placeholder="Enter your password"
            >
              <template #prefix>
                <view class="login-page__field-prefix">
                  <app-icon :icon="SquareLock02Icon" :size="20" />
                </view>
              </template>
            </app-input>
          </view>
        </view>

        <state-banner
          v-if="errorMessage"
          tone="danger"
          title="Unable to sign in"
          :message="errorMessage"
        />

        <app-button variant="primary" size="md" :block="true" :loading="loading" @click="submitLogin">
          Log in
        </app-button>

        <view class="login-page__meta">
          <text class="login-page__meta-copy">New here?</text>
          <text class="login-page__meta-link" @click="goToRegister">Create account</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.login-page {
  height: 100vh;
  background:
    linear-gradient(180deg, #7f1d1d 0%, #dc2626 34%, #fee2e2 74%, #fafafa 100%);
  overflow: hidden;
}

.login-page__shell {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.login-page__hero {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: 0;
  border-radius: 0;
  overflow: hidden;
}

.login-page__hero-art,
.login-page__hero-scrim {
  position: absolute;
  inset: 0;
}

.login-page__hero-logo-wrap {
  position: absolute;
  top: 14%;
  left: 50%;
  z-index: 1;
  transform: translateX(-50%);
  width: 152rpx;
  height: 152rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 36rpx;
  background: rgba(255, 252, 252, 0.24);
  border: 2rpx solid rgba(255, 255, 255, 0.34);
  box-shadow: 0 16rpx 34rpx rgba(127, 29, 29, 0.14);
  backdrop-filter: blur(12rpx);
}

.login-page__hero-logo {
  width: 112rpx;
  height: 112rpx;
  display: block;
}

.login-page__hero-art {
  background-size: cover;
  background-position: center 31%;
  transform: scale(1.02);
}

.login-page__hero-scrim {
  background:
    linear-gradient(180deg, rgba(127, 29, 29, 0.04) 0%, rgba(220, 38, 38, 0.02) 52%, rgba(250, 250, 250, 0.22) 100%),
    linear-gradient(0deg, rgba(250, 250, 250, 0.18) 0%, rgba(250, 250, 250, 0) 42%);
}

.login-page__sheet {
  position: relative;
  z-index: 2;
  margin-top: -34rpx;
  border-radius: 40rpx 40rpx 0 0;
  background: rgba(255, 252, 252, 0.96);
  border-top: 2rpx solid rgba(255, 255, 255, 0.82);
  box-shadow: 0 -20rpx 44rpx rgba(127, 29, 29, 0.16);
  padding: 24rpx 28rpx 36rpx;
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.login-page__fields {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.login-page__field {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.login-page__field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.login-page__field-label {
  font-size: 24rpx;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: var(--ds-foreground);
}

.login-page__field-link {
  font-size: 24rpx;
  color: var(--ds-accent);
}

.login-page__field-prefix {
  min-width: 52rpx;
  height: 52rpx;
  padding: 0 16rpx;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.08em;
  color: var(--ds-accent);
  background: rgba(var(--ds-accent-rgb), 0.08);
}

.login-page__meta {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.login-page__meta-copy {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}

.login-page__meta-link {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--ds-accent);
}

@media (min-width: 960px) {
  .login-page {
    padding: 28rpx;
    box-sizing: border-box;
  }

  .login-page__shell {
    max-width: 980rpx;
    margin: 0 auto;
  }

  .login-page__hero {
    flex: 1;
    min-height: 0;
    margin: 0;
    border-radius: 0;
  }

  .login-page__hero-art {
    background-position: center 28%;
  }

  .login-page__hero-logo-wrap {
    top: 12%;
    width: 176rpx;
    height: 176rpx;
  }

  .login-page__hero-logo {
    width: 128rpx;
    height: 128rpx;
  }

  .login-page__sheet {
    padding: 28rpx 40rpx 42rpx;
    border-radius: 40rpx;
    margin: -44rpx 24rpx 0;
  }
}
</style>
