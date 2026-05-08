# Progress Detail Page — Quest Board Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the student progress-detail page with a gamified "Quest Board" aesthetic using Prosperity Red design tokens.

**Architecture:** Single page component (`progress-detail.vue`) with three sections: script (computed state helpers + data flow), template (quest board layout), styles (SCSS with design tokens). No new files needed.

**Tech Stack:** Vue 3, TypeScript, uni-app, SCSS, Prosperity Red design tokens

---

### Task 1: Script — Add session state helpers & update live clock

**Files:**
- Modify: `src/modules/student/pages/progress-detail.vue` (lines 1-289, `<script>` section)

- [ ] **Step 1: Replace the `sessionStateLabel` function**

Replace lines 114-129 with the new state labels:
```typescript
function sessionDisplayState(session: AttendanceSessionProgress): 'attended' | 'partial' | 'live' | 'missed' | 'upcoming' {
  if (session.is_complete && session.attended_windows === session.total_windows) {
    return 'attended';
  }
  if (session.attended_windows > 0) {
    return 'partial';
  }
  const phase = sessionPhase(session);
  if (phase === 'live') {
    return 'live';
  }
  if (session.attended_windows === 0 && !session.is_complete) {
    return 'missed';
  }
  return 'upcoming';
}

function sessionStateLabel(session: AttendanceSessionProgress): string {
  const state = sessionDisplayState(session);
  const labels: Record<string, string> = {
    attended: 'Attended',
    partial: 'Partial',
    live: 'LIVE',
    missed: 'Missed',
    upcoming: 'Upcoming',
  };
  return labels[state] ?? 'Unknown';
}

function shouldShowWindowChips(session: AttendanceSessionProgress): boolean {
  const state = sessionDisplayState(session);
  return state === 'partial' || state === 'live';
}

function sessionLeftBorderColor(session: AttendanceSessionProgress): string {
  const state = sessionDisplayState(session);
  const colors: Record<string, string> = {
    attended: '#4CAF50',
    partial: '#FF9800',
    live: '#E63946',
    missed: '#F44336',
    upcoming: '#EEEEEE',
  };
  return colors[state] ?? '#EEEEEE';
}

function sessionCircleIcon(session: AttendanceSessionProgress): string {
  const state = sessionDisplayState(session);
  const icons: Record<string, string> = {
    attended: '\u2713',
    partial: '\u26A0',
    live: '\u2694\uFE0F',
    missed: '\u2717',
    upcoming: '?',
  };
  return icons[state] ?? '?';
}
```

- [ ] **Step 2: Update `sessionStateTagType`**

Replace lines 131-146:
```typescript
function sessionStateTagType(session: AttendanceSessionProgress): 'success' | 'warning' | 'error' | 'primary' {
  const state = sessionDisplayState(session);
  const types: Record<string, 'success' | 'warning' | 'error' | 'primary'> = {
    attended: 'success',
    partial: 'warning',
    live: 'error',
    missed: 'error',
    upcoming: 'primary',
  };
  return types[state] ?? 'primary';
}
```

- [ ] **Step 3: Remove old `sessionCardClass` function**

Delete lines 148-163 (the entire `sessionCardClass` function).

- [ ] **Step 4: Add window chip helpers**

After the `formatWindowLabel` function, add:
```typescript
function windowChipType(window: AttendanceWindowDetail, sessionLive: boolean): 'attended' | 'missed' | 'pending' {
  if (window.attended) {
    return 'attended';
  }
  return sessionLive ? 'pending' : 'missed';
}

function windowChipLabel(window: AttendanceWindowDetail, type: 'attended' | 'missed' | 'pending'): string {
  const base = `W${window.window_number}`;
  if (type === 'attended') {
    const time = windowClearedAtText(window);
    return `${base}: ${time} \u2713`;
  }
  if (type === 'pending') {
    return `${base}: Pending \u23F3`;
  }
  return `${base}: Missed \u2717`;
}
```

- [ ] **Step 5: Add session time range helper**

After `formatSessionName`, add:
```typescript
function sessionTimeRange(session: AttendanceSessionProgress): string {
  if (!session.start_time || !session.end_time) {
    return '';
  }
  const start = new Date(session.start_time);
  const end = new Date(session.end_time);
  const fmt = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${fmt(start)} - ${fmt(end)}`;
}
```

- [ ] **Step 6: Update live clock to include milliseconds**

Change `liveClockLabel` (lines 45-54) to include milliseconds:
```typescript
const liveClockLabel = computed(() => {
  const now = new Date(liveClockMs.value);
  const yy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  return `${yy}-${mm}-${dd} ${hh}:${mi}:${ss}.${ms}`;
});
```

Change the interval in `startLiveClock` from 1000ms to 100ms (line 100):
```typescript
liveClockTimer = setInterval(() => {
  liveClockMs.value = Date.now();
}, 100);
```

- [ ] **Step 7: Commit**
```bash
git add src/modules/student/pages/progress-detail.vue
git commit -m "feat: update progress-detail script with quest board state helpers"
```

---

### Task 2: Template — Replace with quest board layout

**Files:**
- Modify: `src/modules/student/pages/progress-detail.vue` (lines 291-403, `<template>` section)

- [ ] **Step 1: Replace the entire `<template>` section**

Replace lines 291-403 with:
```html
<template>
  <view class="progress-detail-page">
    <!-- Live Verification Clock -->
    <view class="live-clock-card" v-if="hasData">
      <view class="live-clock-dot"></view>
      <view class="live-clock-body">
        <view class="live-clock-head">
          <text class="live-clock-title">Live Verification</text>
          <up-tag text="REAL-TIME" type="error" size="mini" />
        </view>
        <view class="live-clock-display">
          <text class="live-clock-time">{{ liveClockLabel.split('.').shift() }}</text>
          <text class="live-clock-ms">.{{ liveClockLabel.split('.').pop() }}</text>
        </view>
      </view>
      <view class="live-clock-student">
        <text class="live-clock-student-label">Student ID</text>
        <text class="live-clock-student-value">{{ studentDisplayId }}</text>
      </view>
    </view>

    <!-- Hero Quest Card -->
    <view class="hero-card">
      <view class="hero-head">
        <text class="hero-title">{{ pageTitle }}</text>
        <view class="hero-level-badge">
          <text class="hero-level-text">Level 3</text>
        </view>
      </view>
      <text class="hero-subtitle">Quest timeline for sessions and attendance windows</text>

      <view class="progress-row">
        <text class="progress-text">Quest Completion</text>
        <text class="progress-percent">{{ completionPercentage }}%</text>
      </view>
      <up-line-progress :percentage="completionPercentage" activeColor="#FFD700" inactiveColor="rgba(255,255,255,0.22)" :showText="false" height="8" />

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
          <text class="hero-stat-value hero-stat-value--accent">{{ windowCompletionPercentage }}%</text>
        </view>
      </view>
    </view>

    <up-skeleton v-if="isLoading && !hasData" rows="6" title :loading="true" />

    <view v-else-if="hasError && !hasData" class="state-card">
      <text class="state-title">Could not load detail</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadProgress">Retry</up-button>
    </view>

    <view v-else-if="hasData" class="content-wrap">
      <!-- Session Journey -->
      <view class="journey-card">
        <view class="journey-head">
          <text class="journey-icon">🏆</text>
          <text class="section-title">Session Journey</text>
        </view>

        <view class="journey-list">
          <view
            v-for="session in sessions"
            :key="session.session_id"
            class="session-card"
            :style="{ borderLeftColor: sessionLeftBorderColor(session) }"
          >
            <view class="session-card-main">
              <view class="session-circle" :style="{ background: sessionCircleBg(session) }">
                <text class="session-circle-icon">{{ sessionCircleIcon(session) }}</text>
              </view>

              <view class="session-card-body">
                <view class="session-card-top">
                  <view class="session-card-title-group">
                    <text class="session-card-title">{{ formatSessionName(session) }}</text>
                    <up-tag
                      :text="sessionStateLabel(session)"
                      :type="sessionStateTagType(session)"
                      size="mini"
                      plain
                    />
                  </view>
                  <text class="session-meta">{{ session.attended_windows }}/{{ session.total_windows }} windows</text>
                </view>
                <text class="session-time-range" v-if="sessionTimeRange(session)">{{ sessionTimeRange(session) }}</text>
              </view>
            </view>

            <!-- Window chips: shown only for PARTIAL and LIVE sessions -->
            <view v-if="shouldShowWindowChips(session)" class="window-chip-row">
              <view
                v-for="window in session.windows"
                :key="`${session.session_id}-${window.window_id}`"
                class="window-chip"
                :class="windowChipClass(window, sessionDisplayState(session) === 'live')"
              >
                <text class="window-chip-text">{{ windowChipLabel(window, windowChipType(window, sessionPhase(session) === 'live')) }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <!-- Inline error (data loaded but refresh failed) -->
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

- [ ] **Step 2: Add `sessionCircleBg` and `windowChipClass` helpers to script**

Add these functions to the `<script>` section:
```typescript
function sessionCircleBg(session: AttendanceSessionProgress): string {
  const state = sessionDisplayState(session);
  const colors: Record<string, string> = {
    attended: '#4CAF50',
    partial: '#FF9800',
    live: 'linear-gradient(135deg, #E63946, #FF8C42)',
    missed: '#F44336',
    upcoming: '#EEEEEE',
  };
  return colors[state] ?? '#EEEEEE';
}

function windowChipClass(window: AttendanceWindowDetail, isLive: boolean): string {
  const type = windowChipType(window, isLive);
  return `window-chip--${type}`;
}
```

- [ ] **Step 3: Commit**
```bash
git add src/modules/student/pages/progress-detail.vue
git commit -m "feat: replace progress-detail template with quest board layout"
```

---

### Task 3: Styles — SCSS with design tokens

**Files:**
- Modify: `src/modules/student/pages/progress-detail.vue` (lines 405-795, `<style>` section)

- [ ] **Step 1: Replace the `<style>` section**

Replace lines 405-795 with:
```html
<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.progress-detail-page {
  min-height: 100vh;
  padding: 22rpx;
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  background: $background;
}

// ── Live Verification Clock ──

.live-clock-card {
  background: $surface;
  border-radius: $radius-lg;
  padding: $spacing-md;
  border: 2px solid $error;
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  box-shadow: 0 0 0 3px rgba($error, 0.1);
}

.live-clock-dot {
  width: 10px;
  height: 10px;
  background: $error;
  border-radius: 50%;
  flex-shrink: 0;
  animation: pulse-dot 1.5s ease-in-out infinite;
}

@keyframes pulse-dot {
  0%, 100% { box-shadow: 0 0 0 0 rgba($error, 0.6); }
  50% { box-shadow: 0 0 0 8px rgba($error, 0); }
}

.live-clock-body {
  flex: 1;
}

.live-clock-head {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin-bottom: 4px;
}

.live-clock-title {
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  color: $error;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.live-clock-display {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.live-clock-time {
  font-size: 26px;
  font-weight: 800;
  color: $text-primary;
  font-variant-numeric: tabular-nums;
}

.live-clock-ms {
  font-size: 14px;
  font-weight: 700;
  color: $text-hint;
  font-variant-numeric: tabular-nums;
}

.live-clock-student {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex-shrink: 0;
}

.live-clock-student-label {
  font-size: $label-sm-size;
  color: $text-secondary;
}

.live-clock-student-value {
  font-size: $body-md-size;
  font-weight: 700;
  color: $text-primary;
}

// ── Hero Quest Card ──

.hero-card {
  border-radius: $radius-lg;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  background: $primary-gradient;
  box-shadow: $shadow-interactive;
}

.hero-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.hero-title {
  color: $text-on-primary;
  font-size: $h2-size;
  font-weight: $h2-weight;
}

.hero-level-badge {
  background: rgba(255, 255, 255, 0.2);
  color: $text-on-primary;
  padding: 4px 14px;
  border-radius: $radius-full;
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  backdrop-filter: blur(4px);
}

.hero-level-text {
  color: $text-on-primary;
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
}

.hero-subtitle {
  color: rgba(255, 255, 255, 0.8);
  font-size: $body-md-size;
}

.progress-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.progress-text {
  color: rgba(255, 255, 255, 0.9);
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
}

.progress-percent {
  color: $accent;
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-xs;
}

.hero-stat {
  border-radius: $radius;
  background: rgba(255, 255, 255, 0.12);
  padding: $spacing-sm;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.hero-stat-label {
  color: rgba(255, 255, 255, 0.7);
  font-size: $label-sm-size;
}

.hero-stat-value {
  color: $text-on-primary;
  font-size: 20px;
  font-weight: 700;
}

.hero-stat-value--accent {
  color: $accent;
}

// ── Content Wrap ──

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

// ── Journey Card ──

.journey-card {
  background: $surface;
  border-radius: $radius-lg;
  padding: $spacing-lg;
  box-shadow: $shadow-ambient;
}

.journey-head {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin-bottom: $spacing-lg;
}

.journey-icon {
  font-size: 18px;
}

.section-title {
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
  margin: 0;
}

.journey-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

// ── Session Card ──

.session-card {
  border-radius: $radius;
  padding: $spacing-sm;
  border: 1px solid $divider;
  background: $surface;
  border-left: 4px solid $divider;
}

.session-card-main {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.session-circle {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.session-circle-icon {
  color: white;
  font-size: 14px;
}

.session-card-body {
  flex: 1;
}

.session-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-xs;
}

.session-card-title-group {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.session-card-title {
  font-size: $body-md-size;
  font-weight: 700;
  color: $text-primary;
}

.session-meta {
  font-size: $label-bold-size;
  color: $text-secondary;
  flex-shrink: 0;
}

.session-time-range {
  font-size: $label-sm-size;
  color: $text-hint;
  margin-top: 2px;
}

// ── Window Chips ──

.window-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: $spacing-xs;
  margin-left: 44px;
}

.window-chip {
  border-radius: $radius;
  padding: 4px 10px;
  font-size: $label-sm-size;
  font-weight: 600;
}

.window-chip--attended {
  background: $success;
  color: $text-on-primary;
}

.window-chip--missed {
  background: $error;
  color: $text-on-primary;
}

.window-chip--pending {
  background: $primary;
  color: $text-on-primary;
  box-shadow: 0 2px 8px rgba($primary, 0.2);
}

.window-chip-text {
  font-size: $label-sm-size;
  font-weight: 600;
  color: inherit;
}

// ── State Cards ──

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
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.state-message {
  font-size: $body-md-size;
  color: $text-secondary;
}

// ── Responsive ──

@media (max-width: 420px) {
  .hero-stats {
    grid-template-columns: repeat(1, minmax(0, 1fr));
  }

  .session-card-top {
    flex-direction: column;
    align-items: flex-start;
  }

  .live-clock-card {
    flex-wrap: wrap;
  }
}
</style>
```

Note: Change the opening `<style>` tag on line 405 from `<style scoped>` to `<style scoped lang="scss">`.

- [ ] **Step 2: Commit**
```bash
git add src/modules/student/pages/progress-detail.vue
git commit -m "feat: replace progress-detail styles with SCSS design tokens"
```

---

### Task 4: Verify build

**Files:** None

- [ ] **Step 1: Check for any lint or typecheck commands in package.json**

Run: `node -e "const p = require('./package.json'); console.log(JSON.stringify(Object.keys(p.scripts || {}), null, 2))"`
Expected: list of available scripts

- [ ] **Step 2: Run lint and typecheck if available**

Run: Find and run the appropriate verification commands.
Expected: No errors

- [ ] **Step 3: Commit any fixes**
```bash
git add src/modules/student/pages/progress-detail.vue
git commit -m "fix: lint/typecheck fixes for quest board redesign"
```
