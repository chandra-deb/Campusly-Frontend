<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivityRegistrations } from '@/app/data/api/activities.api';
import { getActivityDetailForPresident } from '@/app/data/api/president.api';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { canAdministerTeams, type ActivityDetailWithSessions } from '@/app/data/models/president.models';
import type { ActivityRegistrationsResponse } from '@/app/data/models/activity.models';
import TeamRegistrationManager from '@/modules/president/components/team-registration-manager.vue';
import IndividualRegistrationManager from '@/modules/president/components/individual-registration-manager.vue';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '@/modules/president/composables/use-president-org';

const activityId = ref<number | null>(null);
const queryParentActivityId = ref<number | null>(null);
const activityMeta = ref<ActivityDetailWithSessions | null>(null);
const presidentContext = ref(false);
const teamManager = ref<InstanceType<typeof TeamRegistrationManager> | null>(null);
const isLoading = ref(true);
const errorMessage = ref('');
const data = ref<ActivityRegistrationsResponse | null>(null);
const { load: loadPresidentOrg, org: presidentOrg, hasPower } = usePresidentOrg();
const canReview = computed(() => !presidentContext.value || hasPower('registration.review'));
const canAdministerTeamAdmin = computed(
  () => presidentContext.value && canAdministerTeams(presidentOrg.value),
);
const teamParentActivityId = computed(() =>
  activityMeta.value?.parent_activity_id ?? queryParentActivityId.value ?? null,
);
const teamSessions = computed(() => activityMeta.value?.sessions ?? []);

function parseActivityId(query: Record<string, unknown>): number | null {
  const raw = query.activityId ?? query.id;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw > 0 ? raw : null;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

async function loadActivityMeta() {
  const id = activityId.value;
  if (!id) return;
  try {
    const detail = await getActivityDetailForPresident(id);
    if (activityId.value === id) activityMeta.value = detail;
  } catch {
    // Roster and review still work without optional activity metadata.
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
    if (presidentContext.value || data.value?.registration_mode === 'TEAM') void loadActivityMeta();
  } catch (error) {
    if (presidentContext.value && await handlePresidentApiError(error)) return;
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load registrations';
  } finally {
    isLoading.value = false;
  }
}

function handleRefresh() {
  void Promise.all([loadRegistrations(false), teamManager.value?.reload()]).finally(() => {
    uni.stopPullDownRefresh();
  });
}

function openHostActivity(hostActivityId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${hostActivityId}`,
  });
}

onLoad(async (query = {}) => {
  presidentContext.value = query.context === 'president';
  if (presidentContext.value && !await loadPresidentOrg()) {
    bounceOutOfPresidentArea();
    return;
  }

  const parsed = parseActivityId(query as Record<string, unknown>);
  activityId.value = parsed;
  const parentRaw = (query as Record<string, unknown>).parentActivityId;
  const parsedParent = parentRaw === undefined || parentRaw === null ? NaN : Number(parentRaw);
  queryParentActivityId.value = Number.isFinite(parsedParent) && parsedParent > 0 ? parsedParent : null;
  if (!parsed) {
    isLoading.value = false;
    errorMessage.value = 'Missing activity id';
    return;
  }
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

    <view v-else-if="!isLoading && data && activityId" class="content-wrap">
      <IndividualRegistrationManager
        :activity-id="activityId"
        :summary="data"
        :can-review="canReview"
        :president-context="presidentContext"
        :organization-id="presidentOrg?.orgId ?? null"
        :activity-status="activityMeta?.status ?? null"
        :requires-approval="activityMeta?.requires_approval ?? null"
        @changed="loadRegistrations(false)"
        @refresh="loadRegistrations(false)"
      />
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

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  min-width: 0;
}
</style>
