<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getStudentActivityParticipants } from '@/app/data/repositories/student-activities.repository';
import type {
  ActivityParticipantsResponse,
  PublicParticipant,
  PublicWaitlistEntry,
} from '@/app/data/models/activity.models';

type ParticipantRow =
  | { kind: 'registered'; data: PublicParticipant }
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

const tabRows = computed<ParticipantRow[]>(() => {
  if (selectedTabIndex.value === 1) {
    return allParticipants.value.map((item) => ({ kind: 'registered', data: item }));
  }

  if (selectedTabIndex.value === 2) {
    return allWaitlist.value.map((item) => ({ kind: 'waitlist', data: item }));
  }

  return [
    ...allParticipants.value.map((item) => ({ kind: 'registered', data: item } as const)),
    ...allWaitlist.value.map((item) => ({ kind: 'waitlist', data: item } as const)),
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
  const palette = ['#2563eb', '#0d9488', '#ea580c', '#7c3aed', '#db2777', '#0891b2', '#16a34a'];
  const code = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[code % palette.length] ?? '#2563eb';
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
      <view class="capacity-card">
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
          <text class="tab-count">{{ totalRegistered + totalWaitlisted }}</text>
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
                'status-badge-waitlist': row.kind === 'waitlist' && row.data.status !== 'EXPIRED',
                'status-badge-expired': row.kind === 'waitlist' && row.data.status === 'EXPIRED',
              }">
                <text>{{ rowStatusLabel(row) }}</text>
              </view>
            </view>

            <view v-if="row.data.student_department" class="meta-row">
              <up-icon name="grid" size="14" color="#64748b" />
              <text>{{ row.data.student_department }}</text>
            </view>

            <view class="meta-row">
              <up-icon name="clock" size="14" color="#64748b" />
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

<style scoped>
.participants-page {
  min-height: 100vh;
  padding: 28rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  background: #f3f7fb;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.page-title {
  display: block;
  font-size: 38rpx;
  font-weight: 700;
  color: #0f172a;
}

.page-subtitle {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  color: #64748b;
}

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.capacity-card,
.search-card,
.state-card,
.participant-card,
.tabs-row {
  background: #ffffff;
  border-radius: 18rpx;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.07);
}

.capacity-card {
  padding: 22rpx;
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.capacity-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
}

.section-title {
  font-size: 28rpx;
  font-weight: 700;
  color: #0f172a;
}

.capacity-meta {
  font-size: 24rpx;
  color: #475569;
}

.capacity-bar-track {
  width: 100%;
  height: 14rpx;
  border-radius: 999rpx;
  background: #e2e8f0;
  overflow: hidden;
}

.capacity-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #2563eb, #0ea5e9);
}

.capacity-row {
  display: flex;
  gap: 12rpx;
  flex-wrap: wrap;
}

.capacity-chip {
  font-size: 22rpx;
  color: #334155;
  background: #eff6ff;
  border-radius: 999rpx;
  padding: 8rpx 16rpx;
}

.search-card {
  padding: 16rpx;
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.search-input {
  flex: 1;
  font-size: 26rpx;
  line-height: 1.4;
  color: #0f172a;
}

.tabs-row {
  padding: 10rpx;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10rpx;
}

.tab-item {
  border-radius: 12rpx;
  border: 1px solid #cbd5e1;
  padding: 14rpx 8rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4rpx;
}

.tab-item.selected {
  border-color: #2563eb;
  background: #eff6ff;
}

.tab-count {
  font-size: 28rpx;
  font-weight: 700;
  color: #0f172a;
}

.tab-item.selected .tab-count,
.tab-item.selected .tab-label {
  color: #1d4ed8;
}

.tab-label {
  font-size: 21rpx;
  color: #475569;
}

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.participant-card {
  padding: 20rpx;
  border: 1px solid #e2e8f0;
  display: flex;
  gap: 14rpx;
}

.participant-card-waitlist {
  border-color: #fed7aa;
}

.participant-card-expired {
  border-color: #e2e8f0;
  opacity: 0.6;
}

.avatar {
  width: 72rpx;
  height: 72rpx;
  border-radius: 999rpx;
  border: 2px solid transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  font-weight: 700;
}

.participant-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.name-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.participant-name {
  flex: 1;
  font-size: 28rpx;
  font-weight: 600;
  color: #0f172a;
}

.participant-card-expired .participant-name {
  color: #94a3b8;
}

.status-badge {
  background: #dcfce7;
  color: #166534;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
  font-weight: 700;
}

.status-badge-waitlist {
  background: #ffedd5;
  color: #c2410c;
}

.status-badge-expired {
  background: #e2e8f0;
  color: #64748b;
}

.meta-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  font-size: 22rpx;
  color: #64748b;
}

.mono-time {
  font-family: 'Courier New', monospace;
}

.state-card {
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.state-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #1e293b;
}

.state-message {
  font-size: 24rpx;
  color: #64748b;
}

.empty-wrap {
  padding: 28rpx 0;
}
</style>
