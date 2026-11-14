<script setup lang="ts">
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { formatEventDate, registrationLabel } from '../utils/activity-discovery';
defineProps<{ activities: ActivitySummary[]; loading: boolean; error: string; now: number }>();
const emit = defineEmits<{ retry: []; browse: []; open: [id: number] }>();
</script>
<template>
  <view class="upcoming">
    <view class="strip-heading"><text v-if="activities.length || loading || error">Coming up</text><button @click="emit('browse')">All activities <text aria-hidden="true">›</text></button></view>
    <view v-if="loading && !activities.length" role="status" class="strip-state">Loading activities…</view>
    <view v-if="error" role="alert" class="strip-state"><text>{{ error }}</text><button @click="emit('retry')">Retry activities</button></view>
    <scroll-view v-if="activities.length" scroll-x class="strip-scroll">
      <view class="strip-row"><button v-for="activity in activities" :key="activity.id" class="preview-card" @click="emit('open', activity.id)">
        <text class="event-date">{{ formatEventDate(activity.start_date) }}</text><text class="event-title">{{ activity.title }}</text><text class="registration">{{ registrationLabel(activity, now) }}</text>
      </button></view>
    </scroll-view>
  </view>
</template>
<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.strip-heading { display:flex; justify-content:space-between; align-items:center; font-weight:600; min-height:44px; }.strip-heading button { margin:0 0 0 auto; font-size:13px; background:transparent; color:#666; min-height:44px; }.strip-heading button::after{border:0}.strip-scroll { width:100%; white-space:nowrap; }.strip-row{display:flex; gap:10px; padding-bottom:4px}.preview-card{margin:0; flex:0 0 76%; max-width:270px; min-width:0; padding:12px; text-align:left; background:white; border-radius:12px; line-height:1.5; white-space:normal}.preview-card::after{border:0}.preview-card text{display:block; overflow-wrap:anywhere}.event-date{font-size:12px;color:#E63946}.event-title{font-size:14px;font-weight:600;margin:6px 0}.registration{font-size:12px;color:#666}.strip-state{font-size:13px;padding:12px;background:white;border-radius:12px}button:focus-visible{outline:2px solid #E63946}
</style>
