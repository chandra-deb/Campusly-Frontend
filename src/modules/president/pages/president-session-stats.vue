<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getSessionAttendanceStats, getWindowAttendanceStats } from '@/app/data/api/president.api';
import type { SessionAttendanceStats, WindowAttendanceStats } from '@/app/data/models/president.models';
import type { RoleAttendanceBreakdown } from '@/app/data/models/activity.models';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '../composables/use-president-org';

type CompletionStatus = 'FULL' | 'PARTIAL' | 'NONE';
interface CompletionStudent {
  student_id: number;
  student_number: string;
  name: string;
  activity_id: number | null;
  role_label: string | null;
  scanned_windows: number;
  status: CompletionStatus;
}

const { load } = usePresidentOrg();
const activityId = ref<number | null>(null);
const sessionId = ref<number | null>(null);
const stats = ref<SessionAttendanceStats | null>(null);
const windowStatsById = ref<Record<number, WindowAttendanceStats>>({});
const completionStudents = ref<CompletionStudent[] | null>(null);
const selectedCompletionStatus = ref<CompletionStatus | null>(null);
const selectedRoleLabel = ref<string | null>(null);
const isLoading = ref(true);
const errorMessage = ref('');
const isCompletionRosterLoading = ref(false);
const completionRosterError = ref('');
const windowStatsError = ref('');

function hasClusterRoles(breakdown?: RoleAttendanceBreakdown[] | null): boolean {
  const rows = breakdown ?? [];
  if (rows.length > 1) return true;
  return rows.some((role) => Boolean(role.role_label?.trim()));
}

const showRoleBreakdown = computed(() => hasClusterRoles(stats.value?.role_breakdown));

const completionRate = computed(() => {
  const total = stats.value?.total_registered ?? 0;
  if (!total) return 0;
  return Math.min(100, Math.max(0, (stats.value?.completion_stats.completed_all ?? 0) / total * 100));
});

const roleFilterOptions = computed(() => {
  if (!showRoleBreakdown.value) return [];
  const labels: string[] = [];
  for (const role of stats.value?.role_breakdown ?? []) {
    const label = role.role_label?.trim();
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
});

const filteredCompletionStudents = computed(() => {
  if (!selectedCompletionStatus.value && !selectedRoleLabel.value) return [];
  return (completionStudents.value ?? []).filter((student) => {
    if (selectedCompletionStatus.value && student.status !== selectedCompletionStatus.value) return false;
    if (selectedRoleLabel.value && student.role_label !== selectedRoleLabel.value) return false;
    return true;
  });
});

const showCompletionRoster = computed(() =>
  selectedCompletionStatus.value !== null || selectedRoleLabel.value !== null,
);

const rosterTitle = computed(() => {
  if (selectedCompletionStatus.value) return completionStatusLabel(selectedCompletionStatus.value);
  if (selectedRoleLabel.value) return `${selectedRoleLabel.value} role`;
  return '';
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
  completionStudents.value = null;
  completionRosterError.value = '';
  windowStatsById.value = {};
  windowStatsError.value = '';
  try {
    stats.value = await getSessionAttendanceStats(activityId.value, sessionId.value);
    await loadWindowStatsSnapshots();
    if (showCompletionRoster.value) {
      await loadCompletionRoster(true);
    }
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      errorMessage.value = error instanceof Error ? error.message : 'Failed to load session stats';
    }
  } finally {
    isLoading.value = false;
  }
}

async function loadWindowStatsSnapshots() {
  if (!activityId.value || !stats.value) return;
  const currentActivityId = activityId.value;
  let failedCount = 0;
  const entries = await Promise.all(stats.value.windows.map(async (window) => {
    try {
      const snapshot = await getWindowAttendanceStats(currentActivityId, window.window_id);
      return [window.window_id, snapshot] as const;
    } catch {
      failedCount += 1;
      return null;
    }
  }));
  const next = { ...windowStatsById.value };
  for (const entry of entries) {
    if (entry) next[entry[0]] = entry[1];
  }
  windowStatsById.value = next;
  windowStatsError.value = failedCount
    ? `Could not load ${failedCount} window breakdown${failedCount === 1 ? '' : 's'}.`
    : '';
}

function retryWindowStats() {
  windowStatsError.value = '';
  void loadWindowStatsSnapshots();
}

async function fetchWindowStats(windowId: number): Promise<WindowAttendanceStats | null> {
  if (!activityId.value) return null;
  const cached = windowStatsById.value[windowId];
  if (cached) return cached;
  const snapshot = await getWindowAttendanceStats(activityId.value, windowId);
  windowStatsById.value = { ...windowStatsById.value, [windowId]: snapshot };
  return snapshot;
}

async function loadCompletionRoster(force = false) {
  if (!force && completionStudents.value !== null) return;
  if (isCompletionRosterLoading.value) return;
  if (!stats.value || !activityId.value) return;

  const windows = stats.value.windows;
  const currentActivityId = activityId.value;
  if (!currentActivityId) return;
  if (!windows.length) {
    completionStudents.value = [];
    return;
  }

  isCompletionRosterLoading.value = true;
  completionRosterError.value = '';
  try {
    const windowRosters = (await Promise.all(
      windows.map((window) => fetchWindowStats(window.window_id)),
    )).filter((item): item is WindowAttendanceStats => Boolean(item));
    const students = new Map<number, Omit<CompletionStudent, 'status'>>();

    for (const windowRoster of windowRosters) {
      for (const student of windowRoster.students) {
        let summary = students.get(student.student_id);
        if (!summary) {
          summary = {
            student_id: student.student_id,
            student_number: student.student_number,
            name: student.name,
            activity_id: student.activity_id || null,
            role_label: student.role_label ?? null,
            scanned_windows: 0,
          };
          students.set(student.student_id, summary);
        }
        if (student.scanned) summary.scanned_windows++;
        if (!summary.student_number && student.student_number) summary.student_number = student.student_number;
        if (!summary.name && student.name) summary.name = student.name;
        if (!summary.role_label && student.role_label) summary.role_label = student.role_label;
        if (!summary.activity_id && student.activity_id) summary.activity_id = student.activity_id;
      }
    }

    const totalWindows = windowRosters.length;
    completionStudents.value = [...students.values()]
      .map((student) => ({
        ...student,
        status: student.scanned_windows === totalWindows
          ? 'FULL' as const
          : student.scanned_windows > 0
            ? 'PARTIAL' as const
            : 'NONE' as const,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      completionRosterError.value = error instanceof Error ? error.message : 'Failed to load students';
    }
  } finally {
    isCompletionRosterLoading.value = false;
  }
}

function toggleCompletionFilter(status: CompletionStatus) {
  if (selectedCompletionStatus.value === status) {
    selectedCompletionStatus.value = null;
    return;
  }
  selectedCompletionStatus.value = status;
  void loadCompletionRoster();
}

function toggleRoleFilter(label: string) {
  if (selectedRoleLabel.value === label) {
    selectedRoleLabel.value = null;
    return;
  }
  selectedRoleLabel.value = label;
  void loadCompletionRoster();
}

function clearCompletionFilter() {
  selectedCompletionStatus.value = null;
  selectedRoleLabel.value = null;
}

function roleRate(role: RoleAttendanceBreakdown): number {
  if (!role.total_registered) return 0;
  return Math.min(100, Math.max(0, (role.total_attended / role.total_registered) * 100));
}

function retryCompletionRoster() {
  void loadCompletionRoster(true);
}

function completionStatusLabel(status: CompletionStatus): string {
  if (status === 'FULL') return 'Full attendance';
  if (status === 'PARTIAL') return 'Partial attendance';
  return 'No attendance';
}

function completionStatusClass(status: CompletionStatus): string {
  if (status === 'FULL') return 'student-status-full';
  if (status === 'PARTIAL') return 'student-status-partial';
  return 'student-status-none';
}

const selectedCompletionLabel = computed(() => {
  const status = selectedCompletionStatus.value;
  return status ? completionStatusLabel(status) : '';
});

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

function windowStatus(window: SessionAttendanceStats['windows'][number]) {
  if (window.is_active && !window.is_expired) return { label: 'Active', className: 'badge-active' };
  if (window.is_expired) return { label: 'Finished', className: 'badge-expired' };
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

      <view v-if="showRoleBreakdown" class="detail-card role-breakdown-card">
        <view class="detail-heading">
          <view>
            <text class="section-title">Attendance by role</text>
            <text class="section-subtitle">Session completion across eligible roles</text>
          </view>
        </view>
        <view class="role-breakdown-list">
          <view v-for="role in stats.role_breakdown" :key="role.activity_id" class="role-breakdown-row">
            <view class="role-breakdown-copy">
              <text class="role-breakdown-label">{{ role.role_label || 'Unlabelled role' }}</text>
              <text class="role-breakdown-meta">{{ role.total_attended }} / {{ role.total_registered }} completed</text>
            </view>
            <view class="progress-track progress-track-small">
              <view class="progress-fill" :style="{ width: `${roleRate(role)}%` }" />
            </view>
          </view>
        </view>
      </view>

      <view v-if="roleFilterOptions.length" class="role-filter-row" role="group" aria-label="Filter by role">
        <view
          class="role-filter-pill"
          :class="{ active: selectedRoleLabel === null }"
          role="button"
          :aria-pressed="selectedRoleLabel === null"
          @click="selectedRoleLabel = null"
        >All</view>
        <view
          v-for="label in roleFilterOptions"
          :key="label"
          class="role-filter-pill"
          :class="{ active: selectedRoleLabel === label }"
          role="button"
          :aria-pressed="selectedRoleLabel === label"
          @click="toggleRoleFilter(label)"
        >{{ label }}</view>
      </view>

      <view class="completion-card">
        <view class="completion-heading">
          <view>
            <text class="section-title">Attendance completion</text>
            <text class="section-subtitle">
              {{ stats.completion_stats.completed_all }} of {{ stats.total_registered }} students attended every window
            </text>
          </view>
          <text class="completion-rate">{{ Math.round(completionRate) }}%</text>
        </view>
        <view class="progress-track">
          <view class="progress-fill" :style="{ width: `${completionRate}%` }" />
        </view>
        <view class="completion-chips">
          <view
            class="completion-chip chip-complete"
            :class="{ 'completion-chip-selected': selectedCompletionStatus === 'FULL' }"
            @click="toggleCompletionFilter('FULL')"
          >
            <text>{{ stats.completion_stats.completed_all }} Full</text>
          </view>
          <view
            class="completion-chip chip-partial"
            :class="{ 'completion-chip-selected': selectedCompletionStatus === 'PARTIAL' }"
            @click="toggleCompletionFilter('PARTIAL')"
          >
            <text>{{ stats.completion_stats.completed_partial }} Partial</text>
          </view>
          <view
            class="completion-chip chip-missed"
            :class="{ 'completion-chip-selected': selectedCompletionStatus === 'NONE' }"
            @click="toggleCompletionFilter('NONE')"
          >
            <text>{{ stats.completion_stats.completed_none }} None</text>
          </view>
        </view>
      </view>

      <view v-if="showCompletionRoster" class="detail-card completion-roster">
        <view class="detail-heading">
          <view>
            <text class="section-title">{{ rosterTitle }}</text>
            <text class="section-subtitle">
              {{ isCompletionRosterLoading ? 'Loading session attendance…' : `${filteredCompletionStudents.length} students` }}
            </text>
          </view>
          <text class="close-action" @click="clearCompletionFilter">Clear</text>
        </view>

        <view v-if="isCompletionRosterLoading" class="inline-state">Loading student attendance…</view>
        <view v-else-if="completionRosterError" class="inline-error">
          <text>{{ completionRosterError }}</text>
          <up-button size="mini" type="primary" :plain="true" @click="retryCompletionRoster">Try again</up-button>
        </view>
        <view v-else-if="filteredCompletionStudents.length" class="student-list">
          <view v-for="student in filteredCompletionStudents" :key="student.student_id" class="student-row">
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
              <view class="student-name-row">
                <text class="student-name">{{ student.name }}</text>
                <text v-if="student.role_label" class="student-role-badge">{{ student.role_label }}</text>
              </view>
              <text class="student-number">{{ student.student_number || 'Student number unavailable' }}</text>
            </view>
            <text class="scan-badge" :class="completionStatusClass(student.status)">
              {{ student.scanned_windows }}/{{ stats.total_windows }} windows
            </text>
          </view>
        </view>
        <up-empty v-else mode="list" text="No students found in this category" />
      </view>

      <view class="section-heading">
        <text class="section-title">Attendance windows</text>
      </view>

      <view v-if="windowStatsError" class="inline-error window-stats-notice" role="status">
        <text>{{ windowStatsError }}</text>
        <up-button size="mini" type="primary" :plain="true" @click="retryWindowStats">Retry</up-button>
      </view>

      <up-empty v-if="!stats.windows.length" mode="list" text="No attendance windows for this session" />

      <view v-else class="window-list">
        <view
          v-for="window in stats.windows"
          :key="window.window_id"
          class="window-card"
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
          <view class="progress-track progress-track-small">
            <view class="progress-fill progress-fill-scan" :style="{ width: `${safePercentage(window.scan_percentage)}%` }" />
          </view>
          <view class="window-card-footer">
            <text class="window-metric">{{ window.total_scanned }} / {{ stats.total_registered }} scanned</text>
          </view>
          <view v-if="hasClusterRoles(windowStatsById[window.window_id]?.role_breakdown)" class="window-role-breakdown">
            <view
              v-for="role in windowStatsById[window.window_id].role_breakdown"
              :key="`${window.window_id}-${role.activity_id}`"
              class="window-role-row"
            >
              <text class="window-role-label">{{ role.role_label || 'Role' }}</text>
              <text class="window-role-value">{{ role.total_attended }} / {{ role.total_registered }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page {
  min-height: 100vh;
  padding: calc(#{$container-margin} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $container-margin calc(56rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
  box-sizing: border-box;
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
.completion-card {
  padding: $spacing-sm;
}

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
  gap: $spacing-xs;
}

.completion-heading > view,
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

.completion-chip {
  min-height: 64rpx;
  padding: 8rpx 18rpx;
  border: 2px solid transparent;
  display: flex;
  align-items: center;
  cursor: pointer;
}

.completion-chip-selected {
  border-color: currentColor;
  box-shadow: 0 0 0 2rpx rgba($primary, 0.1);
}

.chip-complete,
.badge-active {
  background: #ecfdf3;
  color: #166534;
}

.chip-partial {
  background: #fff7ed;
  color: #a45309;
}

.chip-missed,
.student-status-none {
  background: #fef2f2;
  color: #991b1b;
}

.student-status-full {
  background: #ecfdf3;
  color: #166534;
}

.student-status-partial {
  background: #fff7ed;
  color: #a45309;
}

.section-heading {
  margin-top: $spacing-xs;
}

.window-list,
.student-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.window-card {
  padding: $spacing-sm;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.window-card-top,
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

.window-metric {
  color: $text-primary;
  font-size: $label-sm-size;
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

.role-breakdown-list,
.role-breakdown-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.role-breakdown-row {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.role-breakdown-copy {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  flex-wrap: wrap;
}

.role-breakdown-label {
  color: $text-primary;
  font-size: $body-md-size;
  font-weight: 700;
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: normal;
}

.role-breakdown-meta {
  color: $text-secondary;
  font-size: $label-sm-size;
}

.role-filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.role-filter-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 64rpx;
  padding: 8rpx 20rpx;
  border-radius: $radius-full;
  border: 2px solid transparent;
  background: $surface;
  color: $text-secondary;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  box-shadow: $shadow-ambient;
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: normal;
  box-sizing: border-box;
}

.role-filter-pill.active {
  border-color: $primary;
  background: rgba($primary, 0.08);
  color: $primary;
}

.student-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
}

.student-role-badge {
  flex-shrink: 1;
  padding: 3rpx 12rpx;
  border-radius: $radius-full;
  background: #fff1e9;
  color: #a34418;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.4;
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: normal;
}

.window-role-breakdown {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding-top: 8rpx;
  border-top: 1px solid $border;
}

.window-role-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  font-size: $label-sm-size;
}

.window-role-label {
  color: $text-secondary;
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  white-space: normal;
}

.window-role-value {
  color: $text-primary;
  font-weight: $label-bold-weight;
  flex-shrink: 0;
}

.window-stats-notice {
  margin-bottom: $spacing-xs;
}
</style>
