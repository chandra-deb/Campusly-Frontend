# Attendance Pages Engaging Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign `attendance-entry.vue` and `attendance-confirmation.vue` with Prosperity Red theme, gradient hero banners, animated checkmark, confetti, and receipt-style success state.

**Architecture:** Pure template+style changes only. Both Vue SFCs retain their existing `<script setup>` blocks entirely. Tasks split by file and by template vs style section.

**Tech Stack:** Vue 3 SFC, uview-plus (up- components replaced with custom HTML/CSS), SCSS design tokens from `@/styles/design-tokens.scss`

---

### Task 1: Attendance Entry Page — Redesign Template + Style

**Files:**
- Modify: `src/modules/student/pages/attendance-entry.vue` (template + style sections only)

- [ ] **Step 1: Remove old imports and verify current script**

Read the file to confirm lines 1-58 (script) stay unchanged. The `up-loading-page` and `up-button` usage in the template will be replaced.

- [ ] **Step 2: Replace the `<template>` section**

Open `src/modules/student/pages/attendance-entry.vue` and replace everything from `<template>` to `</template>` (current lines 61-71):

```html
<template>
  <view class="attendance-entry-page">
    <view v-if="isResolving" class="entry-gradient">
      <view class="entry-loader">
        <view class="spinner" />
        <text class="entry-title">Checking Attendance</text>
        <text class="entry-subtitle">Processing attendance link...</text>
        <view class="shimmer-bar">
          <view class="shimmer-track" />
        </view>
      </view>
    </view>

    <view v-else class="entry-gradient">
      <view class="entry-card error-card">
        <text class="entry-card-title">Unable to process QR link</text>
        <text class="entry-card-message">{{ errorMessage }}</text>
        <button class="gradient-btn" @click="goToActivities">Open Activities</button>
      </view>
    </view>
  </view>
</template>
```

- [ ] **Step 3: Replace the `<style scoped>` section**

Open `src/modules/student/pages/attendance-entry.vue` and replace everything from `<style scoped>` to `</style>` (current lines 73-100):

```scss
<style scoped>
@import '@/styles/design-tokens.scss';

.attendance-entry-page {
  min-height: 100vh;
}

.entry-gradient {
  min-height: 100vh;
  background: $primary-gradient;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: $spacing-xl;
}

.entry-loader {
  text-align: center;
}

.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid rgba(255, 255, 255, 0.25);
  border-top-color: $text-on-primary;
  border-radius: 50%;
  margin: 0 auto $spacing-lg;
  animation: spin 1s linear infinite;
}

.entry-title {
  display: block;
  color: $text-on-primary;
  font-size: $h2-size;
  font-weight: $h2-weight;
  margin-bottom: $spacing-xs;
}

.entry-subtitle {
  display: block;
  color: rgba(255, 255, 255, 0.75);
  font-size: $body-md-size;
  margin-bottom: 28px;
}

.shimmer-bar {
  width: 200px;
  height: 4px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: $radius-full;
  margin: 0 auto;
  overflow: hidden;
}

.shimmer-track {
  width: 50%;
  height: 100%;
  background: $text-on-primary;
  border-radius: $radius-full;
  animation: shimmer 1.5s ease-in-out infinite;
}

.entry-card {
  background: $surface;
  border-radius: $radius-xl;
  padding: $spacing-lg;
  box-shadow: $shadow-elevated;
  max-width: 400px;
  width: 100%;
  text-align: center;
}

.error-card {
  border-top: 4px solid $error;
}

.entry-card-title {
  display: block;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
  margin-bottom: $spacing-xs;
}

.entry-card-message {
  display: block;
  font-size: $body-md-size;
  color: $text-secondary;
  margin-bottom: $spacing-lg;
}

.gradient-btn {
  width: 100%;
  background: $button-gradient;
  color: $text-on-primary;
  border: none;
  border-radius: $radius-lg;
  padding: $spacing-md;
  font-size: $body-lg-size;
  font-weight: $body-lg-weight;
  box-shadow: $shadow-interactive;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes shimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(300%); }
}
</style>
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/student/pages/attendance-entry.vue
git commit -m "feat: redesign attendance-entry page with gradient hero and custom loading"
```

---

### Task 2: Attendance Confirmation — Redesign Template Section

**Files:**
- Modify: `src/modules/student/pages/attendance-confirmation.vue`

- [ ] **Step 1: Verify current script stays unchanged**

Read lines 1-340 of the file. Confirm all script setup, imports, functions, computed properties remain intact. The template (lines 342-397) and style (lines 399-461) will be replaced.

- [ ] **Step 2: Replace the `<template>` section**

Open `src/modules/student/pages/attendance-confirmation.vue` and replace everything from `<template>` to `</template>` (current lines 342-397):

```html
<template>
  <view class="attendance-confirmation-page">
    <view v-if="isLoading || isSubmitting" class="overlay-gradient">
      <view class="overlay-loader">
        <view class="spinner" />
        <text class="loader-title">{{ isSubmitting ? 'Marking attendance' : 'Checking Eligibility' }}</text>
        <text class="loader-subtitle">Please wait...</text>
      </view>
    </view>

    <view v-else class="confirmation-scroll">
      <!-- === READY STATE === -->
      <template v-if="isReady">
        <view class="hero-banner primary-banner">
          <view class="hero-icon-container">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </view>
          <text class="hero-title">{{ pageTitle }}</text>
          <text class="hero-subtitle">{{ infoMessage }}</text>
          <view class="hero-badge">{{ badgeText }}</view>
        </view>

        <view class="status-card">
          <view class="activity-row" v-if="activityId">
            <view class="activity-icon-box">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
            </view>
            <view class="activity-info">
              <text class="activity-name">Activity #{{ activityId }}</text>
              <text class="activity-flow">{{ flowMode }} flow</text>
            </view>
          </view>

          <button class="gradient-btn" @click="onConfirmAttendance">Confirm Attendance</button>
          <button class="outline-btn" @click="goToActivities">Back to Activities</button>
        </view>
      </template>

      <!-- === COMPLETED STATE === -->
      <template v-else-if="isCompleted">
        <view class="hero-banner success-banner">
          <view class="hero-icon-container">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" class="checkmark-path"/>
            </svg>
          </view>
          <text class="hero-title">{{ pageTitle }}</text>
          <text class="hero-subtitle">{{ successMessage }}</text>
        </view>

        <view class="status-card receipt-card">
          <view class="receipt-divider">
            <text class="receipt-label">Attendance Receipt</text>
          </view>

          <view class="receipt-rows" v-if="activityId">
            <view class="receipt-row">
              <text class="receipt-key">Activity</text>
              <text class="receipt-value">#{{ activityId }}</text>
            </view>
          </view>
          <view class="receipt-rows">
            <view class="receipt-row">
              <text class="receipt-key">Confirmed At</text>
              <text class="receipt-value">{{ displayMarkedAt }}</text>
            </view>
            <view class="receipt-row" v-if="sessionNumber">
              <text class="receipt-key">Session</text>
              <text class="receipt-value">{{ sessionNumber }}</text>
            </view>
            <view class="receipt-row" v-if="windowNumber">
              <text class="receipt-key">Window</text>
              <text class="receipt-value">{{ windowNumber }}</text>
            </view>
            <view class="receipt-row" v-if="verifiedBy">
              <text class="receipt-key">Verified By</text>
              <view class="receipt-value-verified">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="#4CAF50"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
                <text>{{ verifiedBy }}</text>
              </view>
            </view>
          </view>

          <button class="gradient-btn" @click="goToProgressList">Open My Progress</button>
          <button class="outline-btn" @click="goToActivities">Back to Activities</button>
        </view>

        <view class="confetti-container">
          <view class="confetti-particle cp1" />
          <view class="confetti-particle cp2" />
          <view class="confetti-particle cp3" />
          <view class="confetti-particle cp4" />
          <view class="confetti-particle cp5" />
        </view>
      </template>

      <!-- === ERROR STATE === -->
      <template v-else-if="isError">
        <view class="hero-banner error-banner">
          <view class="hero-icon-container">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/>
              <line x1="15" y1="9" x2="9" y2="15"/>
              <line x1="9" y1="9" x2="15" y2="15"/>
            </svg>
          </view>
          <text class="hero-title">{{ pageTitle }}</text>
          <text class="hero-subtitle">Something went wrong</text>
        </view>

        <view class="status-card">
          <view class="error-box">
            <text class="error-box-label">Error Details</text>
            <text class="error-box-text">{{ errorMessage }}</text>
          </view>

          <view class="suggestions-box">
            <text class="suggestions-label">What You Can Do</text>
            <text class="suggestion-item">Contact your activity organizer</text>
            <text class="suggestion-item">Try scanning the QR code again</text>
          </view>

          <button class="gradient-btn" @click="retryFlow">Retry</button>
          <button class="outline-btn" @click="goToActivities">Back to Activities</button>
        </view>
      </template>
    </view>
  </view>
</template>
```

- [ ] **Step 3: Commit template changes**

```bash
git add src/modules/student/pages/attendance-confirmation.vue
git commit -m "feat: redesign attendance-confirmation template with gradient hero banners"
```

---

### Task 3: Attendance Confirmation — Add Styles and Animations

**Files:**
- Modify: `src/modules/student/pages/attendance-confirmation.vue` (style section only)

- [ ] **Step 1: Replace the `<style scoped>` section**

Open `src/modules/student/pages/attendance-confirmation.vue` and replace everything from `<style scoped>` to `</style>` (current lines 399-461):

```scss
<style scoped>
@import '@/styles/design-tokens.scss';

// =============================================================================
// Page Container
// =============================================================================

.attendance-confirmation-page {
  min-height: 100vh;
  background: linear-gradient(180deg, #fef2f2 0%, $background 50%, #f0fdf4 100%);
}

// =============================================================================
// Loading / Submitting Overlay
// =============================================================================

.overlay-gradient {
  min-height: 100vh;
  background: $primary-gradient;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: $spacing-xl;
}

.overlay-loader {
  text-align: center;
}

.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid rgba(255, 255, 255, 0.25);
  border-top-color: $text-on-primary;
  border-radius: 50%;
  margin: 0 auto $spacing-lg;
  animation: spin 1s linear infinite;
}

.loader-title {
  display: block;
  color: $text-on-primary;
  font-size: $h2-size;
  font-weight: $h2-weight;
  margin-bottom: $spacing-xs;
}

.loader-subtitle {
  display: block;
  color: rgba(255, 255, 255, 0.75);
  font-size: $body-md-size;
}

// =============================================================================
// Scrollable Content
// =============================================================================

.confirmation-scroll {
  min-height: 100vh;
}

// =============================================================================
// Hero Banner
// =============================================================================

.hero-banner {
  padding: 36px $spacing-lg 52px;
  text-align: center;
}

.primary-banner {
  background: $primary-gradient;
}

.success-banner {
  background: linear-gradient(135deg, #16a34a, #22c55e);
}

.error-banner {
  background: linear-gradient(135deg, #dc2626, #f87171);
}

.hero-icon-container {
  width: 56px;
  height: 56px;
  background: rgba(255, 255, 255, 0.15);
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto $spacing-sm;
}

.hero-title {
  display: block;
  color: $text-on-primary;
  font-size: 20px;
  font-weight: 700;
  margin-bottom: 4px;
}

.hero-subtitle {
  display: block;
  color: rgba(255, 255, 255, 0.8);
  font-size: $body-md-size;
  margin-bottom: 0;
}

.hero-badge {
  display: inline-block;
  margin-top: 10px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: $radius-full;
  padding: 4px 14px;
  font-size: $label-sm-size;
  color: $text-on-primary;
  font-weight: 500;
}

// =============================================================================
// Status Card
// =============================================================================

.status-card {
  background: $surface;
  border-radius: $radius-xl;
  padding: $spacing-lg;
  margin: -28px $spacing-md 0;
  box-shadow: $shadow-ambient;
}

.activity-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  padding: $spacing-sm 0;
  border-bottom: 1px solid $divider;
  margin-bottom: $spacing-lg;
}

.activity-icon-box {
  width: 40px;
  height: 40px;
  background: $primary-gradient;
  border-radius: $radius-md;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.activity-info {
  flex: 1;
}

.activity-name {
  display: block;
  font-size: $body-md-size;
  font-weight: 600;
  color: $text-primary;
}

.activity-flow {
  display: block;
  font-size: $label-sm-size;
  color: $text-secondary;
  margin-top: 2px;
}

// =============================================================================
// Buttons
// =============================================================================

.gradient-btn {
  width: 100%;
  background: $button-gradient;
  color: $text-on-primary;
  border: none;
  border-radius: $radius-lg;
  padding: $spacing-md;
  font-size: $body-lg-size;
  font-weight: $body-lg-weight;
  box-shadow: $shadow-interactive;
  margin-top: $spacing-md;
}

.outline-btn {
  width: 100%;
  background: transparent;
  color: $text-secondary;
  border: 1px solid $border;
  border-radius: $radius-lg;
  padding: 14px;
  font-size: $body-md-size;
  margin-top: $spacing-sm;
}

// =============================================================================
// Receipt Card (Completed State)
// =============================================================================

.receipt-card {
  padding-top: $spacing-lg;
}

.receipt-divider {
  text-align: center;
  border-bottom: 2px dashed $divider;
  padding-bottom: $spacing-md;
  margin-bottom: $spacing-sm;
}

.receipt-label {
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  letter-spacing: $label-bold-letter;
  color: $text-hint;
  text-transform: uppercase;
  display: block;
}

.receipt-rows {
  padding: 0;
}

.receipt-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid $divider;
  animation: fadeInUp 0.4s ease-out both;
}
.receipt-row:nth-child(1) { animation-delay: 0.1s; }
.receipt-row:nth-child(2) { animation-delay: 0.2s; }
.receipt-row:nth-child(3) { animation-delay: 0.3s; }
.receipt-row:nth-child(4) { animation-delay: 0.4s; }
.receipt-row:nth-child(5) { animation-delay: 0.5s; }

.receipt-key {
  font-size: $body-md-size;
  color: $text-secondary;
}

.receipt-value {
  font-size: $body-md-size;
  font-weight: 600;
  color: $text-primary;
}

.receipt-value-verified {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: $body-md-size;
  font-weight: 600;
  color: $success;
}

// =============================================================================
// Error State
// =============================================================================

.error-box {
  background: #fef2f2;
  border-radius: $radius-md;
  padding: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.error-box-label {
  font-size: $body-md-size;
  font-weight: 600;
  color: #991b1b;
  display: block;
}

.error-box-text {
  font-size: $body-md-size;
  color: #b91c1c;
  line-height: 1.4;
  display: block;
}

.suggestions-box {
  margin-top: $spacing-md;
  padding: $spacing-sm $spacing-md;
  background: $surface-container-low;
  border-radius: $radius-md;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.suggestions-label {
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  color: $text-secondary;
  margin-bottom: 4px;
  display: block;
}

.suggestion-item {
  font-size: $body-md-size;
  color: $text-secondary;
  display: block;
  padding-left: 8px;
}
.suggestion-item::before {
  content: '• ';
  color: $primary;
}

// =============================================================================
// Checkmark Animation
// =============================================================================

.checkmark-path {
  stroke-dasharray: 30;
  stroke-dashoffset: 30;
  animation: drawCheck 0.5s ease-out 0.2s forwards;
}

@keyframes drawCheck {
  to { stroke-dashoffset: 0; }
}

// =============================================================================
// Confetti
// =============================================================================

.confetti-container {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: hidden;
}

.confetti-particle {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  opacity: 0.7;
  animation: confettiFall 3s ease-in-out infinite;
}

.cp1 {
  background: #FFD700;
  top: 20%;
  left: 10%;
  animation-delay: 0s;
}

.cp2 {
  background: $primary;
  top: 25%;
  left: 30%;
  width: 6px;
  height: 6px;
  animation-delay: 0.5s;
}

.cp3 {
  background: #22c55e;
  top: 15%;
  left: 55%;
  width: 10px;
  height: 10px;
  animation-delay: 1s;
}

.cp4 {
  background: $secondary;
  top: 30%;
  left: 75%;
  width: 7px;
  height: 7px;
  animation-delay: 1.5s;
}

.cp5 {
  background: #E63946;
  top: 22%;
  left: 88%;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  animation-delay: 0.8s;
}

@keyframes confettiFall {
  0% {
    transform: translateY(0) rotate(0deg) scale(1);
    opacity: 0.7;
  }
  50% {
    opacity: 0.5;
  }
  100% {
    transform: translateY(100vh) rotate(720deg) scale(0.5);
    opacity: 0;
  }
}

// =============================================================================
// Shared Animations
// =============================================================================

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
```

- [ ] **Step 2: Commit style changes**

```bash
git add src/modules/student/pages/attendance-confirmation.vue
git commit -m "feat: add attendance confirmation styles with animations and confetti"
```

---

### Task 4: Self-Review

- [ ] **Step 1: Verify the entry page doesn't use `up-loading-page` or `up-button`**

```bash
grep -n 'up-loading-page\|up-button' src/modules/student/pages/attendance-entry.vue
```
Expected: no matches (these were removed from the template).

- [ ] **Step 2: Verify the confirmation page doesn't use `up-loading-page`, `up-icon`, `up-tag`, or `up-button`**

```bash
grep -n 'up-loading-page\|up-icon\|up-tag\|up-button' src/modules/student/pages/attendance-confirmation.vue
```
Expected: no matches (all replaced with custom HTML/SVG).

- [ ] **Step 3: Confirm there are no lint errors**

```bash
npm run lint 2>&1 || npx eslint src/modules/student/pages/attendance-entry.vue src/modules/student/pages/attendance-confirmation.vue 2>&1 || echo "Lint check skipped (no lint script configured)"
```
If lint fails, fix any reported issues.

- [ ] **Step 4: Verify all script logic is preserved**

Check that the original script lines are intact: imports, type definitions, state refs, functions, `onLoad`.
```bash
grep -c 'onLoad' src/modules/student/pages/attendance-confirmation.vue
grep -c 'onConfirmAttendance' src/modules/student/pages/attendance-confirmation.vue
grep -c 'goToActivities' src/modules/student/pages/attendance-entry.vue
grep -c 'goToProgressList' src/modules/student/pages/attendance-confirmation.vue
```
Expected: each returns at least 1 match.
