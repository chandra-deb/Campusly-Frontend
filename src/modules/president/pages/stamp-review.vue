<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getStampEligibility } from '@/app/data/api/activities.api';
import type { ActivityStampEligibilityResponse } from '@/app/data/models/activity.models';

const activityId = ref<number | null>(null);
const data = ref<ActivityStampEligibilityResponse | null>(null);
const errorMessage = ref('');

async function loadEligibility() {
  if (!activityId.value) {
    return;
  }

  try {
    data.value = await getStampEligibility(activityId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load stamp review.';
  }
}

onLoad((query) => {
  const parsedId = Number(query?.activityId ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadEligibility();
});
</script>

<template>
  <role-shell title="Stamp Review" subtitle="Review stamp eligibility signals and pending issuance counts for this activity." roleLabel="President">
    <state-banner v-if="errorMessage" tone="danger" title="Stamp review unavailable" :message="errorMessage" />

    <template v-if="data">
      <view class="ds-grid ds-grid--two">
        <stat-card label="Pending general" :value="data.general_stamps_pending" />
        <stat-card label="Pending per-session" :value="data.per_session_stamps_pending" accent />
      </view>

      <app-card variant="default" padding="md">
        <view class="ds-page-stack">
          <text class="ds-kv__value">Rules</text>
          <view v-for="rule in data.stamp_rules" :key="rule.rule_id" class="ds-page-stack">
            <text class="ds-kv__value">{{ rule.rule_name }}</text>
            <text class="ds-subtitle">{{ rule.reason }}</text>
            <view class="ds-divider" />
          </view>
        </view>
      </app-card>

      <app-card variant="default" padding="md">
        <view class="ds-page-stack">
          <text class="ds-kv__value">Students</text>
          <view v-for="student in data.students" :key="student.student_id" class="ds-page-stack">
            <text class="ds-kv__value">{{ student.student_name }}</text>
            <text class="ds-subtitle">
              General: {{ student.general_stamp_status }} · Per-session: {{ student.per_session_stamp_status }}
            </text>
            <view class="ds-divider" />
          </view>
        </view>
      </app-card>
    </template>
  </role-shell>
</template>
