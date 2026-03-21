<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const authStore = useAuthStore();

function redirectFromIndex() {
  authStore.hydrateSession();

  const targetRoute = authStore.isAuthenticated.value
    ? APP_ROUTES.STUDENT_ACTIVITY_LIST
    : APP_ROUTES.AUTH_LOGIN;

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
