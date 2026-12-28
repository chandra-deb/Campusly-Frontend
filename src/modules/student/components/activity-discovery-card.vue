<script setup lang="ts">
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { rolePillsForActivity } from '@/app/data/models/activity-roles';
import { formatEventDate, registrationLabel } from '../utils/activity-discovery';
defineProps<{ activity: ActivitySummary; now: number }>();
const emit = defineEmits<{ open: [id: number] }>();
function rolePills(activity: ActivitySummary): string[] {
  return rolePillsForActivity(activity);
}
function capacityLabel(activity: ActivitySummary): string {
  if (activity.registration_mode === 'TEAM') {
    return `${activity.confirmed_team_count ?? 0}/${activity.max_teams ?? 'Unlimited'} teams`;
  }
  return activity.max_participants ? `${activity.max_participants}` : 'Unlimited';
}
function waitlistLabel(activity: ActivitySummary): string {
  if (!activity.has_waitlist) return 'None';
  if (activity.registration_mode === 'TEAM') {
    return `${activity.waitlisted_team_count ?? 0}/${activity.max_waitlisted_teams ?? 'Unlimited'} teams`;
  }
  return activity.waitlist_max ? `${activity.waitlist_max}` : 'Open';
}
</script>
<template>
  <button class="activity-card" @click="emit('open', activity.id)">
    <view class="activity-icon" aria-hidden="true">
      <up-icon :name="activity.type === 'COMPETITION' ? 'star-fill' : activity.type === 'WORKSHOP' ? 'setting' : 'list-dot'" color="#fff" size="24" />
    </view>
    <view class="content">
      <view class="card-heading">
        <text class="title">{{ activity.title }}</text>
        <text class="badge">{{ activity.type }}</text>
      </view>
      <text class="meta">{{ formatEventDate(activity.start_date) }}</text>
      <text class="meta">{{ registrationLabel(activity, now) }}</text>
      <text class="meta">Capacity {{ capacityLabel(activity) }} · Waitlist {{ waitlistLabel(activity) }}</text>
      <view v-if="rolePills(activity).length" class="role-pill-row" aria-label="Available roles">
        <text v-for="pill in rolePills(activity)" :key="pill" class="role-pill">{{ pill }}</text>
      </view>
    </view>
  </button>
</template>
<style scoped>
.activity-card{display:flex;gap:12px;width:100%;margin:0;padding:16px;text-align:left;background:white;border-radius:14px;line-height:1.5}.activity-card::after{border:0}.activity-icon{width:48px;height:48px;background:linear-gradient(135deg,#E63946,#FF8C42);border-radius:12px;display:flex;align-items:center;justify-content:center;flex-shrink:0}.content{min-width:0;flex:1}.card-heading{display:flex;gap:8px;flex-wrap:wrap}.title{font-size:16px;font-weight:600;overflow-wrap:anywhere}.badge{font-size:10px;color:#666;background:#f5f5f5;border-radius:12px;padding:3px 7px}.meta{display:block;font-size:12px;color:#666}.role-pill-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.role-pill{display:inline-flex;align-items:center;max-width:100%;padding:3px 9px;border-radius:999px;background:#fff1e9;color:#a34418;font-size:11px;font-weight:600;line-height:1.4;overflow-wrap:anywhere}.activity-card:focus-visible{outline:2px solid #E63946}
</style>
