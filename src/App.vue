<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
import { bootstrapAuthCore } from '@/app/core/bootstrap/auth.bootstrap';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

function hasInternalHashRoute(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  const hash = window.location.hash ?? '';
  return hash.startsWith('#/') && hash.length > 2;
}

function isPublicSharedActivityPath(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return /^\/activities\/\d+\/register$/.test(window.location.pathname);
}

function shouldHandleSharedActivityLink(): boolean {
  return isPublicSharedActivityPath() && !hasInternalHashRoute();
}

function handleH5SharedActivityLink() {
  if (typeof window === 'undefined' || !shouldHandleSharedActivityLink()) {
    return;
  }

  const match = window.location.pathname.match(/^\/activities\/(\d+)\/register$/);
  if (!match) {
    return;
  }

  const activityId = match[1];
  const invite = new URLSearchParams(window.location.search).get('invite');
  const target = `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activityId}${
    invite ? `&invite=${encodeURIComponent(invite)}` : ''
  }`;

  uni.reLaunch({
    url: target,
  });
}

onLaunch(() => {
  bootstrapAuthCore({
    skipServerHydration: true,
  });

  handleH5SharedActivityLink();
  console.log("App Launch");
});
onShow(() => {
  console.log("App Show");
});
onHide(() => {
  console.log("App Hide");
});
</script>
<style></style>

