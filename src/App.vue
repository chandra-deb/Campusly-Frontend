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
  --ds-accent: #DC2626;
  --ds-accent-secondary: #F87171;
  --ds-accent-foreground: #FFFFFF;
  --ds-border: #E2E8F0;
  --ds-card: #FFFFFF;
  --ds-ring: #DC2626;
  --ds-accent-rgb: 220, 38, 38;
  --ds-accent-secondary-rgb: 248, 113, 113;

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
  --ds-shadow-accent: 0 4px 14px rgba(var(--ds-accent-rgb), 0.25);
  --ds-shadow-accent-lg: 0 8px 24px rgba(var(--ds-accent-rgb), 0.35);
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
    radial-gradient(circle at top right, rgba(220, 38, 38, 0.08), transparent 26%),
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
  background: rgba(220, 38, 38, 0.06);
  border: 2rpx solid rgba(220, 38, 38, 0.16);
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

.president-hero {
  position: relative;
  overflow: hidden;
}

.president-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at top right, rgba(248, 113, 113, 0.24), transparent 36%),
    radial-gradient(circle at bottom left, rgba(220, 38, 38, 0.16), transparent 34%);
  pointer-events: none;
}

.president-hero__content {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 28rpx;
}

.president-hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  align-self: flex-start;
  padding: 12rpx 18rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(255, 255, 255, 0.74);
  border: 2rpx solid rgba(255, 255, 255, 0.56);
  color: var(--ds-accent);
  font-family: var(--ds-font-mono);
  font-size: 22rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.president-hero__eyebrow-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 999rpx;
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  box-shadow: 0 0 0 8rpx rgba(220, 38, 38, 0.12);
}

.president-hero__title {
  font-family: var(--ds-font-display);
  font-size: 52rpx;
  line-height: 1.08;
  color: var(--ds-foreground);
}

.president-hero__subtitle {
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ds-muted-foreground);
}

.president-hero__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.president-hero__stat {
  padding: 24rpx;
  border-radius: var(--ds-radius-lg);
  background: rgba(255, 255, 255, 0.78);
  border: 2rpx solid rgba(255, 255, 255, 0.58);
  backdrop-filter: blur(12px);
}

.president-hero__stat-label {
  display: block;
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
}

.president-hero__stat-value {
  display: block;
  margin-top: 10rpx;
  font-size: 36rpx;
  font-weight: 700;
  line-height: 1.1;
  color: var(--ds-foreground);
}

.president-panel {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.president-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18rpx;
}

.president-panel__title-wrap {
  display: flex;
  align-items: flex-start;
  gap: 18rpx;
  min-width: 0;
  flex: 1;
}

.president-panel__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 72rpx;
  height: 72rpx;
  border-radius: 22rpx;
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.14), rgba(248, 113, 113, 0.24));
  color: var(--ds-accent);
  flex-shrink: 0;
}

.president-panel__title {
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.2;
  color: var(--ds-foreground);
}

.president-panel__text {
  margin-top: 8rpx;
  font-size: 24rpx;
  line-height: 1.55;
  color: var(--ds-muted-foreground);
}

.president-panel__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.president-badge {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 10rpx 16rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(220, 38, 38, 0.06);
  border: 2rpx solid rgba(220, 38, 38, 0.14);
  color: var(--ds-accent);
  font-size: 22rpx;
  line-height: 1;
}

.president-badge--muted {
  background: var(--ds-muted);
  border-color: var(--ds-border);
  color: var(--ds-muted-foreground);
}

.president-badge--success {
  background: rgba(34, 197, 94, 0.08);
  border-color: rgba(34, 197, 94, 0.18);
  color: #15803d;
}

.president-badge--warning {
  background: rgba(245, 158, 11, 0.1);
  border-color: rgba(245, 158, 11, 0.2);
  color: #b45309;
}

.president-badge--danger {
  background: rgba(220, 38, 38, 0.08);
  border-color: rgba(220, 38, 38, 0.18);
  color: #b91c1c;
}

.president-badge--solid {
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  border-color: transparent;
  color: var(--ds-accent-foreground);
}

.president-grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
}

.president-grid-three {
  display: grid;
  grid-template-columns: repeat(1, minmax(0, 1fr));
  gap: 18rpx;
}

.president-metric-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.president-metric {
  padding: 20rpx;
  border-radius: var(--ds-radius-lg);
  background: var(--ds-muted);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
}

.president-metric__label {
  display: block;
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ds-muted-foreground);
}

.president-metric__value {
  display: block;
  margin-top: 10rpx;
  font-size: 34rpx;
  line-height: 1.1;
  font-weight: 700;
  color: var(--ds-foreground);
}

.president-action-stack {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.president-list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.president-list-card {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.president-list-card__head {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.president-list-card__title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.president-list-card__title {
  font-size: 32rpx;
  line-height: 1.2;
  font-weight: 700;
  color: var(--ds-foreground);
}

.president-list-card__caption {
  font-size: 24rpx;
  line-height: 1.55;
  color: var(--ds-muted-foreground);
}

.president-list-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.president-list-card__actions {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.president-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.president-kv-tile {
  padding: 20rpx;
  border-radius: var(--ds-radius-md);
  background: rgba(220, 38, 38, 0.04);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
}

.president-scroll-row {
  white-space: nowrap;
}

.president-scroll-row__content {
  display: inline-flex;
  gap: 12rpx;
  padding-bottom: 6rpx;
}

.president-select-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 140rpx;
  padding: 18rpx 22rpx;
  border-radius: var(--ds-radius-pill);
  border: 2rpx solid rgba(220, 38, 38, 0.12);
  background: rgba(220, 38, 38, 0.04);
  color: var(--ds-accent);
  font-size: 22rpx;
  line-height: 1;
}

.president-select-chip--active {
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  border-color: transparent;
  color: var(--ds-accent-foreground);
  box-shadow: var(--ds-shadow-accent);
}

.president-form-section {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.president-form-section__label {
  font-family: var(--ds-font-mono);
  font-size: 22rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
}

.president-empty-note {
  padding: 22rpx 24rpx;
  border-radius: var(--ds-radius-lg);
  background: var(--ds-muted);
  border: 2rpx dashed rgba(220, 38, 38, 0.14);
}

@media (min-width: 960px) {
  .president-grid-three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .president-metric-strip {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .president-list-card__actions {
    flex-direction: row;
  }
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
