<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import type { Team, TeamCandidate, TeamEvent, TeamAdminAction } from '@/app/data/models/team.models';
import {
  ambiguousTeamFailure, getTeam, getTeamEvents, getActivityTeamEvents, getTeams,
  prepareTeamAdminMutation, searchTeamCandidates, submitTeamMutation, type TeamMutation,
} from '@/app/data/api/teams.api';
import type { ActivityRegistrationsResponse } from '@/app/data/models/activity.models';
const props = defineProps<{ activityId: number; summary?: ActivityRegistrationsResponse }>();
const emit = defineEmits<{ changed: [] }>();
const showSheet = ref(false);
const sheetTab = ref<'roster' | 'manage' | 'history'>('roster');
const activityHistory = ref(false);
const operation = ref<TeamAdminAction['action']>('add_member');
const searching = ref(false);
const searchError = ref('');
const statusLabels: Record<string, string> = { CONFIRMED: 'Confirmed', GRACE: 'Needs members', WAITLISTED: 'Waitlisted', WITHDRAWN: 'Withdrawn', CANCELLED: 'Cancelled', EXPIRED: 'Expired' };
const teams = ref<Team[]>([]);
const cursor = ref<number | null>(null);
const status = ref('');
const statuses = ['', 'CONFIRMED', 'GRACE', 'WAITLISTED', 'WITHDRAWN', 'CANCELLED', 'EXPIRED'];
const busy = ref(false);
const error = ref('');
const success = ref('');
const selectedTeam = ref<Team | null>(null);
const reason = ref('');
const memberId = ref<number | null>(null);
const selected = ref<TeamCandidate[]>([]);
const query = ref('');
const candidates = ref<TeamCandidate[]>([]);
const removeOldLeader = ref(false);
const underMinimum = ref(0);
const minimumOptions = computed(() => [
  { value: 0, label: selectedTeam.value?.membership_locked ? 'Reject if below minimum' : 'Use grace if below minimum' },
  ...(selectedTeam.value?.membership_locked ? [{ value: 1, label: 'Retain place with an audited waiver' }] : []),
  { value: 2, label: 'Cancel the team if below minimum' },
]);
const events = ref<TeamEvent[]>([]);
const eventCursor = ref<number | null>(null);
const auditScope = ref<'team' | 'activity'>('team');
const auditLoaded = ref(false);
const pending = ref<TeamMutation | null>(null);
let searchSequence = 0;
const format = (value: string) => new Date(value).toLocaleString();
const active = (team: Team) => ['CONFIRMED', 'GRACE', 'WAITLISTED'].includes(team.status);

const operations = computed(() => {
  const team = selectedTeam.value;
  if (!team) return [];
  if (!active(team)) return [{ value: 'reinstate_team' as const, label: 'Reinstate team' }];
  return [
    { value: 'add_member' as const, label: 'Add members' },
    { value: 'remove_member' as const, label: 'Remove member' },
    { value: 'replace_leader' as const, label: 'Replace leader' },
    ...(team.status === 'WAITLISTED' && !team.membership_locked ? [{ value: 'confirm_team' as const, label: 'Confirm waiting team' }] : []),
    { value: 'cancel_team' as const, label: 'Cancel team' },
  ];
});
const needsCandidates = computed(() => ['add_member', 'replace_leader', 'reinstate_team'].includes(operation.value));
const memberOptions = computed(() => {
  if (!selectedTeam.value) return [];
  if (operation.value === 'reinstate_team') return selected.value;
  return operation.value === 'replace_leader' ? [...selectedTeam.value.members, ...selected.value] : selectedTeam.value.members;
});
const needsMember = computed(() => ['remove_member', 'replace_leader', 'reinstate_team'].includes(operation.value));
const needsMinimumPolicy = computed(() => ['remove_member', 'replace_leader'].includes(operation.value));
const formDisabled = computed(() => busy.value || Boolean(pending.value));
const canSubmit = computed(() => {
  const team = selectedTeam.value;
  if (!team?.actions.can_administer || !operations.value.some(item => item.value === operation.value) || formDisabled.value || !reason.value.trim()) return false;
  if (needsMember.value && !memberOptions.value.some(m => m.student_id === memberId.value)) return false;
  if (operation.value === 'add_member') return selected.value.length > 0 && team.member_count + selected.value.length <= team.team_size_max;
  if (operation.value === 'reinstate_team') return selected.value.length >= team.team_size_min && selected.value.length <= team.team_size_max;
  if (operation.value === 'confirm_team') return team.complete;
  return true;
});
const actionLabel = computed(() => operations.value.find(item => item.value === operation.value)?.label ?? 'Save changes');
const primaryStyle = { height: '96rpx', borderRadius: '24rpx', background: '#E63946', color: '#ffffff', border: '0', fontSize: '30rpx', fontWeight: '700' };
function chooseOperation(index: number) {
  if (formDisabled.value) return;
  operation.value = operations.value[index].value;
  memberId.value = null; selected.value = []; query.value = ''; candidates.value = []; removeOldLeader.value = false; underMinimum.value = 0;
}
async function applyAction() {
  if (!canSubmit.value || !selectedTeam.value) return;
  let action: TeamAdminAction;
  switch (operation.value) {
    case 'add_member': action = { action: 'add_member', student_ids: selected.value.map(s => s.student_id) }; break;
    case 'remove_member': action = { action: 'remove_member', student_id: memberId.value!, ...minimumPolicy() }; break;
    case 'replace_leader': action = { action: 'replace_leader', leader_student_id: memberId.value!, remove_old_leader: removeOldLeader.value, ...minimumPolicy() }; break;
    case 'reinstate_team': action = { action: 'reinstate_team', member_student_ids: selected.value.map(s => s.student_id), leader_student_id: memberId.value! }; break;
    default: action = { action: operation.value }; break;
  }
  const confirmed = await new Promise<boolean>(resolve => uni.showModal({ title: actionLabel.value, content: `${actionLabel.value} for ${selectedTeam.value!.name}? Your reason will be saved in the team history.`, confirmColor: '#E63946', success: result => resolve(result.confirm), fail: () => resolve(false) }));
  if (confirmed) await submit(action);
}
function filterTeams(value: string) { if (!busy.value && !pending.value) { status.value = value; void load(); } }
function closeSheet() { if (!busy.value) showSheet.value = false; }
async function openHistory(scope: 'team' | 'activity') {
  if (busy.value) return;
  activityHistory.value = scope === 'activity';
  showSheet.value = true;
  sheetTab.value = 'history';
  auditLoaded.value = false; events.value = []; eventCursor.value = null;
  await history(false, scope);
}
async function refresh() {
  if (busy.value) return;
  await load();
  emit('changed');
}
defineExpose({ reload: load });
async function load(append = false, preserveError = false) {
  if (busy.value) return;
  busy.value = true;
  if (!preserveError) error.value = '';
  try {
    const page = await getTeams(props.activityId, append ? cursor.value ?? 0 : 0, status.value);
    teams.value = append ? [...teams.value, ...page.teams] : page.teams;
    cursor.value = page.next_cursor;
  } catch (e) { error.value = e instanceof Error ? e.message : 'Could not load teams'; }
  finally { busy.value = false; }
}
function open(team: Team) {
  if (busy.value) return;
  if (pending.value) { showSheet.value = true; return; }
  showSheet.value = true; sheetTab.value = 'roster'; activityHistory.value = false; success.value = ''; error.value = '';
  operation.value = active(team) ? 'add_member' : 'reinstate_team'; removeOldLeader.value = false;
  selectedTeam.value = team; reason.value = ''; selected.value = []; query.value = ''; candidates.value = [];
  memberId.value = null; auditScope.value = 'team'; auditLoaded.value = false; events.value = []; eventCursor.value = null; underMinimum.value = 0;
}
watch(query, async (q, _, cleanup) => {
  const sequence = ++searchSequence;
  candidates.value = []; searchError.value = ''; searching.value = false;
  if (q.trim().length < 2 || !needsCandidates.value || formDisabled.value) return;
  searching.value = true;
  const timer = setTimeout(async () => {
    try {
      const results = await searchTeamCandidates(props.activityId, q.trim());
      if (searchSequence === sequence) candidates.value = results;
    } catch (e) { if (searchSequence === sequence) searchError.value = e instanceof Error ? e.message : 'Search failed'; }
    finally { if (searchSequence === sequence) searching.value = false; }
  }, 300);
  cleanup(() => { clearTimeout(timer); searchSequence++; });
});
function select(candidate: TeamCandidate) {
  if (!candidate.selectable || formDisabled.value || (operation.value !== 'reinstate_team' && selectedTeam.value?.members.some(m => m.student_id === candidate.student_id)) || selected.value.length >= (selectedTeam.value?.team_size_max ?? 0) - (operation.value === 'add_member' ? selectedTeam.value?.member_count ?? 0 : 0) || selected.value.some(s => s.student_id === candidate.student_id)) return;
  selected.value.push(candidate);
}
async function submit(action: TeamAdminAction) {
  const team = selectedTeam.value;
  if (!team || !reason.value.trim() || busy.value || pending.value) return;
  pending.value = prepareTeamAdminMutation(props.activityId, team, reason.value, action);
  await send();
}
async function send() {
  if (!pending.value || busy.value) return;
  busy.value = true; error.value = ''; success.value = '';
  try {
    selectedTeam.value = await submitTeamMutation(pending.value);
    pending.value = null;
    success.value = 'Team updated. Your reason was saved in its audit history.';
    selected.value = []; query.value = ''; memberId.value = null; sheetTab.value = 'roster';
    operation.value = active(selectedTeam.value) ? 'add_member' : 'reinstate_team';
    auditLoaded.value = false; events.value = [];
    emit('changed');
  } catch (e) { error.value = e instanceof Error ? e.message : 'Action failed'; if (!ambiguousTeamFailure(e)) pending.value = null; }
  finally {
    if (selectedTeam.value) {
      try { selectedTeam.value = await getTeam(props.activityId, selectedTeam.value.team_id); } catch { /* Keep the last known roster so a failed action remains reviewable. */ }
    }
    busy.value = false;
    await load(false, true);
  }
}
function minimumPolicy() { return { retain_confirmed_under_minimum: underMinimum.value === 1, cancel_if_under_minimum: underMinimum.value === 2 }; }
async function history(append = false, scope: 'team' | 'activity' = auditScope.value) {
  if ((scope === 'team' && !selectedTeam.value) || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const cursor = append ? eventCursor.value ?? undefined : undefined;
    const page = scope === 'activity' ? await getActivityTeamEvents(props.activityId, cursor) : await getTeamEvents(props.activityId, selectedTeam.value!.team_id, cursor);
    auditScope.value = scope; auditLoaded.value = true;
    events.value = append ? [...events.value, ...page.events] : page.events; eventCursor.value = page.next_cursor;
  } catch (e) { error.value = e instanceof Error ? e.message : 'Could not load audit history'; }
  finally { busy.value = false; }
}
onMounted(() => void load());
onShow(() => { if (!busy.value && teams.value.length) void load(); });
</script>
<template>
  <view class="manager">
    <view class="page-heading">
      <view class="heading-copy"><text class="eyebrow">ACTIVITY ROSTER</text><text class="page-title">Team registrations</text></view>
      <up-button size="small" type="primary" plain :custom-style="{ width: 'auto', margin: '0', flexShrink: '0' }" :disabled="busy || !!pending" @click="openHistory('activity')">History</up-button>
    </view>

    <view class="summary-card">
      <text class="summary-title">{{ summary?.activity_title || teams[0]?.activity_title || 'Activity teams' }}</text>
      <view v-if="summary" class="summary-stats">
        <view><text class="stat-value">{{ summary.confirmed_team_count ?? 0 }}<text class="stat-limit"> / {{ summary.max_teams ?? '∞' }}</text></text><text class="hint">Confirmed teams</text></view>
        <view><text class="stat-value">{{ summary.waitlisted_team_count ?? 0 }}</text><text class="hint">Waiting teams</text></view>
        <view><text class="stat-value">{{ summary.registered_member_count ?? 0 }}</text><text class="hint">Members</text></view>
      </view>
      <text class="hint">{{ summary?.team_size_min && summary?.team_size_max ? `${summary.team_size_min}–${summary.team_size_max} members per team` : 'Manage registrations by team' }}</text>
    </view>

    <scroll-view scroll-x class="status-tabs">
      <view class="tabs-row">
        <view v-for="value in statuses" :key="value" class="status-tab" :class="{ selected: status === value }" role="button" :aria-label="value ? statusLabels[value] : 'All teams'" @click="filterTeams(value)">{{ value ? statusLabels[value] : 'All teams' }}</view>
      </view>
    </scroll-view>
    <view class="list-toolbar"><text class="hint">{{ teams.length }} {{ teams.length === 1 ? 'team' : 'teams' }} shown{{ cursor ? ' · More available' : '' }}</text><up-button size="mini" plain :loading="busy && !showSheet" :disabled="busy" :custom-style="{ width: 'auto', margin: '0' }" @click="refresh">Refresh</up-button></view>
    <view v-if="error && !showSheet" class="notice error" role="alert">{{ error }}<up-button size="small" plain @click="load()">Try again</up-button></view>
    <view v-if="pending && !showSheet" class="notice"><text>An update needs confirmation. Reopen the team to retry the same action.</text><up-button size="small" @click="showSheet = true">Open team</up-button></view>
    <view v-if="busy && !teams.length" class="empty-state"><up-loading-icon mode="circle" /><text class="hint">Loading teams…</text></view>
    <view v-for="team in teams" :key="team.team_id" class="team-card" role="button" :aria-label="`View ${team.name}`" @click="open(team)">
      <view class="avatar">{{ team.name.slice(0, 1).toUpperCase() }}</view>
      <view class="team-copy">
        <view class="name-row"><text class="team-name">{{ team.name }}</text><text class="badge" :class="`badge-${team.status.toLowerCase()}`">{{ statusLabels[team.status] }}</text></view>
        <text class="hint">{{ team.members.find(member => member.student_id === team.leader_student_id)?.name || 'No leader assigned' }} · {{ team.member_count }} {{ team.member_count === 1 ? 'member' : 'members' }}</text>
        <text v-if="team.status === 'GRACE' && team.grace_expires_at" class="warning-copy">Add members by {{ format(team.grace_expires_at) }}</text>
        <text v-else-if="team.status === 'WAITLISTED'" class="hint">Queue #{{ team.queue_position ?? '—' }} · {{ team.promotion_eligible ? 'Eligible for a place' : 'Needs members' }}</text>
      </view>
      <up-icon name="arrow-right" color="#999999" size="16" />
    </view>
    <view v-if="!busy && !error && !teams.length" class="empty-state"><up-empty mode="list" :text="status ? `No ${statusLabels[status].toLowerCase()} teams` : 'No teams yet'" /></view>
    <up-button v-if="cursor !== null" type="primary" plain :loading="busy" :disabled="busy" @click="load(true)">Load more teams</up-button>

    <!-- Native uni confirmations and toasts use z-index 999 on H5. -->
    <up-popup v-model:show="showSheet" mode="bottom" round="24" :z-index="990" :close-on-click-overlay="!busy" :safe-area-inset-bottom="false">
      <view class="team-sheet">
        <view class="sheet-handle" />
        <view class="sheet-heading"><view class="heading-copy"><text class="sheet-title">{{ activityHistory ? 'Activity history' : selectedTeam?.name }}</text><text v-if="selectedTeam && !activityHistory" class="hint">{{ statusLabels[selectedTeam.status] }} · {{ selectedTeam.member_count }} members</text></view><up-button :disabled="busy" :custom-style="{ width: '64rpx', height: '64rpx', margin: '0', border: '0' }" aria-label="Close team details" @click="closeSheet"><up-icon name="close" size="20" /></up-button></view>
        <view v-if="!activityHistory && selectedTeam" class="sheet-tabs">
          <view class="sheet-tab" :class="{ active: sheetTab === 'roster' }" @click="sheetTab = 'roster'">Members</view>
          <view v-if="selectedTeam.actions.can_administer" class="sheet-tab" :class="{ active: sheetTab === 'manage' }" @click="sheetTab = 'manage'">Manage</view>
          <view class="sheet-tab" :class="{ active: sheetTab === 'history' }" @click="openHistory('team')">History</view>
        </view>
        <scroll-view scroll-y class="sheet-scroll">
          <view class="sheet-content">
            <view v-if="error" class="notice error" role="alert">{{ error }}</view>
            <view v-if="success" class="notice success">{{ success }}</view>
            <view v-if="pending" class="notice"><text>The result is uncertain. Retry the same action to retrieve its result safely.</text><up-button type="primary" :loading="busy" :disabled="busy" @click="send">Retry same action</up-button></view>
            <template v-if="activityHistory || sheetTab === 'history'">
              <view v-if="busy" class="empty-state"><up-loading-icon mode="circle" /><text class="hint">Loading history…</text></view>
              <view v-else-if="!auditLoaded" class="empty-state"><up-button plain @click="history(false, activityHistory ? 'activity' : 'team')">Retry history</up-button></view>
              <text v-else-if="!events.length" class="hint">No history yet.</text>
              <view v-for="event in events" :key="event.id" class="history-entry"><text class="section-label">{{ event.event_type.toLowerCase().replaceAll('_', ' ') }}</text><text class="hint">{{ event.team_id === null ? 'Activity' : `Team #${event.team_id}` }} · {{ event.actor_snapshot.name || event.actor_snapshot.origin || 'System' }}</text><text class="hint">Effective {{ format(event.effective_at) }}</text><text class="hint">Recorded {{ format(event.recorded_at) }}</text><text v-if="event.reason" class="history-reason">{{ event.reason }}</text></view>
              <up-button v-if="eventCursor !== null" plain :disabled="busy" @click="history(true)">Load more history</up-button>
            </template>
            <template v-else-if="selectedTeam && sheetTab === 'roster'">
              <view class="roster-summary"><text class="section-label">{{ selectedTeam.member_count }} / {{ selectedTeam.team_size_max }} members</text><text class="hint">Minimum {{ selectedTeam.team_size_min }} · {{ selectedTeam.complete ? 'Complete roster' : 'Incomplete roster' }}</text><text class="hint">Membership {{ selectedTeam.membership_locked ? 'locked' : `deadline: ${format(selectedTeam.withdrawal_deadline)}` }}</text></view>
              <text v-if="selectedTeam.status === 'GRACE' && selectedTeam.grace_expires_at" class="notice">Add members by {{ format(selectedTeam.grace_expires_at) }} to keep the confirmed place.</text>
              <text v-if="selectedTeam.minimum_size_waiver_event_id" class="notice">An organizer approved this team below the usual minimum size.</text>
              <view v-for="member in selectedTeam.members" :key="member.membership_id" class="student-row"><view class="avatar">{{ member.name.slice(0, 1).toUpperCase() }}</view><view class="team-copy"><text class="section-label">{{ member.name }}</text><text class="hint">{{ member.university_id }} · {{ member.department }}</text></view><text v-if="member.student_id === selectedTeam.leader_student_id" class="badge badge-confirmed">Leader</text></view>
              <text v-if="!selectedTeam.members.length" class="hint">No current members.</text>
            </template>
            <template v-else-if="selectedTeam && selectedTeam.actions.can_administer && sheetTab === 'manage'">
              <text v-if="selectedTeam.membership_locked" class="notice">Membership is locked. Organizer changes are recorded as overrides.</text>
              <view class="form-field"><text class="section-label">Action</text><picker :disabled="formDisabled" :value="operations.findIndex(item => item.value === operation)" :range="operations.map(item => item.label)" @change="chooseOperation(Number($event.detail.value))"><view class="picker-field"><text>{{ actionLabel }}</text><up-icon name="arrow-down" size="14" /></view></picker></view>
              <text v-if="operation === 'cancel_team'" class="notice error">Cancelling ends the registration of every member in this team.</text>
              <text v-if="operation === 'confirm_team'" class="notice">A complete roster and a free confirmed team place are required.</text>
              <text v-if="operation === 'reinstate_team'" class="notice">Select a complete new roster and its leader. A free confirmed team place is required.</text>
              <view v-if="needsCandidates" class="form-field">
                <text class="section-label">{{ operation === 'replace_leader' ? 'Find a new leader (optional)' : 'Choose members' }}</text>
                <up-input v-model="query" :disabled="formDisabled" placeholder="Search name or student ID" prefixIcon="search" border="surround" clearable />
                <text v-if="searching" class="hint">Searching…</text><text v-else-if="searchError" class="error hint">{{ searchError }}</text><text v-else-if="query.trim().length < 2" class="hint">Enter at least 2 characters to search.</text><text v-else-if="!candidates.length" class="hint">No students found.</text>
                <view v-for="candidate in candidates" :key="candidate.student_id" class="student-row" @click="select(candidate)"><view class="team-copy"><text class="section-label">{{ candidate.name }}</text><text class="hint">{{ candidate.university_id }} · {{ candidate.department }}</text></view><text v-if="!candidate.selectable" class="hint">Unavailable</text><up-icon v-else :name="selected.some(s => s.student_id === candidate.student_id) ? 'checkmark-circle-fill' : 'plus-circle'" color="#E63946" size="22" /></view>
                <text v-if="selected.length" class="section-label">Selected · {{ selected.length }}</text>
                <view v-for="candidate in selected" :key="candidate.student_id" class="student-row"><view class="team-copy"><text class="section-label">{{ candidate.name }}</text><text class="hint">{{ candidate.university_id }}</text></view><up-button size="mini" type="primary" plain :disabled="formDisabled" :custom-style="{ width: 'auto', margin: '0' }" @click="selected = selected.filter(s => s.student_id !== candidate.student_id)">Remove</up-button></view>
              </view>
              <view v-if="needsMember" class="form-field"><text class="section-label">{{ operation === 'remove_member' ? 'Member to remove' : 'Team leader' }}</text><picker :disabled="formDisabled || !memberOptions.length" :range="memberOptions.map(m => `${m.name} · ${m.university_id}`)" @change="memberId = memberOptions[Number($event.detail.value)]?.student_id ?? null"><view class="picker-field"><text>{{ memberOptions.find(m => m.student_id === memberId)?.name || 'Choose a student' }}</text><up-icon name="arrow-down" size="14" /></view></picker></view>
              <view v-if="operation === 'replace_leader'" class="switch-row"><text class="hint">Remove the previous leader from the team</text><up-switch v-model="removeOldLeader" :disabled="formDisabled" active-color="#E63946" /></view>
              <view v-if="needsMinimumPolicy" class="form-field"><text class="section-label">If the roster falls below minimum</text><picker :disabled="formDisabled" :range="minimumOptions.map(option => option.label)" @change="underMinimum = minimumOptions[Number($event.detail.value)].value"><view class="picker-field"><text>{{ minimumOptions.find(option => option.value === underMinimum)?.label }}</text><up-icon name="arrow-down" size="14" /></view></picker></view>
              <view class="form-field"><text class="section-label">Reason for this change</text><up-textarea v-model="reason" :maxlength="1000" :disabled="formDisabled" placeholder="Explain why this change is needed" count /><text class="hint">Required. Saved in the team history.</text></view>
            </template>
          </view>
        </scroll-view>
        <view v-if="!activityHistory && selectedTeam?.actions.can_administer && sheetTab !== 'history'" class="sheet-footer"><up-button v-if="sheetTab === 'roster'" :custom-style="primaryStyle" :disabled="formDisabled" @click="sheetTab = 'manage'">Manage team</up-button><up-button v-else :custom-style="primaryStyle" :disabled="!canSubmit" :loading="busy" @click="applyAction">{{ actionLabel }}</up-button></view>
      </view>
    </up-popup>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.manager { font-family: $font-family; color: $text-primary; display: flex; flex-direction: column; gap: $spacing-sm; }
.manager :deep(.u-button) { font-family: $font-family; }
.page-heading, .sheet-heading, .name-row, .list-toolbar, .student-row, .switch-row, .picker-field { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; }
.heading-copy, .team-copy { display: flex; flex-direction: column; gap: 6rpx; min-width: 0; }
.team-copy { flex: 1; overflow-wrap: anywhere; }
.eyebrow { font-size: $label-sm-size; font-weight: $label-bold-weight; letter-spacing: 1.5rpx; color: $text-secondary; }
.page-title { font-size: $h2-size; font-weight: $h3-weight; }
.summary-card, .team-card { background: $surface; border-radius: $radius-lg; box-shadow: $shadow-ambient; padding: $spacing-md; }
.summary-title { display: block; font-size: $body-lg-size; font-weight: $h3-weight; }
.summary-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: $spacing-xs; margin: $spacing-md 0; }
.stat-value { display: block; font-size: $h2-size; font-weight: $h3-weight; }
.stat-limit { font-size: $body-md-size; font-weight: $body-md-weight; color: $text-secondary; }
.hint { display: block; font-size: $label-bold-size; line-height: 1.6; color: $text-secondary; }
.tabs-row { display: flex; gap: $spacing-xs; padding: $spacing-xs; background: $surface; border-radius: $radius-lg; width: max-content; }
.status-tab { flex-shrink: 0; padding: $spacing-xs $spacing-sm; border: 1px solid $border; border-radius: $radius-md; font-size: $label-bold-size; color: $text-secondary; }
.status-tab.selected { background: $sunset-gradient; color: $text-on-primary; border-color: transparent; }
.team-card { display: flex; gap: $spacing-sm; align-items: center; border: 1px solid $border; }
.avatar { width: 72rpx; height: 72rpx; flex-shrink: 0; border-radius: $radius-full; background: rgba($primary, .1); border: 1px solid rgba($primary, .3); color: $primary; display: flex; align-items: center; justify-content: center; font-size: $body-lg-size; font-weight: $h3-weight; }
.team-name { font-size: $body-lg-size; font-weight: $h3-weight; flex: 1; min-width: 0; }
.name-row { flex-wrap: wrap; }
.badge { flex-shrink: 0; padding: 4rpx 12rpx; border-radius: $radius-full; background: $surface-container-low; color: $text-secondary; font-size: $label-sm-size; font-weight: $label-bold-weight; }
.badge-confirmed { background: rgba($success, .1); color: #166534; }
.badge-grace, .badge-waitlisted { background: rgba($warning, .1); color: #92400e; }
.warning-copy { font-size: $label-bold-size; color: #92400e; }
.empty-state { padding: $spacing-xl 0; display: flex; flex-direction: column; align-items: center; gap: $spacing-sm; }
.team-sheet { background: $surface; border-radius: 24rpx 24rpx 0 0; padding: 28rpx 0 calc(24rpx + env(safe-area-inset-bottom)); }
.sheet-handle { width: 70rpx; height: 8rpx; border-radius: $radius-full; background: $border; margin: 0 auto 22rpx; }
.sheet-heading { padding: 0 32rpx 24rpx; }
.sheet-title { font-size: 34rpx; font-weight: 800; overflow-wrap: anywhere; }
.sheet-tabs { display: flex; gap: $spacing-xs; margin: 0 32rpx 24rpx; padding: 8rpx; border-radius: $radius-md; background: $surface-container-low; }
.sheet-tab { flex: 1; text-align: center; padding: 16rpx 8rpx; font-size: $body-md-size; color: $text-secondary; border-radius: $radius; }
.sheet-tab.active { background: $surface; color: $primary; font-weight: 700; box-shadow: $shadow-ambient; }
.sheet-scroll { height: 52vh; }
.sheet-content { display: flex; flex-direction: column; gap: $spacing-md; padding: 0 32rpx 24rpx; }
.section-label { display: block; font-size: $body-md-size; font-weight: $label-bold-weight; }
.roster-summary { padding: $spacing-md; border-radius: $radius-md; background: $surface-container-low; }
.student-row { padding: $spacing-sm 0; border-bottom: 1px solid $divider; }
.form-field { display: flex; flex-direction: column; gap: $spacing-xs; }
.picker-field { border: 1px solid $border; border-radius: $radius; padding: $spacing-sm; font-size: $body-md-size; }
.notice { display: flex; flex-direction: column; gap: $spacing-xs; background: rgba($warning, .1); border-radius: $radius; padding: $spacing-sm; font-size: $label-bold-size; line-height: 1.6; }
.error { color: #991b1b; background: rgba($error, .08); }
.success { color: #166534; background: rgba($success, .1); }
.history-entry { border-left: 2px solid $border; padding: 0 0 $spacing-sm $spacing-sm; display: flex; flex-direction: column; gap: 6rpx; }
.history-entry .section-label { text-transform: capitalize; }
.history-reason { font-size: $body-md-size; line-height: 1.6; overflow-wrap: anywhere; }
.sheet-footer { padding: 24rpx 32rpx 0; border-top: 1px solid $divider; }
</style>
