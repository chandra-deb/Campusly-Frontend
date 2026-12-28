<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, ref, watch } from 'vue';
import { getStudentOrganizationActivities, searchStudents } from '@/app/data/api/president.api';
import type { StudentOrganizationActivities, StudentSearchResult } from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';

const { org, load } = usePresidentOrg();
const query = ref('');
const results = ref<StudentSearchResult[]>([]);
const selectedStudent = ref<StudentSearchResult | null>(null);
const studentActivities = ref<StudentOrganizationActivities | null>(null);
const searching = ref(false);
const loadingActivities = ref(false);
const searchError = ref('');
const activitiesError = ref(false);
const hasSearched = ref(false);
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let searchSequence = 0;
let activitiesSequence = 0;

const showSearchPrompt = computed(() => !selectedStudent.value && !searching.value && !searchError.value && !hasSearched.value && query.value.trim().length < 2);
watch(query, onQueryInput);

function clearSearchTimer() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = null;
}

function onQueryInput() {
    searchSequence += 1;
    activitiesSequence += 1;
    loadingActivities.value = false;
    selectedStudent.value = null;
    studentActivities.value = null;
    activitiesError.value = false;
    hasSearched.value = false;
    searchError.value = '';
    clearSearchTimer();
    const term = query.value.trim();
    if (term.length < 2) {
        searchSequence += 1;
        searching.value = false;
        results.value = [];
        return;
    }
    searchTimer = setTimeout(() => { void runSearch(term); }, 300);
}

function searchNow() {
    clearSearchTimer();
    const term = query.value.trim();
    if (term.length >= 2) void runSearch(term);
}

async function runSearch(term: string) {
    const sequence = ++searchSequence;
    searching.value = true;
    searchError.value = '';
    hasSearched.value = true;
    try {
        const found = await searchStudents(term, 20);
        if (sequence === searchSequence && term === query.value.trim()) {
            results.value = found;
            if (found.length === 1) void chooseStudent(found[0]);
        }
    } catch (error) {
        if (sequence !== searchSequence) return;
        results.value = [];
        if (!await handlePresidentApiError(error)) searchError.value = 'Could not search students. Please try again.';
    } finally {
        if (sequence === searchSequence) searching.value = false;
    }
}

async function chooseStudent(student: StudentSearchResult) {
    if (!org.value) return;
    clearSearchTimer();
    searchSequence += 1;
    searching.value = false;
    const sequence = ++activitiesSequence;
    selectedStudent.value = student;
    studentActivities.value = null;
    activitiesError.value = false;
    loadingActivities.value = true;
    try {
        const response = await getStudentOrganizationActivities(org.value.orgId, student.student_id);
        if (sequence === activitiesSequence && selectedStudent.value?.student_id === student.student_id) {
            studentActivities.value = response;
        }
    } catch (error) {
        if (sequence === activitiesSequence && selectedStudent.value?.student_id === student.student_id) {
            if (!await handlePresidentApiError(error)) activitiesError.value = true;
        }
    } finally {
        if (sequence === activitiesSequence) loadingActivities.value = false;
    }
}

function searchAgain() {
    activitiesSequence += 1;
    loadingActivities.value = false;
    selectedStudent.value = null;
    studentActivities.value = null;
    activitiesError.value = false;
    if (query.value.trim().length >= 2) void runSearch(query.value.trim());
}

function blockSelectedStudent() {
    const student = studentActivities.value?.student ?? selectedStudent.value;
    if (!student) return;
    const params = [
        `studentId=${student.student_id}`,
        `name=${encodeURIComponent(student.name)}`,
        `universityId=${encodeURIComponent(student.university_id)}`,
        student.department ? `department=${encodeURIComponent(student.department)}` : '',
        student.year ? `year=${student.year}` : '',
    ].filter(Boolean).join('&');
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_BLOCK_CREATE)}?${params}` });
}

function formatDate(value: string): string {
    if (!value) return 'Date not set';
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

onLoad(async () => {
    if (!await load()) bounceOutOfPresidentArea();
});
onUnload(() => {
    clearSearchTimer();
    activitiesSequence += 1;
    searchSequence += 1;
});
</script>

<template>
    <view class="page-shell">
      <view class="page">
        <view class="intro">
            <text class="eyebrow">{{ org?.orgName || 'Organization' }}</text>
            <text class="title">Find a student</text>
            <text class="description">Look up a student to see their current registrations and attendance progress in this organization.</text>
        </view>

        <view class="search-box">
            <up-input v-model="query" placeholder="Name or university student ID" border="surround" clearable @confirm="searchNow" />
        </view>

        <template v-if="!selectedStudent">
            <view v-if="showSearchPrompt" class="state-card">
                <text class="state-icon">⌕</text>
                <text class="state-title">Search your organization’s students</text>
                <text class="state-copy">Search by student name or university ID.</text>
            </view>
            <view v-else-if="searching" class="state-card"><up-loading-icon mode="circle" /><text class="state-copy">Searching students…</text></view>
            <view v-else-if="searchError" class="state-card">
                <text class="state-title">Search failed</text><text class="state-copy">{{ searchError }}</text>
                <up-button size="small" type="primary" @click="runSearch(query.trim())">Try again</up-button>
            </view>
            <view v-else-if="hasSearched && !results.length" class="state-card">
                <text class="state-icon">⌕</text><text class="state-title">No students found</text><text class="state-copy">Try another name or student ID.</text>
            </view>
            <view v-else class="result-list">
                <text v-if="hasSearched" class="section-title">{{ results.length }} matching student{{ results.length === 1 ? '' : 's' }}</text>
                <view v-for="student in results" :key="student.student_id" class="student-card" @click="chooseStudent(student)">
                    <view class="avatar">{{ student.name.slice(0, 1).toUpperCase() || '?' }}</view>
                    <view class="student-copy">
                        <text class="student-name">{{ student.name }}</text>
                        <text class="muted">{{ student.university_id }}<template v-if="student.department"> · {{ student.department }}</template><template v-if="student.year"> · Year {{ student.year }}</template></text>
                    </view>
                    <up-icon name="arrow-right" color="#9aa0a6" size="18" />
                </view>
            </view>
        </template>

        <template v-else>
            <view class="selected-card">
                <view class="student-heading">
                    <view class="avatar">{{ selectedStudent.name.slice(0, 1).toUpperCase() || '?' }}</view>
                    <view class="student-copy">
                        <text class="student-name">{{ studentActivities?.student.name || selectedStudent.name }}</text>
                        <text class="muted">{{ studentActivities?.student.university_id || selectedStudent.university_id }}<template v-if="studentActivities?.student.department || selectedStudent.department"> · {{ studentActivities?.student.department || selectedStudent.department }}</template><template v-if="studentActivities?.student.year || selectedStudent.year"> · Year {{ studentActivities?.student.year || selectedStudent.year }}</template></text>
                    </view>
                    <text class="change-link" @click="searchAgain">Change</text>
                </view>
                <view class="block-link" @click="blockSelectedStudent">
                    <up-icon name="lock" size="14" color="#C1121F" /><text>Block this student</text>
                </view>
            </view>

            <view v-if="loadingActivities" class="state-card"><up-loading-icon mode="circle" /><text class="state-copy">Loading registrations…</text></view>
            <view v-else-if="activitiesError" class="state-card">
                <text class="state-title">Could not load registrations</text><text class="state-copy">Please try again.</text>
                <up-button size="small" type="primary" @click="chooseStudent(selectedStudent!)">Try again</up-button>
            </view>
            <template v-else-if="studentActivities">
                <view class="section-heading">
                    <view><text class="section-title">Current registrations</text><text class="section-subtitle">{{ studentActivities.total }} {{ studentActivities.total === 1 ? 'activity' : 'activities' }}</text></view>
                </view>
                <view v-if="!studentActivities.activities.length" class="state-card">
                    <text class="state-icon">▢</text><text class="state-title">No current registrations</text>
                    <text class="state-copy">This student is not currently registered for any activities in {{ org?.orgName || 'this organization' }}.</text>
                </view>
                <view class="activities-grid">
                    <view v-for="activity in studentActivities.activities" :key="activity.activity_id" class="activity-card">
                        <view class="activity-top">
                            <text class="activity-title">{{ activity.title }}</text>
                            <text v-if="activity.role_label" class="role-pill">{{ activity.role_label }}</text>
                        </view>
                        <text class="muted">Starts {{ formatDate(activity.start_date) }}</text>
                        <view class="progress-row"><text class="progress-label">Attendance progress</text><text class="progress-value">{{ activity.completed_sessions }} / {{ activity.total_sessions }}</text></view>
                        <view class="progress-track"><view class="progress-fill" :style="{ width: activity.total_sessions ? `${Math.min(100, activity.completed_sessions / activity.total_sessions * 100)}%` : '0%' }" /></view>
                    </view>
                </view>
            </template>
        </template>
      </view>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.page-shell{min-height:100vh;background:$background}.page{min-height:100vh;padding:calc(32rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 32rpx calc(32rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));display:flex;flex-direction:column;gap:22rpx;box-sizing:border-box}.intro{display:flex;flex-direction:column;gap:10rpx}.eyebrow{color:$primary;font-size:23rpx;font-weight:700}.title{font-size:40rpx;font-weight:800;color:$text-primary}.description,.muted,.section-subtitle{color:$text-secondary;font-size:23rpx;line-height:1.5}.search-box{background:#fff;padding:16rpx;border-radius:$radius-md;box-shadow:$shadow-ambient}.state-card{min-height:260rpx;background:#fff;border-radius:$radius-md;padding:34rpx;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14rpx;text-align:center;box-shadow:$shadow-ambient}.state-icon{font-size:56rpx;color:$primary}.state-title{font-size:28rpx;font-weight:750;color:$text-primary}.state-copy{font-size:23rpx;line-height:1.5;color:$text-secondary}.result-list{display:flex;flex-direction:column;gap:12rpx}.section-title{font-size:28rpx;font-weight:750;color:$text-primary}.student-card,.selected-card,.activity-card{background:#fff;border-radius:$radius-md;padding:22rpx;box-shadow:$shadow-ambient}.student-card,.student-heading{display:flex;align-items:center;gap:16rpx}.student-copy{min-width:0;flex:1;display:flex;flex-direction:column;gap:6rpx}.student-name{font-size:27rpx;font-weight:750;color:$text-primary}.muted{font-size:21rpx}.avatar{width:72rpx;height:72rpx;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;background:$primary-gradient;color:#fff;font-size:30rpx;font-weight:800}.change-link{font-size:22rpx;color:$primary;font-weight:700;padding:10rpx}.selected-card{display:flex;flex-direction:column;gap:14rpx}.block-link{align-self:flex-start;display:inline-flex;align-items:center;gap:8rpx;padding:10rpx 22rpx;border-radius:99rpx;border:1px solid rgba($primary,.35);color:$primary-dark;font-size:22rpx;font-weight:700}.section-heading{display:flex;align-items:center;justify-content:space-between}.section-subtitle{display:block;margin-top:4rpx}.activities-grid{display:flex;flex-direction:column;gap:16rpx}.activity-card{display:flex;flex-direction:column;gap:12rpx}.activity-top{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12rpx}.activity-title{flex:1;min-width:0;font-size:28rpx;font-weight:750;color:$text-primary;overflow-wrap:anywhere}.role-pill{flex-shrink:1;max-width:100%;padding:4rpx 14rpx;border-radius:999rpx;background:#fff1e9;color:#a34418;font-size:20rpx;font-weight:700;line-height:1.4;overflow-wrap:anywhere;white-space:normal}.progress-row{display:flex;justify-content:space-between;align-items:center;margin-top:4rpx}.progress-label{font-size:21rpx;color:$text-secondary}.progress-value{font-size:23rpx;font-weight:800;color:$primary}.progress-track{height:10rpx;border-radius:99rpx;background:#f0e6e5;overflow:hidden}.progress-fill{height:100%;border-radius:99rpx;background:$primary-gradient}

@media screen and (min-width: 768px) {
    .page {
        box-sizing: border-box;
        width: 100%;
        max-width: 1180px;
        min-height: 100vh;
        margin: 0 auto;
        padding: 40px 48px 64px;
        gap: 24px;
    }

    .intro { gap: 8px; }
    .eyebrow { font-size: 14px; }
    .title { font-size: 32px; }
    .description,.muted,.section-subtitle { font-size: 14px; }
    .description { max-width: 680px; }

    .search-box {
        box-sizing: border-box;
        width: 100%;
        max-width: 520px;
        padding: 16px 20px;
    }

    .state-card { min-height: 220px; padding: 32px; gap: 12px; }
    .state-icon { font-size: 42px; }
    .state-title,.section-title { font-size: 20px; }
    .state-copy { max-width: 560px; font-size: 14px; }

    .result-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .result-list > .section-title { grid-column: 1 / -1; margin-bottom: 2px; }
    .student-card,.selected-card,.activity-card { border-radius: 16px; padding: 18px; }
    .student-card { min-width: 0; }
    .student-card,.student-heading { gap: 14px; }
    .student-name { font-size: 16px; }
    .muted { font-size: 13px; }
    .avatar { width: 48px; height: 48px; font-size: 20px; }
    .change-link { font-size: 14px; padding: 8px; }

    .section-subtitle { margin-top: 4px; }
    .activities-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .activity-card { min-width: 0; gap: 12px; }
    .activity-title { font-size: 17px; }
    .progress-row { margin-top: 2px; }
    .progress-label { font-size: 13px; }
    .progress-value { font-size: 14px; }
    .progress-track { height: 7px; }
}
</style>
