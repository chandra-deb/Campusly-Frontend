<script setup lang="ts">
import { computed, ref } from 'vue';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { getActivities, getActivityOrganizationInfo } from '@/app/data/api/activities.api';
import { resolveMediaUrl } from '@/app/core/utils/media';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const search = ref('');
const activities = ref<ActivitySummary[]>([]);
const organizationLogos = ref<Record<number, string>>({});
const isLoading = ref(false);
const errorMessage = ref('');

const filteredActivities = computed(() =>
  activities.value.filter((activity) => {
    const needle = search.value.trim().toLowerCase();
    const matchesSearch = !needle
      || activity.title.toLowerCase().includes(needle)
      || (activity.category ?? '').toLowerCase().includes(needle);

    return matchesSearch;
  }),
);
const hasFiltersApplied = computed(() => Boolean(search.value.trim()));

function formatLabel(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function resetFilters() {
  search.value = '';
}

function formatParticipantSummary(activity: ActivitySummary) {
  if (activity.max_participants) {
    return `${activity.current_participants}/${activity.max_participants}`;
  }

  return `${activity.current_participants} joined`;
}

function formatDurationChip(activity: ActivitySummary) {
  if (!activity.start_date || !activity.end_date) {
    return 'Open activity';
  }

  const start = Date.parse(activity.start_date);
  const end = Date.parse(activity.end_date);

  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return 'Open activity';
  }

  const days = Math.max(1, Math.round((end - start) / 86400000) + 1);

  return `${days} day${days === 1 ? '' : 's'}`;
}

function getOrganizationLogo(activity: ActivitySummary) {
  return organizationLogos.value[activity.org_id] || '';
}

async function loadOrganizationLogos(items: ActivitySummary[]) {
  const orgIds = Array.from(new Set(items.map((activity) => activity.org_id).filter((orgId) => orgId > 0)));

  if (!orgIds.length) {
    organizationLogos.value = {};
    return;
  }

  const logoResponses = await Promise.allSettled(
    orgIds.map((orgId) => getActivityOrganizationInfo(orgId)),
  );

  organizationLogos.value = logoResponses.reduce<Record<number, string>>((accumulator, response, index) => {
    if (response.status === 'fulfilled') {
      const resolvedLogoUrl = resolveMediaUrl(response.value.logo_url);

      if (resolvedLogoUrl) {
        accumulator[orgIds[index]!] = resolvedLogoUrl;
      }
    }

    return accumulator;
  }, {});
}

async function loadActivities(stopRefresh = false) {
  if (isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    activities.value = await getActivities({
      status: 'PUBLISHED',
      limit: 100,
      skip: 0,
    });
    await loadOrganizationLogos(activities.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load activities.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

function openActivity(activityId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activityId}`,
  });
}

onShow(() => {
  void loadActivities();
});

onPullDownRefresh(() => {
  void loadActivities(true);
});
</script>

<template>
  <view class="ds-page-shell activity-list-page">
    <view class="ds-page-stack">
      <app-topbar title="Activities" roleLabel="Student" navRole="student" :showBack="false" />

      <view class="activity-list__hero">
        <view class="activity-list__hero-copy">
          <section-label>Explore</section-label>
          <text class="activity-list__title">Activities</text>
        </view>

        <view class="activity-list__hero-stat">
          <text class="activity-list__hero-value">{{ activities.length }}</text>
          <text class="activity-list__hero-label">Active now</text>
        </view>
      </view>

      <app-input
        :modelValue="search"
        class="activity-list__search"
        placeholder="Search by title or category"
        @update:modelValue="search = $event"
      >
        <template #prefix>
          <up-icon name="search" size="18" color="var(--ds-muted-foreground)" />
        </template>
      </app-input>

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Activity feed unavailable"
        :message="errorMessage"
      />

      <up-skeleton v-if="isLoading && !activities.length" rows="5" title :loading="true" />

      <view v-else-if="filteredActivities.length" class="activity-list__results">
        <app-card
          v-for="activity in filteredActivities"
          :key="activity.id"
          variant="default"
          padding="md"
          class="activity-list-card"
        >
          <view class="activity-list-card__surface" @click="openActivity(activity.id)">
            <view class="activity-list-card__stack">
              <text class="activity-list-card__title">{{ activity.title }}</text>
              <text class="activity-list-card__description">{{ activity.description || 'Details will be shared by the organizer.' }}</text>

              <view class="activity-list-card__footer">
                <view class="activity-list-card__org-mark">
                  <image
                    v-if="getOrganizationLogo(activity)"
                    class="activity-list-card__org-image"
                    :src="getOrganizationLogo(activity)"
                    mode="aspectFit"
                  />
                  <text v-else class="activity-list-card__org-text">ORG</text>
                </view>

                <view class="activity-list-card__people">
                  <up-icon name="account" size="18" color="var(--ds-foreground)" />
                  <text class="activity-list-card__people-text">{{ formatParticipantSummary(activity) }}</text>
                </view>

                <view class="activity-list-card__pill">
                  <text>{{ formatDurationChip(activity) }}</text>
                </view>

                <view class="activity-list-card__pill">
                  <text>{{ formatLabel(activity.type) }}</text>
                </view>
              </view>
            </view>
          </view>
        </app-card>
      </view>

      <empty-state
        v-else
        title="No activities match"
        message="Try clearing your search."
      >
        <template #action>
          <app-button v-if="hasFiltersApplied" variant="secondary" size="md" :block="true" @click="resetFilters">
            Clear filters
          </app-button>
        </template>
      </empty-state>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>

<style scoped lang="scss">
.activity-list-page {
  background:
    radial-gradient(circle at top right, rgba(248, 113, 113, 0.12), transparent 26%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.9), var(--ds-background) 24%, var(--ds-background) 100%);

  :deep(.ds-page-stack) {
    gap: 24rpx;
  }
}

.activity-list__hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24rpx;
}

.activity-list__hero-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.activity-list__title {
  font-family: var(--ds-font-display);
  font-size: 72rpx;
  line-height: 0.98;
  color: var(--ds-foreground);
}

.activity-list__hero-stat {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  min-width: 156rpx;
  min-height: 132rpx;
  padding: 24rpx 26rpx;
  border-radius: 28rpx;
  background: rgba(255, 255, 255, 0.9);
  border: 2rpx solid rgba(220, 38, 38, 0.12);
  box-shadow: 0 14rpx 34rpx rgba(15, 23, 42, 0.07);
}

.activity-list__hero-value {
  font-size: 52rpx;
  font-weight: 800;
  line-height: 1;
  color: var(--ds-foreground);
  text-align: center;
}

.activity-list__hero-label {
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
  text-align: center;
}

.activity-list__search {
  :deep(.app-input) {
    height: 108rpx;
    padding: 0 34rpx;
    border-radius: 999rpx;
    background: rgba(255, 255, 255, 0.92);
    border-color: rgba(15, 23, 42, 0.08);
    box-shadow: 0 14rpx 36rpx rgba(15, 23, 42, 0.06);
  }

  :deep(.app-input__field),
  :deep(.app-input__placeholder) {
    font-size: 28rpx;
  }
}

.activity-list__results {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.activity-list-card {
  border: none;
  background: #ffffff;
  box-shadow: 0 10rpx 26rpx rgba(15, 23, 42, 0.06);
  border-radius: 40rpx;
}

.activity-list-card__surface {
  width: 100%;
}

.activity-list-card__stack {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.activity-list-card__title {
  font-size: 46rpx;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.03em;
  color: #111827;
}

.activity-list-card__description {
  font-size: 26rpx;
  line-height: 1.32;
  color: rgba(17, 24, 39, 0.9);
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.activity-list-card__footer {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 14rpx;
  overflow: hidden;
}

.activity-list-card__org-mark {
  width: 74rpx;
  height: 74rpx;
  border-radius: 50%;
  background: #e5e7eb;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}

.activity-list-card__org-image {
  width: 100%;
  height: 100%;
}

.activity-list-card__org-text {
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.05;
  text-align: center;
  color: #111827;
}

.activity-list-card__people {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  color: #111827;
  flex-shrink: 0;
  min-width: 0;
}

.activity-list-card__people-text {
  font-size: 22rpx;
  font-weight: 500;
  color: #111827;
  white-space: nowrap;
}

.activity-list-card__pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 48rpx;
  padding: 0 22rpx;
  border-radius: var(--ds-radius-pill);
  background: #d1d5db;
  color: #111827;
  font-size: 22rpx;
  font-weight: 500;
  flex: 1 1 0;
  min-width: 0;
}

.activity-list-card__pill text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 720px) {
  .activity-list-page {
    :deep(.ds-page-stack) {
      gap: 20rpx;
    }
  }

  .activity-list__hero {
    align-items: stretch;
  }

  .activity-list__hero-stat {
    min-width: 136rpx;
  }
}
</style>
