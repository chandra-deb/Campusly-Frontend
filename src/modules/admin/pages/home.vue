<script setup lang="ts">
import { computed } from 'vue';
import { useOrganizationsWithPresidents, useActivityCount } from '@/app/data/queries/admin.queries';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';

const authStore = useAuthStore();
const { orgsQuery, presidentsQuery, dashboardStats, needsAttentionOrgs } = useOrganizationsWithPresidents();
const activityCountQuery = useActivityCount();

const adminName = computed(() => {
  const name = authStore.user.value?.name;
  if (name) return name.split(' ')[0] ?? name;
  return 'Admin';
});

const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
});

const stats = computed(() => ({
  ...dashboardStats.value,
  totalActivities: activityCountQuery.data.value ?? 0,
}));

const isLoading = computed(() => orgsQuery.isLoading.value || presidentsQuery.isLoading.value);
const hasError = computed(() => orgsQuery.isError.value);
const errorMsg = computed(() =>
  orgsQuery.error.value instanceof Error
    ? orgsQuery.error.value.message
    : 'Failed to load admin dashboard.',
);

function openOrganizations() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.ADMIN_ORGANIZATIONS) });
}

function openOrganization(orgId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.ADMIN_ORGANIZATION_DETAIL)}?orgId=${orgId}`,
  });
}
</script>

<template>
  <role-shell
    title="Dashboard"
    :subtitle="`${greeting}, ${adminName}`"
    roleLabel="Admin"
    :showBack="false"
  >
    <!-- Error -->
    <state-banner v-if="hasError" tone="danger" title="Unable to load" :message="errorMsg" />

    <!-- KPI Grid -->
    <view class="adm-home__stats">
      <view class="adm-home__stats-row">
        <view class="adm-home__stat-cell">
          <view v-if="isLoading" class="adm-home__stat-skeleton" />
          <stat-card v-else label="Organizations" :value="stats.totalOrganizations" accent />
        </view>
        <view class="adm-home__stat-cell">
          <view v-if="isLoading" class="adm-home__stat-skeleton" />
          <stat-card v-else label="Active Orgs" :value="stats.activeOrganizations" />
        </view>
      </view>
      <view class="adm-home__stats-row">
        <view class="adm-home__stat-cell">
          <view v-if="isLoading" class="adm-home__stat-skeleton" />
          <stat-card v-else label="Activities" :value="stats.totalActivities" />
        </view>
        <view class="adm-home__stat-cell">
          <view v-if="isLoading" class="adm-home__stat-skeleton" />
          <stat-card
            v-else
            label="Need Action"
            :value="stats.needsAttentionCount"
            :hint="stats.needsAttentionCount > 0 ? 'Orgs without president' : 'All assigned'"
          />
        </view>
      </view>
    </view>

    <!-- Quick Actions -->
    <section-label>Quick Actions</section-label>
    <view class="adm-home__actions">
      <quick-action
        label="Create Organization"
        hint="Set up a new student organization"
        variant="accent"
        @click="openOrganizations"
      />
      <quick-action
        label="View All Organizations"
        hint="Manage organizations and presidents"
        @click="openOrganizations"
      />
    </view>

    <!-- Needs Attention -->
    <template v-if="!isLoading && needsAttentionOrgs.length > 0">
      <section-label>Needs Attention</section-label>
      <view class="adm-home__alerts">
        <view class="adm-home__alert-wrap">
          <alert-row
            v-for="org in needsAttentionOrgs"
            :key="org.id"
            :title="org.name"
            message="No president assigned"
            tone="danger"
            :clickable="true"
            @click="openOrganization(org.id)"
          />
        </view>
      </view>
    </template>

    <!-- All Good State -->
    <template v-if="!isLoading && !hasError && needsAttentionOrgs.length === 0 && stats.totalOrganizations > 0">
      <section-label>Status</section-label>
      <state-banner
        tone="success"
        title="All organizations healthy"
        message="Every organization has an assigned president."
      />
    </template>

    <!-- Empty State -->
    <template v-if="!isLoading && !hasError && stats.totalOrganizations === 0">
      <empty-state
        title="No organizations yet"
        message="Create your first organization to get started."
      >
        <template #action>
          <app-button variant="primary" size="md" :block="true" @click="openOrganizations">
            Create Organization
          </app-button>
        </template>
      </empty-state>
    </template>
  </role-shell>
</template>

<style scoped>
.adm-home__stats {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.adm-home__stats-row {
  display: flex;
  gap: 16rpx;
}

.adm-home__stat-cell {
  flex: 1;
  min-width: 0;
}

.adm-home__stat-skeleton {
  height: 170rpx;
  border-radius: var(--ds-radius-lg);
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  background-size: 200% 100%;
  animation: adm-shimmer 1.5s ease-in-out infinite;
}

@keyframes adm-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.adm-home__actions {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.adm-home__alerts {
  display: flex;
  flex-direction: column;
}

.adm-home__alert-wrap {
  border-radius: var(--ds-radius-lg);
  border: 2rpx solid var(--ds-border);
  overflow: hidden;
  box-shadow: var(--ds-shadow-sm);
}
</style>
