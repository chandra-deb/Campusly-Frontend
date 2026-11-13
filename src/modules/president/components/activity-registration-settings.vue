<script setup lang="ts">
import { ref, watch } from 'vue';
import { request } from '@/app/data/api/http.client';
import { TEAM_ENDPOINTS } from '@/app/core/constants/api.constants';
import type { ActivityDetailWithSessions } from '@/app/data/models/president.models';
const props = defineProps<{ activity: ActivityDetailWithSessions }>();
const emit = defineEmits<{ changed: [] }>();
const teamMode = ref(false);
const minimum = ref(''); const maximum = ref(''); const capacity = ref(''); const waitingCapacity = ref('');
const waitlist = ref(false); const busy = ref(false); const error = ref('');
watch(() => props.activity, activity => {
  teamMode.value = activity.registration_mode === 'TEAM'; minimum.value = String(activity.team_size_min ?? 2); maximum.value = String(activity.team_size_max ?? 4);
  capacity.value = String((teamMode.value ? activity.max_teams : activity.max_participants) ?? '');
  waitingCapacity.value = String((teamMode.value ? activity.max_waitlisted_teams : activity.waitlist_max) ?? ''); waitlist.value = activity.has_waitlist;
}, { immediate: true });
async function save() {
  error.value = '';
  const bounds = [minimum.value, maximum.value].map(Number);
  if (teamMode.value && (!bounds.every(n => Number.isInteger(n) && n > 0) || bounds[0] > bounds[1])) { error.value = 'Set valid minimum and maximum sizes.'; return; }
  if ([capacity.value, waitingCapacity.value].some(v => v && (!Number.isInteger(Number(v)) || Number(v) <= 0))) { error.value = 'Limits must be positive integers, or empty for unlimited.'; return; }
  busy.value = true;
  try {
    await request({ url: TEAM_ENDPOINTS.SETTINGS(props.activity.id), method: 'PATCH', data: {
      registration_mode: teamMode.value ? 'TEAM' : 'INDIVIDUAL', team_size_min: teamMode.value ? bounds[0] : null, team_size_max: teamMode.value ? bounds[1] : null,
      max_teams: teamMode.value && capacity.value ? Number(capacity.value) : null,
      max_waitlisted_teams: teamMode.value && waitlist.value && waitingCapacity.value ? Number(waitingCapacity.value) : null,
      max_participants: !teamMode.value && capacity.value ? Number(capacity.value) : null,
      waitlist_max: !teamMode.value && waitlist.value && waitingCapacity.value ? Number(waitingCapacity.value) : null, has_waitlist: waitlist.value,
      ...(teamMode.value ? { requires_approval: false, questionnaire_schema: {}, priority_departments: [], priority_academic_levels: [] } : {}),
    } });
    emit('changed'); uni.showToast({ title: 'Settings saved', icon: 'success' });
  } catch (e) { error.value = e instanceof Error ? e.message : 'Could not save registration settings'; }
  finally { busy.value = false; }
}
</script>
<template>
  <view class="settings">
    <text class="title">Registration settings</text>
    <template v-if="activity.status !== 'DRAFT'">
      <text>{{ activity.registration_mode === 'TEAM' ? 'Team registration' : 'Individual registration' }} · Settings frozen after publication</text>
      <text v-if="activity.registration_mode === 'TEAM'">{{ activity.max_teams ?? 'Unlimited' }} confirmed teams · {{ activity.team_size_min }}–{{ activity.team_size_max }} members each · Grace {{ (activity.team_grace_seconds ?? 0) / 60 }} minutes, capped at the membership deadline</text>
    </template>
    <template v-else>
      <view class="row"><text>Team registration</text><switch :checked="teamMode" :disabled="busy" @change="teamMode = $event.detail.value; capacity = ''; waitingCapacity = ''" /></view>
      <text v-if="teamMode" class="copy">Saving team mode clears approval, questionnaires and allocation preferences. A full initial roster is submitted by the leader.</text>
      <view v-if="teamMode" class="row"><input v-model="minimum" type="number" placeholder="Minimum members" class="input" /><input v-model="maximum" type="number" placeholder="Maximum members" class="input" /></view>
      <text class="copy">{{ teamMode ? 'Maximum confirmed teams' : 'Maximum participants' }}</text><input v-model="capacity" type="number" placeholder="Empty = unlimited" class="input" />
      <view class="row"><text>Enable waitlist</text><switch :checked="waitlist" :disabled="busy" @change="waitlist = $event.detail.value" /></view>
      <text v-if="waitlist" class="copy">{{ teamMode ? 'Maximum waiting teams' : 'Maximum waiting students' }}</text><input v-if="waitlist" v-model="waitingCapacity" type="number" placeholder="Empty = unlimited" class="input" />
      <text class="error" v-if="error">{{ error }}</text><button :disabled="busy" @click="save">{{ busy ? 'Saving…' : 'Save draft registration settings' }}</button>
    </template>
  </view>
</template>
<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.settings{font-family:$font-family;background:white;border:1px solid #e2e8f0;border-radius:22rpx;padding:28rpx;display:flex;flex-direction:column;gap:20rpx;margin:24rpx 0;font-size:26rpx}.title{font-weight:700;font-size:32rpx}.row{display:flex;gap:20rpx;align-items:center;justify-content:space-between}.input{background:#f1f5f9;padding:20rpx;border-radius:12rpx;height:auto;min-height:44px;min-width:0}.copy{font-size:24rpx;color:#64748b;line-height:1.6}.error{color:#b91c1c}button{font-size:26rpx;margin:0}

input,textarea,button{font-family:$font-family;}
button:not([disabled]){color:$primary;border-color:rgba($primary,.25);}
</style>
