<script setup lang="ts">
import { computed, ref } from 'vue';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { getMyRegistrations, getParticipationHistory } from '@/app/data/api/activities.api';
import type { MyRegistrationsResponse, ParticipationHistoryResponse } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDate, formatPercentage } from '@/app/core/utils/formatters';

type TabKey = 'registered' | 'waitlist' | 'history';

const activeTab = ref<TabKey>('registered');
const registrations = ref<MyRegistrationsResponse | null>(null);
const history = ref<ParticipationHistoryResponse | null>(null);
const isLoading = ref(false);
const errorMessage = ref('');

const currentItems = computed(() => {
  if (activeTab.value === 'registered') {
    return registrations.value?.registrations ?? [];
  }

  if (activeTab.value === 'waitlist') {
    return registrations.value?.waitlist_entries ?? [];
  }

  return history.value?.activities ?? [];
});

async function loadHub(stopRefresh = false) {
  if (isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [registrationsResponse, historyResponse] = await Promise.all([
      getMyRegistrations(false),
      getParticipationHistory(),
    ]);

    registrations.value = registrationsResponse;
    history.value = historyResponse;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load your activity hub.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

function openActivityProgress(activityId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_PROGRESS_DETAIL)}?activityId=${activityId}`,
  });
}

function openActivities() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST) });
}

function openProfile() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) });
}

onShow(() => {
  void loadHub();
});

onPullDownRefresh(() => {
  void loadHub(true);
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <section-label pulse>My Activities</section-label>
      <text class="ds-title">Registrations and progress</text>
      <text class="ds-subtitle">Track confirmed seats, waitlist positions, and overall completion history.</text>

      <app-card variant="elevated" padding="md">
        <view class="ds-chip-row">
          <view
            v-for="tab in ['registered', 'waitlist', 'history']"
            :key="tab"
            class="ds-chip"
            :style="activeTab === tab ? 'background:#0052FF;color:#fff;border-color:#0052FF;' : ''"
            @click="activeTab = tab as TabKey"
          >
            <text>{{ tab }}</text>
          </view>
        </view>
      </app-card>

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Activity hub unavailable"
        :message="errorMessage"
      />

      <up-skeleton v-if="isLoading && !registrations" rows="6" title :loading="true" />

      <view v-else-if="currentItems.length" class="ds-card-list">
        <app-card
          v-for="item in currentItems"
          :key="`${activeTab}-${(item as any).activity_id}`"
          variant="default"
          padding="md"
        >
          <view class="ds-page-stack">
            <text class="ds-kv__value">
              {{ (item as any).activity_title || `Activity #${(item as any).activity_id}` }}
            </text>
            <text class="ds-subtitle" v-if="activeTab === 'registered'">
              Registered on {{ formatDate((item as any).registered_at) }}
            </text>
            <text class="ds-subtitle" v-else-if="activeTab === 'waitlist'">
              Position #{{ (item as any).position }} · Joined {{ formatDate((item as any).joined_at) }}
            </text>
            <text class="ds-subtitle" v-else>
              Completion {{ formatPercentage((item as any).completion_percentage) }} ·
              {{ (item as any).attended_sessions }}/{{ (item as any).total_sessions }} sessions
            </text>
            <app-button variant="secondary" size="md" :block="true" @click="openActivityProgress((item as any).activity_id)">
              Open details
            </app-button>
          </view>
        </app-card>
      </view>

      <empty-state
        v-else
        title="Nothing here yet"
        message="Your registrations, waitlist entries, and history will appear here."
      />

      <app-card variant="default" padding="md">
        <view class="ds-row">
          <text class="ds-link-text" @click="openActivities">Activities</text>
          <text class="ds-link-text" @click="openProfile">Profile</text>
        </view>
      </app-card>
    </view>
  </view>
</template>
