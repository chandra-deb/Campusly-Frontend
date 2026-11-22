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

function isPublicVolunteerShiftPath(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return window.location.pathname === '/volunteer';
}

function shouldHandlePublicAttendanceLink(): boolean {
  return (isPublicAttendancePath() || isPublicVolunteerAttendancePath()) && !hasInternalHashRoute();
}

function handleH5SharedActivityLink() {
  if (typeof window === 'undefined' || !shouldHandleSharedActivityLink()) {
    return;
  }

  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  let activityId = '';

  if (path === '/activity') {
    activityId = params.get('id') ?? '';
  } else {
    const match = path.match(/^\/activities\/(\d+)(?:\/register)?$/);
    activityId = match?.[1] ?? '';
  }

  if (!activityId) {
    return;
  }

  const invite = params.get('invite');
  const target = `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activityId}${
    invite ? `&invite=${encodeURIComponent(invite)}` : ''
  }`;

  uni.reLaunch({
    url: target,
  });
}

function handleH5PublicAttendanceLink() {
  if (typeof window === 'undefined' || !shouldHandlePublicAttendanceLink()) {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const targetParams = new URLSearchParams();

  if (isPublicVolunteerAttendancePath()) {
    const t = params.get('t') ?? 'v';
    const w = params.get('w') ?? '';
    const v = params.get('v') ?? '';
    const k = params.get('k') ?? '';

    if (t) targetParams.set('t', t);
    if (w) targetParams.set('w', w);
    if (v) targetParams.set('v', v);
    if (k) targetParams.set('k', k);
  } else {
    const token = params.get('token') ?? '';
    const t = params.get('t') ?? '';
    const k = params.get('k') ?? '';

    if (token) {
      targetParams.set('token', token);
    } else {
      if (t) targetParams.set('t', t);
      if (k) targetParams.set('k', k);
    }
  }

  const query = targetParams.toString();
  const target = query
    ? `${toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE)}?${query}`
    : toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE);

  uni.reLaunch({
    url: target,
  });
}

function handleH5VolunteerShiftLink() {
  if (typeof window === 'undefined' || !isPublicVolunteerShiftPath() || hasInternalHashRoute()) {
    return;
  }

  const rawSessionId = new URLSearchParams(window.location.search).get('sessionId') ?? '';
  if (!/^\d+$/.test(rawSessionId) || Number(rawSessionId) < 1) {
    return;
  }

  const rawActivityId = new URLSearchParams(window.location.search).get('activityId') ?? '';
  const activityQuery = /^\d+$/.test(rawActivityId) && Number(rawActivityId) > 0 ? `&activityId=${rawActivityId}` : '';
  uni.reLaunch({
    url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${rawSessionId}${activityQuery}`,
  });
}

onLaunch(() => {
  bootstrapAuthCore({
    skipServerHydration: true,
  });

  handleH5PublicAttendanceLink();
  handleH5SharedActivityLink();
  handleH5VolunteerShiftLink();
  console.log("App Launch");
});
onShow(() => {
  console.log("App Show");
});
onHide(() => {
  console.log("App Hide");
});
</script>
<style lang="scss">
@import '@/styles/design-tokens.scss';

body,
uni-app {
  background: $background;
}

uni-page {
  box-sizing: border-box;
  width: 100%;
  max-width: $app-content-max-width;
  margin: 0 auto;
  background: $background;
}

/* The volunteer QR page is a large-screen, kiosk-style view: on wide screens
   it opts out of the global content cap via a body class toggled by the page.
   Small screens keep the shared frame untouched. */
@media (min-width: 900px) {
  body.volunteer-shift-fullscreen uni-page {
    max-width: none;
    margin: 0;
  }
}

/* Attendance scanner: a downward swipe over the full-screen camera feed would
   reload the page mid-scan. The page toggles this class only while visible. */
html.attendance-scan-no-pull,
html.attendance-scan-no-pull body {
  overscroll-behavior-y: none;
}

/* primary buttons follow the DESIGN.md signature gradient
   (plain and disabled states keep uview's flat treatment) */
.u-button--primary:not(.u-button--plain):not(.u-button--disabled) {
  background: $primary-gradient !important;
}

/* L5 review fix: uView reserves 150rpx (20% of the viewport) for each tab
   item's icon, so the stock bar only fits five tabs. Presidents see a sixth
   (Manage) tab; the last tab (Me) then overflowed and was clipped on mobile.
   Let items shrink and keep labels on one line so all six tabs stay visible. */
.u-tabbar__content__item-wrapper .u-tabbar-item {
  min-width: 0;
}
.u-tabbar__content__item-wrapper .u-tabbar-item__icon {
  width: 100% !important;
}
.u-tabbar__content__item-wrapper .u-tabbar-item__text {
  max-width: 100%;
  padding: 0 2rpx;
  overflow: hidden;
  font-size: $label-sm-size !important;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

