<script setup lang="ts">
import { computed, ref } from 'vue';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { getActivities } from '@/app/data/api/activities.api';
import type { ActivitySummary, ActivityType } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDateTime } from '@/app/core/utils/formatters';

const search = ref('');
const selectedType = ref<ActivityType | 'ALL'>('ALL');
const activities = ref<ActivitySummary[]>([]);
const isLoading = ref(false);
const errorMessage = ref('');

const activityTypes: Array<ActivityType | 'ALL'> = ['ALL', 'GENERAL', 'WORKSHOP', 'COMPETITION', 'SEMINAR', 'VOLUNTEER'];

const filteredActivities = computed(() =>
  activities.value.filter((activity) => {
    const matchesType = selectedType.value === 'ALL' || activity.type === selectedType.value;
    const needle = search.value.trim().toLowerCase();
    const matchesSearch = !needle
      || activity.title.toLowerCase().includes(needle)
      || (activity.category ?? '').toLowerCase().includes(needle);

    return matchesType && matchesSearch;
  }),
);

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

function openHub() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST) });
}

function openProfile() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) });
}

onShow(() => {
  void loadActivities();
});

onPullDownRefresh(() => {
  void loadActivities(true);
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <section-label pulse>Explore</section-label>
      <text class="ds-title">Activities</text>
      <text class="ds-subtitle">Filter by type, inspect capacity, and jump into the registration flow.</text>

      <app-card variant="elevated" padding="md">
        <view class="ds-page-stack">
          <app-input :modelValue="search" @update:modelValue="search = $event" placeholder="Search title or category" />
          <scroll-view scroll-x>
            <view class="ds-chip-row">
              <view
                v-for="type in activityTypes"
                :key="type"
                class="ds-chip"
                :style="selectedType === type ? 'background:#0052FF;color:#fff;border-color:#0052FF;' : ''"
                @click="selectedType = type"
              >
                <text>{{ type }}</text>
              </view>
            </view>
          </scroll-view>
        </view>
      </app-card>

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Activity feed unavailable"
        :message="errorMessage"
      />

      <up-skeleton v-if="isLoading && !activities.length" rows="5" title :loading="true" />

      <view v-else-if="filteredActivities.length" class="ds-card-list">
        <app-card
          v-for="activity in filteredActivities"
          :key="activity.id"
          variant="default"
          padding="md"
        >
          <view class="ds-page-stack">
            <view class="ds-row">
              <text class="ds-kv__value">{{ activity.title }}</text>
              <text class="ds-chip">{{ activity.type }}</text>
            </view>
            <text class="ds-subtitle">{{ activity.description || 'No description provided yet.' }}</text>
            <view class="ds-grid ds-grid--two">
              <view class="ds-kv">
                <text class="ds-kv__label">Registration closes</text>
                <text class="ds-kv__value">{{ formatDateTime(activity.registration_close) }}</text>
              </view>
              <view class="ds-kv">
                <text class="ds-kv__label">Starts</text>
                <text class="ds-kv__value">{{ formatDateTime(activity.start_date) }}</text>
              </view>
            </view>
            <app-button variant="primary" size="md" :block="true" @click="openActivity(activity.id)">
              View activity
            </app-button>
          </view>
        </app-card>
      </view>

      <empty-state
        v-else
        title="No activities match"
        message="Try clearing your search or switching the activity type filter."
      />

      <app-card variant="default" padding="md">
        <view class="ds-row">
          <text class="ds-link-text" @click="openHub">My Activities</text>
          <text class="ds-link-text" @click="openProfile">Profile</text>
        </view>
      </app-card>
    </view>
  </view>
</template>
