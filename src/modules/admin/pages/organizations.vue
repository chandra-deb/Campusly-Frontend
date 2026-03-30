<script setup lang="ts">
import { ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { createOrganization, getOrganizations } from '@/app/data/api/admin.api';
import type { OrganizationSummary } from '@/app/data/models/admin.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const organizations = ref<OrganizationSummary[]>([]);
const name = ref('');
const description = ref('');
const errorMessage = ref('');
const message = ref('');

async function loadOrganizations() {
  try {
    organizations.value = await getOrganizations();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load organizations.';
  }
}

async function handleCreateOrganization() {
  if (!name.value.trim()) {
    errorMessage.value = 'Organization name is required.';
    return;
  }

  try {
    await createOrganization({
      name: name.value.trim(),
      description: description.value.trim() || null,
    });
    message.value = 'Organization created.';
    name.value = '';
    description.value = '';
    await loadOrganizations();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to create organization.';
  }
}

function openOrganization(orgId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.ADMIN_ORGANIZATION_DETAIL)}?orgId=${orgId}`,
  });
}

onShow(() => {
  void loadOrganizations();
});
</script>

<template>
  <role-shell title="Organizations" subtitle="Create organizations and inspect their current president assignments." roleLabel="Admin">
    <state-banner v-if="message" tone="success" title="Saved" :message="message" />
    <state-banner v-if="errorMessage" tone="danger" title="Organization workspace unavailable" :message="errorMessage" />

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Create organization</text>
        <app-input :modelValue="name" @update:modelValue="name = $event" placeholder="Organization name" />
        <app-input :modelValue="description" @update:modelValue="description = $event" placeholder="Description" />
        <app-button variant="primary" size="md" :block="true" @click="handleCreateOrganization">Create organization</app-button>
      </view>
    </app-card>

    <view class="ds-card-list">
      <app-card v-for="organization in organizations" :key="organization.id" variant="default" padding="md">
        <view class="ds-page-stack">
          <text class="ds-kv__value">{{ organization.name }}</text>
          <text class="ds-subtitle">{{ organization.description || 'No description' }}</text>
          <app-button variant="secondary" size="md" :block="true" @click="openOrganization(organization.id)">Open detail</app-button>
        </view>
      </app-card>
    </view>
  </role-shell>
</template>
