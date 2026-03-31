<script setup lang="ts">
import { ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { getOrganizations } from '@/app/data/api/admin.api';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const totalOrganizations = ref(0);
const errorMessage = ref('');

async function loadSummary() {
  try {
    const organizations = await getOrganizations();
    totalOrganizations.value = organizations.length;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load admin summary.';
  }
}

function openOrganizations() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.ADMIN_ORGANIZATIONS) });
}

onShow(() => {
  void loadSummary();
});
</script>

<template>
  <role-shell title="Admin Dashboard" subtitle="Manage organizations and assign presidents." roleLabel="Admin" :showBack="false">
    <state-banner v-if="errorMessage" tone="danger" title="Admin summary unavailable" :message="errorMessage" />

    <view class="ds-grid ds-grid--two">
      <stat-card label="Organizations" :value="totalOrganizations" accent />
      <stat-card label="Next step" value="Assign presidents" hint="Open organizations to continue" />
    </view>

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <app-button variant="primary" size="lg" :block="true" @click="openOrganizations">Open organizations</app-button>
      </view>
    </app-card>
  </role-shell>
</template>
