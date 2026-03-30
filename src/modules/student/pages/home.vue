<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { getMyRegistrations, getParticipationHistory, getVolunteerHomeWindow } from '@/app/data/api/activities.api';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { formatPercentage } from '@/app/core/utils/formatters';

const authStore = useAuthStore();

const isLoading = ref(false);
const errorMessage = ref('');
const registeredCount = ref(0);
const waitlistCount = ref(0);
const historyCount = ref(0);
const completionRate = ref(0);
const volunteerMessage = ref('');

const studentLabel = computed(() => authStore.user.value?.student_profile?.student_id ?? authStore.user.value?.email ?? 'Student');
const orgRoleNames = computed(() => authStore.user.value?.organization_roles.map((role) => role.org_name) ?? []);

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

    const [registrations, history, volunteerWindow] = await Promise.all([
      getMyRegistrations(false),
      getParticipationHistory(),
      getVolunteerHomeWindow(),
    ]);

    registeredCount.value = registrations.total_registered;
    waitlistCount.value = registrations.total_waitlisted;
    historyCount.value = history.total_activities;
    const rates = history.activities.map((item) => item.completion_percentage);
    completionRate.value = rates.length
      ? rates.reduce((sum, value) => sum + value, 0) / rates.length
      : 0;
    volunteerMessage.value = volunteerWindow.message ?? 'No active volunteer assignment right now.';
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load dashboard.';
  } finally {
    isLoading.value = false;
  }
}

function openActivities() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST) });
}

function openMyHub() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST) });
}

function openVolunteer() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.VOLUNTEER_HOME) });
}

function switchToPresident() {
  authStore.setRoleMode('PRESIDENT');
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_HOME) });
}

function logout() {
  authStore.logout();
  uni.reLaunch({ url: toPageUrl(APP_ROUTES.AUTH_LOGIN) });
}

onShow(() => {
  void loadDashboard();
});
</script>

<template>
  <role-shell
    title="Student Home"
    :subtitle="`Signed in as ${studentLabel}`"
    roleLabel="Student"
    :contextLabel="orgRoleNames.length ? `Organization roles: ${orgRoleNames.join(', ')}` : 'You are currently in student mode.'"
  >
    <template #actions>
      <app-button v-if="authStore.isPresident.value" variant="secondary" size="sm" @click="switchToPresident">
        President view
      </app-button>
      <app-button variant="ghost" size="sm" @click="logout">Logout</app-button>
    </template>

    <state-banner
      v-if="errorMessage"
      tone="danger"
      title="Dashboard unavailable"
      :message="errorMessage"
    />

    <view class="ds-grid ds-grid--two">
      <stat-card label="Registered" :value="registeredCount" hint="Active registrations" />
      <stat-card label="Waitlist" :value="waitlistCount" hint="Pending positions" />
      <stat-card label="History" :value="historyCount" hint="Activities joined" />
      <stat-card label="Completion" :value="formatPercentage(completionRate)" hint="Average attendance" accent />
    </view>

    <app-card variant="elevated" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Your next actions</text>
        <app-button variant="primary" size="lg" :block="true" @click="openActivities">Browse activities</app-button>
        <app-button variant="secondary" size="lg" :block="true" @click="openMyHub">Open My Activities</app-button>
        <app-button variant="ghost" size="lg" :block="true" @click="openVolunteer">Volunteer quick access</app-button>
      </view>
    </app-card>

    <state-banner tone="info" title="Volunteer quick access" :message="volunteerMessage" />
  </role-shell>
</template>
