<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { updateRegistrationSettings } from '@/app/data/api/president.api';
import type { ActivityRegistrationMode } from '@/app/data/models/activity.models';
import type {
  ActivityDetailWithSessions,
  ActivityRegistrationSettingsPayload,
} from '@/app/data/models/president.models';
import { parseTeamError } from '@/app/data/models/team-client';

const props = defineProps<{
  activity: ActivityDetailWithSessions;
  canEdit?: boolean;
}>();

const emit = defineEmits<{ changed: [] }>();
const allowEdit = computed(() => props.canEdit !== false);

const teamMode = ref(false);
const minimum = ref('');
const maximum = ref('');
const capacity = ref('');
const waitingCapacity = ref('');
const waitlist = ref(false);
const busy = ref(false);
const error = ref('');

function loadFromActivity(activity: ActivityDetailWithSessions): void {
  const isTeam = activity.registration_mode === 'TEAM';
  teamMode.value = isTeam;
  minimum.value = String(activity.team_size_min ?? 2);
  maximum.value = String(activity.team_size_max ?? 4);
  capacity.value = String((isTeam ? activity.max_teams : activity.max_participants) ?? '');
  waitingCapacity.value = String((isTeam ? activity.max_waitlisted_teams : activity.waitlist_max) ?? '');
  waitlist.value = Boolean(activity.has_waitlist);
  error.value = '';
}

watch(() => props.activity, loadFromActivity, { immediate: true });

const isDraft = computed(() => props.activity.status === 'DRAFT');
const canSave = computed(() => allowEdit.value && isDraft.value);
const modeSummary = computed(() =>
  props.activity.registration_mode === 'TEAM' ? 'Team registration' : 'Individual registration',
);
const frozenSummary = computed(() => {
  const activity = props.activity;
  if (activity.registration_mode !== 'TEAM') {
    const participants = activity.max_participants ?? 'Unlimited';
    const waitlist = activity.has_waitlist
      ? `Waitlist ${activity.waitlist_max ?? 'Open'}`
      : 'No waitlist';
    return `${participants} participants · ${waitlist}`;
  }
  const maxTeams = activity.max_teams ?? 'Unlimited';
  const size = activity.team_size_min && activity.team_size_max
    ? `${activity.team_size_min}–${activity.team_size_max} members each`
    : 'team members';
  const graceMinutes = Math.max(1, Math.round((activity.team_grace_seconds ?? 0) / 60));
  return `${maxTeams} confirmed teams · ${size} · Grace ${graceMinutes} minutes, capped at the membership deadline`;
});

function chooseMode(mode: ActivityRegistrationMode): void {
  const next = mode === 'TEAM';
  if (next === teamMode.value) return;
  teamMode.value = next;
  capacity.value = '';
  waitingCapacity.value = '';
  error.value = '';
}

function parsePositive(value: string): number | null {
  if (!value || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : Number.NaN;
}

function validate(): string {
  const capacityLimit = parsePositive(capacity.value);
  if (Number.isNaN(capacityLimit)) return 'Limits must be positive integers, or empty for unlimited.';
  if (waitlist.value) {
    const waitingLimit = parsePositive(waitingCapacity.value);
    if (Number.isNaN(waitingLimit)) return 'Limits must be positive integers, or empty for unlimited.';
  }
  if (teamMode.value) {
    const min = Number(minimum.value);
    const max = Number(maximum.value);
    if (
      !minimum.value || !maximum.value
      || !Number.isInteger(min) || !Number.isInteger(max)
      || min < 1 || max < 1 || min > max
    ) {
      return 'Set valid minimum and maximum team sizes.';
    }
  }
  return '';
}

function buildPayload(): ActivityRegistrationSettingsPayload {
  const bounds = [minimum.value, maximum.value].map(Number);
  const maxLimit = parsePositive(capacity.value);
  const waitingLimit = waitlist.value ? parsePositive(waitingCapacity.value) : null;
  const payload: ActivityRegistrationSettingsPayload = {
    registration_mode: teamMode.value ? 'TEAM' : 'INDIVIDUAL',
    team_size_min: teamMode.value ? bounds[0] : null,
    team_size_max: teamMode.value ? bounds[1] : null,
    max_teams: teamMode.value ? maxLimit : null,
    max_waitlisted_teams: teamMode.value ? waitingLimit : null,
    max_participants: teamMode.value ? null : maxLimit,
    waitlist_max: teamMode.value ? null : waitingLimit,
    has_waitlist: waitlist.value,
  };
  if (teamMode.value) {
    payload.requires_approval = false;
    payload.questionnaire_schema = {};
    payload.priority_departments = [];
    payload.priority_academic_levels = [];
  }
  return payload;
}

async function save(): Promise<void> {
  if (!canSave.value || busy.value) return;
  error.value = '';
  const validation = validate();
  if (validation) {
    error.value = validation;
    return;
  }
  busy.value = true;
  try {
    await updateRegistrationSettings(props.activity.id, buildPayload());
    emit('changed');
    uni.showToast({ title: 'Settings saved', icon: 'success' });
  } catch (caught) {
    error.value = parseTeamError(caught, 'Could not save registration settings').message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <view class="settings-card" role="region" aria-label="Registration settings">
    <view class="settings-head">
      <view class="settings-copy">
        <text class="settings-eyebrow">ADMISSION SETTINGS</text>
        <text class="settings-title">Registration settings</text>
      </view>
      <text class="settings-badge" :class="{ draft: isDraft }">{{ isDraft ? 'Draft' : 'Frozen' }}</text>
    </view>

    <template v-if="!isDraft">
      <text class="settings-note">{{ modeSummary }} · Settings are frozen after publication.</text>
      <text class="settings-copy-text">{{ frozenSummary }}</text>
    </template>

    <template v-else-if="!allowEdit">
      <text class="settings-note">You do not have permission to edit registration settings.</text>
    </template>

    <template v-else>
      <view class="mode-toggle" role="group" aria-label="Registration mode">
        <view
          class="mode-option"
          :class="{ active: !teamMode }"
          role="button"
          aria-label="Individual registration"
          @click="chooseMode('INDIVIDUAL')"
        >
          <text class="mode-title">Individual</text>
          <text class="mode-hint">One student per spot</text>
        </view>
        <view
          class="mode-option"
          :class="{ active: teamMode }"
          role="button"
          aria-label="Team registration"
          @click="chooseMode('TEAM')"
        >
          <text class="mode-title">Team</text>
          <text class="mode-hint">Students register as teams</text>
        </view>
      </view>

      <text v-if="teamMode" class="settings-note">
        Saving team mode clears approval, questionnaires and allocation preferences. A full initial roster is submitted by the leader.
      </text>

      <view v-if="teamMode" class="field-row">
        <view class="field-group">
          <text class="field-label">Minimum members</text>
          <up-input v-model="minimum" type="number" placeholder="e.g. 2" border="surround" />
        </view>
        <view class="field-group">
          <text class="field-label">Maximum members</text>
          <up-input v-model="maximum" type="number" placeholder="e.g. 4" border="surround" />
        </view>
      </view>

      <view class="field-group">
        <text class="field-label">{{ teamMode ? 'Maximum confirmed teams' : 'Maximum participants' }}</text>
        <up-input v-model="capacity" type="number" placeholder="Leave empty for unlimited" border="surround" />
      </view>

      <view class="toggle-line">
        <view class="toggle-copy">
          <text class="field-label">Enable waitlist</text>
          <text class="settings-note">{{ teamMode ? 'Allow waiting teams when confirmed places are full' : 'Allow a waiting list when the activity is full' }}</text>
        </view>
        <up-switch v-model="waitlist" activeColor="#E63946" />
      </view>

      <view v-if="waitlist" class="field-group">
        <text class="field-label">{{ teamMode ? 'Maximum waiting teams' : 'Maximum waiting students' }}</text>
        <up-input v-model="waitingCapacity" type="number" placeholder="Leave empty for unlimited" border="surround" />
      </view>

      <text v-if="error" class="settings-error" role="alert">{{ error }}</text>

      <up-button
        type="primary"
        :loading="busy"
        :disabled="busy || !canSave"
        @click="save"
      >
        {{ busy ? 'Saving…' : 'Save draft registration settings' }}
      </up-button>
    </template>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.settings-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: $spacing-md;
  border-radius: $radius-lg;
  border: 1px solid $border;
  background: $surface;
  box-shadow: $shadow-ambient;
  color: $text-primary;
  font-family: $font-family;
  overflow-wrap: anywhere;
}

.settings-card * {
  box-sizing: border-box;
  max-width: 100%;
}

.settings-card :deep(.u-button) {
  font-family: $font-family;
}

.settings-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: $spacing-xs;
}

.settings-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
  flex: 1 1 220rpx;
}

.settings-eyebrow {
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  letter-spacing: 1.5rpx;
  color: $text-secondary;
}

.settings-title {
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
}

.settings-badge {
  flex-shrink: 0;
  padding: 4rpx 12rpx;
  border-radius: $radius-full;
  background: $surface-container-low;
  color: $text-secondary;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
}

.settings-badge.draft {
  background: rgba($primary, 0.1);
  color: $primary;
}

.settings-note,
.settings-copy-text {
  display: block;
  color: $text-secondary;
  font-size: $label-bold-size;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.mode-toggle {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.mode-option {
  flex: 1 1 200rpx;
  min-width: 0;
  padding: $spacing-sm;
  border: 1px solid $border;
  border-radius: $radius-md;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.mode-option.active {
  border-color: $primary;
  background: rgba($primary, 0.06);
}

.mode-title {
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
}

.mode-hint {
  font-size: $label-sm-size;
  color: $text-secondary;
  line-height: 1.4;
}

.field-row {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  flex: 1 1 200rpx;
  min-width: 0;
}

.field-label {
  display: block;
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
}

.toggle-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
}

.toggle-copy {
  flex: 1 1 200rpx;
  min-width: 0;
}

.settings-error {
  display: block;
  padding: $spacing-sm;
  border-radius: $radius;
  background: rgba($error, 0.08);
  color: #991b1b;
  font-size: $label-bold-size;
  line-height: 1.6;
}

@media screen and (max-width: 360px) {
  .settings-card {
    padding: $spacing-sm;
  }
}
</style>
