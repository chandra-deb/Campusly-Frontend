<script setup lang="ts">
import { ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivityParticipants } from '@/app/data/api/activities.api';
import type { ActivityParticipantsResponse } from '@/app/data/models/activity.models';
import { APP_ROUTES } from '@/app/routes/app-routes';
import { formatDateTime } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const data = ref<ActivityParticipantsResponse | null>(null);
const isLoading = ref(false);
const errorMessage = ref('');

async function loadParticipants(stopRefresh = false) {
  if (!activityId.value || isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    data.value = await getActivityParticipants(activityId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load participants.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

onLoad((query) => {
  const parsedId = Number(query?.activityId ?? query?.id ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadParticipants();
});

onPullDownRefresh(() => {
  void loadParticipants(true);
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <app-topbar
        :title="data?.activity_title || 'Participants'"
        roleLabel="Student"
        navRole="student"
        :backFallback="APP_ROUTES.STUDENT_ACTIVITY_LIST"
      />

      <section-label pulse>Participants</section-label>
      <text class="ds-title">{{ data?.activity_title || 'Participants' }}</text>
      <text class="ds-subtitle">See who is confirmed and how the waitlist is moving.</text>

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Unable to load participants"
        :message="errorMessage"
      />

      <up-skeleton v-if="isLoading && !data" rows="5" title :loading="true" />

      <template v-else-if="data">
        <app-card variant="elevated" padding="md">
          <view class="ds-grid ds-grid--two">
            <stat-card label="Confirmed" :value="data.participant_count" hint="Registered students" />
            <stat-card label="Waitlist" :value="data.waitlist_count" hint="Queued students" />
          </view>
        </app-card>

        <app-card variant="default" padding="md">
          <view class="ds-page-stack">
            <text class="ds-kv__value">Confirmed participants</text>
            <empty-state
              v-if="!data.participants.length"
              title="No confirmed participants"
              message="Be the first student to join this activity."
            />
            <view v-else class="ds-card-list">
              <view v-for="participant in data.participants" :key="`${participant.student_name}-${participant.registered_at}`" class="ds-page-stack">
                <text class="ds-kv__value">{{ participant.student_name }}</text>
                <text class="ds-subtitle">{{ participant.student_department || 'Department hidden' }}</text>
                <text class="ds-subtitle">{{ formatDateTime(participant.registered_at) }}</text>
                <view class="ds-divider" />
              </view>
            </view>
          </view>
        </app-card>

        <app-card variant="default" padding="md">
          <view class="ds-page-stack">
            <text class="ds-kv__value">Waitlist</text>
            <empty-state
              v-if="!data.waitlist.length"
              title="No waitlist yet"
              message="Nobody is waiting for a seat at the moment."
            />
            <view v-else class="ds-card-list">
              <view v-for="entry in data.waitlist" :key="`${entry.position}-${entry.joined_at}`" class="ds-page-stack">
                <text class="ds-kv__value">#{{ entry.position }} · {{ entry.student_name }}</text>
                <text class="ds-subtitle">{{ entry.student_department || 'Department hidden' }}</text>
                <text class="ds-subtitle">{{ formatDateTime(entry.joined_at) }}</text>
                <view class="ds-divider" />
              </view>
            </view>
          </view>
        </app-card>
      </template>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>
