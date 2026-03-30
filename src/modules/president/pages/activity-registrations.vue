<script setup lang="ts">
import { ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { cancelActivityRegistration, getActivityRegistrations } from '@/app/data/api/activities.api';

const activityId = ref<number | null>(null);
const data = ref<any | null>(null);
const isLoading = ref(false);
const errorMessage = ref('');
const cancellationReason = ref('Removed by organizer');

async function loadRegistrations(stopRefresh = false) {
  if (!activityId.value || isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    data.value = await getActivityRegistrations(activityId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load registrations.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

async function cancelRegistration(studentId: number) {
  if (!activityId.value) {
    return;
  }

  try {
    await cancelActivityRegistration(activityId.value, studentId, {
      reason: cancellationReason.value || 'Removed by organizer',
    });
    await loadRegistrations();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Cancellation failed.';
  }
}

onLoad((query) => {
  const parsedId = Number(query?.activityId ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadRegistrations();
});

onPullDownRefresh(() => {
  void loadRegistrations(true);
});
</script>

<template>
  <role-shell title="Registrations" subtitle="Review confirmed students, waitlist positions, and remove entries when necessary." roleLabel="President">
    <state-banner v-if="errorMessage" tone="danger" title="Roster unavailable" :message="errorMessage" />

    <app-card variant="elevated" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Cancellation reason</text>
        <app-input :modelValue="cancellationReason" @update:modelValue="cancellationReason = $event" placeholder="Reason shown in organizer records" />
      </view>
    </app-card>

    <app-card v-if="data" variant="default" padding="md">
      <view class="ds-grid ds-grid--two">
        <stat-card label="Registered" :value="data.registered_count" />
        <stat-card label="Waitlist" :value="data.waitlist_count" />
      </view>
    </app-card>

    <app-card v-if="data" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Confirmed registrations</text>
        <empty-state v-if="!data.registrations.length" title="No registrations yet" />
        <view v-else class="ds-card-list">
          <view v-for="registration in data.registrations" :key="registration.id" class="ds-page-stack">
            <text class="ds-kv__value">{{ registration.student_name }}</text>
            <text class="ds-subtitle">{{ registration.student_university_id }} · {{ registration.student_department }}</text>
            <app-button v-if="registration.status === 'REGISTERED'" variant="secondary" size="sm" :block="true" @click="cancelRegistration(registration.student_id)">
              Cancel registration
            </app-button>
            <view class="ds-divider" />
          </view>
        </view>
      </view>
    </app-card>

    <app-card v-if="data" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Waitlist</text>
        <empty-state v-if="!data.waitlist_entries.length" title="No waitlist entries" />
        <view v-else class="ds-card-list">
          <view v-for="entry in data.waitlist_entries" :key="entry.id" class="ds-page-stack">
            <text class="ds-kv__value">#{{ entry.position }} · {{ entry.student_name }}</text>
            <text class="ds-subtitle">{{ entry.student_university_id }} · {{ entry.student_department }}</text>
            <view class="ds-divider" />
          </view>
        </view>
      </view>
    </app-card>
  </role-shell>
</template>
