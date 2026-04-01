<script setup lang="ts">
import { ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { cancelActivityRegistration, getActivityRegistrations } from '@/app/data/api/activities.api';
import { formatDateTime } from '@/app/core/utils/formatters';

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

    <app-card v-if="data" variant="featured" padding="md" class="president-hero">
      <view class="president-hero__content">
        <view class="president-hero__eyebrow">
          <view class="president-hero__eyebrow-dot" />
          <text>{{ data.activity_title }}</text>
        </view>
        <view class="ds-page-stack">
          <text class="president-hero__title">Keep the roster clean before attendance starts.</text>
          <text class="president-hero__subtitle">Cancel with a clear reason so organizer history stays usable later.</text>
        </view>
        <view class="president-hero__stats">
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Registered</text>
            <text class="president-hero__stat-value">{{ data.registered_count }}</text>
          </view>
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Waitlist</text>
            <text class="president-hero__stat-value">{{ data.waitlist_count }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <app-card variant="elevated" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="close" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Cancellation reason</text>
            <text class="president-panel__text">This text is saved with organizer history when you remove a student.</text>
          </view>
        </view>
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
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="checkbox-mark" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Confirmed registrations</text>
            <text class="president-panel__text">Only registered students can be cancelled from this list.</text>
          </view>
        </view>
        <empty-state v-if="!data.registrations.length" title="No registrations yet" />
        <view v-else class="president-list">
          <app-card v-for="registration in data.registrations" :key="registration.id" variant="default" padding="md">
            <view class="president-list-card">
              <view class="president-list-card__title-row">
                <text class="president-list-card__title">{{ registration.student_name }}</text>
                <text class="president-badge president-badge--success">{{ registration.status }}</text>
              </view>
              <text class="president-list-card__caption">
                {{ registration.student_university_id }} · {{ registration.student_department }} · Joined {{ formatDateTime(registration.registered_at) }}
              </text>
              <app-button
                v-if="registration.status === 'REGISTERED'"
                variant="secondary"
                size="sm"
                :block="true"
                @click="cancelRegistration(registration.student_id)"
              >
                Cancel registration
              </app-button>
            </view>
          </app-card>
        </view>
      </view>
    </app-card>

    <app-card v-if="data" variant="default" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="clock" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Waitlist</text>
            <text class="president-panel__text">Track queue order before you open up more capacity.</text>
          </view>
        </view>
        <empty-state v-if="!data.waitlist_entries.length" title="No waitlist entries" />
        <view v-else class="president-list">
          <app-card v-for="entry in data.waitlist_entries" :key="entry.id" variant="default" padding="md">
            <view class="president-list-card">
              <view class="president-list-card__title-row">
                <text class="president-list-card__title">#{{ entry.position }} · {{ entry.student_name }}</text>
                <text class="president-badge president-badge--warning">{{ entry.status }}</text>
              </view>
              <text class="president-list-card__caption">
                {{ entry.student_university_id }} · {{ entry.student_department }} · Joined {{ formatDateTime(entry.joined_at) }}
              </text>
            </view>
          </app-card>
        </view>
      </view>
    </app-card>
  </role-shell>
</template>
