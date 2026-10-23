<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getSessionAttendanceStats, getWindowAttendanceStats } from '@/app/data/api/president.api';
import type { SessionAttendanceStats, WindowAttendanceStats } from '@/app/data/models/president.models';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '../composables/use-president-org';

const { load } = usePresidentOrg();
const activityId = ref<number | null>(null);
const sessionId = ref<number | null>(null);
const stats = ref<SessionAttendanceStats | null>(null);
const detail = ref<WindowAttendanceStats | null>(null);
const selectedWindowId = ref<number | null>(null);
const isLoading = ref(true);
const errorMessage = ref('');
const isWindowLoading = ref(false);
const windowError = ref('');

const completionRate = computed(() => {
  const total = stats.value?.total_registered ?? 0;
  if (!total) return 0;
  return Math.min(100, Math.max(0, (stats.value?.completion_stats.completed_all ?? 0) / total * 100));
});

function parseId(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function loadStats() {
  if (!activityId.value || !sessionId.value) {
    errorMessage.value = 'Missing activity or session id';
    isLoading.value = false;
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';
  try {
    stats.value = await getSessionAttendanceStats(activityId.value, sessionId.value);
  } catch (error) {
    if (!handlePresidentApiError(error)) {
      errorMessage.value = error instanceof Error ? error.message : 'Failed to load session stats';
    }
  } finally {
    isLoading.value = false;
  }
}

async function loadWindowDetail(windowId: number) {
  if (!activityId.value) return;
  selectedWindowId.value = windowId;
  detail.value = null;
  windowError.value = '';
  isWindowLoading.value = true;
  try {
    detail.value = await getWindowAttendanceStats(activityId.value, windowId);
  } catch (error) {
    if (!handlePresidentApiError(error)) {
      windowError.value = error instanceof Error ? error.message : 'Failed to load window details';
    }
  } finally {
    isWindowLoading.value = false;
  }
}

function selectWindow(windowId: number) {
  if (selectedWindowId.value === windowId) {
    selectedWindowId.value = null;
    detail.value = null;
    windowError.value = '';
    return;
  }
  void loadWindowDetail(windowId);
}

function retryWindowDetail() {
  if (selectedWindowId.value !== null) void loadWindowDetail(selectedWindowId.value);
}

function formatDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function windowStatus(window: Pick<WindowAttendanceStats, 'is_active' | 'is_expired'> | SessionAttendanceStats['windows'][number]) {
  if (window.is_active && !window.is_expired) return { label: 'Active', className: 'badge-active' };
  if (window.is_expired) return { label: 'Expired', className: 'badge-expired' };
  return { label: 'Closed', className: 'badge-closed' };
}

function safePercentage(value: number): number {
  return Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
}

function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length > 1) return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function avatarColor(name: string): string {
  const palette = ['#E63946', '#FF8C42', '#FFD700', '#4CAF50', '#2196F3', '#722ED1', '#13C2C2'];
  const code = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[code % palette.length] ?? '#E63946';
}

onLoad(async (query = {}) => {
  if (!await load()) return bounceOutOfPresidentArea();
  activityId.value = parseId(query.activityId ?? query.id);
  sessionId.value = parseId(query.sessionId);
  await loadStats();
});
</script>

<template>
  <view class="page">
    <up-loading-page :loading="isLoading" loading-text="Loading session stats" />

    <view v-if="!isLoading && errorMessage && !stats" class="state-card">
      <text class="state-title">Could not load session stats</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadStats">Try Again</up-button>
    </view>

    <view v-else-if="!isLoading && stats" class="content-wrap">
      <view class="page-heading">
        <view class="heading-copy">
          <text class="eyebrow">ATTENDANCE REPORT</text>
          <text class="page-title">Session {{ stats.session_number }} stats</text>
        </view>
      </view>

      <view class="summary-card">
        <view class="summary-heading">
          <view class="summary-copy">
            <text class="activity-title">{{ stats.activity_name || 'Activity attendance' }}</text>
            <text class="summary-meta">{{ formatDate(stats.session_date) }}{{ stats.location ? ` · ${stats.location}` : '' }}</text>
          </view>
          <view class="window-count">
            <text class="window-count-value">{{ stats.total_windows }}</text>
            <text class="window-count-label">windows</text>
          </view>
        </view>
      </view>

      <view class="completion-card">
        <view class="completion-heading">
          <view>
            <text class="section-title">Attendance completion</text>
            <text class="section-subtitle">{{ stats.completion_stats.completed_all }} of {{ stats.total_registered }} students completed every window</text>
          </view>
          <text class="completion-rate">{{ Math.round(completionRate) }}%</text>
        </view>
        <view class="progress-track">
          <view class="progress-fill" :style="{ width: `${completionRate}%` }" />
        </view>
        <view class="completion-chips">
          <text class="completion-chip chip-complete">{{ stats.completion_stats.completed_all }} Complete</text>
          <text class="completion-chip chip-partial">{{ stats.completion_stats.completed_partial }} Partial</text>
          <text class="completion-chip chip-missed">{{ stats.completion_stats.completed_none }} Missed</text>
        </view>
      </view>

      <view class="section-heading">
        <view>
          <text class="section-title">Attendance windows</text>
          <text class="section-subtitle">Select a window to see each student’s scan status</text>
        </view>
        <text class="section-count">{{ stats.windows.length }}</text>
      </view>

      <up-empty v-if="!stats.windows.length" mode="list" text="No attendance windows for this session" />

      <view v-else class="window-list">
        <view
          v-for="window in stats.windows"
          :key="window.window_id"
          class="window-card"
          :class="{ 'window-card-selected': selectedWindowId === window.window_id }"
          @click="selectWindow(window.window_id)"
        >
          <view class="window-card-top">
            <view class="window-copy">
              <text class="window-title">Window {{ window.window_number }}</text>
              <text class="window-time">
                {{ formatDate(window.opens_at) }} · {{ formatTime(window.opens_at) }}<text v-if="window.closes_at"> – {{ formatTime(window.closes_at) }}</text>
              </text>
            </view>
            <text class="status-badge" :class="windowStatus(window).className">{{ windowStatus(window).label }}</text>
          </view>
          <view class="scan-summary">
            <text class="scan-label">Students scanned</text>
            <text class="scan-value">{{ window.total_scanned }} / {{ stats.total_registered }}</text>
          </view>
          <view class="progress-track progress-track-small">
            <view class="progress-fill progress-fill-scan" :style="{ width: `${safePercentage(window.scan_percentage)}%` }" />
          </view>
          <view class="window-card-footer">
            <text class="window-percentage">{{ Math.round(safePercentage(window.scan_percentage)) }}% attendance</text>
            <text class="window-action">{{ selectedWindowId === window.window_id ? 'Hide students' : 'View students' }}</text>
          </view>
        </view>
      </view>

      <view v-if="selectedWindowId !== null" class="detail-card">
        <view class="detail-heading">
          <view>
            <text class="section-title">{{ detail ? `Window ${detail.window_number} students` : 'Window students' }}</text>
            <text v-if="detail" class="section-subtitle">{{ detail.total_scanned }} of {{ detail.total_registered }} students scanned</text>
          </view>
          <text class="close-action" @click="selectWindow(selectedWindowId!)">Close</text>
        </view>

        <view v-if="isWindowLoading" class="inline-state">Loading students…</view>
        <view v-else-if="windowError" class="inline-error">
          <text>{{ windowError }}</text>
          <up-button size="mini" type="primary" :plain="true" @click="retryWindowDetail">Try again</up-button>
        </view>
        <view v-else-if="detail?.students.length" class="student-list">
          <view v-for="student in detail.students" :key="student.student_id" class="student-row">
            <view
              class="avatar"
              :style="{
                color: avatarColor(student.name),
                borderColor: avatarColor(student.name),
                backgroundColor: `${avatarColor(student.name)}22`,
              }"
            >
              <text>{{ avatarInitials(student.name) }}</text>
            </view>
            <view class="student-copy">
              <text class="student-name">{{ student.name }}</text>
              <text class="student-number">{{ student.student_number || 'Student number unavailable' }}</text>
            </view>
            <text class="scan-badge" :class="student.scanned ? 'badge-scanned' : 'badge-absent'">
              {{ student.scanned ? 'Scanned' : 'Not scanned' }}
            </text>
          </view>
        </view>
        <up-empty v-else mode="list" text="No students found for this window" />
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page {
  min-height: 100vh;
  padding: $container-margin;
  padding-bottom: 56rpx;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
}

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.page-heading,
.heading-copy,
.summary-heading,
.completion-heading,
.section-heading,
.detail-heading {
  display: flex;
}

.page-heading,
.summary-heading,
.completion-heading,
.section-heading,
.detail-heading {
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
}

.heading-copy,
.summary-copy,
.window-copy,
.student-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.eyebrow {
  color: $text-secondary;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  letter-spacing: 1.5rpx;
}

.page-title {
  color: $text-primary;
  font-family: $font-family;
  font-size: $h2-size;
  font-weight: $h3-weight;
}

.summary-card,
.completion-card,
.window-card,
.detail-card,
.state-card {
  background: $surface;
  border: 1px solid $border;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
}

.summary-card,
.completion-card,
.detail-card,
.state-card {
  padding: $spacing-md;
}

.summary-heading {
  align-items: flex-start;
}

.activity-title {
  color: $text-primary;
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
}

.summary-meta,
.section-subtitle,
.window-time,
.student-number {
  color: $text-secondary;
  font-size: $label-sm-size;
}

.window-count {
  min-width: 84rpx;
  border-radius: $radius-md;
  padding: $spacing-xs;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: rgba($primary, 0.08);
}

.window-count-value {
  color: $primary;
  font-size: $h3-size;
  font-weight: $h3-weight;
}

.window-count-label {
  color: $text-secondary;
  font-size: $label-sm-size;
}

.completion-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.completion-heading > view,
.section-heading > view,
.detail-heading > view {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.section-title {
  color: $text-primary;
  font-family: $font-family;
  font-size: $body-lg-size;
  font-weight: $h3-weight;
}

.section-subtitle {
  line-height: 1.4;
}

.completion-rate {
  color: $primary;
  font-size: $h2-size;
  font-weight: $h3-weight;
}

.progress-track {
  width: 100%;
  height: 12rpx;
  border-radius: $radius-full;
  background: #f0e6e5;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: inherit;
  background: $primary-gradient;
  transition: width 0.25s ease;
}

.completion-chips {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.completion-chip,
.status-badge,
.scan-badge {
  border-radius: $radius-full;
  padding: 6rpx 14rpx;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
}

.chip-complete,
.badge-scanned,
.badge-active {
  background: #ecfdf3;
  color: #166534;
}

.chip-partial {
  background: #fff7ed;
  color: #a45309;
}

.chip-missed,
.badge-absent {
  background: #fef2f2;
  color: #991b1b;
}

.section-heading {
  margin-top: $spacing-xs;
}

.section-count {
  min-width: 44rpx;
  height: 44rpx;
  border-radius: $radius-full;
  display: flex;
  align-items: center;
  justify-content: center;
  background: $surface;
  color: $text-secondary;
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
}

.window-list,
.student-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.window-card {
  padding: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.window-card-selected {
  border-color: $primary;
  box-shadow: $shadow-interactive;
}

.window-card-top,
.scan-summary,
.window-card-footer,
.student-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
}

.window-title {
  color: $text-primary;
  font-size: $body-lg-size;
  font-weight: $h3-weight;
}

.status-badge {
  flex-shrink: 0;
}

.badge-expired,
.badge-closed {
  background: #f8fafc;
  color: $text-secondary;
}

.scan-summary {
  font-size: $label-sm-size;
}

.scan-label {
  color: $text-secondary;
}

.scan-value,
.window-percentage {
  color: $text-primary;
  font-weight: $label-bold-weight;
}

.progress-track-small {
  height: 8rpx;
}

.progress-fill-scan {
  background: $success;
}

.window-card-footer {
  font-size: $label-sm-size;
}

.window-action,
.close-action {
  color: $primary;
  font-weight: $label-bold-weight;
}

.detail-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.student-row {
  justify-content: flex-start;
  padding: $spacing-xs 0;
  border-bottom: 1px solid $border;
}

.student-row:last-child {
  border-bottom: 0;
}

.avatar {
  width: 68rpx;
  height: 68rpx;
  flex: 0 0 68rpx;
  border: 2px solid $primary;
  border-radius: $radius-full;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: $label-bold-size;
  font-weight: $h3-weight;
}

.student-copy {
  flex: 1;
}

.student-name {
  color: $text-primary;
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
}

.scan-badge {
  flex-shrink: 0;
}

.state-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.state-title {
  color: $text-primary;
  font-size: $h3-size;
  font-weight: $h3-weight;
}

.state-message,
.inline-state,
.inline-error {
  color: $text-secondary;
  font-size: $body-md-size;
}

.inline-error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: $spacing-xs;
}
</style>
