<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { teamClockOffset, teamRemainingSeconds, teamOutcomeText } from '@/app/data/models/team-client';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import type { MyTeam, TeamCandidate } from '@/app/data/models/team.models';
import { ambiguousTeamFailure, getMyTeam, prepareTeamMutation, searchTeamCandidates, submitTeamMutation, type TeamMutation } from '@/app/data/api/teams.api';

const props = defineProps<{ activity: ActivitySummary; visible: boolean }>();
const emit = defineEmits<{ changed: []; 'update:visible': [value: boolean]; loaded: [value: MyTeam] }>();
const showSheet = computed({ get: () => props.visible, set: value => emit('update:visible', value) });
const primaryButtonStyle = { height: '96rpx', borderRadius: '24rpx', border: '0', fontSize: '30rpx', fontWeight: '700', background: '#E63946', color: '#ffffff' };
const statusLabel = computed(() => ({ CONFIRMED: 'Confirmed', GRACE: 'Needs members', WAITLISTED: 'Waitlisted', WITHDRAWN: 'Withdrawn', CANCELLED: 'Cancelled', EXPIRED: 'Expired' }[team.value?.status ?? 'CONFIRMED']));
watch(() => props.visible, visible => { if (visible) void refresh(true); });
const state = ref<MyTeam | null>(null);
const loading = ref(true);
const refreshing = ref(false);
const busy = ref(false);
const error = ref('');
const name = ref('');
const query = ref('');
const candidates = ref<TeamCandidate[]>([]);
const selected = ref<TeamCandidate[]>([]);
const searching = ref(false);
const searchError = ref('');
const pending = ref<TeamMutation | null>(null);
const now = ref(Date.now());
let offset = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let sequence = 0;
let lastBoundaryRefresh = '';
let tick: ReturnType<typeof setInterval> | undefined;
const team = computed(() => state.value?.team);
const localLocked = computed(() => Boolean(state.value?.membership_locked || (state.value && now.value >= Date.parse(state.value.withdrawal_deadline))));
const editable = computed(() => !busy.value && !pending.value && !localLocked.value);
const canSelect = computed(() => state.value?.can_create_team || team.value?.actions.can_add_members);
const selectedCount = computed(() => selected.value.length + (team.value ? team.value.member_count : 1));
const maximum = computed(() => props.activity.team_size_max ?? team.value?.team_size_max ?? 1);
const format = (value: string) => new Date(value).toLocaleString();
const countdown = computed(() => {
  const expiry = team.value?.grace_expires_at;
  if (!expiry) return '';
  const seconds = teamRemainingSeconds(expiry, now.value);
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
});
async function refresh(clearError = false) {
  if (busy.value || refreshing.value) return;
  if (clearError) error.value = '';
  refreshing.value = true;
  try {
    const result = await getMyTeam(props.activity.id);
    state.value = result;
    emit('loaded', result);
    offset = teamClockOffset(result.server_time);
    now.value = Date.now() + offset;
  } catch (e) { error.value = e instanceof Error ? e.message : 'Could not refresh team registration'; }
  finally { loading.value = false; refreshing.value = false; }
}
watch(query, value => {
  clearTimeout(searchTimer);
  const request = ++sequence;
  candidates.value = [];
  searchError.value = '';
  searching.value = false;
  if (value.trim().length < 2 || !canSelect.value || !editable.value) return;
  searching.value = true;
  searchTimer = setTimeout(async () => {
    try {
      const result = await searchTeamCandidates(props.activity.id, value.trim());
      if (request === sequence) candidates.value = result.filter(s => s.student_id !== state.value?.student_id);
    } catch (e) { if (request === sequence) searchError.value = e instanceof Error ? e.message : 'Search failed'; }
    finally { if (request === sequence) searching.value = false; }
  }, 300);
});
function select(candidate: TeamCandidate) {
  if (!editable.value || !candidate.selectable || selectedCount.value >= maximum.value || selected.value.some(s => s.student_id === candidate.student_id)) return;
  selected.value.push(candidate);
}
function confirm(message: string): Promise<boolean> {
  return new Promise(resolve => uni.showModal({ title: 'Team registration', content: message, success: r => resolve(r.confirm), fail: () => resolve(false) }));
}
async function send() {
  if (!pending.value || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await submitTeamMutation(pending.value);
    pending.value = null;
    selected.value = [];
    query.value = '';
    uni.showToast({ title: 'Team updated', icon: 'success' });
    emit('changed');
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Team update failed';
    if (!ambiguousTeamFailure(e)) pending.value = null;
  } finally {
    busy.value = false;
    await refresh();
  }
}
async function create() {
  if (!editable.value || !state.value?.can_create_team || !name.value.trim()) return;
  if (!(await confirm('The selected students will become team members immediately when you submit. There are no invitations or acceptance steps.'))) return;
  pending.value = prepareTeamMutation(props.activity.id, null, '', { name: name.value.trim(), member_student_ids: [state.value.student_id, ...selected.value.map(s => s.student_id)] });
  await send();
}
async function act(action: string, message: string, studentId?: number) {
  if (!team.value || !editable.value) return;
  if (!(await confirm(message))) return;
  pending.value = prepareTeamMutation(props.activity.id, team.value.team_id, action,
    { expected_version: team.value.version, ...(studentId ? {} : action === 'members' ? { student_ids: selected.value.map(s => s.student_id) } : {}) });
  await send();
}
function visibility() { if (typeof document !== 'undefined' && document.visibilityState === 'visible') void refresh(); }
onMounted(() => {
  void refresh();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibility);
  tick = setInterval(() => {
    now.value = Date.now() + offset;
    const deadline = team.value?.grace_expires_at ?? state.value?.withdrawal_deadline;
    const marker = `${team.value?.version ?? 0}:${deadline}`;
    if (deadline && now.value >= Date.parse(deadline) && lastBoundaryRefresh !== marker) {
      lastBoundaryRefresh = marker;
      void refresh().then(() => emit('changed'));
    }
  }, 1000);
});
onShow(() => { if (state.value) void refresh(); });
onUnmounted(() => { clearInterval(tick); clearTimeout(searchTimer); sequence++; if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibility); });
</script>

<template>
  <!-- Native uni confirmations and toasts use z-index 999 on H5. -->
  <up-popup v-model:show="showSheet" mode="bottom" round="24" :z-index="990" :close-on-click-overlay="!busy" :safe-area-inset-bottom="false">
    <view class="team-sheet">
      <view class="sheet-handle" />
      <view class="sheet-title-row">
        <view>
          <text class="sheet-title">{{ team ? 'My team' : 'Team registration' }}</text>
          <text class="field-hint">{{ activity.team_size_min }}–{{ activity.team_size_max }} members, including the leader</text>
        </view>
        <up-button :custom-style="{ width: '64rpx', height: '64rpx', margin: '0', border: '0' }" :disabled="busy" aria-label="Close team registration" @click="showSheet = false">
          <up-icon name="close" size="20" />
        </up-button>
      </view>

      <scroll-view scroll-y class="sheet-scroll">
        <view class="sheet-content">
          <view v-if="loading" class="search-state"><up-loading-icon mode="circle" /><text>Loading your team…</text></view>
          <view v-if="error" class="notice notice-error" role="alert">{{ error }}</view>
          <view v-if="pending" class="notice">
            <text>The result is uncertain. Retry the same action to safely retrieve its result.</text>
            <up-button size="small" :loading="busy" :disabled="busy" @click="send">Retry same action</up-button>
          </view>
          <up-button v-if="!state && !loading" type="primary" plain :loading="refreshing" @click="refresh(true)">Retry loading team</up-button>
          <template v-if="state">
            <view class="team-overview">
              <view v-if="team" class="team-heading"><text class="team-name">{{ team.name }}</text><text class="status-badge" :class="{ confirmed: team.status === 'CONFIRMED' }">{{ statusLabel }}</text></view>
              <text class="field-hint">{{ activity.confirmed_team_count ?? 0 }} / {{ activity.max_teams ?? 'Unlimited' }} confirmed teams · {{ activity.registered_member_count ?? 0 }} members</text>
              <text class="field-hint">{{ activity.waitlisted_team_count ?? 0 }} / {{ activity.max_waitlisted_teams ?? 'Unlimited' }} waiting teams</text>
              <text class="field-hint">Membership deadline: {{ format(state.withdrawal_deadline) }}{{ localLocked ? ' · Locked' : '' }}</text>
            </view>
            <template v-if="team">
              <text v-if="team.status === 'GRACE' && team.grace_expires_at" class="notice">Add members to keep your confirmed spot. Held until {{ format(team.grace_expires_at) }} · {{ countdown }} remaining</text>
              <text v-if="team.status === 'WAITLISTED'" class="notice">Waiting team #{{ team.queue_position }} · {{ team.promotion_eligible ? 'Complete and eligible for a free team place' : 'Incomplete — add members to become eligible' }}</text>
              <text v-if="team.minimum_size_waiver_event_id" class="notice">An organizer approved this roster below the usual minimum size.</text>
              <view>
                <text class="section-label">Members · {{ team.member_count }}/{{ maximum }}</text>
                <view v-for="member in team.members" :key="member.membership_id" class="student-row">
                  <view class="student-avatar">{{ member.name.slice(0, 1).toUpperCase() }}</view>
                  <view class="student-copy"><text class="student-name">{{ member.name }}{{ member.student_id === team.leader_student_id ? ' · Leader' : '' }}</text><text class="field-hint">{{ member.university_id }} · {{ member.department }}</text></view>
                  <up-button v-if="team.actions.can_remove_members && member.student_id !== team.leader_student_id" size="mini" type="primary" plain :custom-style="{ width: 'auto', margin: '0' }" :disabled="!editable" @click="act(`members/${member.student_id}/remove`, `Remove ${member.name} from this team?`, member.student_id)">Remove</up-button>
                </view>
              </view>
            </template>
            <template v-else>
              <text v-if="state.latest_ended" class="notice">Previous membership: {{ teamOutcomeText(state.latest_ended.end_reason) }} {{ state.latest_ended.ended_at ? format(state.latest_ended.ended_at) : '' }}</text>
              <text v-if="!state.can_create_team" class="field-hint">Team creation is currently unavailable.</text>
              <view v-else class="form-field"><text class="section-label">Team name</text><up-input v-model="name" :disabled="!editable" :maxlength="100" placeholder="Give your team a name" border="surround" clearable /></view>
            </template>
            <view v-if="canSelect" class="selection">
              <text class="section-label">{{ team ? 'Add members' : 'Choose members' }}</text>
              <text class="field-hint">{{ team ? 'Current and selected members' : 'You are included as the team leader' }} · {{ selectedCount }}/{{ maximum }}</text>
              <up-input v-model="query" :disabled="!editable" placeholder="Search name or university ID" prefixIcon="search" border="surround" clearable />
              <view v-if="searching" class="search-state"><up-loading-icon mode="circle" /><text>Searching…</text></view>
              <text v-else-if="searchError" class="notice notice-error">{{ searchError }}</text>
              <text v-else-if="query.trim().length < 2" class="field-hint">Enter at least 2 characters to search students.</text>
              <text v-else-if="!candidates.length" class="field-hint">No students found.</text>
              <view v-for="candidate in candidates" :key="candidate.student_id" class="student-row" :class="{ unavailable: !candidate.selectable }" @click="select(candidate)">
                <view class="student-avatar">{{ candidate.name.slice(0, 1).toUpperCase() }}</view>
                <view class="student-copy"><text class="student-name">{{ candidate.name }}</text><text class="field-hint">{{ candidate.university_id }} · {{ candidate.department }}</text></view>
                <text v-if="!candidate.selectable" class="field-hint">Unavailable</text>
                <up-icon v-else-if="selected.some(s => s.student_id === candidate.student_id)" name="checkmark-circle-fill" color="#E63946" size="22" />
                <up-icon v-else-if="editable && selectedCount < maximum" name="plus-circle" color="#E63946" size="22" />
              </view>
              <view v-if="selected.length" class="selected-members">
                <text class="section-label">Selected · {{ selected.length }}</text>
                <view v-for="candidate in selected" :key="candidate.student_id" class="student-row">
                  <view class="student-copy"><text class="student-name">{{ candidate.name }}</text><text class="field-hint">{{ candidate.university_id }}</text></view>
                  <up-button size="mini" plain type="primary" :custom-style="{ width: 'auto', margin: '0' }" :disabled="!editable" @click="selected = selected.filter(s => s.student_id !== candidate.student_id)">Remove</up-button>
                </view>
              </view>
              <text class="notice">Selected students are registered immediately when you submit. No invitation or acceptance is needed.</text>
            </view>
            <view v-if="team && (team.actions.can_leave || team.actions.can_withdraw_team)" class="team-actions">
              <up-button v-if="team.actions.can_leave" type="primary" plain :disabled="!editable" @click="act('leave', 'Leave this team? It may become incomplete and enter a limited grace period.')">Leave team</up-button>
              <up-button v-if="team.actions.can_withdraw_team" type="primary" plain :disabled="!editable" @click="act('withdraw', 'Withdraw the whole team and end every member’s registration?')">Withdraw whole team</up-button>
            </view>
            <up-button size="small" :loading="refreshing" :disabled="busy || refreshing" :custom-style="{ border: '0', color: '#666666', background: 'transparent' }" @click="refresh(true)">Refresh team status</up-button>
          </template>
        </view>
      </scroll-view>
      <view v-if="canSelect" class="sheet-footer">
        <up-button v-if="team?.actions.can_add_members" :custom-style="primaryButtonStyle" :loading="busy" :disabled="!editable || !selected.length" @click="act('members', 'Add the selected students as members immediately?')">Add selected members</up-button>
        <up-button v-else-if="state?.can_create_team" :custom-style="primaryButtonStyle" :loading="busy" :disabled="!editable || !name.trim() || selectedCount < (activity.team_size_min ?? 1)" @click="create">Create team</up-button>
      </view>
    </view>
  </up-popup>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.team-sheet { font-family: $font-family; color: $text-primary; background: $surface; border-radius: 24rpx 24rpx 0 0; padding: 28rpx 0 calc(24rpx + env(safe-area-inset-bottom)); }
.team-sheet :deep(.u-button) { font-family: $font-family; }
.sheet-handle { width: 70rpx; height: 8rpx; border-radius: $radius-full; background: $border; margin: 0 auto 22rpx; }
.sheet-title-row { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; padding: 0 32rpx 24rpx; }
.sheet-title { display: block; font-size: 34rpx; font-weight: 800; }
.sheet-scroll { height: 55vh; }
.sheet-content { padding: 0 32rpx; display: flex; flex-direction: column; gap: $spacing-md; }
.field-hint { display: block; margin-top: 6rpx; color: $text-secondary; font-size: $label-bold-size; line-height: 1.6; }
.team-overview { padding: $spacing-md; border-radius: $radius-md; background: $surface-container-low; }
.team-heading { display: flex; align-items: center; flex-wrap: wrap; gap: $spacing-xs; margin-bottom: $spacing-xs; }
.team-name { font-size: $h3-size; font-weight: $h3-weight; word-break: break-word; }
.status-badge { padding: 6rpx 14rpx; border-radius: $radius; background: rgba($warning, .12); color: $warning; font-size: $label-bold-size; }
.status-badge.confirmed { background: rgba($success, .12); color: $success; }
.section-label { display: block; font-size: $body-md-size; font-weight: $label-bold-weight; }
.form-field, .selection, .team-actions { display: flex; flex-direction: column; gap: $spacing-sm; }
.student-row { display: flex; align-items: center; gap: 16rpx; padding: 20rpx 0; border-bottom: 1rpx solid $divider; }
.student-avatar { flex-shrink: 0; width: 68rpx; height: 68rpx; border-radius: $radius-full; display: flex; align-items: center; justify-content: center; background: $primary-gradient; color: $text-on-primary; font-size: 30rpx; font-weight: 800; }
.student-copy { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.student-name { display: block; font-weight: 700; font-size: $body-md-size; }
.unavailable { opacity: .55; }
.notice { display: flex; flex-direction: column; gap: $spacing-sm; background: rgba($warning, .1); padding: $spacing-sm; border-radius: $radius; font-size: $label-bold-size; line-height: 1.6; }
.notice-error { background: rgba($error, .08); color: $error; }
.search-state { min-height: 160rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: $spacing-sm; color: $text-secondary; font-size: $body-md-size; }
.sheet-footer { padding: 24rpx 32rpx 0; border-top: 1rpx solid $divider; }
</style>
