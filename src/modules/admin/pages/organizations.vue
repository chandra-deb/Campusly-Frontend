<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  useOrganizationsWithPresidents,
  useCreateOrganization,
} from '@/app/data/queries/admin.queries';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const { presidentsQuery } = useOrganizationsWithPresidents();
const createOrgMutation = useCreateOrganization();

const searchQuery = ref('');
const showCreateForm = ref(false);
const createName = ref('');
const createDescription = ref('');
const successMessage = ref('');

const enrichedOrgs = computed(() => presidentsQuery.data.value ?? []);

const filteredOrgs = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return enrichedOrgs.value;
  return enrichedOrgs.value.filter(
    (org) =>
      org.name.toLowerCase().includes(q) ||
      (org.description ?? '').toLowerCase().includes(q) ||
      (org.president?.name ?? '').toLowerCase().includes(q),
  );
});

const isLoading = computed(() => presidentsQuery.isLoading.value);
const hasError = computed(() => presidentsQuery.isError.value);
const errorMsg = computed(() =>
  presidentsQuery.error.value instanceof Error
    ? presidentsQuery.error.value.message
    : 'Failed to load organizations.',
);

function presidentBadgeStatus(org: (typeof enrichedOrgs.value)[number]): 'active' | 'inactive' | 'unassigned' {
  if (!org.is_active) {
    return 'inactive';
  }

  return org.president ? 'active' : 'unassigned';
}

function presidentLabel(org: (typeof enrichedOrgs.value)[number]): string {
  return org.president ? org.president.name : 'No president';
}

function openOrganization(orgId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.ADMIN_ORGANIZATION_DETAIL)}?orgId=${orgId}`,
  });
}

function toggleCreateForm() {
  showCreateForm.value = !showCreateForm.value;
  if (!showCreateForm.value) {
    createName.value = '';
    createDescription.value = '';
  }
}

function closeCreateForm() {
  showCreateForm.value = false;
  createName.value = '';
  createDescription.value = '';
}

async function handleCreate() {
  const name = createName.value.trim();
  if (!name) return;

  try {
    await createOrgMutation.mutateAsync({
      name,
      description: createDescription.value.trim() || null,
    });
    successMessage.value = `"${name}" created successfully.`;
    createName.value = '';
    createDescription.value = '';
    showCreateForm.value = false;
    setTimeout(() => { successMessage.value = ''; }, 3000);
  } catch {
    // mutation error is handled via createOrgMutation.error
  }
}
</script>

<template>
  <role-shell
    title="Organizations"
    subtitle="Manage student organizations and president assignments."
    roleLabel="Admin"
  >
    <template #actions>
      <app-button
        variant="primary"
        size="sm"
        @click="toggleCreateForm"
      >
        + Create
      </app-button>
    </template>

    <!-- Success -->
    <state-banner v-if="successMessage" tone="success" title="Created" :message="successMessage" />

    <!-- Error -->
    <state-banner v-if="hasError" tone="danger" title="Error loading organizations" :message="errorMsg" />
    <state-banner
      v-if="createOrgMutation.isError.value"
      tone="danger"
      title="Failed to create"
      :message="createOrgMutation.error.value instanceof Error ? createOrgMutation.error.value.message : 'Unable to create organization.'"
    />

    <!-- Search -->
    <search-input
      v-if="!isLoading && enrichedOrgs.length > 0"
      :modelValue="searchQuery"
      @update:modelValue="searchQuery = $event"
      placeholder="Search organizations..."
    />

    <!-- Loading Skeletons -->
    <view v-if="isLoading" class="adm-orgs__skeleton-list">
      <view v-for="n in 4" :key="n" class="adm-orgs__skeleton-row" />
    </view>

    <!-- Organization List -->
    <view v-else-if="filteredOrgs.length > 0" class="adm-orgs__list">
      <view class="adm-orgs__list-wrap">
        <data-row
          v-for="org in filteredOrgs"
          :key="org.id"
          :title="org.name"
          :subtitle="`President: ${presidentLabel(org)}`"
          :hint="org.description || undefined"
          :avatarSrc="org.logo_url || ''"
          :clickable="true"
          @click="openOrganization(org.id)"
        >
          <template #avatar>
            <image v-if="org.logo_url" class="adm-orgs__org-logo" :src="org.logo_url" mode="aspectFit" />
            <view v-else class="adm-orgs__org-fallback">
              <text class="adm-orgs__org-fallback-text">{{ org.name.slice(0, 2).toUpperCase() }}</text>
            </view>
          </template>
          <template #end>
            <status-badge
              :status="presidentBadgeStatus(org)"
              :label="org.is_active ? (org.president ? 'Active' : 'Unassigned') : 'Inactive'"
              size="sm"
            />
          </template>
        </data-row>
      </view>
    </view>

    <!-- Search Empty -->
    <view v-else-if="searchQuery && enrichedOrgs.length > 0" class="adm-orgs__empty-search">
      <empty-state
        title="No results"
        :message="`No organizations match &quot;${searchQuery}&quot;`"
      />
    </view>

    <!-- True Empty -->
    <empty-state
      v-else-if="!isLoading && !hasError"
      title="No organizations yet"
      message="Create your first organization to get started."
    >
      <template #action>
        <app-button variant="primary" size="md" :block="true" @click="toggleCreateForm">
          Create Organization
        </app-button>
      </template>
    </empty-state>

    <view v-if="showCreateForm" class="adm-orgs__popup-backdrop" @click="closeCreateForm">
      <view class="adm-orgs__popup" @click.stop>
        <view class="adm-orgs__popup-head">
          <text class="adm-orgs__popup-title">New Organization</text>
          <view class="adm-orgs__popup-close" @click="closeCreateForm">
            <up-icon name="close" size="16" color="var(--ds-muted-foreground)" />
          </view>
        </view>

        <view class="adm-orgs__create-form">
          <app-input
            :modelValue="createName"
            @update:modelValue="createName = $event"
            placeholder="Organization name"
          />
          <app-input
            :modelValue="createDescription"
            @update:modelValue="createDescription = $event"
            placeholder="Description (optional)"
          />
          <app-button
            variant="primary"
            size="md"
            :block="true"
            :loading="createOrgMutation.isPending.value"
            :disabled="!createName.trim()"
            @click="handleCreate"
          >
            Create Organization
          </app-button>
        </view>
      </view>
    </view>
  </role-shell>
</template>

<style scoped>
.adm-orgs__create-form {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding: 0 32rpx 40rpx;
}

.adm-orgs__popup-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 32rpx 24rpx;
  background: rgba(15, 23, 42, 0.32);
  backdrop-filter: blur(8rpx);
}

.adm-orgs__popup {
  width: 100%;
  max-width: 680rpx;
  border-radius: 32rpx;
  overflow: hidden;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.98), #ffffff);
  box-shadow: 0 32rpx 80rpx rgba(15, 23, 42, 0.16);
}

.adm-orgs__popup-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 32rpx;
}

.adm-orgs__popup-title {
  font-family: var(--ds-font-display);
  font-size: 52rpx;
  line-height: 1;
  color: var(--ds-foreground);
}

.adm-orgs__popup-close {
  width: 56rpx;
  height: 56rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: var(--ds-muted);
}

.adm-orgs__list-wrap {
  border-radius: var(--ds-radius-lg);
  border: 2rpx solid var(--ds-border);
  overflow: hidden;
  box-shadow: var(--ds-shadow-md);
}

.adm-orgs__skeleton-list {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
}

.adm-orgs__skeleton-row {
  height: 130rpx;
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  background-size: 200% 100%;
  animation: adm-shimmer 1.5s ease-in-out infinite;
}

.adm-orgs__org-logo,
.adm-orgs__org-fallback {
  width: 64rpx;
  height: 64rpx;
}

.adm-orgs__org-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 18rpx;
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
}

.adm-orgs__org-fallback-text {
  font-size: 30rpx;
  font-weight: 800;
  color: var(--ds-accent-foreground);
  letter-spacing: -0.03em;
}

@keyframes adm-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
</style>
