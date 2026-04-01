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

    <app-card variant="featured" padding="md" class="president-hero">
      <view class="president-hero__content">
        <view class="president-hero__eyebrow">
          <view class="president-hero__eyebrow-dot" />
          <text>Volunteer desk</text>
        </view>
        <view class="ds-page-stack">
          <text class="president-hero__title">Staff the session before attendance opens.</text>
          <text class="president-hero__subtitle">Search students, assign helpers, and watch scan throughput for the current session.</text>
        </view>
        <view class="president-hero__stats">
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Assigned</text>
            <text class="president-hero__stat-value">{{ list?.volunteers.length ?? 0 }}</text>
          </view>
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Total scans</text>
            <text class="president-hero__stat-value">{{ stats?.total_volunteer_scans ?? 0 }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <app-card variant="featured" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="search" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Assign volunteers</text>
            <text class="president-panel__text">Search by student name or university ID, then assign directly from the results.</text>
          </view>
        </view>
        <app-input :modelValue="query" @update:modelValue="query = $event" placeholder="Search student name or university ID" />
        <app-button variant="primary" size="md" :block="true" @click="runSearch">Search students</app-button>
        <view v-if="searchResult?.results.length" class="president-list">
          <app-card v-for="student in searchResult.results" :key="student.student_id" variant="default" padding="md">
            <view class="president-list-card">
              <view class="president-list-card__title-row">
                <text class="president-list-card__title">{{ student.name }}</text>
                <text class="president-badge president-badge--muted">Year {{ student.year }}</text>
              </view>
              <text class="president-list-card__caption">{{ student.university_id }} · {{ student.department }}</text>
              <app-button variant="secondary" size="sm" :block="true" @click="assignStudent(student.student_id)">Assign</app-button>
            </view>
          </app-card>
        </view>
      </view>
    </app-card>

    <app-card v-if="summary" variant="default" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="grid" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Activity summary</text>
            <text class="president-panel__text">Total volunteer scans: {{ summary.total_volunteer_scans }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <app-card v-if="stats" variant="default" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="grid" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Session performance</text>
            <text class="president-panel__text">Total scans: {{ stats.total_volunteer_scans }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <app-card v-if="list" variant="default" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="account" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Assigned volunteers</text>
            <text class="president-panel__text">Remove volunteers here when shifts need to be reassigned.</text>
          </view>
        </view>
        <empty-state v-if="!list.volunteers.length" title="No volunteers assigned" />
        <view v-else class="president-list">
          <app-card v-for="volunteer in list.volunteers" :key="volunteer.volunteer_id" variant="default" padding="md">
            <view class="president-list-card">
              <view class="president-list-card__title-row">
                <text class="president-list-card__title">{{ volunteer.name }}</text>
                <text :class="['president-badge', volunteer.is_on_shift ? 'president-badge--success' : 'president-badge--muted']">
                  {{ volunteer.is_on_shift ? 'On shift' : 'Assigned' }}
                </text>
              </view>
              <text class="president-list-card__caption">{{ volunteer.university_student_id }} · Scans {{ volunteer.total_scans }}</text>
              <app-button variant="ghost" size="sm" :block="true" @click="removeStudent(volunteer.student_id)">Remove</app-button>
            </view>
          </app-card>
        </view>
      </view>
    </app-card>
  </role-shell>
</template>
