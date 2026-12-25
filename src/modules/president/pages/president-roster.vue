<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { onLoad, onPullDownRefresh, onUnload } from '@dcloudio/uni-app';
import { downloadCsv } from '@/app/core/utils/csv';
import { getActivityRegistrations } from '@/app/data/api/activities.api';
import { getStudentAttendanceProgressForPresident } from '@/app/data/api/president.api';
import type {
  ActivityRegistrationsResponse,
  AttendanceProgressResponse,
  AttendanceSessionProgress,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { setStorageValue } from '@/app/core/services/storage.service';
import {
  BLOCK_HANDOFF_KEY,
  hasUpcomingSessions,
  selectAttendanceStudents,
  type AttendanceBlockHandoff,
  type AttendanceBlockKind,
} from '../utils/block-handoff';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '../composables/use-president-org';

interface RegisteredStudent {
  student_id: number;
  student_name: string;
  student_university_id: string | null;
  student_department: string;
  status: string;
}

type AttendanceCategory = 'full' | 'partial' | 'none';
type AttendanceFilter = 'all' | AttendanceCategory;

interface RosterRow {
  student: RegisteredStudent;
  progress: AttendanceProgressResponse | null;
  category: AttendanceCategory | null;
}

const PROGRESS_CONCURRENCY = 6;
const CATEGORY_ORDER: Record<AttendanceCategory, number> = { full: 0, partial: 1, none: 2 };
const CATEGORY_LABELS: Record<AttendanceCategory, string> = { full: 'Full', partial: 'Partial', none: 'None' };
const FILTERS: Array<{ value: AttendanceFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'full', label: 'Full' },
  { value: 'partial', label: 'Partial' },
  { value: 'none', label: 'None' },
];

const { load, org } = usePresidentOrg();
const activityId = ref<number | null>(null);
const activityTitle = ref('');
const registrations = ref<RegisteredStudent[]>([]);
const hasLoadedRegistrations = ref(false);
const searchQuery = ref('');
const activeFilter = ref<AttendanceFilter>('full');
const showExportOptions = ref(false);
const showBlockOptions = ref(false);
const isLoading = ref(true);
const isRefreshing = ref(false);
const isAttendanceExporting = ref(false);
const registrationsError = ref('');

// Attendance progress for every registered student, loaded in the background.
const progressById = ref<Record<number, AttendanceProgressResponse>>({});
const failedProgressIds = ref<number[]>([]);
const isLoadingProgress = ref(false);
const hasLoadedProgressOnce = ref(false);
const progressDone = ref(0);
const progressTotal = ref(0);

// Detail popup state.
const showDetail = ref(false);
const selectedStudent = ref<RegisteredStudent | null>(null);
const isProgressLoading = ref(false);
const progressError = ref('');
const selectedStudentNoLongerRegistered = ref(false);

let registrationRequestSequence = 0;
let progressRequestSequence = 0;
let progressLoadSequence = 0;

function categoryOf(progress: AttendanceProgressResponse): AttendanceCategory {
  if (progress.total_sessions > 0 && progress.completed_sessions >= progress.total_sessions) return 'full';
  if (progress.completed_sessions > 0) return 'partial';
  return 'none';
}

const rows = computed<RosterRow[]>(() => registrations.value.map((student) => {
  const progress = progressById.value[student.student_id] ?? null;
  return { student, progress, category: progress ? categoryOf(progress) : null };
}));

const counts = computed<Record<AttendanceFilter, number>>(() => {
  const result: Record<AttendanceFilter, number> = { all: rows.value.length, full: 0, partial: 0, none: 0 };
  for (const row of rows.value) {
    if (row.category) result[row.category] += 1;
  }
  return result;
});

// Keep the list in registration order until the first full load finishes,
// so rows don't jump around while attendance data is still streaming in.
const isInitialProgressLoading = computed(() => isLoadingProgress.value && !hasLoadedProgressOnce.value);

function rowRank(row: RosterRow): number {
  return row.category ? CATEGORY_ORDER[row.category] : 3;
}

function sortRows(list: RosterRow[]): RosterRow[] {
  return [...list].sort((a, b) => rowRank(a) - rowRank(b)
    || (a.student.student_name ?? '').localeCompare(b.student.student_name ?? ''));
}

const visibleRows = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  const filter = activeFilter.value;
  const list = rows.value.filter((row) => {
    if (filter !== 'all' && row.category !== filter) return false;
    if (!query) return true;
    return (row.student.student_name ?? '').toLowerCase().includes(query)
      || (row.student.student_university_id ?? '').toLowerCase().includes(query)
      || (row.student.student_department ?? '').toLowerCase().includes(query);
  });
  return isInitialProgressLoading.value ? list : sortRows(list);
});

const missedCount = computed(() => counts.value.none + counts.value.partial);
// If some sessions are still ahead, "None" students may simply not have attended yet.
const hasUpcomingWork = computed(() => {
  const sample = Object.values(progressById.value).find((progress) => progress.sessions.length > 0);
  return hasUpcomingSessions(sample?.sessions ?? [], Date.now());
});
const canBlock = computed(() => org.value?.role === 'PRESIDENT' && !isLoadingProgress.value && missedCount.value > 0);

const activeFilterLabel = computed(() => FILTERS.find((filter) => filter.value === activeFilter.value)?.label ?? 'All');
const defaultExportCount = computed(() => counts.value.full + counts.value.partial);
const currentViewDescription = computed(() => {
  const parts = [`${activeFilterLabel.value} attendance`];
  const query = searchQuery.value.trim();
  if (query) parts.push(`search “${query}”`);
  return parts.join(' · ');
});

const isFiltering = computed(() => activeFilter.value !== 'all' || searchQuery.value.trim().length > 0);
const progressLoadPercent = computed(() => (progressTotal.value
  ? Math.min(100, Math.round(progressDone.value / progressTotal.value * 100))
  : 0));

const selectedProgress = computed(() => (selectedStudent.value
  ? progressById.value[selectedStudent.value.student_id] ?? null
  : null));

const orderedSessions = computed(() => [...(selectedProgress.value?.sessions ?? [])]
  .sort((a, b) => a.session_number - b.session_number));

const completionPercentage = computed(() => {
  const total = selectedProgress.value?.total_sessions ?? 0;
  if (!total) return 0;
  return Math.min(100, Math.max(0, (selectedProgress.value?.completed_sessions ?? 0) / total * 100));
});

function parseActivityId(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function apiStatusCode(error: unknown): number | null {
  const code = (error as { statusCode?: unknown } | null)?.statusCode;
  const parsed = Number(code);
  return Number.isFinite(parsed) ? parsed : null;
}

function backToActivityList() {
  uni.showToast({ title: 'This activity is no longer available', icon: 'none' });
  uni.reLaunch({ url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST) });
}

async function fetchProgressBatch(
  id: number,
  students: RegisteredStudent[],
  sequence: number,
): Promise<{ failed: RegisteredStudent[]; aborted: boolean }> {
  const failed: RegisteredStudent[] = [];
  let aborted = false;
  let cursor = 0;

  const worker = async () => {
    while (!aborted && sequence === progressLoadSequence) {
      const student = students[cursor++];
      if (!student) return;
      try {
        const response = await getStudentAttendanceProgressForPresident(id, student.student_id);
        if (sequence !== progressLoadSequence) return;
        progressById.value[student.student_id] = response;
        progressDone.value += 1;
      } catch (error) {
        if (sequence !== progressLoadSequence) return;
        const statusCode = apiStatusCode(error);
        if (statusCode === 404) {
          aborted = true;
          backToActivityList();
          return;
        }
        if (statusCode === 403) {
          // No access to this activity's attendance: stop and surface it as a load failure
          // instead of bouncing the president out of the whole area.
          aborted = true;
          failed.push(student, ...students.slice(cursor));
          return;
        }
        failed.push(student);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(PROGRESS_CONCURRENCY, students.length) }, worker));
  return { failed, aborted };
}

// Loads attendance progress for all registered students with limited concurrency.
// By default only students without cached progress are fetched; `force` refetches everyone.
async function loadAllProgress(force = false) {
  const id = activityId.value;
  if (!id) return;

  const sequence = ++progressLoadSequence;
  const pending = registrations.value.filter((student) => force || !progressById.value[student.student_id]);
  failedProgressIds.value = [];
  if (!pending.length) {
    isLoadingProgress.value = false;
    hasLoadedProgressOnce.value = true;
    return;
  }

  isLoadingProgress.value = true;
  progressDone.value = 0;
  progressTotal.value = pending.length;

  let result = await fetchProgressBatch(id, pending, sequence);
  if (!result.aborted && result.failed.length && sequence === progressLoadSequence) {
    result = await fetchProgressBatch(id, result.failed, sequence);
  }
  if (sequence !== progressLoadSequence) return;

  failedProgressIds.value = result.failed.map((student) => student.student_id);
  isLoadingProgress.value = false;
  hasLoadedProgressOnce.value = true;
}

async function loadRegistrations(showPageLoading = false, refreshProgress = false) {
  if (!activityId.value) {
    isLoading.value = false;
    uni.stopPullDownRefresh();
    backToActivityList();
    return;
  }

  const sequence = ++registrationRequestSequence;
  if (showPageLoading) isLoading.value = true;
  registrationsError.value = '';
  try {
    const response: ActivityRegistrationsResponse = await getActivityRegistrations(activityId.value, 'REGISTERED');
    if (sequence !== registrationRequestSequence) return;

    activityTitle.value = response.activity_title || 'Activity attendance';
    registrations.value = response.registrations.map((student) => ({
      student_id: student.student_id,
      student_name: student.student_name,
      student_university_id: student.student_university_id,
      student_department: student.student_department,
      status: student.status,
    }));
    hasLoadedRegistrations.value = true;

    if (selectedStudent.value) {
      const current = response.registrations.find((student) => student.student_id === selectedStudent.value?.student_id);
      selectedStudentNoLongerRegistered.value = !current || current.status !== 'REGISTERED';
      if (current) selectedStudent.value = current;
    }

    void loadAllProgress(refreshProgress);
  } catch (error) {
    if (sequence !== registrationRequestSequence) return;
    if (apiStatusCode(error) === 404) {
      backToActivityList();
    } else if (!await handlePresidentApiError(error)) {
      registrationsError.value = error instanceof Error ? error.message : 'Could not load registered students.';
    }
  } finally {
    if (sequence === registrationRequestSequence) {
      isLoading.value = false;
      isRefreshing.value = false;
      uni.stopPullDownRefresh();
    }
  }
}

async function refreshRegistrations() {
  if (isRefreshing.value || isLoading.value) {
    uni.stopPullDownRefresh();
    return;
  }
  isRefreshing.value = true;
  await loadRegistrations(false, true);
}

function openStudent(student: RegisteredStudent) {
  progressRequestSequence += 1;
  selectedStudent.value = student;
  progressError.value = '';
  isProgressLoading.value = false;
  selectedStudentNoLongerRegistered.value = false;
  showDetail.value = true;

  if (!progressById.value[student.student_id]) void fetchSelectedProgress(student);
}

function closeDetail() {
  progressRequestSequence += 1;
  showDetail.value = false;
  isProgressLoading.value = false;
}

// Fallback used when a student's progress isn't in the cache yet (still loading or failed).
async function fetchSelectedProgress(student: RegisteredStudent) {
  progressError.value = '';
  if (student.status !== 'REGISTERED') {
    progressError.value = 'This student is no longer registered. Refresh the student list before viewing attendance.';
    selectedStudentNoLongerRegistered.value = true;
    return;
  }
  if (!activityId.value || !student.student_id) {
    progressError.value = 'Could not identify this student’s attendance record.';
    return;
  }

  const sequence = ++progressRequestSequence;
  isProgressLoading.value = true;
  try {
    const response = await getStudentAttendanceProgressForPresident(activityId.value, student.student_id);
    if (sequence === progressRequestSequence) progressById.value[student.student_id] = response;
  } catch (error) {
    if (sequence !== progressRequestSequence) return;
    const statusCode = apiStatusCode(error);
    if (statusCode === 403) {
      progressError.value = 'You don’t have permission to view attendance detail for this activity.';
    } else if (statusCode === 404) {
      backToActivityList();
    } else if (!await handlePresidentApiError(error)) {
      progressError.value = error instanceof Error ? error.message : 'Could not load attendance progress.';
    }
  } finally {
    if (sequence === progressRequestSequence) isProgressLoading.value = false;
  }
}

function retryProgress() {
  if (selectedStudent.value) void fetchSelectedProgress(selectedStudent.value);
}

function openExportOptions() {
  if (isAttendanceExporting.value || isLoadingProgress.value || !registrations.value.length) return;
  showExportOptions.value = true;
}

function openBlockOptions() {
  if (!canBlock.value || org.value?.role !== 'PRESIDENT') return;
  showBlockOptions.value = true;
}

// Passes the already-loaded attendance result to the block flow so the president only has to review and confirm.
function startBlock(kind: AttendanceBlockKind) {
  if (org.value?.role !== 'PRESIDENT') return;
  const id = activityId.value;
  showBlockOptions.value = false;
  if (!id) return;

  const students = selectAttendanceStudents(rows.value.map((row) => ({
    student_id: row.student.student_id,
    completed: row.progress?.completed_sessions ?? 0,
    total: row.progress?.total_sessions ?? 0,
    category: row.category,
  })), kind);
  if (!students.length) {
    uni.showToast({ title: 'No students match', icon: 'none' });
    return;
  }

  const handoff: AttendanceBlockHandoff = { activityId: id, activityTitle: activityTitle.value, kind, students, createdAt: Date.now() };
  setStorageValue(BLOCK_HANDOFF_KEY, handoff);
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_BLOCK_CREATE)}?activityId=${id}&from=roster` });
}

type ExportMode = 'default' | 'filter';

async function exportAttendanceCsv(mode: ExportMode) {
  showExportOptions.value = false;
  if (!activityId.value || isAttendanceExporting.value || isLoadingProgress.value) return;

  isAttendanceExporting.value = true;
  try {
    if (registrations.value.some((student) => !progressById.value[student.student_id])) {
      await loadAllProgress();
    }
    if (registrations.value.some((student) => !progressById.value[student.student_id])) {
      uni.showToast({ title: 'Attendance unavailable for some students. Try again.', icon: 'none' });
      return;
    }

    const query = searchQuery.value.trim();
    const selected = mode === 'default'
      ? sortRows(rows.value.filter((row) => row.category === 'full' || row.category === 'partial'))
      : visibleRows.value;
    const fileSuffix = mode === 'default'
      ? 'attendance full and partial'
      : `attendance ${activeFilterLabel.value}${query ? ` search ${query}` : ''}`;

    const exportable = selected.filter((row) => row.progress && row.category);
    if (!exportable.length) {
      uni.showToast({ title: 'No students to export', icon: 'none' });
      return;
    }

    const exportRows = [
      ['S.No', 'Name', 'ID', 'Department', 'Attendance', 'Completed Sessions', 'Total Sessions', 'Attendance %'],
      ...exportable.map(({ student, progress, category }, index) => {
        const percentage = progress && progress.total_sessions
          ? Math.round(progress.completed_sessions / progress.total_sessions * 100)
          : 0;
        return [
          index + 1,
          student.student_name,
          student.student_university_id,
          student.student_department,
          category ? CATEGORY_LABELS[category] : '',
          progress?.completed_sessions ?? 0,
          progress?.total_sessions ?? 0,
          `${percentage}%`,
        ];
      }),
    ];
    downloadCsv(`${activityTitle.value || 'activity'} ${fileSuffix}`, exportRows);
    uni.showToast({ title: 'Attendance CSV downloaded', icon: 'success' });
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      uni.showToast({ title: 'Could not export attendance', icon: 'none' });
    }
  } finally {
    isAttendanceExporting.value = false;
  }
}

function sessionStatus(session: AttendanceSessionProgress): 'complete' | 'partial' | 'absent' {
  if (session.is_complete) return 'complete';
  if (session.attended_windows > 0) return 'partial';
  return 'absent';
}

function sessionStatusLabel(session: AttendanceSessionProgress): string {
  const status = sessionStatus(session);
  return status === 'complete' ? 'Complete' : status === 'partial' ? 'Partial' : 'Absent';
}

function formatSessionDate(session: AttendanceSessionProgress): string {
  const value = session.session_date || session.start_time;
  if (!value) return 'Date not set';
  const date = session.session_date
    ? new Date(session.session_date.slice(0, 10) + 'T00:00:00')
    : new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatSessionTime(session: AttendanceSessionProgress): string {
  if (!session.start_time) return '';
  const start = new Date(session.start_time);
  if (Number.isNaN(start.getTime())) return '';
  const from = start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!session.end_time) return from;
  const end = new Date(session.end_time);
  if (Number.isNaN(end.getTime())) return from;
  const to = end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return from + '–' + to;
}

function formatPercent(completedSessions: number): string {
  const total = selectedProgress.value?.total_sessions ?? 0;
  const rate = total ? completedSessions / total * 100 : 0;
  return Math.min(100, Math.max(0, Number.isFinite(rate) ? rate : 0)) + '%';
}

function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function avatarColor(name: string): string {
  const palette = ['#E63946', '#FF8C42', '#FFD700', '#4CAF50', '#2196F3', '#722ED1', '#13C2C2'];
  const code = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[code % palette.length] ?? '#E63946';
}

function cancelPendingWork() {
  registrationRequestSequence += 1;
  progressRequestSequence += 1;
  progressLoadSequence += 1;
}

onLoad(async (query = {}) => {
  if (!await load()) return bounceOutOfPresidentArea();
  activityId.value = parseActivityId(query.activityId ?? query.id);
  await loadRegistrations(true);
});

onPullDownRefresh(() => {
  void refreshRegistrations();
});

onBeforeUnmount(cancelPendingWork);
onUnload(cancelPendingWork);
</script>

<template>
  <view class="page">
    <view class="page-toolbar">
      <view class="toolbar-copy">
        <text class="activity-title">{{ activityTitle || 'Attendance roster' }}</text>
      </view>
      <up-button
        class="export-action"
        type="success"
        size="small"
        icon="download"
        :loading="isAttendanceExporting"
        :disabled="isAttendanceExporting || isLoadingProgress || !registrations.length"
        @click="openExportOptions"
      >
        Export Attendance
      </up-button>
    </view>

    <view class="search-card">
      <up-input v-model="searchQuery" placeholder="Search name, student ID or department" border="surround" clearable />
    </view>

    <view v-if="isLoading && !hasLoadedRegistrations" class="state-card">
      <up-loading-icon mode="circle" />
      <text class="state-copy">Loading registered students…</text>
    </view>
    <view v-else-if="registrationsError && !hasLoadedRegistrations" class="state-card">
      <text class="state-title">Could not load attendance roster</text>
      <text class="state-copy">{{ registrationsError }}</text>
      <up-button size="small" type="primary" @click="loadRegistrations(true)">Try again</up-button>
    </view>
    <template v-else>
      <view v-if="registrationsError" class="inline-error">Could not refresh the student list: {{ registrationsError }}</view>

      <template v-if="registrations.length">
        <view class="filter-row">
          <view
            v-for="filter in FILTERS"
            :key="filter.value"
            class="filter-chip"
            :class="['filter-chip--' + filter.value, { 'filter-chip--active': activeFilter === filter.value }]"
            @click="activeFilter = filter.value"
          >
            <text class="filter-label">{{ filter.label }}</text>
            <text class="filter-count">{{ counts[filter.value] }}</text>
          </view>
        </view>

        <view v-if="canBlock" class="block-card">
          <view class="block-card-copy">
            <text class="block-card-title">{{ missedCount }} student{{ missedCount === 1 ? '' : 's' }} didn't fully attend</text>
            <text class="block-card-sub">{{ counts.none }} none · {{ counts.partial }} partial</text>
          </view>
          <view class="block-card-btn" hover-class="block-card-btn-hover" @click="openBlockOptions">
            <up-icon name="lock" size="14" color="#ffffff" /><text>Block…</text>
          </view>
        </view>

        <view v-if="isLoadingProgress" class="progress-loading">
          <text class="progress-loading-copy">Loading attendance {{ progressDone }}/{{ progressTotal }}</text>
          <view class="progress-track"><view class="progress-fill" :style="{ width: progressLoadPercent + '%' }" /></view>
        </view>
        <view v-else-if="failedProgressIds.length" class="stale-note">
          <text>Attendance could not be loaded for {{ failedProgressIds.length }} student{{ failedProgressIds.length === 1 ? '' : 's' }}.</text>
          <text class="refresh-link" @click="loadAllProgress()">Retry</text>
        </view>

        <view class="journey-wrap">
          <view class="journey-header">
            <text class="journey-icon">👥</text>
            <text class="section-title">Registered students</text>
            <text class="count-badge">{{ isFiltering ? visibleRows.length + ' of ' + registrations.length : registrations.length + ' registered' }}</text>
          </view>

          <view v-if="!visibleRows.length && isInitialProgressLoading" class="empty-state">
            <up-loading-icon mode="circle" />
            <text class="state-copy">Loading attendance…</text>
          </view>
          <view v-else-if="!visibleRows.length" class="empty-state">
            <text class="empty-icon">⌕</text>
            <text class="state-title">No students found</text>
            <text class="state-copy">Try another name, student ID or attendance filter.</text>
          </view>
          <view v-else class="journey-list student-list">
            <view
              v-for="row in visibleRows"
              :key="row.student.student_id"
              class="student-card"
              @click="openStudent(row.student)"
            >
              <view
                class="avatar"
                :style="{
                  color: avatarColor(row.student.student_name),
                  borderColor: avatarColor(row.student.student_name),
                  backgroundColor: `${avatarColor(row.student.student_name)}22`,
                }"
              >
                <text>{{ avatarInitials(row.student.student_name) }}</text>
              </view>
              <view class="student-copy">
                <text class="student-name">{{ row.student.student_name || 'Unknown student' }}</text>
                <view class="student-meta-row">
                  <text class="student-id-label">ID</text>
                  <text class="student-meta">{{ row.student.student_university_id || 'Student ID unavailable' }}</text>
                </view>
                <view v-if="row.student.student_department" class="student-meta-row">
                  <up-icon name="grid" size="14" color="#666666" />
                  <text class="student-meta">{{ row.student.student_department }}</text>
                </view>
              </view>
              <view class="student-attendance">
                <view v-if="row.category" class="attendance-badge" :class="'attendance-badge--' + row.category">
                  <text>{{ CATEGORY_LABELS[row.category] }}</text>
                </view>
                <view v-else-if="isLoadingProgress" class="skeleton-line attendance-skeleton" />
                <view v-else class="attendance-badge attendance-badge--unknown"><text>Unavailable</text></view>
                <text v-if="row.progress" class="attendance-count">
                  {{ row.progress.completed_sessions }}/{{ row.progress.total_sessions }} sessions
                </text>
              </view>
            </view>
          </view>
        </view>
      </template>

      <view v-else class="journey-wrap empty-roster">
        <view class="journey-header">
          <text class="journey-icon">👥</text>
          <text class="section-title">Registered students</text>
        </view>
        <view class="empty-state">
          <text class="empty-icon">▢</text>
          <text class="state-title">No registered students</text>
          <text class="state-copy">The attendance roster will appear once students register for this activity.</text>
        </view>
      </view>
    </template>

    <up-popup :show="showBlockOptions" mode="center" round="16" @close="showBlockOptions = false">
      <view class="export-modal">
        <view class="export-head">
          <view class="export-head-icon"><up-icon name="lock" color="#ffffff" size="20" /></view>
          <view class="export-head-copy">
            <text class="export-title">Block from this activity</text>
            <text class="export-subtitle">You'll review the list and set the reason and rules next</text>
          </view>
          <view class="export-close" @click="showBlockOptions = false">
            <up-icon name="close" color="#909193" size="16" />
          </view>
        </view>

        <view v-if="hasUpcomingWork" class="block-warning">
          <up-icon name="info-circle" size="16" color="#92400e" />
          <text>Some sessions haven't finished yet. Students shown as "None" may still attend.</text>
        </view>
        <view v-if="failedProgressIds.length" class="block-warning">
          <up-icon name="info-circle" size="16" color="#92400e" />
          <text>Attendance couldn't be loaded for {{ failedProgressIds.length }} student{{ failedProgressIds.length === 1 ? '' : 's' }}; they're not included.</text>
        </view>

        <view class="export-options">
          <view class="export-option" :class="{ 'export-option--disabled': !counts.none }" @click="counts.none && startBlock('none')">
            <view class="export-option-icon"><up-icon name="close-circle" color="#E63946" size="20" /></view>
            <view class="export-option-body">
              <text class="export-option-title">Didn't attend</text>
              <text class="export-option-copy">Registered but completed no sessions</text>
              <view class="export-option-tags"><text class="export-tag">{{ counts.none }} student{{ counts.none === 1 ? '' : 's' }}</text></view>
            </view>
          </view>
          <view class="export-option" :class="{ 'export-option--disabled': !counts.partial }" @click="counts.partial && startBlock('partial')">
            <view class="export-option-icon"><up-icon name="minus-circle" color="#E63946" size="20" /></view>
            <view class="export-option-body">
              <text class="export-option-title">Partial attendance</text>
              <text class="export-option-copy">Completed some sessions, but not all</text>
              <view class="export-option-tags"><text class="export-tag export-tag--partial">{{ counts.partial }} student{{ counts.partial === 1 ? '' : 's' }}</text></view>
            </view>
          </view>
          <view class="export-option" :class="{ 'export-option--disabled': !missedCount }" @click="missedCount && startBlock('both')">
            <view class="export-option-icon"><up-icon name="list" color="#E63946" size="20" /></view>
            <view class="export-option-body">
              <text class="export-option-title">Both</text>
              <text class="export-option-copy">Everyone who didn't attend every session</text>
              <view class="export-option-tags"><text class="export-tag">{{ missedCount }} students</text></view>
            </view>
          </view>
        </view>
      </view>
    </up-popup>

    <up-popup :show="showExportOptions" mode="center" round="16" @close="showExportOptions = false">
      <view class="export-modal">
        <view class="export-head">
          <view class="export-head-icon"><up-icon name="download" color="#ffffff" size="20" /></view>
          <view class="export-head-copy">
            <text class="export-title">Export attendance</text>
            <text class="export-subtitle">Choose what to include in the CSV</text>
          </view>
          <view class="export-close" @click="showExportOptions = false">
            <up-icon name="close" color="#909193" size="16" />
          </view>
        </view>

        <view class="export-options">
          <view
            class="export-option"
            :class="{ 'export-option--disabled': !defaultExportCount }"
            @click="defaultExportCount && exportAttendanceCsv('default')"
          >
            <view class="export-option-icon"><up-icon name="list" color="#E63946" size="20" /></view>
            <view class="export-option-body">
              <text class="export-option-title">Default</text>
              <text class="export-option-copy">Full attendance first, then partial</text>
              <view class="export-option-tags">
                <text class="export-tag export-tag--full">Full {{ counts.full }}</text>
                <text class="export-tag export-tag--partial">Partial {{ counts.partial }}</text>
              </view>
            </view>
            <up-icon name="arrow-right" color="#9aa0a6" size="16" />
          </view>

          <view
            class="export-option"
            :class="{ 'export-option--disabled': !visibleRows.length }"
            @click="visibleRows.length && exportAttendanceCsv('filter')"
          >
            <view class="export-option-icon"><up-icon name="search" color="#E63946" size="20" /></view>
            <view class="export-option-body">
              <text class="export-option-title">Current filter</text>
              <text class="export-option-copy">{{ currentViewDescription }}</text>
              <view class="export-option-tags">
                <text class="export-tag">{{ visibleRows.length }} student{{ visibleRows.length === 1 ? '' : 's' }}</text>
              </view>
            </view>
            <up-icon name="arrow-right" color="#9aa0a6" size="16" />
          </view>
        </view>
      </view>
    </up-popup>

    <up-popup :show="showDetail" mode="center" round="16" @close="closeDetail">
      <view v-if="selectedStudent" class="detail-modal">
        <view class="detail-head">
          <view class="avatar identity-avatar">{{ selectedStudent.student_name.trim().slice(0, 1).toUpperCase() || '?' }}</view>
          <view class="student-copy">
            <text class="student-name">{{ selectedStudent.student_name || 'Unknown student' }}</text>
            <text class="student-meta">
              {{ selectedStudent.student_university_id || 'Student ID unavailable' }}
              <template v-if="selectedStudent.student_department"> · {{ selectedStudent.student_department }}</template>
            </text>
          </view>
          <up-icon name="close" color="#909193" size="20" @click="closeDetail" />
        </view>

        <scroll-view scroll-y class="detail-scroll">
          <view class="detail-body">
            <text v-if="selectedStudentNoLongerRegistered" class="registered-badge registered-badge--stale detail-badge">NO LONGER REGISTERED</text>

            <view v-if="selectedProgress" class="progress-summary">
              <view class="summary-heading">
                <text class="summary-title">Attendance progress</text>
                <text class="summary-percent">{{ Math.round(completionPercentage) }}%</text>
              </view>
              <view class="progress-track"><view class="progress-fill" :style="{ width: formatPercent(selectedProgress.completed_sessions) }" /></view>
              <view class="summary-stats">
                <view class="summary-stat">
                  <text class="summary-stat-value">{{ selectedProgress.completed_sessions }}/{{ selectedProgress.total_sessions }}</text>
                  <text class="summary-stat-label">Sessions</text>
                </view>
                <view class="summary-stat">
                  <text class="summary-stat-value">{{ selectedProgress.attended_windows }}/{{ selectedProgress.total_windows }}</text>
                  <text class="summary-stat-label">Windows</text>
                </view>
                <view class="summary-stat">
                  <text class="summary-stat-value">{{ Math.round(completionPercentage) }}%</text>
                  <text class="summary-stat-label">Complete</text>
                </view>
              </view>
            </view>

            <view v-if="selectedStudentNoLongerRegistered" class="stale-note">
              <text>This student is no longer on the registered list. Refresh the roster before relying on this progress.</text>
            </view>

            <view v-if="isProgressLoading && !selectedProgress" class="loading-detail">
              <text class="state-copy">Loading attendance progress…</text>
              <view class="skeleton-card"><view class="skeleton-line skeleton-short" /><view class="skeleton-line skeleton-value" /><view class="skeleton-line" /></view>
              <view v-for="index in 3" :key="index" class="skeleton-card skeleton-session"><view class="skeleton-line skeleton-short" /><view class="skeleton-line skeleton-medium" /></view>
            </view>
            <view v-else-if="progressError && !selectedProgress" class="state-card detail-state">
              <text class="state-title">Could not load attendance progress</text>
              <text class="state-copy">{{ progressError }}</text>
              <up-button v-if="progressError.includes('permission')" size="small" :plain="true" @click="closeDetail">Close</up-button>
              <up-button v-else-if="!selectedStudentNoLongerRegistered" size="small" type="primary" @click="retryProgress">Try again</up-button>
            </view>

            <template v-else-if="selectedProgress">
              <view class="journey-header detail-sessions-header">
                <text class="journey-icon">🏆</text>
                <text class="section-title">Session Journey</text>
                <text class="count-badge">{{ selectedProgress.sessions.length }} total</text>
              </view>
              <view v-if="!selectedProgress.sessions.length" class="empty-state">
                <text class="empty-icon">▢</text>
                <text class="state-title">No sessions scheduled</text>
                <text class="state-copy">This activity does not have any attendance sessions yet.</text>
              </view>
              <view v-else class="journey-list">
                <view v-for="session in orderedSessions" :key="session.session_id" class="session-card" :class="'session-card--' + sessionStatus(session)">
                  <view class="session-card-main">
                    <view class="session-icon" :class="'session-icon--' + sessionStatus(session)">
                      <text class="session-icon-text">{{ sessionStatus(session) === 'complete' ? '✓' : sessionStatus(session) === 'partial' ? '!' : '×' }}</text>
                    </view>
                    <view class="session-info">
                      <view class="session-info-top">
                        <view class="session-copy">
                          <text class="session-title">Session {{ session.session_number }}</text>
                          <text class="session-date">{{ formatSessionDate(session) }}<template v-if="formatSessionTime(session)"> · {{ formatSessionTime(session) }}</template></text>
                        </view>
                        <text class="session-status" :class="'status-' + sessionStatus(session)">{{ sessionStatusLabel(session) }}</text>
                      </view>
                      <text class="session-meta">{{ session.attended_windows }}/{{ session.total_windows }} attendance windows scanned</text>
                    </view>
                  </view>
                </view>
              </view>
            </template>
          </view>
        </scroll-view>
      </view>
    </up-popup>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { position: relative; z-index: 0; isolation: isolate; box-sizing: border-box; min-height: 100vh; padding: calc(#{$spacing-md} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-md calc(#{$spacing-md} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))); display: flex; flex-direction: column; gap: $spacing-sm; background: $background; }
.page::before { content: ''; position: fixed; inset: 0; z-index: -1; background: $background; pointer-events: none; }
.page-toolbar { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; padding: 4rpx 2rpx; }
.toolbar-copy { min-width: 0; display: flex; flex-direction: column; gap: 3rpx; }
.activity-title { overflow: hidden; color: $text-primary; font-size: 27rpx; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }

.export-action { flex: none; width: auto; min-width: 220rpx; margin: 0; }
.block-card { display: flex; align-items: center; gap: $spacing-sm; padding: $spacing-sm $spacing-md; border-radius: $radius-lg; background: #fff5f5; border: 1px solid rgba($primary, .25); }
.block-card-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.block-card-title { color: $text-primary; font-size: 25rpx; font-weight: 750; }
.block-card-sub { color: $text-secondary; font-size: 21rpx; }
.block-card-btn { flex: none; display: flex; align-items: center; gap: 8rpx; padding: 14rpx 26rpx; border-radius: $radius-full; background: $primary-gradient; color: #fff; font-size: 24rpx; font-weight: 700; box-shadow: $shadow-interactive; }
.block-card-btn-hover { opacity: .85; }
.block-warning { display: flex; align-items: flex-start; gap: 10rpx; padding: 14rpx 18rpx; border-radius: $radius; background: #fff7e0; color: #92400e; font-size: 21rpx; line-height: 1.45; }
.progress-summary { padding: $spacing-md; border-radius: $radius-lg; display: flex; flex-direction: column; gap: $spacing-sm; background: $surface; box-shadow: $shadow-ambient; }
.summary-heading { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; }
.summary-title { color: $text-primary; font-size: 24rpx; font-weight: 750; }
.summary-percent { color: $primary; font-size: 26rpx; font-weight: 800; }
.progress-track { overflow: hidden; height: 10rpx; border-radius: 999rpx; background: #f0e6e5; }
.progress-fill { height: 100%; border-radius: inherit; background: $primary-gradient; }
.summary-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: $spacing-xs; }
.summary-stat { display: flex; flex-direction: column; gap: 3rpx; }
.summary-stat-value { color: $text-primary; font-size: 21rpx; font-weight: 750; }
.summary-stat-label { color: $text-secondary; font-size: 18rpx; }
.search-card,.journey-wrap,.state-card,.skeleton-card { border-radius: $radius-lg; background: $surface; box-shadow: $shadow-ambient; }
.search-card { max-width: 760px; padding: $spacing-xs; display: flex; flex-direction: column; gap: 5rpx; }
.state-copy,.student-meta,.session-meta,.session-date { color: $text-secondary; font-size: 20rpx; line-height: 1.45; }
.journey-wrap { padding: $spacing-lg; }
.journey-header { display: flex; align-items: center; gap: $spacing-xs; margin-bottom: $spacing-lg; }
.journey-icon { font-size: 28rpx; }
.section-title { min-width: 0; color: $text-primary; font-size: 26rpx; font-weight: 700; }
.count-badge { flex-shrink: 0; margin-left: auto; padding: 6rpx 12rpx; border-radius: $radius-full; color: $primary-dark; background: rgba($primary, .1); font-size: 19rpx; font-weight: 700; }
.journey-list { display: flex; flex-direction: column; gap: $spacing-sm; }
.student-list { display: grid; grid-template-columns: minmax(0, 1fr); }
.student-card { min-width: 0; padding: $spacing-md; border: 1px solid $border; border-radius: $radius-lg; display: flex; align-items: center; gap: $spacing-sm; background: $surface; box-shadow: $shadow-ambient; }
.student-card:active { background: rgba($primary, .04); }
.avatar { width: 72rpx; height: 72rpx; flex: none; border: 2px solid $primary; border-radius: $radius-full; display: flex; align-items: center; justify-content: center; font-size: $body-md-size; font-weight: $h3-weight; }
.student-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: $spacing-xs; }

.student-name { min-width: 0; flex: 1; overflow: hidden; color: $text-primary; font-size: $h3-size; font-weight: $h3-weight; text-overflow: ellipsis; white-space: nowrap; }
.student-meta-row { min-width: 0; display: flex; align-items: center; gap: $spacing-xs; color: $text-secondary; font-size: $label-sm-size; }
.student-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.student-id-label { flex: none; padding: 2rpx 8rpx; border-radius: $radius-sm; color: $text-secondary; background: rgba($primary, .08); font-size: $label-sm-size; font-weight: $label-bold-weight; }

.state-card { min-height: 180px; padding: $spacing-lg; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: $spacing-sm; text-align: center; }
.empty-state { min-height: 140px; padding: $spacing-md; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: $spacing-xs; text-align: center; }
.empty-icon { color: $primary; font-size: 40px; }
.state-title { color: $text-primary; font-size: 24rpx; font-weight: 700; }
.inline-error { padding: $spacing-sm $spacing-md; border-radius: $radius; color: #ad343d; background: #ffeded; font-size: 20rpx; line-height: 1.4; }
.identity-avatar { width: 48px; height: 48px; }
.registered-badge { flex-shrink: 0; padding: 6rpx 10rpx; border-radius: $radius-full; color: #147b43; background: #e5f7ed; font-size: 15rpx; font-weight: 750; }
.registered-badge--stale { color: #ad343d; background: #ffeded; }
.stale-note { padding: $spacing-sm $spacing-md; border: 1px solid #f2d5a7; border-radius: $radius; background: #fff8e9; color: #80540f; font-size: 20rpx; line-height: 1.45; }
.refresh-link { display: inline-block; margin-top: 8rpx; color: #925e0b; font-weight: 750; }
.loading-detail { display: flex; flex-direction: column; gap: $spacing-sm; }
.skeleton-card { min-height: 74px; padding: $spacing-md; display: flex; flex-direction: column; justify-content: center; gap: $spacing-sm; }
.skeleton-line { width: 70%; height: 10px; border-radius: 999rpx; background: linear-gradient(90deg, #f0f1f3, #fafafa, #f0f1f3); background-size: 200% 100%; animation: shimmer 1.2s linear infinite; }
.skeleton-short { width: 34%; }
.skeleton-medium { width: 48%; }
.skeleton-value { width: 24%; height: 20px; }
.session-card { padding: $spacing-sm; border-left: 4px solid $divider; border-radius: $radius; display: flex; flex-direction: column; gap: $spacing-xs; }
.session-card--complete { border-left-color: $success; background: #f0fdf4; }
.session-card--partial { border-left-color: $warning; background: #fff8f0; }
.session-card--absent { border-left-color: $error; background: #fef2f2; }
.session-card-main { display: flex; align-items: center; gap: $spacing-sm; }
.session-icon { width: 32px; height: 32px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.session-icon-text { color: white; font-size: 16px; font-weight: 800; }
.session-icon--complete { background: $success; }
.session-icon--partial { background: $warning; }
.session-icon--absent { background: $error; }
.session-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.session-info-top { display: flex; align-items: center; justify-content: space-between; gap: $spacing-xs; }
.session-copy { min-width: 0; display: flex; flex-direction: column; gap: 3rpx; }
.session-title { color: $text-primary; font-size: 22rpx; font-weight: 700; }
.session-date { font-size: 18rpx; }
.session-meta { font-size: 18rpx; }
.session-status { flex-shrink: 0; padding: 5rpx 10rpx; border-radius: $radius-full; font-size: 17rpx; font-weight: 700; }
.status-complete { color: #147b43; background: #e5f7ed; }
.status-partial { color: #99600b; background: #fff2d9; }
.status-absent { color: #ad343d; background: #ffeded; }

.filter-row { display: flex; gap: $spacing-xs; }
.filter-chip { min-width: 0; padding: 10rpx 8rpx; border: 1px solid $border; border-radius: $radius-full; flex: 1; display: flex; align-items: center; justify-content: center; gap: 8rpx; background: $surface; color: $text-secondary; font-size: 21rpx; font-weight: 700; }
.filter-count { padding: 0 10rpx; border-radius: $radius-full; background: rgba(0, 0, 0, .06); font-size: 18rpx; }
.filter-chip--active { border-color: $primary; color: #fff; background: $primary; }
.filter-chip--active .filter-count { color: #fff; background: rgba(255, 255, 255, .25); }
.progress-loading { display: flex; flex-direction: column; gap: 8rpx; }
.progress-loading-copy { color: $text-secondary; font-size: 19rpx; }
.student-attendance { flex-shrink: 0; min-width: 120rpx; display: flex; flex-direction: column; align-items: flex-end; gap: 6rpx; }
.attendance-badge { padding: 4rpx 14rpx; border-radius: $radius-full; font-size: $label-sm-size; font-weight: $label-bold-weight; }
.attendance-badge--full { color: #147b43; background: #e5f7ed; }
.attendance-badge--partial { color: #99600b; background: #fff2d9; }
.attendance-badge--none { color: #ad343d; background: #ffeded; }
.attendance-badge--unknown { color: $text-secondary; background: #f0f1f3; }
.attendance-count { color: $text-secondary; font-size: 18rpx; }
.attendance-skeleton { width: 80rpx; height: 28rpx; }
.detail-modal { box-sizing: border-box; width: 88vw; max-width: 560px; padding: $spacing-md; display: flex; flex-direction: column; gap: $spacing-sm; }
.detail-head { display: flex; align-items: center; gap: $spacing-sm; }
.detail-scroll { max-height: 62vh; }
.detail-body { display: flex; flex-direction: column; gap: $spacing-sm; }
.detail-badge { align-self: flex-start; }
.detail-sessions-header { margin-bottom: 0; }
.detail-state { min-height: 120px; box-shadow: none; }
.detail-modal .progress-summary { box-shadow: none; border: 1px solid $border; }
.export-modal { box-sizing: border-box; width: 88vw; max-width: 520px; padding: $spacing-lg $spacing-md $spacing-md; display: flex; flex-direction: column; gap: $spacing-md; background: $surface; }
.export-head { display: flex; align-items: center; gap: $spacing-sm; }
.export-head-icon { width: 44px; height: 44px; flex: none; border-radius: $radius-lg; display: flex; align-items: center; justify-content: center; background: $primary-gradient; box-shadow: 0 4px 12px rgba($primary, .3); }
.export-head-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.export-title { color: $text-primary; font-size: 28rpx; font-weight: 800; }
.export-subtitle { color: $text-secondary; font-size: 20rpx; }
.export-close { width: 32px; height: 32px; flex: none; border-radius: $radius-full; display: flex; align-items: center; justify-content: center; background: #f4f4f5; }
.export-options { display: flex; flex-direction: column; gap: $spacing-sm; }
.export-option { padding: $spacing-md; border: 1px solid $border; border-radius: $radius-lg; display: flex; align-items: center; gap: $spacing-sm; background: $surface; transition: background .15s, border-color .15s; }
.export-option:active { border-color: $primary; background: rgba($primary, .05); }
.export-option--disabled { opacity: .45; pointer-events: none; }
.export-option-icon { width: 40px; height: 40px; flex: none; border-radius: $radius; display: flex; align-items: center; justify-content: center; background: rgba($primary, .1); }
.export-option-body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 6rpx; }
.export-option-title { color: $text-primary; font-size: 25rpx; font-weight: 750; }
.export-option-copy { color: $text-secondary; font-size: 20rpx; line-height: 1.4; }
.export-option-tags { display: flex; flex-wrap: wrap; gap: 8rpx; margin-top: 2rpx; }
.export-tag { padding: 3rpx 14rpx; border-radius: $radius-full; color: $primary-dark; background: rgba($primary, .1); font-size: 18rpx; font-weight: 700; }
.export-tag--full { color: #147b43; background: #e5f7ed; }
.export-tag--partial { color: #99600b; background: #fff2d9; }

@media screen and (min-width: 768px) {
  .page { width: 100%; max-width: 980px; margin: 0 auto; padding: 40px 48px 64px; gap: 20px; }
  .activity-title { font-size: 20px; }
  .state-copy,.student-meta,.session-meta,.session-date { font-size: 13px; }
  .export-title { font-size: 18px; }
  .export-subtitle,.export-option-copy { font-size: 13px; }
  .export-option-title { font-size: 16px; }
  .export-tag { font-size: 12px; }
  .block-card-title { font-size: 16px; }
  .block-card-sub, .block-warning { font-size: 13px; }
  .block-card-btn { font-size: 14px; padding: 8px 18px; cursor: pointer; }
  .search-card { max-width: 520px; }
  .state-title,.section-title,.summary-title { font-size: 16px; }
  .summary-percent { font-size: 20px; }
  .summary-stat-value { font-size: 14px; }
  .summary-stat-label { font-size: 12px; }
  .journey-wrap { border-radius: 16px; }
.student-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.student-card { min-width: 0; padding: 16px; }
.student-name,.session-title { font-size: 16px; }
.avatar { width: 46px; height: 46px; font-size: 18px; }

  .session-status { font-size: 12px; }
}

@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
</style>
