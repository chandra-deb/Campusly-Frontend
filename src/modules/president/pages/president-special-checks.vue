<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { ApiError } from '@/app/data/api/http.client';
import { getActivityRegistrations } from '@/app/data/api/activities.api';
import { getStudentAttendanceProgressForPresident } from '@/app/data/api/president.api';
import {
    bulkMarkSpecial,
    closeSpecialCheckWindow,
    getSpecialCheckWindow,
    getSpecialChecks,
    openSpecialCheckWindow,
} from '@/app/data/api/special-checks.api';
import type {
    ActivityRegistrationsResponse,
    AttendanceProgressResponse,
} from '@/app/data/models/activity.models';
import {
    extractSpecialCheckMessage,
    windowPhase,
    type SpecialCheckWindow,
    type SpecialChecksList,
    type SpecialCheckWindowPhase,
} from '@/app/data/models/special-check.models';
import { readSpreadsheetFile } from '@/app/core/utils/read-special-check-file';
import {
    buildImportRows,
    detectScoreColumn,
    detectStudentIdColumn,
    filterImportCandidates,
    summarizeImport,
    type AttendanceCategory,
    type AttendanceFilterOption,
    type ImportCandidate,
    type ImportRow,
    type MarkStatusFilter,
} from '@/app/core/utils/special-check-import';

interface RegisteredStudent {
    student_id: number;
    student_name: string;
    student_university_id: string | null;
    student_department: string;
    status: string;
}

interface BulkResult {
    processed: number;
    marked: number;
    already: number;
    failed: number;
}

type TabKey = 'marked' | 'import';
type StatKey = 'imported' | 'toMark' | 'marked' | 'total';

const ATTENDANCE_FILTERS: Array<{ value: AttendanceFilterOption; label: string }> = [
    { value: 'all', label: 'All' },
    { value: 'full', label: 'Full' },
    { value: 'partial', label: 'Partial' },
    { value: 'none', label: 'None' },
];
const MARK_STATUS_FILTERS: Array<{ value: MarkStatusFilter; label: string; hint: string }> = [
    { value: 'unmarked', label: 'Not marked yet', hint: 'Students still waiting to be marked' },
    { value: 'marked', label: 'Already marked', hint: 'Skip these on re-import' },
    { value: 'all', label: 'Everyone', hint: 'Show the whole imported list' },
];
const ATTENDANCE_LABELS: Record<AttendanceCategory, string> = {
    full: 'Full', partial: 'Partial', none: 'None',
};
const SCORE_PRESETS = [40, 50, 60, 70, 80];
const IMPORT_CONCURRENCY = 6;

// --- Window state ---
const activityId = ref<number | null>(null);
const specialCheckWindow = ref<SpecialCheckWindow | null>(null);
const checks = ref<SpecialChecksList | null>(null);
const isLoading = ref(true);
const errorMessage = ref('');
const isActioning = ref(false);
let loadSequence = 0;
let disposed = false;

// --- Navigation / sheets ---
const activeTab = ref<TabKey>('marked');
const showWindowSheet = ref(false);
const showHelpSheet = ref(false);
const showColumnSheet = ref(false);
const showMarkStatusSheet = ref(false);
const showScoreSheet = ref(false);

// --- Import state ---
const isReadingFile = ref(false);
const importFileName = ref('');
const importHeaders = ref<string[]>([]);
const rawImportRows = ref<unknown[][]>([]);
const idColumn = ref(-1);
const scoreColumn = ref(-1);
const importRows = ref<ImportRow[]>([]);
const importError = ref('');

const registrations = ref<RegisteredStudent[]>([]);
const attendanceById = ref<Record<number, AttendanceProgressResponse>>({});
const isLoadingAttendance = ref(false);
const attendanceDone = ref(0);
const attendanceTotal = ref(0);
const failedAttendanceIds = ref<number[]>([]);

const attendanceFilter = ref<AttendanceFilterOption>('all');
const markStatusFilter = ref<MarkStatusFilter>('unmarked');
const scoreThresholdEnabled = ref(false);
const scoreThreshold = ref('');

const showMarkConfirm = ref(false);
const markTarget = ref<ImportCandidate | null>(null);
const singleMarkError = ref('');
const showBulkConfirm = ref(false);
const bulkResult = ref<BulkResult | null>(null);
const isMarking = ref(false);

let importSequence = 0;
let attendanceSequence = 0;

// --- Window derived state ---
const phase = computed((): SpecialCheckWindowPhase => (specialCheckWindow.value ? windowPhase(specialCheckWindow.value) : 'never'));
const marks = computed(() => checks.value?.checks ?? []);
const activityTitle = computed(() => checks.value?.activityTitle || 'Special Check');
const totalMarked = computed(() => specialCheckWindow.value?.totalMarked ?? marks.value.length);

const pillLabel = computed(() =>
    phase.value === 'open' ? 'Open' : phase.value === 'closed' ? 'Closed' : 'Not opened');
const pillClass = computed((): string => {
    if (phase.value === 'open') return 'status-pill status-pill-open';
    if (phase.value === 'closed') return 'status-pill status-pill-closed';
    return 'status-pill status-pill-never';
});
const windowActionLabel = computed(() => (phase.value === 'open' ? 'Close' : 'Open'));

// --- Import derived state ---
const hasScoreColumn = computed(() => scoreColumn.value >= 0);
const markedIds = computed(() => new Set(marks.value.map((check) => check.universityId)));
const columnLabels = computed(() => importHeaders.value.map((header, index) => header || `Column ${index + 1}`));
const scoreColumnOptions = computed(() => ['None', ...columnLabels.value]);
const idColumnLabel = computed(() => (idColumn.value >= 0 ? columnLabels.value[idColumn.value] ?? '' : 'Not detected'));
const scoreColumnLabel = computed(() => (scoreColumn.value >= 0 ? columnLabels.value[scoreColumn.value] ?? '' : 'None'));

const candidates = computed<ImportCandidate[]>(() => {
    const byUniversityId = new Map<string, RegisteredStudent>();
    for (const student of registrations.value) {
        const universityId = String(student.student_university_id ?? '').trim();
        if (universityId) byUniversityId.set(universityId, student);
    }
    const marked = markedIds.value;
    return importRows.value.map((row) => {
        const registration = byUniversityId.get(row.studentId) ?? null;
        const progress = registration ? attendanceById.value[registration.student_id] ?? null : null;
        return {
            ...row,
            name: registration?.student_name ?? '',
            department: registration?.student_department ?? '',
            attendance: progress ? categoryOf(progress) : null,
            alreadyMarked: marked.has(row.studentId),
        };
    });
});

const importSummary = computed(() => summarizeImport(candidates.value));
const markStatusFilterCounts = computed<Record<MarkStatusFilter, number>>(() => ({
    all: candidates.value.length,
    unmarked: importSummary.value.toMark,
    marked: importSummary.value.marked,
}));
const attendancePercent = computed(() => (attendanceTotal.value
    ? Math.min(100, Math.round(attendanceDone.value / attendanceTotal.value * 100))
    : 0));

const activeStat = computed<StatKey>(() => {
    if (activeTab.value === 'marked') return 'total';
    if (markStatusFilter.value === 'all') return 'imported';
    if (markStatusFilter.value === 'marked') return 'marked';
    return 'toMark';
});

const activeScoreThreshold = computed<number | null>(() => {
    if (!scoreThresholdEnabled.value || scoreThreshold.value.trim() === '') return null;
    const value = Number(scoreThreshold.value);
    return Number.isFinite(value) ? value : null;
});

const visibleCandidates = computed(() => filterImportCandidates(candidates.value, {
    attendance: attendanceFilter.value,
    scoreThreshold: activeScoreThreshold.value,
    markStatus: markStatusFilter.value,
}));

const markableCandidates = computed(() => visibleCandidates.value.filter((candidate) => candidate.name && !candidate.alreadyMarked));
// President marks are window-independent: they work even before any window
// has been opened, so only an in-flight window action blocks marking.
const canMarkImport = computed(() => !isActioning.value);
const hasActiveFilters = computed(() => attendanceFilter.value !== 'all'
    || markStatusFilter.value !== 'unmarked'
    || activeScoreThreshold.value !== null);

function applyStatFilter(stat: StatKey): void {
    if (stat === 'total') {
        activeTab.value = 'marked';
        return;
    }
    activeTab.value = 'import';
    const statusMap: Record<Exclude<StatKey, 'total'>, MarkStatusFilter> = {
        imported: 'all',
        toMark: 'unmarked',
        marked: 'marked',
    };
    markStatusFilter.value = statusMap[stat];
}

function selectIdColumn(index: number): void {
    idColumn.value = index;
    rebuildImportRows();
}

function onScoreInput(value: string): void {
    if (String(value ?? '').trim() !== '') scoreThresholdEnabled.value = true;
}

function selectScoreColumn(index: number): void {
    scoreColumn.value = index - 1;
    rebuildImportRows();
}

function categoryOf(progress: AttendanceProgressResponse): AttendanceCategory {
    if (progress.total_sessions > 0 && progress.completed_sessions >= progress.total_sessions) return 'full';
    if (progress.completed_sessions > 0) return 'partial';
    return 'none';
}

function parseNumberParam(query: Record<string, unknown>, key: string): number | null {
    const value = query[key];
    let raw: string | number | undefined;
    if (typeof value === 'string') {
        raw = value;
    } else if (typeof value === 'number') {
        raw = value;
    } else if (Array.isArray(value) && typeof value[0] === 'string') {
        raw = value[0];
    }
    if (raw === undefined) return null;
    const parsed = Number.parseInt(String(raw), 10);
    return Number.isFinite(parsed) ? parsed : null;
}

/** Window state + marks, shared by load, pull-to-refresh and every action refresh. */
async function loadAll(): Promise<void> {
    if (disposed) return;
    const sequence = ++loadSequence;
    if (!activityId.value) {
        errorMessage.value = 'Missing activity id.';
        isLoading.value = false;
        return;
    }
    isLoading.value = true;
    errorMessage.value = '';
    try {
        const [currentWindow, list] = await Promise.all([
            getSpecialCheckWindow(activityId.value),
            getSpecialChecks(activityId.value),
        ]);
        if (disposed || sequence !== loadSequence) return;
        specialCheckWindow.value = currentWindow;
        checks.value = list;
    } catch (error) {
        if (disposed || sequence !== loadSequence) return;
        errorMessage.value = error instanceof ApiError
            ? extractSpecialCheckMessage(error.data)
            : error instanceof Error ? error.message : 'Unable to load Special Check right now.';
    } finally {
        if (!disposed && sequence === loadSequence) isLoading.value = false;
    }
}

async function loadImportContext(): Promise<void> {
    const id = activityId.value;
    if (!id || !importRows.value.length) return;
    const sequence = ++attendanceSequence;
    isLoadingAttendance.value = true;
    attendanceDone.value = 0;
    failedAttendanceIds.value = [];
    attendanceById.value = {};
    try {
        const response: ActivityRegistrationsResponse = await getActivityRegistrations(id, 'REGISTERED');
        if (disposed || sequence !== attendanceSequence) return;
        registrations.value = response.registrations.map((student) => ({
            student_id: student.student_id,
            student_name: student.student_name,
            student_university_id: student.student_university_id,
            student_department: student.student_department,
            status: student.status,
        }));

        const importedIds = new Set(importRows.value.map((row) => row.studentId));
        const matched = registrations.value.filter((student) =>
            importedIds.has(String(student.student_university_id ?? '').trim()));
        attendanceTotal.value = matched.length;
        let cursor = 0;
        await Promise.all(Array.from({ length: Math.min(IMPORT_CONCURRENCY, matched.length) }, async () => {
            while (!disposed && sequence === attendanceSequence) {
                const student = matched[cursor++];
                if (!student) return;
                try {
                    const progress = await getStudentAttendanceProgressForPresident(id, student.student_id);
                    if (sequence === attendanceSequence) attendanceById.value[student.student_id] = progress;
                } catch {
                    if (sequence === attendanceSequence) failedAttendanceIds.value.push(student.student_id);
                } finally {
                    if (sequence === attendanceSequence) attendanceDone.value += 1;
                }
            }
        }));
    } catch (error) {
        if (disposed || sequence !== attendanceSequence) return;
        importError.value = error instanceof Error
            ? error.message
            : 'Could not load attendance for the imported students.';
    } finally {
        if (!disposed && sequence === attendanceSequence) isLoadingAttendance.value = false;
    }
}

function resetImportFilters(): void {
    attendanceFilter.value = 'all';
    markStatusFilter.value = 'unmarked';
    scoreThresholdEnabled.value = false;
    scoreThreshold.value = '';
}

function rebuildImportRows(): void {
    importError.value = '';
    importRows.value = buildImportRows(rawImportRows.value, idColumn.value, scoreColumn.value);
    if (idColumn.value < 0) {
        importError.value = 'Select the column that contains the student ID.';
    } else if (!importRows.value.length) {
        importError.value = 'No student IDs found in the selected column.';
    }
    void loadImportContext();
}

async function handleImportFile(file: File): Promise<void> {
    if (isReadingFile.value) return;
    isReadingFile.value = true;
    importError.value = '';
    const sequence = ++importSequence;
    try {
        const data = await readSpreadsheetFile(file);
        if (disposed || sequence !== importSequence) return;
        rawImportRows.value = data.rows;
        importHeaders.value = data.headers;
        importFileName.value = file.name;
        idColumn.value = detectStudentIdColumn(data.headers);
        scoreColumn.value = detectScoreColumn(data.headers);
        importRows.value = buildImportRows(data.rows, idColumn.value, scoreColumn.value);
        showColumnSheet.value = idColumn.value < 0;
        resetImportFilters();
        bulkResult.value = null;
        activeTab.value = 'import';
        if (idColumn.value < 0) {
            importError.value = `No student ID column found. Pick the right column below.`;
        } else if (!importRows.value.length) {
            importError.value = 'No student IDs found in the file.';
        } else {
            await loadImportContext();
        }
    } catch (error) {
        if (disposed || sequence !== importSequence) return;
        importError.value = error instanceof Error ? error.message : 'Could not read this file.';
    } finally {
        if (!disposed && sequence === importSequence) isReadingFile.value = false;
    }
}

function chooseImportFile(): void {
    if (typeof document === 'undefined') {
        uni.showToast({ title: 'File import is available in the web app only', icon: 'none' });
        return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel';
    input.onchange = () => {
        const file = input.files?.[0];
        if (file) void handleImportFile(file);
    };
    input.click();
}

function clearImport(): void {
    importSequence += 1;
    attendanceSequence += 1;
    importFileName.value = '';
    importHeaders.value = [];
    rawImportRows.value = [];
    idColumn.value = -1;
    scoreColumn.value = -1;
    importRows.value = [];
    registrations.value = [];
    attendanceById.value = {};
    failedAttendanceIds.value = [];
    isLoadingAttendance.value = false;
    importError.value = '';
    resetImportFilters();
    bulkResult.value = null;
}

function closeBulkSheet(): void {
    if (isMarking.value) return;
    showBulkConfirm.value = false;
    bulkResult.value = null;
}

function openMarkConfirm(candidate: ImportCandidate): void {
    if (!canMarkImport.value || isMarking.value) return;
    markTarget.value = candidate;
    singleMarkError.value = '';
    showMarkConfirm.value = true;
}

function cancelMarkConfirm(): void {
    if (isMarking.value) return;
    showMarkConfirm.value = false;
    markTarget.value = null;
    singleMarkError.value = '';
}

async function confirmMark(): Promise<void> {
    const target = markTarget.value;
    if (!target || !canMarkImport.value || isMarking.value) return;
    isMarking.value = true;
    singleMarkError.value = '';
    try {
        const summary = await bulkMarkSpecial(activityId.value ?? 0, [target.studentId]);
        if (disposed) return;
        const result = summary.results[0];
        if (!result || (result.status !== 'MARKED' && result.status !== 'ALREADY_MARKED')) {
            singleMarkError.value = result?.message || 'Could not mark this student. Please try again.';
            return;
        }
        showMarkConfirm.value = false;
        markTarget.value = null;
        uni.showToast({
            title: result.message || 'Marked Special',
            icon: result.status === 'MARKED' ? 'success' : 'none',
        });
        await loadAll();
    } catch (error) {
        if (disposed) return;
        singleMarkError.value = error instanceof ApiError
            ? extractSpecialCheckMessage(error.data) || 'Could not mark this student. Please try again.'
            : 'Could not mark this student. Please try again.';
    } finally {
        if (!disposed) isMarking.value = false;
    }
}

async function confirmBulkMark(): Promise<void> {
    const targets = markableCandidates.value.slice();
    if (!targets.length || !canMarkImport.value || isMarking.value) return;
    isMarking.value = true;
    bulkResult.value = { processed: 0, marked: 0, already: 0, failed: 0 };
    try {
        // One server-side batch replaces the previous N sequential manual
        // requests. Unknown/unregistered/already-marked IDs are reported per
        // ID by the backend instead of aborting the whole import.
        const summary = await bulkMarkSpecial(
            activityId.value ?? 0,
            targets.map((candidate) => candidate.studentId),
        );
        if (disposed) return;
        bulkResult.value = {
            processed: summary.total,
            marked: summary.marked,
            already: summary.alreadyMarked,
            failed: summary.failed,
        };
    } catch {
        if (disposed) return;
        bulkResult.value = {
            processed: targets.length,
            marked: 0,
            already: 0,
            failed: targets.length,
        };
        uni.showToast({ title: 'Could not mark students. Please try again.', icon: 'none' });
    } finally {
        if (!disposed) {
            isMarking.value = false;
            await loadAll();
        }
    }
}

function handleWindowAction(): void {
    if (phase.value === 'open') {
        showWindowSheet.value = false;
        requestClose();
    } else {
        showWindowSheet.value = false;
        void openWindow();
    }
}

async function openWindow(): Promise<void> {
    if (disposed || isActioning.value) return;
    isActioning.value = true;
    try {
        await openSpecialCheckWindow(activityId.value ?? 0);
        if (disposed) return;
        await loadAll();
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.statusCode === 409) {
            uni.showToast({ title: 'A special check window is already open', icon: 'none' });
            await loadAll();
            return;
        }
        errorMessage.value = error instanceof ApiError
            ? extractSpecialCheckMessage(error.data)
            : error instanceof Error ? error.message : 'Unable to open Special Check right now.';
    } finally {
        if (!disposed) isActioning.value = false;
    }
}

function requestClose(): void {
    if (disposed || isActioning.value) return;
    uni.showModal({
        title: 'Close Special Check?',
        content: 'This invalidates all student QR codes immediately. Marks are kept.',
        success: (result) => {
            if (result.confirm) void confirmClose();
        },
    });
}

async function confirmClose(): Promise<void> {
    if (disposed || isActioning.value) return;
    isActioning.value = true;
    try {
        await closeSpecialCheckWindow(activityId.value ?? 0);
        if (disposed) return;
        await loadAll();
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.statusCode === 400) {
            await loadAll();
            uni.showToast({ title: extractSpecialCheckMessage(error.data), icon: 'none' });
            return;
        }
        errorMessage.value = error instanceof ApiError
            ? extractSpecialCheckMessage(error.data)
            : error instanceof Error ? error.message : 'Unable to close Special Check right now.';
    } finally {
        if (!disposed) isActioning.value = false;
    }
}

function formatTime(value: string): string {
    if (!value) return '—';
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) return value;
    const date = new Date(parsed);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function markInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length > 1) return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
}

onLoad(async (query = {}) => {
    activityId.value = parseNumberParam(query as Record<string, unknown>, 'activityId');
    if (!activityId.value) {
        errorMessage.value = 'Missing activity id.';
        isLoading.value = false;
        return;
    }
    await loadAll();
});

onPullDownRefresh(() => {
    void loadAll().finally(() => uni.stopPullDownRefresh());
});

onUnmounted(() => {
    disposed = true;
    loadSequence += 1;
    importSequence += 1;
    attendanceSequence += 1;
});
</script>

<template>
    <view class="page">
        <!-- LOADING -->
        <view v-if="isLoading" class="center-state">
            <view class="spinner" />
            <text class="center-state-copy">Checking Special Check…</text>
        </view>

        <!-- FATAL ERROR -->
        <view v-else-if="errorMessage && !specialCheckWindow" class="center-state">
            <text class="center-state-title">Special Check Unavailable</text>
            <text class="center-state-copy">{{ errorMessage }}</text>
            <up-button type="primary" size="small" @click="loadAll()">Try again</up-button>
        </view>

        <template v-else>
            <!-- HEADER RIBBON -->
            <view class="hero">
                <view class="hero-top">
                    <view class="hero-copy">
                        <text class="hero-title">Special Check</text>
                        <text class="hero-subtitle">{{ activityTitle }}</text>
                    </view>
                    <text class="status-pill" :class="pillClass">{{ pillLabel }}</text>
                </view>
                <view class="hero-bottom">
                    <text class="hero-tip">An organizer-only flag for this activity</text>
                    <view class="hero-actions">
                        <text class="hero-link" @click="showWindowSheet = true">Details</text>
                        <view class="hero-toggle" :class="{ 'hero-toggle-close': phase === 'open' }" @click="handleWindowAction">
                            {{ windowActionLabel }}
                        </view>
                    </view>
                </view>
            </view>

            <!-- STAT STRIP / FILTER SHORTCUTS — only useful once a list is imported -->
            <view v-if="importFileName" class="stat-strip">
                <view
                    class="stat-item"
                    :class="{ active: activeStat === 'imported' }"
                    @click="applyStatFilter('imported')"
                >
                    <text class="stat-value">{{ importSummary.imported }}</text>
                    <text class="stat-label">Imported</text>
                </view>
                <view
                    class="stat-item"
                    :class="{ active: activeStat === 'toMark' }"
                    @click="applyStatFilter('toMark')"
                >
                    <text class="stat-value stat-value-primary">{{ importSummary.toMark }}</text>
                    <text class="stat-label">To mark</text>
                </view>
                <view
                    class="stat-item"
                    :class="{ active: activeStat === 'marked' }"
                    @click="applyStatFilter('marked')"
                >
                    <text class="stat-value">{{ importSummary.marked }}</text>
                    <text class="stat-label">Marked</text>
                </view>
                <view
                    class="stat-item"
                    :class="{ active: activeStat === 'total' }"
                    @click="applyStatFilter('total')"
                >
                    <text class="stat-value">{{ totalMarked }}</text>
                    <text class="stat-label">Activity total</text>
                </view>
            </view>

            <view v-if="errorMessage" class="inline-error">{{ errorMessage }}</view>

            <!-- TABS -->
            <view class="tabs-row">
                <view
                    class="tab-item"
                    :class="{ selected: activeTab === 'marked' }"
                    @click="activeTab = 'marked'"
                >
                    <text class="tab-count">{{ marks.length }}</text>
                    <text class="tab-label">Special students</text>
                </view>
                <view
                    class="tab-item"
                    :class="{ selected: activeTab === 'import' }"
                    @click="activeTab = 'import'"
                >
                    <text class="tab-count">{{ importFileName ? importSummary.toMark : '—' }}</text>
                    <text class="tab-label">Import list</text>
                </view>
            </view>

            <!-- TAB: IMPORT & MARK -->
            <template v-if="activeTab === 'import'">
                <!-- COMPACT IMPORT ROW -->
                <view class="import-bar">
                    <view class="import-bar-icon"><up-icon name="upload" size="16" color="#ffffff" /></view>
                    <view class="import-bar-copy">
                        <text class="import-bar-title">{{ importFileName || 'Import student list' }}</text>
                        <text class="import-bar-sub">
                            {{ importFileName ? `${importRows.length} IDs · CSV / Excel` : 'CSV or Excel · student ID required' }}
                        </text>
                    </view>
                    <text class="import-bar-action" @click="chooseImportFile">{{ importFileName ? 'Change' : 'Choose' }}</text>
                    <text class="import-bar-help" @click="showHelpSheet = true">?</text>
                </view>

                <template v-if="importFileName">
                    <!-- COLUMN MAP ROW -->
                    <view class="map-row" @click="showColumnSheet = true">
                        <text class="map-label">Columns</text>
                        <text class="map-value">ID: {{ idColumnLabel }}</text>
                        <text class="map-value">Score: {{ scoreColumnLabel }}</text>
                        <text class="map-edit">Edit ›</text>
                    </view>

                    <view v-if="importError" class="inline-error">{{ importError }}</view>

                    <view v-if="isLoadingAttendance" class="mini-progress">
                        <text class="mini-progress-copy">Attendance {{ attendanceDone }}/{{ attendanceTotal }}</text>
                        <view class="progress-track"><view class="progress-fill" :style="{ width: attendancePercent + '%' }" /></view>
                    </view>
                    <view v-else-if="failedAttendanceIds.length" class="mini-warning">
                        Attendance unavailable for {{ failedAttendanceIds.length }} student(s) — they won't match attendance filters.
                    </view>

                    <!-- FILTER BAR -->
                    <view class="filter-bar">
                        <scroll-view scroll-x class="chip-scroll">
                            <view class="chip-track">
                                <view
                                    v-for="filter in ATTENDANCE_FILTERS"
                                    :key="filter.value"
                                    class="mini-chip"
                                    :class="{ active: attendanceFilter === filter.value }"
                                    @click="attendanceFilter = filter.value"
                                >
                                    {{ filter.label }}
                                </view>
                            </view>
                        </scroll-view>
                        <view
                            class="filter-button"
                            :class="{ active: markStatusFilter !== 'unmarked' }"
                            @click="showMarkStatusSheet = true"
                        >
                            Status
                        </view>
                        <view
                            v-if="hasScoreColumn"
                            class="filter-button"
                            :class="{ active: scoreThresholdEnabled }"
                            @click="showScoreSheet = true"
                        >
                            Score
                        </view>
                        <view v-if="hasActiveFilters" class="filter-button filter-button-clear" @click="resetImportFilters">Clear</view>
                    </view>

                    <view v-if="phase !== 'open'" class="window-hint">
                        Open the Special Check window to mark students.
                    </view>

                    <!-- CANDIDATE LIST -->
                    <view v-if="!visibleCandidates.length" class="center-state list-state">
                        <text class="center-state-title">No matches</text>
                        <text class="center-state-copy">Try another attendance, status or score filter.</text>
                    </view>
                    <view v-else class="list-wrap">
                        <view
                            v-for="candidate in visibleCandidates"
                            :key="candidate.studentId + '-' + candidate.sourceRow"
                            class="list-row"
                        >
                            <view class="row-avatar">{{ markInitials(candidate.name || candidate.studentId) }}</view>
                            <view class="row-copy">
                                <view class="row-title-line">
                                    <text class="row-title">{{ candidate.name || candidate.studentId }}</text>
                                    <text v-if="candidate.alreadyMarked" class="tag tag-green">Marked</text>
                                    <text v-else-if="!candidate.name" class="tag tag-amber">Unregistered</text>
                                </view>
                                <text class="row-sub">
                                    {{ candidate.studentId }}<template v-if="candidate.department"> · {{ candidate.department }}</template>
                                    <template v-if="candidate.score !== null"> · Score {{ candidate.score }}</template>
                                </text>
                            </view>
                            <view v-if="candidate.attendance" class="tag" :class="'tag-' + candidate.attendance">
                                {{ ATTENDANCE_LABELS[candidate.attendance] }}
                            </view>
                            <view
                                v-if="candidate.name && !candidate.alreadyMarked"
                                class="row-action"
                                :class="{ disabled: !canMarkImport || isMarking }"
                                @click="openMarkConfirm(candidate)"
                            >
                                Mark
                            </view>
                        </view>
                    </view>
                </template>

                <view v-else class="center-state list-state">
                    <text class="center-state-title">No list imported</text>
                    <text class="center-state-copy">Upload a CSV or Excel file to filter and mark students.</text>
                    <up-button type="primary" size="small" @click="chooseImportFile">Choose file</up-button>
                </view>
            </template>

            <!-- TAB: MARKED -->
            <template v-else>
                <view v-if="marks.length" class="list-wrap">
                    <view v-for="check in marks" :key="check.specialCheckId" class="list-row">
                        <view class="row-avatar">{{ markInitials(check.name) }}</view>
                        <view class="row-copy">
                            <view class="row-title-line">
                                <text class="row-title">{{ check.name }}</text>
                                <text v-if="!check.isValid" class="tag tag-amber">invalid</text>
                            </view>
                            <text class="row-sub">{{ check.universityId }} · {{ check.department }}</text>
                            <text class="row-sub">{{ formatTime(check.markedAt) }} · {{ check.method }}</text>
                        </view>
                    </view>
                </view>
                <view v-else class="center-state list-state">
                    <text class="center-state-title">No special students yet</text>
                    <text class="center-state-copy">Students flagged special for this activity will appear here.</text>
                </view>
            </template>
        </template>

        <!-- STICKY BULK BAR -->
        <view
            v-if="activeTab === 'import' && importFileName && markableCandidates.length"
            class="bulk-bar"
        >
            <view class="bulk-copy">
                <text class="bulk-count">{{ visibleCandidates.length }} shown</text>
                <text class="bulk-sub">{{ markableCandidates.length }} ready to mark</text>
            </view>
            <view
                class="bulk-button"
                :class="{ disabled: !canMarkImport || isMarking }"
                @click="canMarkImport && !isMarking && (showBulkConfirm = true)"
            >
                Mark all
            </view>
        </view>

        <!-- WINDOW DETAILS SHEET -->
        <up-popup :show="showWindowSheet" mode="bottom" round="20" @close="showWindowSheet = false">
            <view class="sheet">
                <view class="sheet-handle" />
                <view class="sheet-head">
                    <text class="sheet-title">Window details</text>
                    <text class="sheet-close" @click="showWindowSheet = false">✕</text>
                </view>
                <view class="detail-row"><text>Status</text><text class="detail-value">{{ pillLabel }}</text></view>
                <view class="detail-row"><text>Opened at</text><text class="detail-value">{{ formatTime(specialCheckWindow?.openedAt ?? '') }}</text></view>
                <view class="detail-row"><text>Opened by</text><text class="detail-value">{{ specialCheckWindow?.openedByUserId || '—' }}</text></view>
                <view class="detail-row"><text>Closed at</text><text class="detail-value">{{ specialCheckWindow?.closedAt ? formatTime(specialCheckWindow.closedAt) : '—' }}</text></view>
                <view class="detail-row"><text>Total marked</text><text class="detail-value">{{ totalMarked }}</text></view>
                <view class="sheet-actions">
                    <up-button type="error" size="large" :disabled="isActioning" @click="handleWindowAction">
                        {{ phase === 'open' ? 'Close Special Check' : 'Open Special Check' }}
                    </up-button>
                </view>
            </view>
        </up-popup>

        <!-- FILE HELP SHEET -->
        <up-popup :show="showHelpSheet" mode="bottom" round="20" @close="showHelpSheet = false">
            <view class="sheet">
                <view class="sheet-handle" />
                <view class="sheet-head">
                    <text class="sheet-title">Import format</text>
                    <text class="sheet-close" @click="showHelpSheet = false">✕</text>
                </view>
                <view class="help-line"><text class="help-dot">1</text><text>CSV, XLSX or XLS file with a header row.</text></view>
                <view class="help-line"><text class="help-dot">2</text><text>A student ID column is required (Student ID, university_id, etc.).</text></view>
                <view class="help-line"><text class="help-dot">3</text><text>A “score” column is optional and enables score filtering.</text></view>
                <view class="help-line"><text class="help-dot">4</text><text>Re-import any time — already-marked students are detected automatically.</text></view>
                <view class="sheet-actions">
                    <up-button type="primary" size="large" @click="showHelpSheet = false">Got it</up-button>
                </view>
            </view>
        </up-popup>

        <!-- COLUMN SHEET -->
        <up-popup :show="showColumnSheet" mode="bottom" round="20" @close="showColumnSheet = false">
            <view class="sheet">
                <view class="sheet-handle" />
                <view class="sheet-head">
                    <text class="sheet-title">Map columns</text>
                    <text class="sheet-close" @click="showColumnSheet = false">✕</text>
                </view>
                <view class="column-select">
                    <view class="column-select-head">
                        <text class="sheet-picker-label">Student ID column</text>
                        <text class="column-select-current">{{ idColumnLabel }}</text>
                    </view>
                    <scroll-view scroll-x class="column-option-scroll">
                        <view class="column-option-track">
                            <view
                                v-for="(label, index) in columnLabels"
                                :key="'id-' + index"
                                class="column-option"
                                :class="{ active: idColumn === index }"
                                @click="selectIdColumn(index)"
                            >
                                {{ label }}
                            </view>
                        </view>
                    </scroll-view>
                </view>
                <view class="column-select">
                    <view class="column-select-head">
                        <text class="sheet-picker-label">Score column</text>
                        <text class="column-select-current">{{ scoreColumnLabel }}</text>
                    </view>
                    <scroll-view scroll-x class="column-option-scroll">
                        <view class="column-option-track">
                            <view
                                v-for="(label, index) in scoreColumnOptions"
                                :key="'score-' + index"
                                class="column-option"
                                :class="{ active: scoreColumn === index - 1 }"
                                @click="selectScoreColumn(index)"
                            >
                                {{ label }}
                            </view>
                        </view>
                    </scroll-view>
                </view>
                <view class="sheet-actions">
                    <up-button type="primary" size="large" @click="showColumnSheet = false">Done</up-button>
                </view>
            </view>
        </up-popup>

        <!-- MARK STATUS SHEET -->
        <up-popup :show="showMarkStatusSheet" mode="bottom" round="20" @close="showMarkStatusSheet = false">
            <view class="sheet">
                <view class="sheet-handle" />
                <view class="sheet-head">
                    <text class="sheet-title">Mark status</text>
                    <text class="sheet-close" @click="showMarkStatusSheet = false">✕</text>
                </view>
                <view
                    v-for="option in MARK_STATUS_FILTERS"
                    :key="option.value"
                    class="option-row"
                    @click="markStatusFilter = option.value; showMarkStatusSheet = false"
                >
                    <view class="option-copy">
                        <text class="option-title">{{ option.label }}</text>
                        <text class="option-hint">{{ option.hint }}</text>
                    </view>
                    <text class="option-count">{{ markStatusFilterCounts[option.value] }}</text>
                    <text v-if="markStatusFilter === option.value" class="option-check">✓</text>
                </view>
            </view>
        </up-popup>

        <!-- SCORE SHEET -->
        <up-popup :show="showScoreSheet" mode="bottom" round="20" @close="showScoreSheet = false">
            <view class="sheet">
                <view class="sheet-handle" />
                <view class="sheet-head">
                    <text class="sheet-title">Score filter</text>
                    <text class="sheet-close" @click="showScoreSheet = false">✕</text>
                </view>
                <view class="score-row">
                    <text class="score-row-label">Show only scores ≥</text>
                    <up-switch v-model="scoreThresholdEnabled" size="small" />
                </view>
                <up-input
                    v-model="scoreThreshold"
                    type="number"
                    border="surround"
                    clearable
                    placeholder="Minimum score"
                    @input="onScoreInput"
                />
                <view class="score-presets">
                    <view
                        v-for="preset in SCORE_PRESETS"
                        :key="preset"
                        class="preset-chip"
                        :class="{ active: scoreThreshold === String(preset) }"
                        @click="scoreThresholdEnabled = true; scoreThreshold = String(preset)"
                    >
                        {{ preset }}+
                    </view>
                </view>
                <view class="sheet-actions">
                    <up-button type="primary" size="large" @click="showScoreSheet = false">Apply</up-button>
                </view>
            </view>
        </up-popup>

        <!-- MARK CONFIRM SHEET -->
        <up-popup :show="showMarkConfirm" mode="bottom" round="20" @close="cancelMarkConfirm">
            <view class="sheet">
                <view class="sheet-handle" />
                <view class="sheet-head">
                    <text class="sheet-title">Mark as Special?</text>
                    <text class="sheet-close" @click="cancelMarkConfirm">✕</text>
                </view>
                <text class="confirm-body">
                    {{ markTarget?.name || markTarget?.studentId }} ({{ markTarget?.studentId }})
                    — an organizer-only flag for this activity.
                </text>
                <view v-if="singleMarkError" class="inline-error">{{ singleMarkError }}</view>
                <view class="sheet-actions sheet-actions-row">
                    <up-button size="large" :plain="true" :disabled="isMarking" @click="cancelMarkConfirm">Cancel</up-button>
                    <up-button type="error" size="large" :disabled="isMarking" @click="confirmMark">
                        {{ isMarking ? 'Marking…' : 'Mark' }}
                    </up-button>
                </view>
            </view>
        </up-popup>

        <!-- BULK SHEET -->
        <up-popup :show="showBulkConfirm" mode="bottom" round="20" @close="closeBulkSheet">
            <view class="sheet">
                <view class="sheet-handle" />
                <view class="sheet-head">
                    <text class="sheet-title">Mark all filtered</text>
                    <text class="sheet-close" @click="closeBulkSheet">✕</text>
                </view>
                <text class="confirm-body">
                    Mark {{ markableCandidates.length }} student{{ markableCandidates.length === 1 ? '' : 's' }} special for this activity.
                    Already-marked and unregistered students are skipped.
                </text>
                <view v-if="bulkResult" class="bulk-progress">
                    <text class="mini-progress-copy">{{ bulkResult.processed }}/{{ markableCandidates.length }} processed</text>
                    <view class="progress-track">
                        <view class="progress-fill" :style="{ width: markableCandidates.length ? Math.round(bulkResult.processed / markableCandidates.length * 100) + '%' : '0%' }" />
                    </view>
                    <text v-if="!isMarking" class="mini-progress-copy">
                        {{ bulkResult.marked }} marked · {{ bulkResult.already }} already · {{ bulkResult.failed }} failed
                    </text>
                </view>
                <view class="sheet-actions">
                    <up-button v-if="!bulkResult" type="error" size="large" :disabled="isMarking" @click="confirmBulkMark">
                        {{ isMarking ? 'Marking…' : 'Mark all' }}
                    </up-button>
                    <up-button size="large" :plain="true" :disabled="isMarking" @click="closeBulkSheet">
                        {{ bulkResult ? 'Done' : 'Cancel' }}
                    </up-button>
                </view>
            </view>
        </up-popup>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page {
    box-sizing: border-box;
    min-height: 100vh;
    padding: calc(#{$spacing-sm} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-sm calc(#{$spacing-xl} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
    background: $background;
    display: flex;
    flex-direction: column;
    gap: $spacing-xs;
}

// Center / empty states
.center-state {
    min-height: 220rpx;
    padding: $spacing-lg $spacing-md;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: $spacing-xs;
    text-align: center;
}
.center-state-title { color: $text-primary; font-size: $h3-size; font-weight: $h3-weight; }
.center-state-copy { color: $text-secondary; font-size: $label-sm-size; line-height: 1.5; }
.list-state { min-height: 200rpx; background: $surface; border-radius: $radius-lg; }
.spinner {
    width: 40rpx; height: 40rpx;
    border: 4rpx solid rgba(0, 0, 0, 0.1);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: spin 0.9s linear infinite;
}
.inline-error {
    padding: $spacing-xs $spacing-sm;
    border-radius: $radius;
    background: #ffeded;
    color: #ad343d;
    font-size: $label-sm-size;
    line-height: 1.4;
}

// Header ribbon
.hero {
    box-sizing: border-box;
    padding: $spacing-md $spacing-md $spacing-sm;
    border-radius: $radius-lg;
    background: $primary-gradient;
    color: $text-on-primary;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}
.hero-top, .hero-bottom { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; }
.hero-copy { min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.hero-title { display: block; font-size: $h2-size; font-weight: $h2-weight; }
.hero-subtitle { display: block; overflow: hidden; font-size: $label-sm-size; opacity: 0.85; text-overflow: ellipsis; white-space: nowrap; }
.hero-tip { min-width: 0; flex: 1; font-size: $label-sm-size; opacity: 0.8; }
.hero-actions { flex-shrink: 0; display: flex; align-items: center; gap: $spacing-xs; }
.hero-link { padding: 6rpx 12rpx; font-size: $label-sm-size; opacity: 0.9; }
.hero-toggle {
    padding: 8rpx 26rpx;
    border-radius: $radius-full;
    background: #ffffff;
    color: $primary-dark;
    font-size: $label-bold-size;
    font-weight: $label-bold-weight;
}
.hero-toggle-close { color: #ad343d; }
.status-pill {
    flex-shrink: 0;
    padding: 6rpx 18rpx;
    border-radius: $radius-full;
    background: rgba(255, 255, 255, 0.2);
    color: #ffffff;
    font-size: $label-sm-size;
    font-weight: 700;
}
.status-pill-open { background: #e5f7ed; color: #147b43; }
.status-pill-closed { background: rgba(255, 255, 255, 0.22); color: #ffffff; }
.status-pill-never { background: rgba(255, 255, 255, 0.22); color: #ffffff; }

// Stat strip
.stat-strip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    background: $surface;
    border-radius: $radius-lg;
    box-shadow: $shadow-ambient;
    padding: $spacing-sm 0;
}
.stat-item {
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4rpx;
    border-right: 1px solid $divider;
}
.stat-item:last-child { border-right: none; }
.stat-item.active { background: rgba($primary, 0.06); }
.stat-item.active .stat-value { color: $primary; }
.stat-item.active .stat-label { color: $primary-dark; font-weight: 700; }
.stat-value { color: $text-primary; font-size: $h3-size; font-weight: $h3-weight; }
.stat-value-primary { color: $primary; }
.stat-label { color: $text-secondary; font-size: $label-sm-size; }

// Tabs (matches president-registrations tabs-row)
.tabs-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: $spacing-xs;
    background: $surface;
    border-radius: $radius-lg;
    box-shadow: $shadow-ambient;
    padding: $spacing-xs;
}
.tab-item {
    padding: $spacing-xs $spacing-base;
    border: 1px solid $border;
    border-radius: $radius-md;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2rpx;
}
.tab-item.selected { border-color: transparent; background: $sunset-gradient; }
.tab-count { color: $text-primary; font-size: $h3-size; font-weight: $h3-weight; }
.tab-item.selected .tab-count, .tab-item.selected .tab-label { color: #ffffff; }
.tab-label { color: $text-secondary; font-size: $label-sm-size; }

// Import bar
.import-bar {
    display: flex;
    align-items: center;
    gap: $spacing-xs;
    padding: $spacing-xs $spacing-sm;
    background: $surface;
    border-radius: $radius-lg;
    box-shadow: $shadow-ambient;
}
.import-bar-icon {
    width: 56rpx; height: 56rpx; flex-shrink: 0;
    border-radius: $radius-md;
    background: $primary-gradient;
    display: flex; align-items: center; justify-content: center;
}
.import-bar-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2rpx; }
.import-bar-title { overflow: hidden; color: $text-primary; font-size: $body-md-size; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.import-bar-sub { overflow: hidden; color: $text-hint; font-size: $label-sm-size; text-overflow: ellipsis; white-space: nowrap; }
.import-bar-action { flex-shrink: 0; color: $primary; font-size: $label-bold-size; font-weight: $label-bold-weight; }
.import-bar-help {
    width: 36rpx; height: 36rpx; flex-shrink: 0;
    border: 1px solid $border; border-radius: $radius-full;
    color: $text-secondary; font-size: $label-sm-size;
    display: flex; align-items: center; justify-content: center;
}

// Column map
.map-row {
    display: flex;
    align-items: center;
    gap: $spacing-xs;
    padding: $spacing-xs $spacing-sm;
    border-radius: $radius;
    background: rgba($primary, 0.06);
}
.map-label { flex-shrink: 0; color: $text-secondary; font-size: $label-sm-size; }
.map-value { min-width: 0; overflow: hidden; color: $text-primary; font-size: $label-sm-size; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.map-edit { flex-shrink: 0; margin-left: auto; color: $primary; font-size: $label-sm-size; font-weight: 600; }

// Progress / warning
.mini-progress { display: flex; flex-direction: column; gap: 8rpx; padding: 0 $spacing-xs; }
.mini-progress-copy { color: $text-secondary; font-size: $label-sm-size; }
.progress-track { overflow: hidden; height: 8rpx; border-radius: $radius-full; background: #f0e6e5; }
.progress-fill { height: 100%; border-radius: inherit; background: $primary-gradient; }
.mini-warning {
    padding: $spacing-xs $spacing-sm;
    border-radius: $radius;
    background: #fff8e9;
    color: #80540f;
    font-size: $label-sm-size;
    line-height: 1.4;
}

// Filter bar
.filter-bar {
    display: flex;
    align-items: center;
    gap: $spacing-xs;
    padding: $spacing-xs;
    background: $surface;
    border-radius: $radius-lg;
    box-shadow: $shadow-ambient;
}
.chip-scroll { min-width: 0; flex: 1; white-space: nowrap; }
.chip-track { display: inline-flex; gap: $spacing-xs; }
.mini-chip {
    padding: 8rpx 22rpx;
    border-radius: $radius-full;
    background: $background;
    color: $text-secondary;
    font-size: $label-sm-size;
    font-weight: 600;
}
.mini-chip.active { background: $primary; color: #ffffff; }
.filter-button {
    flex-shrink: 0;
    padding: 8rpx 18rpx;
    border: 1px solid $border;
    border-radius: $radius-full;
    color: $text-secondary;
    font-size: $label-sm-size;
    font-weight: 600;
}
.filter-button.active { border-color: $primary; background: rgba($primary, 0.1); color: $primary-dark; }
.filter-button-clear { border-color: transparent; color: $text-hint; }

.window-hint {
    padding: $spacing-xs $spacing-sm;
    border-radius: $radius;
    background: #fff7e0;
    color: #92400e;
    font-size: $label-sm-size;
}

// Dense list
.list-wrap {
    background: $surface;
    border-radius: $radius-lg;
    box-shadow: $shadow-ambient;
    padding: 0 $spacing-sm;
    display: flex;
    flex-direction: column;
}
.list-row {
    display: flex;
    align-items: center;
    gap: $spacing-xs;
    padding: $spacing-xs 0;
    border-bottom: 1px solid $divider;
}
.list-row:last-child { border-bottom: none; }
.row-avatar {
    width: 56rpx; height: 56rpx; flex-shrink: 0;
    border-radius: $radius-full;
    background: rgba($primary, 0.1);
    color: $primary;
    display: flex; align-items: center; justify-content: center;
    font-size: $label-bold-size; font-weight: $label-bold-weight;
}
.row-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2rpx; }
.row-title-line { display: flex; align-items: center; gap: $spacing-xs; }
.row-title { min-width: 0; flex: 1; overflow: hidden; color: $text-primary; font-size: $body-md-size; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.row-sub { overflow: hidden; color: $text-secondary; font-size: $label-sm-size; text-overflow: ellipsis; white-space: nowrap; }
.tag {
    flex-shrink: 0;
    padding: 4rpx 12rpx;
    border-radius: $radius-full;
    font-size: $label-sm-size;
    font-weight: 600;
    color: $text-secondary;
    background: $background;
}
.tag-full { color: #147b43; background: #e5f7ed; }
.tag-partial { color: #99600b; background: #fff2d9; }
.tag-none { color: #ad343d; background: #ffeded; }
.tag-green { color: #147b43; background: #e5f7ed; }
.tag-amber { color: #99600b; background: #fff2d9; }
.row-action {
    flex-shrink: 0;
    padding: 8rpx 20rpx;
    border-radius: $radius-full;
    background: $primary;
    color: #ffffff;
    font-size: $label-sm-size;
    font-weight: 700;
}
.row-action.disabled { opacity: 0.45; }

// Sticky bulk bar
.bulk-bar {
    position: sticky;
    bottom: calc(12rpx + env(safe-area-inset-bottom));
    z-index: 20;
    margin-top: $spacing-xs;
    padding: $spacing-xs $spacing-sm;
    border-radius: $radius-lg;
    background: $surface;
    box-shadow: $shadow-elevated;
    display: flex;
    align-items: center;
    gap: $spacing-sm;
}
.bulk-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2rpx; }
.bulk-count { color: $text-primary; font-size: $body-md-size; font-weight: 700; }
.bulk-sub { color: $text-secondary; font-size: $label-sm-size; }
.bulk-button {
    flex-shrink: 0;
    padding: 16rpx 36rpx;
    border-radius: $radius-full;
    background: $primary-gradient;
    color: #ffffff;
    font-size: $body-md-size;
    font-weight: 700;
}
.bulk-button.disabled { opacity: 0.5; }

// Bottom sheets
.sheet {
    box-sizing: border-box;
    padding: $spacing-xs $spacing-md calc($spacing-md + env(safe-area-inset-bottom));
    background: $surface;
    display: flex;
    flex-direction: column;
    gap: $spacing-xs;
}
.sheet-handle { width: 64rpx; height: 8rpx; border-radius: $radius-full; background: $divider; margin: 0 auto $spacing-xs; }
.sheet-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: $spacing-xs; }
.sheet-title { color: $text-primary; font-size: $h3-size; font-weight: $h3-weight; }
.sheet-close { width: 48rpx; height: 48rpx; color: $text-hint; font-size: $body-md-size; text-align: center; }
.detail-row {
    display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm;
    padding: $spacing-xs 0; border-bottom: 1px solid $divider;
    color: $text-secondary; font-size: $body-md-size;
}
.detail-row:last-of-type { border-bottom: none; }
.detail-value { color: $text-primary; font-weight: 600; }
.help-line { display: flex; align-items: flex-start; gap: $spacing-xs; color: $text-secondary; font-size: $body-md-size; line-height: 1.5; }
.help-dot {
    width: 36rpx; height: 36rpx; flex-shrink: 0;
    border-radius: $radius-full; background: rgba($primary, 0.1);
    color: $primary; font-size: $label-sm-size; font-weight: 700;
    display: flex; align-items: center; justify-content: center;
}
.column-select {
    display: flex;
    flex-direction: column;
    gap: $spacing-xs;
    padding: $spacing-sm;
    border: 1px solid $border;
    border-radius: $radius-md;
}
.column-select-head { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; }
.sheet-picker-label { color: $text-secondary; font-size: $body-md-size; }
.column-select-current { color: $primary; font-size: $label-sm-size; font-weight: 700; }
.column-option-scroll { width: 100%; white-space: nowrap; }
.column-option-track { display: inline-flex; gap: $spacing-xs; }
.column-option {
    padding: 8rpx 18rpx;
    border: 1px solid $border;
    border-radius: $radius-full;
    color: $text-secondary;
    font-size: $label-sm-size;
    font-weight: 600;
}
.column-option.active { border-color: $primary; background: $primary; color: #ffffff; }
.option-row {
    display: flex; align-items: center; gap: $spacing-sm;
    padding: $spacing-sm; border-bottom: 1px solid $divider;
}
.option-row:last-of-type { border-bottom: none; }
.option-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2rpx; }
.option-title { color: $text-primary; font-size: $body-md-size; font-weight: 600; }
.option-hint { color: $text-hint; font-size: $label-sm-size; }
.option-count { color: $text-secondary; font-size: $label-sm-size; font-weight: 700; }
.option-check { color: $primary; font-size: $body-md-size; font-weight: 700; }
.score-row { display: flex; align-items: center; justify-content: space-between; padding: $spacing-xs 0; }
.score-row-label { color: $text-primary; font-size: $body-md-size; }
.score-presets { display: flex; gap: $spacing-xs; flex-wrap: wrap; }
.preset-chip { padding: 8rpx 22rpx; border-radius: $radius-full; background: $background; color: $text-secondary; font-size: $label-sm-size; font-weight: 600; }
.preset-chip.active { background: $primary; color: #ffffff; }
.confirm-body { color: $text-secondary; font-size: $body-md-size; line-height: 1.5; }
.sheet-actions { display: flex; flex-direction: column; gap: $spacing-xs; padding-top: $spacing-xs; }
.sheet-actions-row { flex-direction: row; }
.sheet-actions :deep(up-button) { flex: 1; margin: 0; }
.bulk-progress { display: flex; flex-direction: column; gap: 8rpx; padding: $spacing-xs 0; }

@keyframes spin { to { transform: rotate(360deg); } }

@media screen and (min-width: 768px) {
    .page { max-width: 900px; margin: 0 auto; padding: 24px 24px 80px; gap: 16px; }
    .row-sub, .stat-label, .tab-label, .import-bar-sub { font-size: 13px; }
    .sheet-title { font-size: 18px; }
}
</style>
