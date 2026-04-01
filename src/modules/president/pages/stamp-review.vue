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
      <app-card variant="featured" padding="md" class="president-hero">
        <view class="president-hero__content">
          <view class="president-hero__eyebrow">
            <view class="president-hero__eyebrow-dot" />
            <text>{{ data.activity_name }}</text>
          </view>
          <view class="ds-page-stack">
            <text class="president-hero__title">Review who is ready for stamps before issuing.</text>
            <text class="president-hero__subtitle">This view surfaces rule eligibility and pending counts without opening each student record.</text>
          </view>
          <view class="president-hero__stats">
            <view class="president-hero__stat">
              <text class="president-hero__stat-label">Pending general</text>
              <text class="president-hero__stat-value">{{ data.general_stamps_pending }}</text>
            </view>
            <view class="president-hero__stat">
              <text class="president-hero__stat-label">Pending per-session</text>
              <text class="president-hero__stat-value">{{ data.per_session_stamps_pending }}</text>
            </view>
          </view>
        </view>
      </app-card>

      <view class="ds-grid ds-grid--two">
        <stat-card label="Pending general" :value="data.general_stamps_pending" />
        <stat-card label="Pending per-session" :value="data.per_session_stamps_pending" accent />
      </view>

      <app-card variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__title-wrap">
            <view class="president-panel__icon">
              <up-icon name="checkbox-mark" size="22" color="currentColor" />
            </view>
            <view>
              <text class="president-panel__title">Rules</text>
              <text class="president-panel__text">Each rule below shows the current backend reasoning.</text>
            </view>
          </view>
          <view class="president-list">
            <app-card v-for="rule in data.stamp_rules" :key="rule.rule_id" variant="default" padding="md">
              <view class="president-list-card">
                <view class="president-list-card__title-row">
                  <text class="president-list-card__title">{{ rule.rule_name }}</text>
                  <text :class="['president-badge', rule.is_eligible ? 'president-badge--success' : 'president-badge--warning']">
                    {{ rule.is_eligible ? 'Eligible' : 'Review' }}
                  </text>
                </view>
                <text class="president-list-card__caption">{{ rule.reason }}</text>
              </view>
            </app-card>
          </view>
        </view>
      </app-card>

      <app-card variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__title-wrap">
            <view class="president-panel__icon">
              <up-icon name="account" size="22" color="currentColor" />
            </view>
            <view>
              <text class="president-panel__title">Students</text>
              <text class="president-panel__text">Compare general and per-session stamp states at a glance.</text>
            </view>
          </view>
          <view class="president-list">
            <app-card v-for="student in data.students" :key="student.student_id" variant="default" padding="md">
              <view class="president-list-card">
                <text class="president-list-card__title">{{ student.student_name }}</text>
                <text class="president-list-card__caption">
              General: {{ student.general_stamp_status }} · Per-session: {{ student.per_session_stamp_status }}
                </text>
              </view>
            </app-card>
          </view>
        </view>
      </app-card>
    </template>
  </role-shell>
</template>
