<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import { assignVolunteers, getSessionVolunteers, removeSessionVolunteer } from '@/app/data/api/volunteer.api';
import { searchStudents } from '@/app/data/api/president.api';
import type { StudentSearchResult } from '@/app/data/models/president.models';
import type { VolunteerAssignment } from '@/app/data/models/volunteer.models';
import { getStorageValue, setStorageValue } from '@/app/core/services/storage.service';
import { handlePresidentApiError } from '../composables/use-president-org';

const props = withDefaults(defineProps<{
  sessionId: number;
  orgId?: number;
  trigger?: 'icon' | 'button';
}>(), {
  trigger: 'icon',
});

type SessionVolunteer = Pick<VolunteerAssignment, 'studentId' | 'isOnShift'>;

const showSheet = ref(false);
const query = ref('');
const searchResults = ref<StudentSearchResult[]>([]);
const recentVolunteers = ref<StudentSearchResult[]>([]);
const volunteers = ref<SessionVolunteer[]>([]);
const loadingVolunteers = ref(false);
const searching = ref(false);
const searchError = ref('');
const feedback = ref('');
const busyStudentId = ref<number | null>(null);
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let searchSequence = 0;

function isVolunteer(studentId: number): boolean {
  return volunteers.value.some((volunteer) => volunteer.studentId === studentId);
}

function volunteerIsOnShift(studentId: number): boolean {
  return volunteers.value.some((volunteer) => volunteer.studentId === studentId && volunteer.isOnShift);
}

function recentVolunteersStorageKey(): string | null {
  return props.orgId ? `president.recent-volunteers.${props.orgId}` : null;
}

function isStudentSearchResult(value: unknown): value is StudentSearchResult {
  if (!value || typeof value !== 'object') return false;
  const student = value as Record<string, unknown>;
  return Number.isInteger(student.student_id)
    && typeof student.name === 'string'
    && typeof student.university_id === 'string';
}

function loadRecentVolunteers() {
  const key = recentVolunteersStorageKey();
  if (!key) {
    recentVolunteers.value = [];
    return;
  }

  try {
    const cached = getStorageValue<unknown>(key);
    recentVolunteers.value = Array.isArray(cached) ? cached.filter(isStudentSearchResult).slice(0, 5) : [];
  } catch {
    recentVolunteers.value = [];
  }
}

function rememberRecentVolunteer(student: StudentSearchResult) {
  const key = recentVolunteersStorageKey();
  if (!key) return;

  recentVolunteers.value = [student, ...recentVolunteers.value.filter((recent) => recent.student_id !== student.student_id)].slice(0, 5);
  try {
    setStorageValue(key, recentVolunteers.value);
  } catch {
    // Volunteer assignment should still succeed if local storage is unavailable.
  }
}

async function loadVolunteers() {
  loadingVolunteers.value = true;
  try {
    const assignments = await getSessionVolunteers(props.sessionId);
    volunteers.value = assignments.map((volunteer) => ({
      studentId: volunteer.studentId,
      isOnShift: volunteer.isOnShift,
    }));
  } catch (error) {
    if (!await handlePresidentApiError(error)) uni.showToast({ title: 'Could not load current volunteers', icon: 'none' });
  } finally {
    loadingVolunteers.value = false;
  }
}

function openSheet() {
  loadRecentVolunteers();
  query.value = '';
  searchResults.value = [];
  searchError.value = '';
  feedback.value = '';
  busyStudentId.value = null;
  volunteers.value = [];
  showSheet.value = true;
  void loadVolunteers();
}

async function searchVolunteers(value: string) {
  searchSequence += 1;
  const requestSequence = searchSequence;
  searchError.value = '';
  searchResults.value = [];
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
  if (value.trim().length < 2) {
    searching.value = false;
    return;
  }

  searching.value = true;
  searchTimer = setTimeout(async () => {
    try {
      const results = await searchStudents(value.trim());
      if (requestSequence === searchSequence) searchResults.value = results;
    } catch (error) {
      if (requestSequence === searchSequence && !await handlePresidentApiError(error)) searchError.value = 'Search failed. Try again.';
    } finally {
      if (requestSequence === searchSequence) searching.value = false;
    }
  }, 350);
}

watch(query, (value) => { void searchVolunteers(value); });

async function toggleVolunteer(student: StudentSearchResult) {
  if (busyStudentId.value !== null) return;

  const assigned = isVolunteer(student.student_id);
  if (assigned && volunteerIsOnShift(student.student_id)) {
    uni.showToast({ title: 'Volunteer is currently on shift', icon: 'none' });
    return;
  }

  busyStudentId.value = student.student_id;
  try {
    if (assigned) {
      await removeSessionVolunteer(props.sessionId, student.student_id);
      volunteers.value = volunteers.value.filter((volunteer) => volunteer.studentId !== student.student_id);
      feedback.value = `${student.name} removed as volunteer`;
    } else {
      await assignVolunteers(props.sessionId, [student.student_id]);
      volunteers.value = [...volunteers.value, { studentId: student.student_id, isOnShift: false }];
      rememberRecentVolunteer(student);
      feedback.value = `${student.name} added as volunteer`;
    }
  } catch (error) {
    const statusCode = (error as { statusCode?: number })?.statusCode;
    if (assigned && statusCode === 409) {
      uni.showToast({ title: 'Volunteer is currently on shift', icon: 'none' });
      void loadVolunteers();
    } else if (!assigned && statusCode === 409) {
      feedback.value = `${student.name} is already a volunteer`;
      void loadVolunteers();
    } else if (!await handlePresidentApiError(error)) {
      uni.showToast({ title: assigned ? 'Could not remove volunteer' : 'Could not add volunteer', icon: 'none' });
    }
  } finally {
    busyStudentId.value = null;
  }
}

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer);
  searchSequence += 1;
});
</script>

<template>
  <view class="volunteer-manager">
    <view v-if="props.trigger === 'icon'" class="tile-volunteer-button" hover-class="tile-volunteer-hover" @click="openSheet">
      <up-icon name="plus-people-fill" color="#E63946" size="24" />
    </view>
    <up-button v-else size="mini" :plain="true" @click="openSheet">Volunteers</up-button>

    <up-popup v-model:show="showSheet" mode="bottom" round="24">
      <view class="volunteer-sheet">
        <view class="sheet-handle" />
        <view class="sheet-title-row">
          <text class="sheet-title">Manage volunteers</text>
          <up-icon name="close" @click="showSheet = false" />
        </view>
        <view v-if="feedback" class="volunteer-feedback">
          <up-icon name="checkmark-circle" color="#2e7d32" size="18" />
          <text>{{ feedback }}</text>
        </view>
        <up-input
          v-model="query"
          placeholder="Search by name or student ID..."
          prefixIcon="search"
          border="surround"
          clearable
        />
        <view v-if="loadingVolunteers" class="search-state">
          <up-loading-icon mode="circle" />
          <text>Loading current volunteers...</text>
        </view>
        <view v-else-if="searching" class="search-state">
          <up-loading-icon mode="circle" />
          <text>Searching...</text>
        </view>
        <view v-else-if="searchError" class="search-state">
          <text>{{ searchError }}</text>
        </view>
        <template v-else-if="!query.trim()">
          <view v-if="recentVolunteers.length" class="volunteer-suggestions">
            <text class="suggestion-title">Recent volunteers</text>
            <scroll-view scroll-y class="volunteer-results">
              <view
                v-for="student in recentVolunteers"
                :key="student.student_id"
                class="volunteer-result"
                :class="{ added: isVolunteer(student.student_id), 'on-shift': volunteerIsOnShift(student.student_id) }"
                @click="toggleVolunteer(student)"
              >
                <view class="student-avatar">{{ student.name.slice(0, 1).toUpperCase() }}</view>
                <view class="student-copy">
                  <text class="student-name">{{ student.name }}</text>
                  <text class="field-hint">
                    {{ student.university_id }} · {{ student.department || 'Department not set' }}
                    <text v-if="student.year"> · Year {{ student.year }}</text>
                  </text>
                </view>
                <up-loading-icon v-if="busyStudentId === student.student_id" mode="circle" />
                <view v-else-if="isVolunteer(student.student_id)" class="volunteer-badge">
                  {{ volunteerIsOnShift(student.student_id) ? 'On shift' : 'Tap to remove' }}
                </view>
                <up-icon v-else name="plus-circle" color="#E63946" />
              </view>
            </scroll-view>
          </view>
          <view v-else class="search-state">
            <text class="search-emoji">🔎</text>
            <text>Enter at least 2 characters to search students.</text>
          </view>
        </template>
        <view v-else-if="query.trim().length < 2" class="search-state">
          <text class="search-emoji">🔎</text>
          <text>Enter at least 2 characters to search students.</text>
        </view>
        <view v-else-if="!searchResults.length" class="search-state">
          <text class="search-emoji">😕</text>
          <text>No students found.</text>
        </view>
        <scroll-view v-else scroll-y class="volunteer-results">
          <view
            v-for="student in searchResults"
            :key="student.student_id"
            class="volunteer-result"
            :class="{ added: isVolunteer(student.student_id), 'on-shift': volunteerIsOnShift(student.student_id) }"
            @click="toggleVolunteer(student)"
          >
            <view class="student-avatar">{{ student.name.slice(0, 1).toUpperCase() }}</view>
            <view class="student-copy">
              <text class="student-name">{{ student.name }}</text>
              <text class="field-hint">
                {{ student.university_id }} · {{ student.department || 'Department not set' }}
                <text v-if="student.year"> · Year {{ student.year }}</text>
              </text>
            </view>
            <up-loading-icon v-if="busyStudentId === student.student_id" mode="circle" />
            <view v-else-if="isVolunteer(student.student_id)" class="volunteer-badge">
              {{ volunteerIsOnShift(student.student_id) ? 'On shift' : 'Tap to remove' }}
            </view>
            <up-icon v-else name="plus-circle" color="#E63946" />
          </view>
        </scroll-view>
      </view>
    </up-popup>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.volunteer-manager { display: inline-flex; }
.volunteer-manager :deep(.u-button) { margin: 0; }
.tile-volunteer-button { flex-shrink: 0; width: 64rpx; height: 64rpx; display: flex; align-items: center; justify-content: center; border-radius: 18rpx; background: #fff0ef; }
.tile-volunteer-hover { opacity: .65; }
.volunteer-sheet { min-height: 60vh; max-height: 78vh; background: #fff; padding: 28rpx 32rpx calc(34rpx + env(safe-area-inset-bottom)); }
.sheet-handle { width: 70rpx; height: 8rpx; border-radius: 99rpx; background: #ddd; margin: 0 auto 22rpx; }
.sheet-title-row { display: flex; align-items: center; justify-content: space-between; }
.sheet-title { display: block; font-size: 34rpx; font-weight: 800; margin-bottom: 18rpx; }
.volunteer-feedback { display: flex; align-items: center; gap: 8rpx; margin: 12rpx 0; padding: 12rpx 16rpx; border-radius: 14rpx; background: #edf7ee; color: #2e7d32; font-size: 22rpx; }
.volunteer-suggestions { margin-top: 22rpx; }
.suggestion-title { display: block; color: $text-secondary; font-size: 22rpx; font-weight: 700; }
.search-state { min-height: 360rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16rpx; color: $text-secondary; text-align: center; }
.search-emoji { font-size: 56rpx; }
.volunteer-results { height: 520rpx; margin-top: 18rpx; }
.volunteer-result { display: flex; align-items: center; gap: 16rpx; padding: 20rpx 4rpx; border-bottom: 1rpx solid #eee; }
.volunteer-result.added .student-avatar { background: #e0e0e0; color: #9e9e9e; }
.volunteer-result.added .student-name { color: #9e9e9e; }
.volunteer-result.on-shift { opacity: .68; }
.student-avatar { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: $primary-gradient; color: #fff; font-size: 30rpx; font-weight: 800; }
.student-copy { flex: 1; min-width: 0; }
.student-name { display: block; font-weight: 800; font-size: 26rpx; }
.field-hint { display: block; margin: 8rpx 0 4rpx 12rpx; color: $text-secondary; font-size: 22rpx; }
.volunteer-badge { flex-shrink: 0; padding: 8rpx 14rpx; border-radius: 8rpx; background: #e0e0e0; color: #757575; font-size: 19rpx; }
</style>
