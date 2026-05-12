# Progress Detail Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign `src/modules/student/pages/progress-detail.vue` with a quest-board gamified aesthetic using Prosperity Red design tokens.

**Architecture:** Single page component. Script section updated with new session state machine and live clock (ms precision). Template redesigned with quest board layout. Styles converted from inline CSS to SCSS with design tokens.

**Tech Stack:** Vue 3 (Composition API), uni-app, SCSS, Prosperity Red design tokens

---

### Task 1: Update Live Clock & Session State Logic

**Files:**
- Modify: `src/modules/student/pages/progress-detail.vue` lines 1-289

- [ ] **Step 1: Update live clock to include milliseconds**

Change the interval from 1000ms to 100ms and update label formatting to show `.mmm`:

```typescript
const liveClockMs = ref(Date.now());
let liveClockTimer: ReturnType<typeof setInterval> | null = null;

const liveClockMain = computed(() => {
  const now = new Date(liveClockMs.value);
  const yy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${yy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
});

const liveClockFraction = computed(() => {
  return String(liveClockMs.value % 1000).padStart(3, '0');
});

function startLiveClock() {
  if (liveClockTimer) return;
  liveClockMs.value = Date.now();
  liveClockTimer = setInterval(() => {
    liveClockMs.value = Date.now();
  }, 100);
}

function stopLiveClock() {
  if (!liveClockTimer) return;
  clearInterval(liveClockTimer);
  liveClockTimer = null;
}
```

Remove the old `liveClockLabel` computed (replace with `liveClockMain` + `liveClockFraction`).

- [ ] **Step 2: Update session phase computation**

The existing `sessionPhase` function stays. Add new state resolver:

```typescript
type SessionAttendanceState = 'attended' | 'partial' | 'live' | 'missed' | 'upcoming';

function sessionAttendanceState(session: AttendanceSessionProgress): SessionAttendanceState {
  if (session.is_complete) {
    return session.attended_windows === session.total_windows ? 'attended' : 'partial';
  }
  const phase = sessionPhase(session);
  if (phase === 'live') return 'live';
  if (session.attended_windows > 0) return 'partial';
  if (phase === 'upcoming') return 'upcoming';
  return 'missed';
}

function shouldShowWindows(session: AttendanceSessionProgress): boolean {
  const state = sessionAttendanceState(session);
  return state === 'partial' || state === 'live';
}
```

- [ ] **Step 3: Remove unused computed properties and functions**

Remove these from the script:
- `completionPercentage` (kept — still used in hero bar)
- `attendedWindows`, `totalWindows`, `windowCompletionPercentage` (kept — used in hero stats)
- `sessionStateLabel` → replaced
- `sessionStateTagType` → replaced
- `sessionCardClass` → replaced
- `windowStatusIcon` → replaced by inline icons
- `windowStatusColor` → replaced by inline colors
- `formatWindowLabel` → keep (used)
- `windowClearedAtText` → keep (used)
- `formatSessionName` → keep (used)
- `studentDisplayName` → **remove** (no longer shown)
- `studentDepartment` → **remove** (no longer shown)
- `studentDisplayId` → keep (shown in clock card)

Remove hydrateStudentIdentity since student name/dept no longer displayed. (The auth store hydration is still called in onLoad but only for student_id.)

- [ ] **Step 4: Commit**

```bash
git add src/modules/student/pages/progress-detail.vue
git commit -m "refactor(progress-detail): update live clock and session state logic"
```

---

### Task 2: Rewrite Template

**Files:**
- Modify: `src/modules/student/pages/progress-detail.vue` lines 291-403

Replace the entire `<template>` block with the new quest board layout:

- [ ] **Step 1: Write live verification clock section**

```html
<template>
  <view class="progress-detail-page">
    <view class="verification-clock" v-if="hasData">
      <view class="clock-dot" />
      <view class="clock-body">
        <view class="clock-header">
          <text class="clock-title">Live Verification</text>
          <up-tag text="REAL-TIME" type="error" size="mini" />
        </view>
        <view class="clock-time">
          <text class="clock-time-main">{{ liveClockMain }}</text>
          <text class="clock-time-ms">.{{ liveClockFraction }}</text>
        </view>
      </view>
      <view class="clock-student">
        <text class="clock-student-label">Student ID</text>
        <text class="clock-student-value">{{ studentDisplayId }}</text>
      </view>
    </view>
```

- [ ] **Step 2: Write hero quest card**

```html
    <view class="hero-card">
      <view class="hero-head">
        <text class="hero-title">{{ pageTitle }}</text>
        <up-tag text="Quest Mode" type="primary" plain size="mini" />
      </view>
      <text class="hero-subtitle">Quest timeline for sessions and attendance windows</text>
      <view class="progress-row">
        <text class="progress-text">Quest Completion</text>
        <text class="progress-text">{{ completionPercentage }}%</text>
      </view>
      <up-line-progress :percentage="completionPercentage" activeColor="#FFD700" inactiveColor="rgba(255,255,255,0.22)" :showText="false" height="16" />
      <view class="hero-stats">
        <view class="hero-stat">
          <text class="hero-stat-label">Sessions</text>
          <text class="hero-stat-value">{{ progress?.completed_sessions ?? 0 }}/{{ progress?.total_sessions ?? 0 }}</text>
        </view>
        <view class="hero-stat">
          <text class="hero-stat-label">Windows</text>
          <text class="hero-stat-value">{{ attendedWindows }}/{{ totalWindows }}</text>
        </view>
        <view class="hero-stat">
          <text class="hero-stat-label">Rate</text>
          <text class="hero-stat-value">{{ windowCompletionPercentage }}%</text>
        </view>
      </view>
    </view>
```

- [ ] **Step 3: Write loading / error / empty states**

```html
    <up-skeleton v-if="isLoading && !hasData" rows="6" title :loading="true" />
    <view v-else-if="hasError && !hasData" class="state-card">
      <text class="state-title">Could not load detail</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadProgress">Retry</up-button>
    </view>
```

- [ ] **Step 4: Write session journey with window chips**

```html
    <view v-else-if="hasData" class="content-wrap">
      <view class="journey-wrap">
        <view class="journey-header">
          <text class="journey-icon">🏆</text>
          <text class="section-title">Session Journey</text>
        </view>
        <view class="journey-list">
          <view
            v-for="session in sessions"
            :key="session.session_id"
            class="session-card"
            :class="`session-card--${sessionAttendanceState(session)}`"
          >
            <view class="session-card-main">
              <view class="session-icon" :class="`session-icon--${sessionAttendanceState(session)}`">
                <text class="session-icon-text">
                  {{ sessionAttendanceState(session) === 'attended' ? '✓' : sessionAttendanceState(session) === 'partial' ? '⚠' : sessionAttendanceState(session) === 'live' ? '⚔️' : sessionAttendanceState(session) === 'missed' ? '✗' : '?' }}
                </text>
              </view>
              <view class="session-info">
                <view class="session-info-top">
                  <text class="session-name">{{ formatSessionName(session) }}</text>
                  <up-tag
                    :text="attendanceLabel(session)"
                    :type="attendanceTagType(session)"
                    size="mini"
                  />
                </view>
                <text class="session-meta">{{ session.attended_windows }}/{{ session.total_windows }} windows · {{ sessionDate(session) }}</text>
              </view>
            </view>
            <view v-if="shouldShowWindows(session)" class="window-chip-list">
              <view
                v-for="window in session.windows"
                :key="`${session.session_id}-${window.window_id}`"
                class="window-chip"
                :class="window.attended ? 'window-chip--attended' : sessionAttendanceState(session) === 'live' && sessionPhase(session) === 'live' && !window.attended ? 'window-chip--pending' : 'window-chip--missed'"
              >
                <text>W{{ window.window_number }}</text>
                <text v-if="window.attended">{{ windowClearedAtText(window) || '✓' }}</text>
                <text v-else-if="sessionAttendanceState(session) === 'live'">Pending</text>
                <text v-else>Missed</text>
              </view>
            </view>
          </view>
        </view>
      </view>
      <view v-if="hasError" class="state-card">
        <text class="state-title">Refresh issue</text>
        <text class="state-message">{{ errorMessage }}</text>
        <up-button type="primary" size="small" @click="loadProgress">Try Again</up-button>
      </view>
    </view>
    <up-empty v-else mode="list" text="No progress detail available" />
  </view>
</template>
```

- [ ] **Step 5: Add helper functions for template**

Add to script:

```typescript
function attendanceLabel(session: AttendanceSessionProgress): string {
  const labels: Record<SessionAttendanceState, string> = {
    attended: 'Attended',
    partial: 'Partial',
    live: 'Active Now',
    missed: 'Missed',
    upcoming: 'Upcoming',
  };
  return labels[sessionAttendanceState(session)];
}

function attendanceTagType(session: AttendanceSessionProgress): 'success' | 'warning' | 'error' | 'primary' | 'info' {
  const types: Record<SessionAttendanceState, 'success' | 'warning' | 'error' | 'primary' | 'info'> = {
    attended: 'success',
    partial: 'warning',
    live: 'error',
    missed: 'error',
    upcoming: 'info',
  };
  return types[sessionAttendanceState(session)];
}

function sessionDate(session: AttendanceSessionProgress): string {
  const candidate = session.start_time ?? session.session_date;
  if (!candidate) return '';
  const ts = Date.parse(candidate);
  if (Number.isNaN(ts)) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/student/pages/progress-detail.vue
git commit -m "feat(progress-detail): redesign template with quest board layout"
```

---

### Task 3: Rewrite Styles with Design Tokens

**Files:**
- Modify: `src/modules/student/pages/progress-detail.vue` lines 405-795

Replace inline styles with SCSS using design tokens.

- [ ] **Step 1: Add lang="scss" and import design tokens**

Change `<style scoped>` to `<style scoped lang="scss">` and add import:

```scss
<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
```

- [ ] **Step 2: Write page container and hero card styles**

```scss
.progress-detail-page {
  min-height: 100vh;
  padding: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
}

.hero-card {
  border-radius: $radius-lg;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $primary-gradient;
  box-shadow: $shadow-interactive;
}

.hero-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.hero-title {
  color: $text-on-primary;
  font-size: 34rpx;
  font-weight: 700;
}

.hero-subtitle {
  color: rgba(255, 255, 255, 0.8);
  font-size: 23rpx;
}

.progress-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.progress-text {
  color: rgba(255, 255, 255, 0.9);
  font-size: 22rpx;
  font-weight: 600;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-xs;
}

.hero-stat {
  border-radius: $radius;
  background: rgba(255, 255, 255, 0.12);
  padding: $spacing-xs;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.hero-stat-label {
  color: rgba(255, 255, 255, 0.7);
  font-size: 20rpx;
}

.hero-stat-value {
  color: $text-on-primary;
  font-size: 27rpx;
  font-weight: 700;
}
```

- [ ] **Step 3: Write verification clock styles**

```scss
.verification-clock {
  border-radius: $radius;
  padding: $spacing-sm $spacing-md;
  border: 2px solid $error;
  background: $surface;
  box-shadow: 0 0 0 3rpx rgba($error, 0.14), $shadow-elevated;
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.clock-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: $error;
  flex-shrink: 0;
  animation: pulse-dot 2s ease-in-out infinite;
}

@keyframes pulse-dot {
  0%, 100% { box-shadow: 0 0 0 0 rgba($error, 0.5); }
  50% { box-shadow: 0 0 0 8rpx rgba($error, 0); }
}

.clock-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.clock-header {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.clock-title {
  font-size: 20rpx;
  font-weight: 700;
  color: $error;
  text-transform: uppercase;
  letter-spacing: 1rpx;
}

.clock-time {
  display: flex;
  align-items: baseline;
  gap: 4rpx;
}

.clock-time-main {
  font-size: 26px;
  font-weight: 800;
  color: $text-primary;
  font-variant-numeric: tabular-nums;
  letter-spacing: 1rpx;
}

.clock-time-ms {
  font-size: 14px;
  font-weight: 700;
  color: $text-hint;
  font-variant-numeric: tabular-nums;
}

.clock-student {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2rpx;
}

.clock-student-label {
  font-size: 18rpx;
  color: $text-secondary;
}

.clock-student-value {
  font-size: 26rpx;
  font-weight: 700;
  color: $text-primary;
}
```

- [ ] **Step 4: Write session journey styles**

```scss
.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.journey-wrap {
  background: $surface;
  border-radius: $radius-lg;
  padding: $spacing-lg;
  box-shadow: $shadow-ambient;
}

.journey-header {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin-bottom: $spacing-lg;
}

.journey-icon {
  font-size: 28rpx;
}

.section-title {
  font-size: 26rpx;
  font-weight: 700;
  color: $text-primary;
}

.journey-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.session-card {
  border-radius: $radius;
  padding: $spacing-sm;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.session-card--attended {
  background: #f0fdf4;
  border-left: 4px solid $success;
}

.session-card--partial {
  background: #fff8f0;
  border-left: 4px solid $warning;
}

.session-card--live {
  background: #fff5f5;
  border-left: 4px solid $primary;
  box-shadow: 0 0 0 1rpx rgba($primary, 0.1);
}

.session-card--missed {
  background: #fef2f2;
  border-left: 4px solid $error;
}

.session-card--upcoming {
  background: #fafafa;
  border-left: 4px solid $divider;
}

.session-card-main {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.session-icon {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.session-icon-text {
  font-size: 16px;
}

.session-icon--attended {
  background: $success;
  color: white;
}

.session-icon--partial {
  background: $warning;
  color: white;
}

.session-icon--live {
  background: $primary-gradient;
  color: white;
  box-shadow: 0 0 12rpx rgba($primary, 0.3);
}

.session-icon--missed {
  background: $error;
  color: white;
}

.session-icon--upcoming {
  background: $divider;
  color: white;
}

.session-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.session-info-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-xs;
}

.session-name {
  font-size: 24rpx;
  font-weight: 700;
  color: $text-primary;
}

.session-meta {
  font-size: 20rpx;
  color: $text-secondary;
}

.window-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6rpx;
  margin-left: 44px;
}

.window-chip {
  border-radius: $radius;
  padding: 4rpx 10rpx;
  font-size: 18rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 4rpx;
}

.window-chip--attended {
  background: $success;
  color: white;
}

.window-chip--missed {
  background: $error;
  color: white;
}

.window-chip--pending {
  background: $primary;
  color: white;
}
```

- [ ] **Step 5: Write remaining utility styles**

```scss
.state-card {
  background: $surface;
  border-radius: $radius-lg;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  box-shadow: $shadow-ambient;
}

.state-title {
  font-size: 30rpx;
  font-weight: 600;
  color: $text-primary;
}

.state-message {
  font-size: 24rpx;
  color: $text-secondary;
}

@media (max-width: 420px) {
  .hero-stats {
    grid-template-columns: repeat(1, minmax(0, 1fr));
  }
}
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/student/pages/progress-detail.vue
git commit -m "style(progress-detail): convert to SCSS with design tokens"
```

---

### Task 4: Final Cleanup & Verify

- [ ] **Step 1: Review the file for unused code and imports**

Check that:
- All removed computed/functions don't have references in template
- All new computed/functions are used in template
- Imports are correct (remove unused, add any new)
- `hydrateStudentIdentity` reference is removed from `onLoad`

- [ ] **Step 2: Verify build**

Run the project build to ensure no compilation errors:

```bash
npm run build
```

- [ ] **Step 3: Final commit**

If any fixes were needed during verification:

```bash
git add -A
git commit -m "fix(progress-detail): cleanup unused code and fix issues"
```
