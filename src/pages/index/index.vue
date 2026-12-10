<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { toPageUrl } from '@/app/routes/app-routes';
import { resolveIndexRoute } from '@/app/routes/auth-flow.resolver';

const authStore = useAuthStore();
let redirected = false;

function redirectFromIndex() {
  if (redirected) {
    return;
  }
  redirected = true;
  authStore.hydrateSession();

  const targetRoute = resolveIndexRoute(authStore.isAuthenticated.value);

  uni.redirectTo({
    url: toPageUrl(targetRoute),
    fail: () => {
      redirected = false;
    },
  });
}

onLoad(() => {
  redirectFromIndex();
});

onShow(() => {
  redirectFromIndex();
});
</script>

<template>
  <view />
</template>
