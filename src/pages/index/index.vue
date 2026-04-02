<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app';
import { ref } from 'vue';
import { useAuthStore } from '@/app/store/auth.store';
import { toPageUrl } from '@/app/routes/app-routes';
import { resolveIndexRoute } from '@/app/routes/auth-flow.resolver';

const authStore = useAuthStore();
const isLoading = ref(true);
const errorMessage = ref('');

async function redirectFromIndex() {
  isLoading.value = true;
  errorMessage.value = '';
  authStore.hydrateSession();

  try {
    if (authStore.isAuthenticated.value) {
      await authStore.hydrateSessionFromServer();
    }

    const targetRoute = resolveIndexRoute(
      authStore.isAuthenticated.value,
      authStore.user.value,
      authStore.effectiveRoleMode.value,
    );

    uni.redirectTo({
      url: toPageUrl(targetRoute),
    });
  } catch (error) {
    isLoading.value = false;
    errorMessage.value = error instanceof Error ? error.message : 'Unable to start the app.';
  }
}

onLoad(() => {
  void redirectFromIndex();
});

onShow(() => {
  void redirectFromIndex();
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <section-label pulse>Campus Activity Management</section-label>
      <text class="ds-title">Preparing your workspace</text>
      <text class="ds-subtitle">Checking your session, role, and any shared entry link.</text>

      <app-card variant="featured" padding="md">
        <view class="ds-page-stack">
          <up-loading-icon mode="circle" color="#DC2626" size="34" :show="isLoading" />
          <text class="ds-subtitle">{{ isLoading ? 'Loading your dashboard…' : errorMessage }}</text>
        </view>
      </app-card>
    </view>
  </view>
</template>
