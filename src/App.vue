<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
import { bootstrapAuthCore } from '@/app/core/bootstrap/auth.bootstrap';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { appendQueryToPath, parseQueryString } from '@/app/core/utils/query-string';

// #ifdef H5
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

  const path = window.location.pathname;
  return /^\/activities\/\d+(?:\/register)?$/.test(path) || path === '/activity';
}

function shouldHandleSharedActivityLink(): boolean {
  return isPublicSharedActivityPath() && !hasInternalHashRoute();
}

function isPublicAttendancePath(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.location.pathname === '/attendance';
}

function isPublicVolunteerAttendancePath(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.location.pathname === '/a';
}

function shouldHandlePublicAttendanceLink(): boolean {
  return (isPublicAttendancePath() || isPublicVolunteerAttendancePath()) && !hasInternalHashRoute();
}

function handleH5SharedActivityLink() {
  if (typeof window === 'undefined' || !shouldHandleSharedActivityLink()) {
    return;
  }

  const path = window.location.pathname;
  const params = parseQueryString(window.location.search);

  let activityId = '';

  if (path === '/activity') {
    activityId = params.id ?? '';
  } else {
    const match = path.match(/^\/activities\/(\d+)(?:\/register)?$/);
    activityId = match?.[1] ?? '';
  }

  if (!activityId) {
    return;
  }

  const invite = params.invite ?? '';
  const target = appendQueryToPath(toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL), {
    id: activityId,
    invite,
  });

  uni.reLaunch({
    url: target,
  });
}

function handleH5PublicAttendanceLink() {
  if (typeof window === 'undefined' || !shouldHandlePublicAttendanceLink()) {
    return;
  }

  const params = parseQueryString(window.location.search);
  const targetParams: Record<string, string> = {};

  if (isPublicVolunteerAttendancePath()) {
    const t = params.t || 'v';
    const w = params.w || '';
    const v = params.v || '';
    const k = params.k || '';

    if (t) targetParams.t = t;
    if (w) targetParams.w = w;
    if (v) targetParams.v = v;
    if (k) targetParams.k = k;
  } else {
    const token = params.token || '';
    const t = params.t || '';
    const k = params.k || '';

    if (token) {
      targetParams.token = token;
    } else {
      if (t) targetParams.t = t;
      if (k) targetParams.k = k;
    }
  }

  const target = appendQueryToPath(toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE), targetParams);

  uni.reLaunch({
    url: target,
  });
}
// #endif

onLaunch(() => {
  bootstrapAuthCore({
    skipServerHydration: true,
  });

  // #ifdef H5
  handleH5PublicAttendanceLink();
  handleH5SharedActivityLink();
  // #endif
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

