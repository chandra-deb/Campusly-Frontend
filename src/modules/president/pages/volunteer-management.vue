<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  assignVolunteers,
  getActivityVolunteerSummary,
  getSessionVolunteerStats,
  listSessionVolunteers,
  removeSessionVolunteer,
  searchStudents,
} from '@/app/data/api/activities.api';
import type { StudentSearchResponse, VolunteerListResponse } from '@/app/data/models/activity.models';

const activityId = ref<number | null>(null);
const sessionId = ref<number | null>(null);
const list = ref<VolunteerListResponse | null>(null);
const searchResult = ref<StudentSearchResponse | null>(null);
const stats = ref<any | null>(null);
const summary = ref<any | null>(null);
const query = ref('');
const errorMessage = ref('');

async function loadData() {
  if (!activityId.value || !sessionId.value) {
    return;
  }

  try {
    const [listResponse, statsResponse, summaryResponse] = await Promise.all([
      listSessionVolunteers(sessionId.value),
      getSessionVolunteerStats(sessionId.value),
      getActivityVolunteerSummary(activityId.value),
    ]);
    list.value = listResponse;
    stats.value = statsResponse;
    summary.value = summaryResponse;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load volunteers.';
  }
}

async function runSearch() {
  if (query.value.trim().length < 2) {
    errorMessage.value = 'Enter at least two characters to search students.';
    return;
  }

  try {
    searchResult.value = await searchStudents(query.value.trim());
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Student search failed.';
  }
}

async function assignStudent(studentId: number) {
  if (!sessionId.value) {
    return;
  }

  try {
    await assignVolunteers(sessionId.value, { student_ids: [studentId] });
    await loadData();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to assign volunteer.';
  }
}

async function removeStudent(studentId: number) {
  if (!sessionId.value) {
    return;
  }

  try {
    await removeSessionVolunteer(sessionId.value, studentId);
    await loadData();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to remove volunteer.';
  }
}

onLoad((queryParams) => {
  const parsedActivityId = Number(queryParams?.activityId ?? '');
  const parsedSessionId = Number(queryParams?.sessionId ?? '');
  activityId.value = Number.isFinite(parsedActivityId) && parsedActivityId > 0 ? parsedActivityId : null;
  sessionId.value = Number.isFinite(parsedSessionId) && parsedSessionId > 0 ? parsedSessionId : null;
  void loadData();
});
</script>

<template>
  <role-shell title="Volunteer Management" subtitle="Search students, assign volunteers to this session, and review scan performance." roleLabel="President">
    <state-banner v-if="errorMessage" tone="danger" title="Volunteer workspace unavailable" :message="errorMessage" />

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Assign volunteers</text>
        <app-input :modelValue="query" @update:modelValue="query = $event" placeholder="Search student name or university ID" />
        <app-button variant="primary" size="md" :block="true" @click="runSearch">Search students</app-button>
        <view v-if="searchResult?.results.length" class="ds-card-list">
          <view v-for="student in searchResult.results" :key="student.student_id" class="ds-page-stack">
            <text class="ds-kv__value">{{ student.name }}</text>
            <text class="ds-subtitle">{{ student.university_id }} · {{ student.department }} · Year {{ student.year }}</text>
            <app-button variant="secondary" size="sm" :block="true" @click="assignStudent(student.student_id)">Assign</app-button>
            <view class="ds-divider" />
          </view>
        </view>
      </view>
    </app-card>

    <app-card v-if="summary" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Activity summary</text>
        <text class="ds-subtitle">Total volunteer scans: {{ summary.total_volunteer_scans }}</text>
      </view>
    </app-card>

    <app-card v-if="stats" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Session performance</text>
        <text class="ds-subtitle">Total scans: {{ stats.total_volunteer_scans }}</text>
      </view>
    </app-card>

    <app-card v-if="list" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Assigned volunteers</text>
        <empty-state v-if="!list.volunteers.length" title="No volunteers assigned" />
        <view v-else class="ds-card-list">
          <view v-for="volunteer in list.volunteers" :key="volunteer.volunteer_id" class="ds-page-stack">
            <text class="ds-kv__value">{{ volunteer.name }}</text>
            <text class="ds-subtitle">{{ volunteer.university_student_id }} · Scans {{ volunteer.total_scans }}</text>
            <app-button variant="ghost" size="sm" :block="true" @click="removeStudent(volunteer.student_id)">Remove</app-button>
            <view class="ds-divider" />
          </view>
        </view>
      </view>
    </app-card>
  </role-shell>
</template>
