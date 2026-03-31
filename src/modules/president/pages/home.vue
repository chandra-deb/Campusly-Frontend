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

    <view class="ds-grid ds-grid--two">
      <stat-card label="Activities" :value="activityCount" hint="All org activities" />
      <stat-card label="Drafts" :value="draftCount" hint="Need setup or publish" />
      <stat-card label="Published" :value="publishedCount" hint="Visible to students" accent />
      <stat-card label="Volunteer" :value="presidentOrg ? 'Ready' : 'Blocked'" hint="Quick access available" />
    </view>

    <app-card variant="elevated" padding="md">
      <view class="ds-page-stack">
        <app-button variant="primary" size="lg" :block="true" @click="openActivities">Manage activities</app-button>
        <app-button variant="secondary" size="lg" :block="true" @click="openBuilder">Create activity</app-button>
        <app-button variant="ghost" size="lg" :block="true" @click="openVolunteer">Volunteer quick access</app-button>
      </view>
    </app-card>

    <state-banner tone="info" title="Volunteer note" :message="volunteerHint" />
  </role-shell>
</template>
