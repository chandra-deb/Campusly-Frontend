<script setup lang="ts">
import { computed, ref } from 'vue';
import { onHide, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import type { ActivitySummary, ActivityType } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { hasPresidentShortcut } from '@/app/core/services/president-shortcut.service';
import { useActivityDiscovery } from '../composables/use-activity-discovery';
import {
  classifyActivity,
  formatEventDate,
  registrationLabel,
  sortActivities,
  type ActivityBucket,
} from '../utils/activity-discovery';
import { vSocialControls } from '@/modules/writing/utils/controls';

const discovery = useActivityDiscovery();
const { items: activities, loading: isLoading, error: errorMessage, now } = discovery;

const showPresidentTab = ref(hasPresidentShortcut());

type DateFilter = Extract<ActivityBucket, 'upcoming' | 'ongoing' | 'past'>;

const selectedBucket = ref<DateFilter>('upcoming');
const selectedType = ref<ActivityType | 'ALL'>('ALL');

const buckets: Array<{ value: DateFilter; label: string }> = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'past', label: 'Past' },
];

// Seminar and volunteer activities still appear under All; the type filter intentionally omits them.
const activityTypes: Array<ActivityType | 'ALL'> = ['ALL', 'GENERAL', 'WORKSHOP', 'COMPETITION'];

const typeLabels: Record<ActivityType, string> = {
  GENERAL: 'General',
  WORKSHOP: 'Workshop',
  COMPETITION: 'Competition',
  SEMINAR: 'Seminar',
  VOLUNTEER: 'Volunteer',
};

const typeBadgeStyles: Record<ActivityType, { backgroundColor: string; color: string }> = {
  GENERAL: { backgroundColor: '#e3f2fd', color: '#1565c0' },
  WORKSHOP: { backgroundColor: '#fce4cc', color: '#672c00' },
  COMPETITION: { backgroundColor: '#fff3d6', color: '#5b4300' },
  SEMINAR: { backgroundColor: '#ede7f6', color: '#4527a0' },
  VOLUNTEER: { backgroundColor: '#e8f5e9', color: '#1b5e20' },
};

const hasError = computed(() => Boolean(errorMessage.value));

const filteredActivities = computed(() =>
  sortActivities(
    activities.value.filter(
      (activity) =>
        classifyActivity(activity, now.value) === selectedBucket.value &&
        (selectedType.value === 'ALL' || activity.type === selectedType.value),
    ),
    selectedBucket.value,
  ),
);

function setType(type: ActivityType | 'ALL') {
  selectedType.value = type;
}

function formatType(type: ActivityType): string {
  return typeLabels[type];
}

function getActivityIcon(type: ActivityType): string {
  switch (type) {
    case 'WORKSHOP':
      return 'setting';
    case 'COMPETITION':
      return 'star-fill';
    case 'SEMINAR':
      return 'file-text';
    case 'VOLUNTEER':
      return 'heart';
    default:
      return 'list-dot';
  }
}

function getActivityIconStyle(_type: ActivityType) {
  return {
    background: 'linear-gradient(135deg, #E63946, #FF8C42)',
    color: '#ffffff',
  };
}

function getActivityBadgeStyle(type: ActivityType) {
  return typeBadgeStyles[type];
}

function openActivityDetail(activity: ActivitySummary) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activity.id}`,
  });
}

onShow(() => {
  showPresidentTab.value = hasPresidentShortcut();
  discovery.setVisible(true);
  void discovery.load();
});

onHide(() => {
  discovery.setVisible(false);
});

onPullDownRefresh(async () => {
  try {
    await discovery.load();
  } finally {
    uni.stopPullDownRefresh();
  }
});

function handleTabChange(tabIndex: number | string) {
  const n = Number(tabIndex);
  const route = n === 0 ? APP_ROUTES.STUDENT_ACTIVITY_LIST
    : n === 4 ? APP_ROUTES.STUDENT_PROGRESS_LIST
    : n === 2 ? APP_ROUTES.STUDENT_HOME
    : n === 3 ? APP_ROUTES.PRESIDENT_ACTIVITY_LIST
    : null;
  if (route) uni.redirectTo({ url: toPageUrl(route) });
}
</script>

<template>
  <view v-social-controls class="activity-list-page">
    <view class="brand-bar" aria-label="Campusly">
      <image class="brand-logo" src="/static/cams-funny-icon.svg" mode="aspectFit" />
      <view class="brand-copy">
        <text class="brand-name">Campusly</text>
        <text class="brand-tagline">Your campus life, one tap away</text>
      </view>
    </view>

    <view class="filter-bar">
      <view class="date-toggle" role="group" aria-label="Activity dates">
        <button
          v-for="bucket in buckets"
          :key="bucket.value"
          class="date-option"
          :class="{ active: selectedBucket === bucket.value }"
          :aria-pressed="selectedBucket === bucket.value"
          @click="selectedBucket = bucket.value"
        >
          <text class="date-text">{{ bucket.label }}</text>
        </button>
      </view>

      <view class="filter-divider" aria-hidden="true" />

      <scroll-view class="type-scroll" scroll-x>
        <view class="type-row">
          <button
            v-for="type in activityTypes"
            :key="type"
            class="type-chip"
            :class="{ active: selectedType === type }"
            :aria-pressed="selectedType === type"
            @click="setType(type)"
          >
            <text class="type-text">{{ type === 'ALL' ? 'All' : formatType(type) }}</text>
          </button>
        </view>
      </scroll-view>
    </view>

    <view v-if="hasError && activities.length" class="state-card compact" role="alert">
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="discovery.load()">Retry refresh</up-button>
    </view>

    <up-skeleton v-if="isLoading && !activities.length" rows="5" title :loading="true" />

    <view v-else-if="hasError && !activities.length" class="state-card">
      <text class="state-title">Could not load activities</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="discovery.load()">Retry</up-button>
    </view>

    <view v-else-if="filteredActivities.length" class="list-wrap">
      <button
        v-for="activity in filteredActivities"
        :key="activity.id"
        class="activity-card"
        @click="openActivityDetail(activity)"
      >
        <view class="icon-container" :style="getActivityIconStyle(activity.type)">
          <up-icon :name="getActivityIcon(activity.type)" size="24" color="#ffffff" />
        </view>

        <view class="card-content">
          <view class="card-header">
            <text class="activity-title">{{ activity.title }}</text>
            <view class="type-badge" :style="getActivityBadgeStyle(activity.type)">
              <text class="badge-text">{{ formatType(activity.type) }}</text>
            </view>
          </view>

          <view class="meta-row">
            <up-icon name="calendar" size="14" color="#666666" />
            <text class="activity-meta">{{ formatEventDate(activity.start_date) }}</text>
          </view>

          <view class="meta-row">
            <up-icon name="clock" size="14" color="#666666" />
            <text class="activity-meta">{{ registrationLabel(activity, now) }}</text>
          </view>

          <view class="meta-row">
            <up-icon name="account" size="14" color="#666666" />
            <text class="activity-meta">
              Capacity {{ activity.max_participants || 'Unlimited' }}
              <text class="capacity-text">
                · Waitlist {{ activity.has_waitlist ? activity.waitlist_max ?? 'Open' : 'None' }}
              </text>
            </text>
          </view>
        </view>
      </button>
    </view>

    <up-empty v-else mode="list" text="No activities in this view." />

    <up-tabbar
      :value="1"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Home" icon="list-dot" :name="0" />
      <up-tabbar-item text="Activities" icon="grid" :name="1" />
      <up-tabbar-item text="Progress" icon="clock" :name="4" />
      <up-tabbar-item v-if="showPresidentTab" text="Manage" icon="setting" :name="3" />
      <up-tabbar-item text="Me" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.activity-list-page {
  min-height: 100vh;
  padding: $container-margin;
  padding-bottom: calc(80px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
}

.brand-bar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 4rpx 0;
}

.brand-logo {
  width: 80rpx;
  height: 80rpx;
  border-radius: 14rpx;
  box-shadow: 0 6rpx 14rpx rgba(230, 57, 70, 0.16);
}

.brand-name {
  color: $text-primary;
  font-family: $font-family;
  font-size: 30rpx;
  font-weight: 800;
  line-height: 1.1;
}

.brand-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.brand-tagline {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}

.filter-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin: 0 (-$container-margin);
  padding: $spacing-xs $container-margin;
  background: rgba(255, 255, 255, 0.97);
  box-shadow: 0 1px 0 $divider, 0 2px 8px rgba(0, 0, 0, 0.03);
}

.date-toggle {
  display: inline-flex;
  flex-shrink: 0;
  padding: 3px;
  border-radius: $radius-full;
  background: $surface-container-low;
}

.date-option {
  margin: 0;
  padding: 6px 10px;
  min-height: 0;
  border-radius: $radius-full;
  background: transparent;
  line-height: 1.4;
  transition: background 0.2s ease, box-shadow 0.2s ease;

  &::after {
    border: 0;
  }

  &.active {
    background: $sunset-gradient;
    box-shadow: 0 4px 10px rgba(230, 57, 70, 0.2);
  }
}

.date-text {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: 700;
  line-height: $label-sm-line;
  color: $text-secondary;

  .date-option.active & {
    color: $text-on-primary;
  }
}

.filter-divider {
  width: 1px;
  height: 18px;
  flex-shrink: 0;
  background: $divider;
}

.type-scroll {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}

.type-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.type-chip {
  margin: 0;
  padding: 6px 10px;
  min-height: 0;
  border: 1px solid $divider;
  border-radius: $radius-full;
  background: $surface;
  line-height: 1.4;
  transition: background 0.2s ease, border-color 0.2s ease;

  &::after {
    border: 0;
  }

  &.active {
    border-color: #ffd8c2;
    background: #fff1e9;
  }
}

.type-text {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: 500;
  line-height: $label-sm-line;
  color: $text-secondary;

  .type-chip.active & {
    color: #a34418;
    font-weight: 700;
  }
}

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.activity-card {
  width: 100%;
  margin: 0;
  background: $surface-container-lowest;
  border-radius: $radius-md;
  padding: $spacing-md;
  display: flex;
  flex-direction: row;
  gap: $spacing-sm;
  box-shadow: $shadow-ambient;
  text-align: left;
  line-height: 1.5;
  transition: transform 0.2s ease, box-shadow 0.2s ease;

  &::after {
    border: 0;
  }

  &:active {
    transform: scale(0.98);
    box-shadow: 0 5px 10px rgba(0, 0, 0, 0.08);
  }
}

.icon-container {
  width: 48px;
  height: 48px;
  border-radius: $radius-md;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.card-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-xs;
}

.activity-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
  color: $text-primary;
  flex: 1;
  overflow-wrap: anywhere;
}

.type-badge {
  padding: 4px 12px;
  border-radius: $radius-full;
  flex-shrink: 0;
}

.badge-text {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-sm-weight;
  line-height: $label-sm-line;
}

.meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.activity-meta {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}

.capacity-text {
  color: $outline;
  font-size: $label-bold-size;
}

.state-card {
  background: $surface-container-lowest;
  border-radius: $radius-md;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  box-shadow: $shadow-ambient;
  align-items: center;
  text-align: center;

  &.compact {
    padding: $spacing-md;
    gap: $spacing-xs;
  }
}

.state-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
  color: $text-primary;
}

.state-message {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}

button:focus-visible {
  outline: 2px solid #E63946;
  outline-offset: 2px;
}
</style>
