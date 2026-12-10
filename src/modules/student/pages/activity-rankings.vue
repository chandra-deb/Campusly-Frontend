<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getCompetitionLeaderboard } from '@/app/data/api/activities.api';
import type {
  CompetitionLeaderboardResponse,
  CompetitionResult,
} from '@/app/data/models/activity.models';
import { ApiError } from '@/app/data/api/http.client';

const activityId = ref<number | null>(null);
const activityTitle = ref('');
const isLoading = ref(true);
const errorMessage = ref('');
const leaderboardData = ref<CompetitionLeaderboardResponse | null>(null);

const searchInput = ref('');
const searchQuery = ref('');
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

const hasError = computed(() => Boolean(errorMessage.value));
const totalParticipants = computed(() => leaderboardData.value?.total_participants ?? 0);

const results = computed(() => leaderboardData.value?.results ?? []);

const filteredResults = computed(() => {
  if (!searchQuery.value) {
    return results.value;
  }
  const lowerQuery = searchQuery.value.toLowerCase();
  return results.value.filter(
    (item) =>
      item.student_name.toLowerCase().includes(lowerQuery) ||
      item.student_department?.toLowerCase().includes(lowerQuery) ||
      item.handle.toLowerCase().includes(lowerQuery)
  );
});

const isListEmpty = computed(() => !isLoading.value && !hasError.value && results.value.length === 0);
const isSearchEmpty = computed(() => !isLoading.value && !hasError.value && results.value.length > 0 && filteredResults.value.length === 0);

watch(searchInput, (newValue) => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
  }
  searchDebounceTimer = setTimeout(() => {
    searchQuery.value = newValue.trim();
  }, 300);
});

onBeforeUnmount(() => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
  }
});

async function loadData(targetId: number, options?: { silent?: boolean }) {
  const silent = Boolean(options?.silent);

  if (!silent) {
    isLoading.value = true;
    errorMessage.value = '';
  }

  try {
    leaderboardData.value = await getCompetitionLeaderboard(targetId);
  } catch (error) {
    if (!silent) {
      leaderboardData.value = null;
      errorMessage.value = error instanceof ApiError ? error.message : 'Failed to load leaderboard';
    }
  } finally {
    if (!silent) {
      isLoading.value = false;
    }
  }
}

function refreshPage() {
  if (!activityId.value) {
    return;
  }
  void loadData(activityId.value);
}

function parseActivityId(query: Record<string, unknown>): number | null {
  const raw = typeof query.id === 'string'
    ? query.id
    : typeof query.activityId === 'string'
      ? query.activityId
      : '';

  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatScore(score: number): string {
  return Number.isInteger(score) ? score.toString() : score.toFixed(1);
}

function formatTimeToken(timeTaken: number): string {
    const minutes = Math.floor(timeTaken);
    return `${timeTaken}m`;
}

function getRankColor(rank: number): string {
    if (rank === 1) return '#eab308'; // Gold
    if (rank === 2) return '#94a3b8'; // Silver
    if (rank === 3) return '#b45309'; // Bronze
    return '#64748b'; // Gray
}

function getCardBackground(rank: number): string {
    if (rank === 1) return 'linear-gradient(135deg, #fefce8 0%, #fff 100%)';
    if (rank === 2) return 'linear-gradient(135deg, #f8fafc 0%, #fff 100%)';
    if (rank === 3) return 'linear-gradient(135deg, #fffbeb 0%, #fff 100%)';
    return '#ffffff';
}

function getCardBorder(rank: number): string {
    if (rank === 1) return '1px solid #fef08a';
    if (rank === 2) return '1px solid #e2e8f0';
    if (rank === 3) return '1px solid #fde68a';
    return '1px solid #f1f5f9';
}

onLoad((query = {}) => {
  const safeQuery = query as Record<string, unknown>;
  const parsedId = parseActivityId(safeQuery);
  const title = typeof safeQuery.title === 'string' ? safeQuery.title : 'Leaderboard';

  activityTitle.value = decodeURIComponent(title);

  if (!parsedId) {
    isLoading.value = false;
    errorMessage.value = 'Missing or invalid activity ID.';
    return;
  }

  activityId.value = parsedId;
  void loadData(parsedId);
});

onPullDownRefresh(async () => {
  if (activityId.value) {
    await loadData(activityId.value, { silent: true });
  }
  uni.stopPullDownRefresh();
});
</script>

<template>
  <view class="rankings-page">
    <view class="header-section">
      <view class="title-row">
        <text class="page-title">{{ activityTitle }}</text>
        <up-tag v-if="leaderboardData?.platform" :text="leaderboardData.platform.toUpperCase()" type="warning" plain size="mini"></up-tag>
      </view>
        
      <view class="search-box">
        <up-search
          v-model="searchInput"
          placeholder="Search by name, handle or dept..."
          height="32rpx"
          :clearabled="true"
          :show-action="false"
          shape="round"
          bg-color="#f1f5f9"
        ></up-search>
      </view>

      <view v-if="!isLoading && !hasError && totalParticipants > 0" class="stats-row">
         <text class="stats-text">{{ totalParticipants }} Participants</text>
      </view>
    </view>

    <view v-if="isLoading" class="loading-wrap">
      <up-loading-icon text="Loading rankings..." size="28" :vertical="true"></up-loading-icon>
    </view>

    <view v-else-if="hasError" class="error-wrap">
      <up-empty mode="data" :text="errorMessage || 'Failed to load data'">
        <template #bottom>
          <up-button type="primary" size="small" :custom-style="{ marginTop: '20rpx' }" @click="refreshPage">Retry</up-button>
        </template>
      </up-empty>
    </view>

    <view v-else-if="isListEmpty" class="empty-wrap">
      <up-empty mode="list" text="No results uploaded yet."></up-empty>
    </view>

    <view v-else-if="isSearchEmpty" class="empty-wrap">
      <up-empty mode="search" text="No participants found matching your search."></up-empty>
    </view>

    <view v-else class="list-section">
      <view 
        v-for="item in filteredResults" 
        :key="item.student_id" 
        class="result-card"
        :style="{ background: getCardBackground(item.rank), border: getCardBorder(item.rank) }"
      >
        <view class="rank-column">
          <view class="rank-number" :style="{ color: getRankColor(item.rank) }">
            <text v-if="item.rank <= 3" class="rank-badge">#{{ item.rank }}</text>
            <text v-else>#{{ item.rank }}</text>
          </view>
        </view>
        
        <view class="avatar-column">
          <up-avatar :src="item.avatar_url" shape="circle" size="44" />
        </view>

        <view class="info-column">
          <text class="student-name">{{ item.student_name }} <text class="student-handle" v-if="item.handle">@{{ item.handle }}</text></text>
          <text class="student-dept">{{ item.student_department || 'Student' }}</text>
        </view>

        <view class="score-column">
          <view class="score-pill">
            <text class="score-value">{{ formatScore(item.score) }}</text>
            <text class="score-label">pts</text>
          </view>
          <text class="time-taken" v-if="item.time_taken">{{ formatTimeToken(item.time_taken) }}</text>
        </view>
      </view>
    </view>

  </view>
</template>

<style scoped>
.rankings-page {
  min-height: 100vh;
  background: #f8fafc;
  display: flex;
  flex-direction: column;
}

.header-section {
  background: #ffffff;
  padding: calc(30rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 24rpx 30rpx;
  border-bottom: 1px solid #e2e8f0;
  position: sticky;
  top: 0;
  z-index: 10;
}

.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24rpx;
}

.page-title {
  font-size: 40rpx;
  font-weight: 700;
  color: #0f172a;
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.search-box {
  margin-bottom: 16rpx;
}

.stats-row {
  display: flex;
  justify-content: flex-end;
}

.stats-text {
  font-size: 24rpx;
  color: #64748b;
}

.loading-wrap,
.error-wrap,
.empty-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 60rpx 0;
}

.list-section {
  padding: 20rpx 20rpx calc(40rpx + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.result-card {
  border-radius: 16rpx;
  padding: 24rpx 20rpx;
  display: flex;
  align-items: center;
  gap: 16rpx;
  box-shadow: 0 4rpx 12rpx rgba(15, 23, 42, 0.02);
}

.rank-column {
  width: 50rpx;
  display: flex;
  justify-content: center;
}

.rank-number {
  font-size: 32rpx;
  font-weight: 800;
}

.rank-icon {
  display: flex;
  align-items: center;
  justify-content: center;
}

.rank-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 40rpx;
  height: 40rpx;
  padding: 0 10rpx;
  border-radius: 999rpx;
  background: rgba(15, 23, 42, 0.04);
  font-size: 24rpx;
  font-weight: 800;
}

.avatar-column {
  flex-shrink: 0;
}

.info-column {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.student-name {
  font-size: 28rpx;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.student-handle {
  font-size: 22rpx;
  font-weight: 500;
  color: #64748b;
  margin-left: 6rpx;
}

.student-dept {
  font-size: 24rpx;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.score-column {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6rpx;
}

.score-pill {
  background: rgba(29, 78, 216, 0.06);
  padding: 6rpx 14rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: baseline;
  gap: 4rpx;
}

.score-value {
  font-size: 30rpx;
  font-weight: 800;
  color: #1d4ed8;
}

.score-label {
  font-size: 20rpx;
  font-weight: 600;
  color: #3b82f6;
  text-transform: uppercase;
}

.time-taken {
  font-size: 22rpx;
  color: #94a3b8;
  font-weight: 500;
}
</style>
