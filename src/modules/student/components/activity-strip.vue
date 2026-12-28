<script setup lang="ts">
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { registrationLabel } from '../utils/activity-discovery';
defineProps<{ activities: ActivitySummary[]; loading: boolean; error: string; now: number }>();
const emit = defineEmits<{ retry: []; browse: []; open: [id: number] }>();

const TYPE_LABELS: Record<ActivitySummary['type'], string> = {
  GENERAL: 'General',
  WORKSHOP: 'Workshop',
  COMPETITION: 'Competition',
  SEMINAR: 'Seminar',
  VOLUNTEER: 'Volunteer',
};
function compactDate(value: string | null | undefined): string {
  const at = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(at)) return 'DATE TBA';
  const date = new Date(at);
  const day = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  return `${day} · ${weekday}`;
}
function places(activity: ActivitySummary): string {
  if (activity.registration_mode === 'TEAM') {
    const confirmed = activity.confirmed_team_count ?? 0;
    return activity.max_teams ? `${confirmed}/${activity.max_teams} teams` : `${confirmed} teams`;
  }
  return activity.max_participants && activity.max_participants > 0 ? `${activity.max_participants} places` : 'Unlimited places';
}
</script>
<template>
  <view class="upcoming">
    <view class="strip-heading">
      <text class="strip-title">Upcoming &amp; ongoing</text>
      <button class="browse-link" aria-label="Browse all activities" @click="emit('browse')">All activities <text aria-hidden="true">›</text></button>
    </view>
    <view v-if="loading && !activities.length" role="status" class="strip-state">Loading activities…</view>
    <view v-else-if="error" role="alert" class="strip-state"><text>{{ error }}</text><button class="retry" @click="emit('retry')">Retry activities</button></view>
    <view v-else-if="!activities.length" class="strip-state">No upcoming activities right now.</view>
    <scroll-view v-else scroll-x class="strip-scroll">
      <view class="strip-row"><button v-for="activity in activities" :key="activity.id" class="preview-card" @click="emit('open', activity.id)">
        <text class="event-date">{{ compactDate(activity.start_date) }}</text>
        <text class="event-title">{{ activity.title }}</text>
        <text class="event-org">{{ activity.org_name?.trim() || 'Unknown organization' }}</text>
        <text class="event-meta">{{ TYPE_LABELS[activity.type] }} · {{ places(activity) }}</text>
        <text class="event-badge">{{ registrationLabel(activity, now) }}</text>
      </button></view>
    </scroll-view>
  </view>
</template>
<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.upcoming{margin:32rpx 32rpx 0;padding:28rpx 0 28rpx 28rpx;background:$surface;border-radius:14px;overflow:hidden}
.strip-heading{display:flex;align-items:center;justify-content:space-between;padding-right:28rpx;margin-bottom:16rpx}
.strip-title{font-size:$body-lg-size;font-weight:700;color:$text-primary}
.browse-link{margin:0 0 0 auto;padding:0;background:transparent;color:#666;font-size:$label-bold-size;font-weight:500;line-height:1.5;min-height:44px;display:flex;align-items:center}
.browse-link::after,.retry::after{border:0}
.strip-scroll{width:100%;white-space:nowrap}
.strip-row{display:flex;gap:20rpx;padding:0 28rpx 4rpx 0}
.preview-card{flex:0 0 360rpx;width:360rpx;margin:0;padding:24rpx;text-align:left;white-space:normal;line-height:1.5;border:1px solid #f4dfd9;border-radius:12px;background:linear-gradient(130deg,#fff5f2,#fffaf4)}
.preview-card::after{border:0}
.preview-card text{display:block;overflow-wrap:anywhere}
.event-date{font-size:$label-bold-size;color:#c1121f;font-weight:700}
.event-title{font-size:$body-md-size;font-weight:700;color:$text-primary;margin:8rpx 0}
.event-org{font-size:$label-bold-size;color:#555;font-weight:600;margin-bottom:4rpx}
.event-meta{font-size:$label-bold-size;color:#777}
.event-badge{display:inline-block;width:auto;max-width:100%;margin-top:12rpx;padding:4rpx 12rpx;border-radius:8rpx;background:#ffead8;color:#a94a13;font-size:$label-sm-size;line-height:1.5}
.strip-state{margin-right:28rpx;padding:24rpx;border-radius:12px;background:#fafafa;color:#777;font-size:$body-md-size;line-height:1.6}
.strip-state text{display:block;margin-bottom:4rpx}
.retry{margin:12rpx 0 0;min-height:44px;padding:0 16rpx;background:#fff1e9;color:#a34418;font-size:$body-md-size;line-height:44px}
button:focus-visible{outline:2px solid #E63946;outline-offset:2px}
</style>
