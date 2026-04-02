<script setup lang="ts">
import { computed } from 'vue';
import { useAdminStats, useOrganizationsWithPresidents } from '@/app/data/queries/admin.queries';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';

const authStore = useAuthStore();
const statsQuery = useAdminStats();
const { orgsQuery, presidentsQuery, needsAttentionOrgs } = useOrganizationsWithPresidents();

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

const stats = computed(() => statsQuery.data.value ?? {
  totalOrganizations: 0,
  activeOrganizations: 0,
  needsAttentionCount: 0,
  totalActivities: 0,
  activeActivities: 0,
  totalRegistrations: 0,
  totalStudents: 0,
});

const isLoadingStats = computed(() => statsQuery.isLoading.value);
const isLoadingAttention = computed(() => orgsQuery.isLoading.value || presidentsQuery.isLoading.value);
const hasError = computed(() => statsQuery.isError.value || orgsQuery.isError.value);
const errorMsg = computed(() =>
  statsQuery.error.value instanceof Error
    ? statsQuery.error.value.message
    : orgsQuery.error.value instanceof Error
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
      <view class="adm-home__stats-head">
        <text class="adm-home__stats-kicker">Admin Snapshot</text>
      </view>

      <view class="adm-home__stats-grid">
        <view v-if="isLoadingStats" class="adm-home__stat-skeleton" />
        <view v-else class="adm-home__metric-card">
          <view class="adm-home__metric-head">
            <text class="adm-home__metric-title">Organizations</text>
            <view class="adm-home__metric-badge adm-home__metric-badge--green">
              <up-icon name="grid" size="18" color="#65a30d" />
            </view>
          </view>
          <text class="adm-home__metric-value">{{ stats.totalOrganizations }}</text>
        </view>

        <view v-if="isLoadingStats" class="adm-home__stat-skeleton" />
        <view v-else class="adm-home__metric-card">
          <view class="adm-home__metric-head">
            <text class="adm-home__metric-title">Active Orgs</text>
            <view class="adm-home__metric-badge adm-home__metric-badge--rose">
              <up-icon name="checkbox-mark" size="18" color="#e11d48" />
            </view>
          </view>
          <text class="adm-home__metric-value">{{ stats.activeOrganizations }}</text>
        </view>

        <view v-if="isLoadingStats" class="adm-home__stat-skeleton" />
        <view v-else class="adm-home__metric-card">
          <view class="adm-home__metric-head">
            <text class="adm-home__metric-title">Activities</text>
            <view class="adm-home__metric-badge adm-home__metric-badge--amber">
              <up-icon name="calendar" size="18" color="#d97706" />
            </view>
          </view>
          <text class="adm-home__metric-value">{{ stats.totalActivities }}</text>
        </view>

        <view v-if="isLoadingStats" class="adm-home__stat-skeleton" />
        <view v-else class="adm-home__metric-card">
          <view class="adm-home__metric-head">
            <text class="adm-home__metric-title">Need Action</text>
            <view class="adm-home__metric-badge adm-home__metric-badge--blue">
              <up-icon name="warning" size="18" color="#2563eb" />
            </view>
          </view>
          <text class="adm-home__metric-value">{{ stats.needsAttentionCount }}</text>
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
    <template v-if="!isLoadingAttention && needsAttentionOrgs.length > 0">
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
    <template v-if="!isLoadingAttention && !hasError && needsAttentionOrgs.length === 0 && stats.totalOrganizations > 0">
      <section-label>Status</section-label>
      <state-banner
        tone="success"
        title="All organizations healthy"
        message="Every organization has an assigned president."
      />
    </template>

    <!-- Empty State -->
    <template v-if="!isLoadingStats && !hasError && stats.totalOrganizations === 0">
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
  gap: 20rpx;
  padding: 8rpx 0 4rpx;
}

.adm-home__stats-head {
  display: flex;
}

.adm-home__stats-kicker {
  font-size: 22rpx;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--ds-accent);
  font-family: var(--ds-font-mono);
}

.adm-home__stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
}

.adm-home__stat-skeleton {
  min-height: 168rpx;
  border-radius: var(--ds-radius-2xl);
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  background-size: 200% 100%;
  animation: adm-shimmer 1.5s ease-in-out infinite;
  border: 1rpx solid var(--ds-border);
  box-shadow:
    0 10rpx 24rpx rgba(15, 23, 42, 0.06),
    0 1rpx 0 rgba(255, 255, 255, 0.9) inset;
}

.adm-home__metric-card {
  min-height: 168rpx;
  border-radius: var(--ds-radius-2xl);
  background: var(--ds-card);
  border: 1rpx solid var(--ds-border);
  box-shadow:
    0 10rpx 24rpx rgba(15, 23, 42, 0.06),
    0 1rpx 0 rgba(255, 255, 255, 0.9) inset;
  padding: 24rpx 24rpx 22rpx;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 12rpx;
}

.adm-home__metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.adm-home__metric-title {
  font-size: 30rpx;
  font-weight: 700;
  line-height: 1.2;
  color: var(--ds-foreground);
}

.adm-home__metric-badge {
  min-width: 46rpx;
  height: 46rpx;
  padding: 0 14rpx;
  border-radius: 18rpx;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.adm-home__metric-badge--green {
  background: rgba(132, 204, 22, 0.18);
  color: #65a30d;
}

.adm-home__metric-badge--rose {
  background: rgba(251, 113, 133, 0.18);
  color: #e11d48;
}

.adm-home__metric-badge--amber {
  background: rgba(250, 204, 21, 0.22);
  color: #d97706;
}

.adm-home__metric-badge--blue {
  background: rgba(96, 165, 250, 0.18);
  color: #2563eb;
}

.adm-home__metric-value {
  font-size: 62rpx;
  line-height: 1;
  color: var(--ds-foreground);
  font-weight: 800;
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

@media (prefers-reduced-motion: reduce) {
  .adm-home__stat-skeleton {
    animation: none;
  }
}
</style>
