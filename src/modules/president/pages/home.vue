<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { getActivities, getVolunteerHomeWindow } from '@/app/data/api/activities.api';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';

const authStore = useAuthStore();
const isLoading = ref(false);
const errorMessage = ref('');
const activityCount = ref(0);
const draftCount = ref(0);
const publishedCount = ref(0);
const volunteerHint = ref('');

const presidentOrg = computed(() =>
  authStore.user.value?.organization_roles.find((role) => role.role === 'PRESIDENT' && role.is_active) ?? null,
);
const workspaceStatus = computed(() => (presidentOrg.value ? 'Operational' : 'Role missing'));
const volunteerStatus = computed(() => {
  if (!presidentOrg.value) {
    return 'Blocked';
  }

  return volunteerHint.value ? 'Ready' : 'Standby';
});

async function loadDashboard() {
  if (isLoading.value) {
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    if (!authStore.user.value && authStore.isAuthenticated.value) {
      await authStore.hydrateSessionFromServer();
    }

    const orgId = presidentOrg.value?.org_id;
    if (!orgId) {
      throw new Error('No president organization was found on your account.');
    }

    const [activities, volunteerWindow] = await Promise.all([
      getActivities({ org_id: orgId, limit: 100, skip: 0 }),
      getVolunteerHomeWindow(),
    ]);

    activityCount.value = activities.length;
    draftCount.value = activities.filter((item) => item.status === 'DRAFT').length;
    publishedCount.value = activities.filter((item) => item.status === 'PUBLISHED' || item.status === 'ACTIVE').length;
    volunteerHint.value = volunteerWindow.message ?? 'Volunteer quick access is available from this workspace.';
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load president dashboard.';
  } finally {
    isLoading.value = false;
  }
}

function openActivities() {
  if (!presidentOrg.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST)}?orgId=${presidentOrg.value.org_id}`,
  });
}

function openBuilder() {
  if (!presidentOrg.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_BUILDER)}?orgId=${presidentOrg.value.org_id}`,
  });
}

function openVolunteer() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.VOLUNTEER_HOME) });
}

function switchToStudent() {
  authStore.setRoleMode('STUDENT');
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) });
}

onShow(() => {
  void loadDashboard();
});
</script>

<template>
  <role-shell
    title="President Workspace"
    :subtitle="presidentOrg ? `${presidentOrg.org_name} operations` : 'Organization workspace'"
    roleLabel="President"
    :contextLabel="presidentOrg ? `Managing ${presidentOrg.org_name}` : 'No active organization role found.'"
    :showBack="false"
  >
    <template #actions>
      <app-button variant="secondary" size="sm" @click="switchToStudent">Student view</app-button>
    </template>

    <state-banner v-if="errorMessage" tone="danger" title="Workspace unavailable" :message="errorMessage" />

    <app-card variant="featured" padding="md" class="president-hero">
      <view class="president-hero__content">
        <view class="president-hero__eyebrow">
          <view class="president-hero__eyebrow-dot" />
          <text>{{ presidentOrg ? presidentOrg.org_name : 'President access' }}</text>
        </view>
        <view class="ds-page-stack">
          <text class="president-hero__title">Run activity operations from one workspace.</text>
          <text class="president-hero__subtitle">
            Track drafts, publish faster, and keep volunteer coordination visible without switching across separate admin flows.
          </text>
        </view>
        <view class="president-hero__stats">
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Workspace</text>
            <text class="president-hero__stat-value">{{ workspaceStatus }}</text>
          </view>
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Volunteer lane</text>
            <text class="president-hero__stat-value">{{ volunteerStatus }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <view class="ds-grid ds-grid--two">
      <stat-card label="Activities" :value="activityCount" hint="All org activities" />
      <stat-card label="Drafts" :value="draftCount" hint="Need setup or publish" />
      <stat-card label="Published" :value="publishedCount" hint="Visible to students" accent />
      <stat-card label="Volunteer" :value="presidentOrg ? 'Ready' : 'Blocked'" hint="Quick access available" />
    </view>

    <view class="president-grid-three">
      <app-card variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__head">
            <view class="president-panel__title-wrap">
              <view class="president-panel__icon">
                <up-icon name="calendar" size="22" color="currentColor" />
              </view>
              <view>
                <text class="president-panel__title">Activity roster</text>
                <text class="president-panel__text">Review every draft, live activity, and registration route in one list.</text>
              </view>
            </view>
          </view>
          <app-button variant="primary" size="md" :block="true" @click="openActivities">Manage activities</app-button>
        </view>
      </app-card>

      <app-card variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__head">
            <view class="president-panel__title-wrap">
              <view class="president-panel__icon">
                <up-icon name="edit-pen" size="22" color="currentColor" />
              </view>
              <view>
                <text class="president-panel__title">Draft builder</text>
                <text class="president-panel__text">Start a new activity, add sessions, and prepare the publishing checklist.</text>
              </view>
            </view>
          </view>
          <app-button variant="secondary" size="md" :block="true" @click="openBuilder">Create activity</app-button>
        </view>
      </app-card>

      <app-card variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__head">
            <view class="president-panel__title-wrap">
              <view class="president-panel__icon">
                <up-icon name="account" size="22" color="currentColor" />
              </view>
              <view>
                <text class="president-panel__title">Volunteer lane</text>
                <text class="president-panel__text">Jump into volunteer tools when windows need hands-on attendance support.</text>
              </view>
            </view>
          </view>
          <app-button variant="ghost" size="md" :block="true" @click="openVolunteer">Volunteer quick access</app-button>
        </view>
      </app-card>
    </view>

    <app-card variant="elevated" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="clock" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Volunteer note</text>
            <text class="president-panel__text">{{ volunteerHint || 'Volunteer quick access is available from this workspace.' }}</text>
          </view>
        </view>
      </view>
    </app-card>
  </role-shell>
</template>
