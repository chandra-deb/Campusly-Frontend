<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { generateMemberInvite, getMemberInviteInfo, revokeMemberInvite } from '@/app/data/api/activities.api';
import type { MemberInviteInfoResponse } from '@/app/data/models/activity.models';
import { formatDateTime } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const info = ref<MemberInviteInfoResponse | null>(null);
const message = ref('');
const errorMessage = ref('');

async function loadInvite() {
  if (!activityId.value) {
    return;
  }

  try {
    info.value = await getMemberInviteInfo(activityId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load invite.';
  }
}

async function generateInvite() {
  if (!activityId.value) {
    return;
  }

  try {
    const response = await generateMemberInvite(activityId.value);
    message.value = response.message ?? 'Invite generated.';
    await loadInvite();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to generate invite.';
  }
}

async function revokeInvite() {
  if (!activityId.value) {
    return;
  }

  try {
    const response = await revokeMemberInvite(activityId.value);
    message.value = response.message;
    await loadInvite();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to revoke invite.';
  }
}

function copyInvite() {
  if (!info.value?.invite_url) {
    return;
  }

  uni.setClipboardData({
    data: info.value.invite_url,
  });
}

onLoad((query) => {
  const parsedId = Number(query?.activityId ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadInvite();
});
</script>

<template>
  <role-shell title="Member Invite" subtitle="Create, inspect, and revoke the organization member priority link." roleLabel="President">
    <state-banner v-if="message" tone="success" title="Invite updated" :message="message" />
    <state-banner v-if="errorMessage" tone="danger" title="Invite unavailable" :message="errorMessage" />

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">{{ info?.has_invite ? 'Invite is active' : 'No invite generated' }}</text>
        <text class="ds-subtitle">
          {{ info?.has_invite ? `Used ${info.usage_count} times · created ${formatDateTime(info.created_at)}` : 'Generate a secure member-only priority link.' }}
        </text>
        <app-button variant="primary" size="lg" :block="true" @click="generateInvite">Generate or refresh invite</app-button>
        <app-button v-if="info?.invite_url" variant="secondary" size="md" :block="true" @click="copyInvite">Copy invite URL</app-button>
        <app-button v-if="info?.has_invite" variant="ghost" size="md" :block="true" @click="revokeInvite">Revoke invite</app-button>
      </view>
    </app-card>

    <app-card v-if="info?.invite_url" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__label">Invite URL</text>
        <text class="ds-subtitle">{{ info.invite_url }}</text>
      </view>
    </app-card>
  </role-shell>
</template>
