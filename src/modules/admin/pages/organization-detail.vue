<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { assignOrganizationPresident, getOrganizationPresident, getOrganizations } from '@/app/data/api/admin.api';
import type { OrganizationSummary, PresidentInfoResponse } from '@/app/data/models/admin.models';

const orgId = ref<number | null>(null);
const organization = ref<OrganizationSummary | null>(null);
const president = ref<PresidentInfoResponse | null>(null);
const studentIdInput = ref('');
const errorMessage = ref('');
const message = ref('');

async function loadDetail() {
  if (!orgId.value) {
    return;
  }

  try {
    const organizations = await getOrganizations();
    organization.value = organizations.find((item) => item.id === orgId.value) ?? null;

    try {
      president.value = await getOrganizationPresident(orgId.value);
    } catch {
      president.value = null;
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load organization detail.';
  }
}

async function assignPresident() {
  if (!orgId.value || !studentIdInput.value.trim()) {
    errorMessage.value = 'Enter the numeric student table ID to assign a president.';
    return;
  }

  try {
    await assignOrganizationPresident(orgId.value, {
      student_id: Number(studentIdInput.value),
    });
    message.value = 'President assigned.';
    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to assign president.';
  }
}

onLoad((query) => {
  const parsedId = Number(query?.orgId ?? '');
  orgId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadDetail();
});
</script>

<template>
  <role-shell title="Organization Detail" :subtitle="organization?.name || 'Organization'" roleLabel="Admin">
    <state-banner v-if="message" tone="success" title="Saved" :message="message" />
    <state-banner v-if="errorMessage" tone="danger" title="Organization detail unavailable" :message="errorMessage" />

    <app-card variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Current president</text>
        <empty-state v-if="!president" title="No president assigned" message="Assign a student table ID to grant president privileges." />
        <template v-else>
          <text class="ds-kv__value">{{ president.name }}</text>
          <text class="ds-subtitle">{{ president.email }} · {{ president.student_id }}</text>
        </template>
      </view>
    </app-card>

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Assign president</text>
        <app-input :modelValue="studentIdInput" @update:modelValue="studentIdInput = $event" type="number" placeholder="Student table ID" />
        <app-button variant="primary" size="md" :block="true" @click="assignPresident">Assign president</app-button>
      </view>
    </app-card>
  </role-shell>
</template>
