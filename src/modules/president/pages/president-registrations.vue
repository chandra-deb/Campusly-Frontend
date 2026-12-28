<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivityRegistrations } from '@/app/data/api/activities.api';
import { getActivityDetailForPresident } from '@/app/data/api/president.api';
import { downloadCsv } from '@/app/core/utils/csv';
import { canAdministerTeams, type ActivityDetailWithSessions } from '@/app/data/models/president.models';
import type {
  ActivityRegistrationInfo,
  ActivityRegistrationsResponse,
  ActivityWaitlistInfo,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import TeamRegistrationManager from '../components/team-registration-manager.vue';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '../composables/use-president-org';

type TabKey = 'PENDING_APPROVAL' | 'REGISTERED' | 'REJECTED' | 'WITHDRAWN' | 'WAITLIST' | 'ALL';
type DisplayRow =
  | { kind: 'registration'; data: ActivityRegistrationInfo }
  | { kind: 'waitlist'; data: ActivityWaitlistInfo };

const { load, org, hasPower } = usePresidentOrg();
const canReview = computed(() => hasPower('registration.review'));
const canAdministerTeamAdmin = computed(() => canAdministerTeams(org.value));
const teamManager = ref<InstanceType<typeof TeamRegistrationManager> | null>(null);
const activityId = ref<number | null>(null);
const queryParentActivityId = ref<number | null>(null);
const activityMeta = ref<ActivityDetailWithSessions | null>(null);
const teamParentActivityId = computed(() =>
  activityMeta.value?.parent_activity_id ?? queryParentActivityId.value ?? null,
);
const teamSessions = computed(() => activityMeta.value?.sessions ?? []);
const data = ref<ActivityRegistrationsResponse | null>(null);
const isLoading = ref(true);
const errorMessage = ref('');
const activeTab = ref<TabKey>('REGISTERED');

const registrations = computed(() => data.value?.registrations ?? []);
const waitlistEntries = computed(() => data.value?.waitlist_entries ?? []);
const pendingCount = computed(
  () => registrations.value.filter((registration) => registration.status === 'PENDING_APPROVAL').length,
);
const rejectedCount = computed(
  () => registrations.value.filter((registration) => registration.status === 'REJECTED').length,
);
const withdrawnCount = computed(
  () => data.value?.withdrawn_count ?? registrations.value.filter((registration) => registration.status === 'WITHDRAWN').length,
);

const tabs: { key: TabKey; label: string; count: number }[] = [
  { key: 'REGISTERED', label: 'Registered', get count() { return data.value?.registered_count ?? 0; } },
  { key: 'PENDING_APPROVAL', label: 'Pending', get count() { return pendingCount.value; } },
  { key: 'REJECTED', label: 'Rejected', get count() { return rejectedCount.value; } },
  { key: 'WITHDRAWN', label: 'Withdrawn', get count() { return withdrawnCount.value; } },
  { key: 'WAITLIST', label: 'Waitlist', get count() { return data.value?.waitlist_count ?? 0; } },
  {
    key: 'ALL', label: 'All',
    get count() { return registrations.value.length + waitlistEntries.value.length; },
  },
];

const filteredRows = computed<DisplayRow[]>(() => {
  if (activeTab.value === 'WAITLIST') {
    return waitlistEntries.value.map((entry) => ({ kind: 'waitlist', data: entry }));
  }

  const matchingRegistrations = activeTab.value === 'ALL'
    ? registrations.value
    : registrations.value.filter((registration) => registration.status === activeTab.value);
  const rows: DisplayRow[] = matchingRegistrations.map((registration) => ({
    kind: 'registration',
    data: registration,
  }));

  if (activeTab.value === 'ALL') {
    rows.push(...waitlistEntries.value.map((entry) => ({ kind: 'waitlist' as const, data: entry })));
  }

  return rows;
});

const emptyText = computed(() => {
  switch (activeTab.value) {
    case 'PENDING_APPROVAL': return 'No pending applications';
    case 'REGISTERED': return 'No registered students';
    case 'REJECTED': return 'No rejected applications';
    case 'WITHDRAWN': return 'No withdrawn registrations';
    case 'WAITLIST': return 'The waitlist is empty';
    default: return 'No registrations found';
  }
});

function parseActivityId(query: Record<string, unknown>): number | null {
  const raw = query.activityId ?? query.id;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function loadActivityMeta() {
  const id = activityId.value;
  if (!id) return;
  try {
    const detail = await getActivityDetailForPresident(id);
    if (activityId.value === id) activityMeta.value = detail;
  } catch {
    // Team management still works without optional session metadata.
  }
}

async function loadRegistrations(showLoading = true) {
  if (!activityId.value) {
    errorMessage.value = 'Missing activity id';
    isLoading.value = false;
    return;
  }

  if (showLoading) isLoading.value = true;
  errorMessage.value = '';
  try {
    data.value = await getActivityRegistrations(activityId.value);
    if (data.value?.registration_mode === 'TEAM') void loadActivityMeta();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      errorMessage.value = error instanceof Error ? error.message : 'Failed to load registrations';
    }
  } finally {
    isLoading.value = false;
  }
}

function handleRefresh() {
  void Promise.all([loadRegistrations(false), teamManager.value?.reload(), loadActivityMeta()]).finally(() => {
    uni.stopPullDownRefresh();
  });
}

function openReview() {
  if (!canReview.value || !activityId.value) return;
  const parentQuery = teamParentActivityId.value ? `&parentActivityId=${teamParentActivityId.value}` : '';
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.ACTIVITY_REGISTRATIONS)}?activityId=${activityId.value}&context=president${parentQuery}`,
  });
}

function openHostActivity(hostActivityId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${hostActivityId}`,
  });
}

function exportRegisteredCsv() {
  const registeredStudents = registrations.value.filter(
    (registration) => registration.status === 'REGISTERED',
  );

  if (!registeredStudents.length) {
    uni.showToast({ title: 'No registered students', icon: 'none' });
    return;
  }

  const rows = [
    ['S.No', 'Name', 'ID', 'Department'],
    ...registeredStudents.map((registration, index) => [
      index + 1,
      registration.student_name,
      registration.student_university_id,
      registration.student_department,
    ]),
  ];
  const activityName = (data.value?.activity_title || 'registered-students')
  downloadCsv(`${activityName}-registered-students`, rows);
  uni.showToast({ title: 'CSV downloaded', icon: 'success' });
}

function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length > 1) return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function avatarColor(name: string): string {
  const palette = ['#E63946', '#FF8C42', '#FFD700', '#4CAF50', '#2196F3', '#722ED1', '#13C2C2'];
  const code = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[code % palette.length] ?? '#E63946';
}

function formatTimestamp(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function statusLabel(row: DisplayRow): string {
  if (row.kind === 'waitlist') return `Waitlist #${row.data.position}`;
  switch (row.data.status) {
    case 'PENDING_APPROVAL': return 'Pending';
    case 'REGISTERED': return 'Registered';
    case 'REJECTED': return 'Rejected';
    case 'WITHDRAWN': return 'Withdrawn';
    case 'CANCELLED': return 'Cancelled';
    default: return row.data.status;
  }
}

function statusBadgeStyle(row: DisplayRow): string {
  if (row.kind === 'waitlist') return 'badge-waitlist';
  switch (row.data.status) {
    case 'PENDING_APPROVAL': return 'badge-pending';
    case 'REGISTERED': return 'badge-registered';
    case 'REJECTED': return 'badge-rejected';
    case 'WITHDRAWN': return 'badge-withdrawn';
    case 'CANCELLED': return 'badge-muted';
    default: return 'badge-muted';
  }
}

function rowTimestamp(row: DisplayRow): string {
  return row.kind === 'waitlist' ? row.data.joined_at : row.data.registered_at;
}

onLoad(async (query = {}) => {
  if (!await load()) return bounceOutOfPresidentArea();
  activityId.value = parseActivityId(query as Record<string, unknown>);
  const parentRaw = (query as Record<string, unknown>).parentActivityId;
  const parsedParent = typeof parentRaw === 'number' ? parentRaw : Number(parentRaw);
  queryParentActivityId.value = Number.isFinite(parsedParent) && parsedParent > 0 ? parsedParent : null;
  await loadRegistrations();
});

onPullDownRefresh(handleRefresh);
</script>

<template>
  <view class="page">
    <up-loading-page :loading="isLoading" loading-text="Loading registrations" />

    <view v-if="!isLoading && errorMessage && !data" class="state-card">
      <text class="state-title">Failed to load</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadRegistrations">Try Again</up-button>
    </view>

    <view v-else-if="!isLoading && data?.registration_mode === 'TEAM' && activityId" class="content-wrap">
      <TeamRegistrationManager
        ref="teamManager"
        :activity-id="activityId"
        :summary="data"
        :parent-activity-id="teamParentActivityId"
        :activity-status="activityMeta?.status ?? null"
        :sessions="teamSessions"
        :can-administer="canAdministerTeamAdmin"
        :max-teams="activityMeta?.max_teams ?? null"
        :team-size-min="activityMeta?.team_size_min ?? null"
        :team-size-max="activityMeta?.team_size_max ?? null"
        :team-grace-seconds="activityMeta?.team_grace_seconds ?? null"
        @changed="loadRegistrations(false)"
        @open-host="openHostActivity"
      />
    </view>

    <view v-else-if="!isLoading && data" class="content-wrap">
      <view class="page-heading">
        <view class="heading-copy">
          <text class="eyebrow">ACTIVITY ROSTER</text>
          <text class="page-title">Registrations</text>
        </view>
        <view class="heading-actions">
          <up-button type="success" size="small" icon="download" @click="exportRegisteredCsv">Export Registered</up-button>
          <up-button v-if="canReview" type="primary" size="small" @click="openReview">Review</up-button>
        </view>
      </view>

      <view class="stats-card">
        <view class="stats-row">
          <text class="stats-title">{{ data.activity_title || 'Activity registrations' }}</text>
          <text v-if="data.available_spots !== undefined && data.available_spots !== null" class="spots-label">
            {{ data.available_spots }} spots available
          </text>
        </view>
      </view>

      <view class="tabs-row">
        <view
          v-for="tab in tabs"
          :key="tab.key"
          class="tab-item"
          :class="{ selected: activeTab === tab.key }"
          @click="activeTab = tab.key"
        >
          <text class="tab-count">{{ tab.count }}</text>
          <text class="tab-label">{{ tab.label }}</text>
        </view>
      </view>

      <view v-if="filteredRows.length" class="list-wrap">
        <view
          v-for="row in filteredRows"
          :key="`${row.kind}-${row.data.id}`"
          class="reg-card"
          :class="{ 'reg-card-waitlist': row.kind === 'waitlist' }"
        >
          <view
            class="avatar"
            :style="{
              color: avatarColor(row.data.student_name),
              borderColor: avatarColor(row.data.student_name),
              backgroundColor: `${avatarColor(row.data.student_name)}22`,
            }"
          >
            <text>{{ avatarInitials(row.data.student_name) }}</text>
          </view>

          <view class="reg-copy">
            <view class="name-row">
              <text class="reg-name">{{ row.data.student_name }}</text>
              <view class="badge" :class="statusBadgeStyle(row)">
                <text>{{ statusLabel(row) }}</text>
              </view>
            </view>
            <view v-if="row.data.student_department" class="meta-row">
              <up-icon name="grid" size="14" color="#666666" />
              <text>{{ row.data.student_department }}</text>
            </view>
            <view v-if="row.data.student_university_id" class="meta-row">
              <up-icon name="account" size="14" color="#666666" />
              <text>{{ row.data.student_university_id }}</text>
            </view>
            <view class="meta-row">
              <up-icon name="clock" size="14" color="#666666" />
              <text class="mono">{{ formatTimestamp(rowTimestamp(row)) }}</text>
            </view>
          </view>
        </view>
      </view>

      <view v-else class="empty-wrap">
        <up-empty mode="list" :text="emptyText" />
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page {
  min-height: 100vh;
  padding: calc(#{$container-margin} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $container-margin calc(#{$container-margin} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
  box-sizing: border-box;
}

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.page-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.heading-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.heading-actions {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  flex-shrink: 0;
}

.eyebrow {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  letter-spacing: 1.5rpx;
  color: $text-secondary;
}

.page-title {
  font-family: $font-family;
  font-size: $h2-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.state-card {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.state-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.state-message {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.stats-card {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.stats-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-xs;
}

.stats-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
  flex: 1;
}

.spots-label {
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
  flex-shrink: 0;
}

.tabs-row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: $spacing-xs;
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-xs;
}

.tab-item {
  border-radius: $radius-md;
  border: 1px solid $border;
  padding: $spacing-sm $spacing-base;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.tab-item.selected {
  border-color: transparent;
  background: $sunset-gradient;
}

.tab-count {
  font-family: $font-family;
  font-size: 16px;
  font-weight: $h3-weight;
  color: $text-primary;
}

.tab-item.selected .tab-count,
.tab-item.selected .tab-label {
  color: $text-on-primary;
}

.tab-label {
  font-family: $font-family;
  font-size: 10px;
  color: $text-secondary;
}

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.reg-card {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-md;
  border: 1px solid $border;
  display: flex;
  gap: $spacing-sm;
  align-items: center;
}

.reg-card-waitlist {
  border-color: rgba($warning, 0.3);
}

.avatar {
  width: 72rpx;
  height: 72rpx;
  border-radius: $radius-full;
  border: 2px solid $primary;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $h3-weight;
  color: $primary;
  background: rgba($primary, 0.1);
  flex-shrink: 0;
}

.reg-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  min-width: 0;
}

.name-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.reg-name {
  flex: 1;
  min-width: 0;
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.badge {
  flex-shrink: 0;
  padding: 4rpx 12rpx;
  border-radius: $radius-full;
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
}

.badge-pending { background: #fff7ed; color: #c2410c; }
.badge-registered { background: #ecfdf3; color: #166534; }
.badge-rejected { background: #fef2f2; color: #991b1b; }
.badge-waitlist { background: rgba($warning, 0.1); color: #92400e; }
.badge-withdrawn { background: #f8fafc; color: $text-secondary; }
.badge-muted { background: #f8fafc; color: $text-secondary; }

.meta-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
}

.mono {
  font-family: 'Courier New', monospace;
}

.empty-wrap {
  padding: $spacing-lg 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
}
</style>
