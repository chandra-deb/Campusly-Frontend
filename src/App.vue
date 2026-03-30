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
<style>
/* ════════════════════════════════════════════════════════════
   Design System: Minimalist Modern — Global Styles
   ════════════════════════════════════════════════════════════ */

:root {
  --ds-background: #FAFAFA;
  --ds-foreground: #0F172A;
  --ds-muted: #F1F5F9;
  --ds-muted-foreground: #64748B;
  --ds-accent: #0052FF;
  --ds-accent-secondary: #4D7CFF;
  --ds-accent-foreground: #FFFFFF;
  --ds-border: #E2E8F0;
  --ds-card: #FFFFFF;
  --ds-ring: #0052FF;

  --ds-success: #22C55E;
  --ds-warning: #F59E0B;
  --ds-error: #DC2626;

  --ds-font-display: 'Calistoga', Georgia, serif;
  --ds-font-body: 'Inter', system-ui, sans-serif;
  --ds-font-mono: 'JetBrains Mono', monospace;

  --ds-radius-sm: 8px;
  --ds-radius-md: 12px;
  --ds-radius-lg: 16px;
  --ds-radius-xl: 20px;
  --ds-radius-2xl: 24px;
  --ds-radius-pill: 999px;

  --ds-shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.06);
  --ds-shadow-md: 0 4px 6px rgba(0, 0, 0, 0.07);
  --ds-shadow-lg: 0 10px 15px rgba(0, 0, 0, 0.08);
  --ds-shadow-xl: 0 20px 25px rgba(0, 0, 0, 0.1);
  --ds-shadow-accent: 0 4px 14px rgba(0, 82, 255, 0.25);
  --ds-shadow-accent-lg: 0 8px 24px rgba(0, 82, 255, 0.35);
}

page,
body {
  font-family: 'Inter', system-ui, sans-serif;
  background-color: var(--ds-background);
  color: var(--ds-foreground);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  line-height: 1.5;
}

/* ── Gradient Text Utility ─────────────────────────────── */
.gradient-text {
  background: linear-gradient(to right, var(--ds-accent), var(--ds-accent-secondary));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  display: inline;
}

/* ── Display Font Utility ──────────────────────────────── */
.font-display {
  font-family: var(--ds-font-display);
}

.font-mono {
  font-family: var(--ds-font-mono);
}

.ds-page-shell {
  min-height: 100vh;
  padding: 32rpx 28rpx 48rpx;
  background:
    radial-gradient(circle at top right, rgba(0, 82, 255, 0.08), transparent 26%),
    var(--ds-background);
  box-sizing: border-box;
}

.ds-page-stack {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.ds-title {
  font-family: var(--ds-font-display);
  font-size: 64rpx;
  line-height: 1.05;
  color: var(--ds-foreground);
}

.ds-subtitle {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

.ds-grid {
  display: grid;
  gap: 20rpx;
}

.ds-grid--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.ds-card-list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.ds-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.ds-chip-row {
  display: flex;
  gap: 12rpx;
  flex-wrap: wrap;
}

.ds-chip {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 12rpx 18rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(0, 82, 255, 0.06);
  border: 2rpx solid rgba(0, 82, 255, 0.16);
  color: var(--ds-accent);
  font-size: 22rpx;
}

.ds-kv {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.ds-kv__label {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-family: var(--ds-font-mono);
}

.ds-kv__value {
  font-size: 28rpx;
  color: var(--ds-foreground);
}

.ds-link-text {
  color: var(--ds-accent);
}

.ds-divider {
  height: 2rpx;
  background: var(--ds-border);
}

/* ── Keyframe Animations ───────────────────────────────── */
@keyframes ds-spin {
  to { transform: rotate(360deg); }
}

@keyframes ds-pulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.3); opacity: 0.7; }
}

@keyframes ds-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}

@keyframes ds-fade-in-up {
  from {
    opacity: 0;
    transform: translateY(28px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes ds-rotate-slow {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .ds-animate-pulse,
  .ds-animate-float,
  .ds-animate-rotate {
    animation: none !important;
  }
}

@media (min-width: 960px) {
  .ds-page-shell {
    padding-left: 48rpx;
    padding-right: 48rpx;
  }
}
</style>

