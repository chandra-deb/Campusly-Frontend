<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { toPageUrl } from '@/app/routes/app-routes';
import { resolveIndexRoute } from '@/app/routes/auth-flow.resolver';

const authStore = useAuthStore();

function redirectFromIndex() {
  authStore.hydrateSession();

  const targetRoute = resolveIndexRoute(authStore.isAuthenticated.value);

  uni.redirectTo({
    url: toPageUrl(targetRoute),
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
