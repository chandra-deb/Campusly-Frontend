<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getStudentActivityParticipants } from '@/app/data/repositories/student-activities.repository';
import { ACADEMIC_LEVEL_LABELS } from '@/app/core/utils/priority-registration';
import type {
  ActivityParticipantsResponse,
  PublicParticipant,
  PublicWaitlistEntry,
} from '@/app/data/models/activity.models';

type ParticipantRow =
  | { kind: 'registered'; data: PublicParticipant }
  | { kind: 'pending'; data: PublicParticipant }
  | { kind: 'waitlist'; data: PublicWaitlistEntry };

const activityId = ref<number | null>(null);
const isLoading = ref(true);
const errorMessage = ref('');
const participantsData = ref<ActivityParticipantsResponse | null>(null);

const selectedTabIndex = ref(0);
const searchInput = ref('');
const searchQuery = ref('');
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

const hasError = computed(() => Boolean(errorMessage.value));

const totalRegistered = computed(() => participantsData.value?.participant_count ?? 0);
const totalWaitlisted = computed(() => participantsData.value?.waitlist_count ?? 0);
const totalPending = computed(() => participantsData.value?.pending_priority_count ?? 0);
const isPriorityActivity = computed(() => participantsData.value?.is_priority_activity ?? false);
const maxParticipants = computed(() => participantsData.value?.max_participants ?? null);
const hasCapacityLimit = computed(() => maxParticipants.value !== null && maxParticipants.value > 0);
const availableSpots = computed(() => participantsData.value?.available_spots ?? null);
const isFull = computed(() => participantsData.value?.is_full ?? false);
const activityTitle = computed(() => participantsData.value?.activity_title ?? 'Participants');

const capacityPercent = computed(() => {
  if (!hasCapacityLimit.value || !maxParticipants.value) {
    return 0;
  }

  const ratio = totalRegistered.value / maxParticipants.value;
  return Math.max(0, Math.min(1, ratio));
});

const allParticipants = computed(() => participantsData.value?.participants ?? []);
const allWaitlist = computed(() => participantsData.value?.waitlist ?? []);
const allPending = computed(() => participantsData.value?.pending_priority ?? []);

const tabRows = computed<ParticipantRow[]>(() => {
  if (selectedTabIndex.value === 3) {
    return allPending.value.map((item) => ({ kind: 'pending', data: item }));
  }
  if (selectedTabIndex.value === 1) {
    return allParticipants.value.map((item) => ({ kind: 'registered', data: item }));
  }

  if (selectedTabIndex.value === 2) {
    return allWaitlist.value.map((item) => ({ kind: 'waitlist', data: item }));
  }

  return [
    ...allParticipants.value.map((item) => ({ kind: 'registered', data: item } as const)),
    ...allWaitlist.value.map((item) => ({ kind: 'waitlist', data: item } as const)),
    ...allPending.value.map((item) => ({ kind: 'pending', data: item } as const)),
  ];
});

const filteredRows = computed<ParticipantRow[]>(() => {
  const query = searchQuery.value.trim().toLowerCase();
  if (!query) {
    return tabRows.value;
  }

  return tabRows.value.filter((row) => {
    const name = row.data.student_name.toLowerCase();
    const department = (row.data.student_department ?? '').toLowerCase();
    return name.includes(query) || department.includes(query);
  });
});

const emptyStateText = computed(() => {
  if (searchQuery.value.trim()) {
    return `No results found for "${searchQuery.value.trim()}"`;
  }

  if (selectedTabIndex.value === 3) {
    return 'No applications pending allocation';
  }

  if (selectedTabIndex.value === 1) {
    return 'No participants yet';
  }

  if (selectedTabIndex.value === 2) {
    return 'No one on waitlist';
  }

  return 'No participants yet. Be the first to register!';
});

watch(searchInput, (value) => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
  }

  searchDebounceTimer = setTimeout(() => {
    searchQuery.value = value;
  }, 300);
});

onBeforeUnmount(() => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
  }
});

function parseActivityId(query: Record<string, unknown>): number | null {
  const raw = query.activityId ?? query.id;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 0 ? raw : null;
  }

  if (typeof raw === 'string') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return null;
}

async function loadParticipants(options?: { stopRefresh?: boolean }) {
  const stopRefresh = Boolean(options?.stopRefresh);

  if (!activityId.value) {
    errorMessage.value = 'Missing activity id';
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    participantsData.value = await getStudentActivityParticipants(activityId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load participants';
  } finally {
    isLoading.value = false;

    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

function handlePullDownRefresh() {
  void loadParticipants({ stopRefresh: true });
}

function selectTab(index: number) {
  selectedTabIndex.value = index;
}

function rowStatusLabel(row: ParticipantRow): string {
  if (row.kind === 'pending') return 'Pending allocation';
  if (row.kind === 'waitlist') {
    if (row.data.status === 'EXPIRED') {
      return `#${row.data.position} Expired`;
    }
    return `Waitlist #${row.data.position}`;
  }

  return 'Registered';
}

function rowTimestamp(row: ParticipantRow): string {
  return row.kind === 'waitlist' ? row.data.joined_at : row.data.registered_at;
}

function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) {
    return '?';
  }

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

function formatTimestamp(value?: string | null): string {
  if (!value) {
    return 'Time unavailable';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Time unavailable';
  }

  const base = date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const microMatch = value.match(/\.(\d+)(?:Z|[+-]\d{2}:\d{2})?$/);
  const microseconds = microMatch?.[1]?.padEnd(6, '0').slice(0, 6) ?? '000000';

  return `${base}.${microseconds}`;
}

onLoad((query = {}) => {
  const parsed = parseActivityId(query as Record<string, unknown>);
  activityId.value = parsed;

  if (!parsed) {
    isLoading.value = false;
    errorMessage.value = 'Missing activity id';
    return;
  }

  void loadParticipants();
});

onPullDownRefresh(handlePullDownRefresh);
</script>

<template>
  <view class="participants-page">
    <up-loading-page :loading="isLoading" loading-text="Loading participants" />

    <view class="page-header">
      <view>
        <text class="page-title">Participants</text>
        <text class="page-subtitle">{{ activityTitle }}</text>
      </view>
    </view>

    <view v-if="!isLoading && hasError && !participantsData" class="state-card">
      <text class="state-title">Failed to load</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadParticipants">Try Again</up-button>
    </view>

    <view v-else-if="!isLoading" class="content-wrap">
      <view v-if="participantsData?.registration_mode === 'TEAM'" class="capacity-card team-capacity-card">
        <view class="capacity-head">
          <text class="section-title">Team capacity</text>
          <text class="capacity-meta">
            {{ participantsData.confirmed_team_count ?? 0 }} / {{ participantsData.max_teams ?? 'Unlimited' }} confirmed teams
          </text>
        </view>
        <view class="capacity-row">
          <text class="capacity-chip">
            Waitlist: {{ participantsData.waitlisted_team_count ?? 0 }} / {{ participantsData.max_waitlisted_teams ?? 'Unlimited' }} waiting teams
          </text>
          <text class="capacity-chip">
            {{ participantsData.registered_member_count ?? totalRegistered }} registered members
          </text>
        </view>
        <text class="capacity-chip">Participants below are individual members.</text>
      </view>
      <view v-else class="capacity-card">
        <view class="capacity-head">
          <text class="section-title">Capacity</text>
          <text class="capacity-meta">
            {{ totalRegistered }} registered{{ hasCapacityLimit && maxParticipants ? ` / ${maxParticipants}` : ' / Unlimited' }}
          </text>
        </view>

        <view v-if="hasCapacityLimit && maxParticipants" class="capacity-bar-track">
          <view class="capacity-bar-fill" :style="{ width: `${Math.round(capacityPercent * 100)}%` }" />
        </view>

        <view class="capacity-row">
          <text class="capacity-chip">Waitlist: {{ totalWaitlisted }}</text>
          <text v-if="hasCapacityLimit" class="capacity-chip">
            {{ isFull ? 'Full' : `Spots left: ${availableSpots ?? 0}` }}
          </text>
          <text v-else class="capacity-chip">Unlimited capacity</text>
        </view>
      </view>

      <view class="search-card">
        <input
          v-model="searchInput"
          class="search-input"
          type="text"
          placeholder="Search by name or department..."
          confirm-type="search"
        >
      </view>

      <view class="tabs-row">
        <view class="tab-item" :class="{ selected: selectedTabIndex === 0 }" @click="selectTab(0)">
          <text class="tab-count">{{ totalRegistered + totalWaitlisted + totalPending }}</text>
          <text class="tab-label">All</text>
        </view>
        <view class="tab-item" :class="{ selected: selectedTabIndex === 1 }" @click="selectTab(1)">
          <text class="tab-count">{{ totalRegistered }}</text>
          <text class="tab-label">Registered</text>
        </view>
        <view class="tab-item" :class="{ selected: selectedTabIndex === 2 }" @click="selectTab(2)">
          <text class="tab-count">{{ totalWaitlisted }}</text>
          <text class="tab-label">Waitlist</text>
        </view>
        <view v-if="isPriorityActivity" class="tab-item" :class="{ selected: selectedTabIndex === 3 }" @click="selectTab(3)">
          <text class="tab-count">{{ totalPending }}</text>
          <text class="tab-label">Pending</text>
        </view>
      </view>

      <view v-if="isPriorityActivity && totalPending" class="pending-help">
        <text>Pending applications await allocation. A seat or waitlist position is not guaranteed.</text>
      </view>

      <view v-if="filteredRows.length" class="list-wrap">
        <view
          v-for="(row, index) in filteredRows"
          :key="`${row.kind}-${row.data.student_name}-${index}`"
          class="participant-card"
          :class="{
            'participant-card-waitlist': row.kind === 'waitlist' && row.data.status !== 'EXPIRED',
            'participant-card-expired': row.kind === 'waitlist' && row.data.status === 'EXPIRED',
          }"
        >
          <view
            class="avatar"
            :style="{
              color: avatarColor(row.data.student_name),
              borderColor: avatarColor(row.data.student_name),
              backgroundColor: `${avatarColor(row.data.student_name)}22`,
            }"
          >
            <text>{{ avatarInitials(row.data.student_name) }}</text>
          </view>

          <view class="participant-copy">
            <view class="name-row">
              <text class="participant-name">{{ row.data.student_name }}</text>
              <view class="status-badge" :class="{
                'status-badge-waitlist': row.kind === 'pending' || (row.kind === 'waitlist' && row.data.status !== 'EXPIRED'),
                'status-badge-expired': row.kind === 'waitlist' && row.data.status === 'EXPIRED',
              }">
                <text>{{ rowStatusLabel(row) }}</text>
              </view>
            </view>

            <view v-if="row.data.student_department" class="meta-row">
              <up-icon name="grid" size="14" color="#666666" />
              <text>{{ row.data.student_department }}</text>
              <text v-if="row.data.student_academic_level">· {{ ACADEMIC_LEVEL_LABELS[row.data.student_academic_level] }}</text>
            </view>

            <view class="meta-row">
              <up-icon name="clock" size="14" color="#666666" />
              <text class="mono-time">{{ formatTimestamp(rowTimestamp(row)) }}</text>
            </view>
          </view>
        </view>
      </view>

      <view v-else class="empty-wrap">
        <up-empty mode="search" :text="emptyStateText" />
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.participants-page {
  min-height: 100vh;
  padding: calc(#{$container-margin} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $container-margin calc(#{$container-margin} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
  box-sizing: border-box;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: $spacing-sm;
}

.page-title {
  display: block;
  font-family: $font-family;
  font-size: $h1-size;
  font-weight: $h1-weight;
  color: $text-primary;
}

.page-subtitle {
  display: block;
  margin-top: $spacing-base;
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.capacity-card,
.search-card,
.state-card,
.participant-card,
.tabs-row {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
}

.capacity-card {
  padding: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.capacity-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.section-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.capacity-meta {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.capacity-bar-track {
  width: 100%;
  height: 14rpx;
  border-radius: $radius-full;
  background: $divider;
  overflow: hidden;
}

.capacity-bar-fill {
  height: 100%;
  background: $sunset-gradient;
}

.capacity-row {
  display: flex;
  gap: $spacing-xs;
  flex-wrap: wrap;
}

.capacity-chip {
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
  background: rgba($primary, 0.08);
  border-radius: $radius-full;
  padding: $spacing-base $spacing-sm;
}

.search-card {
  padding: $spacing-sm;
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.search-input {
  flex: 1;
  font-family: $font-family;
  font-size: $body-md-size;
  line-height: 1.4;
  color: $text-primary;
}

.tabs-row {
  padding: 6px;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 4px;
}

.tab-item {
  border-radius: $radius-md;
  border: 1px solid $border;
  min-width: 0;
  padding: 6px 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.tab-item.selected {
  border-color: transparent;
  background: $sunset-gradient;
}

.tab-count {
  font-family: $font-family;
  font-size: 16px;
  font-weight: $h3-weight;
  color: $text-primary;
}

.tab-item.selected .tab-count,
.tab-item.selected .tab-label {
  color: $text-on-primary;
}

.tab-label {
  font-family: $font-family;
  font-size: 11px;
  white-space: nowrap;
  color: $text-secondary;
}

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.pending-help {
  color: $text-secondary;
  font-size: $label-sm-size;
  margin-bottom: $spacing-sm;
}

.participant-card {
  padding: $spacing-md;
  border: 1px solid $border;
  display: flex;
  gap: $spacing-sm;
}

.participant-card-waitlist {
  border-color: rgba($warning, 0.3);
}

.participant-card-expired {
  border-color: $border;
  opacity: 0.6;
}

.avatar {
  width: 72rpx;
  height: 72rpx;
  border-radius: $radius-full;
  border: 2px solid $primary;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $h3-weight;
  color: $primary;
  background: rgba($primary, 0.1);
}

.participant-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.name-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.participant-name {
  flex: 1;
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.participant-card-expired .participant-name {
  color: $text-hint;
}

.status-badge {
  background: #ecfdf3;
  color: #166534;
  padding: 4rpx 12rpx;
  border-radius: $radius-full;
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
}

.status-badge-waitlist {
  background: #fff7ed;
  color: #c2410c;
}

.status-badge-expired {
  background: #f8fafc;
  color: $text-secondary;
}

.meta-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
}

.mono-time {
  font-family: 'Courier New', monospace;
}

.state-card {
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.state-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.state-message {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.empty-wrap {
  padding: $spacing-lg 0;
}
</style>
