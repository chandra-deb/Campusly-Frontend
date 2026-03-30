<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  addActivitySession,
  createActivity,
  createStampRule,
  getActivityDetailForStudent,
  publishActivity,
} from '@/app/data/api/activities.api';
import type {
  ActivityCreateRequest,
  ActivityDetailWithStatus,
  ActivityType,
  StampRuleType,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const orgId = ref<number | null>(null);
const activityId = ref<number | null>(null);
const detail = ref<ActivityDetailWithStatus | null>(null);
const isLoading = ref(false);
const message = ref('');
const errorMessage = ref('');

const activityTypes: ActivityType[] = ['GENERAL', 'WORKSHOP', 'COMPETITION', 'SEMINAR', 'VOLUNTEER'];
const ruleTypes: StampRuleType[] = ['SESSION_RANGE', 'ALL_SESSIONS', 'PER_SESSION', 'MANUAL'];

const form = ref<ActivityCreateRequest>({
  org_id: 0,
  title: '',
  description: '',
  category: '',
  type: 'GENERAL',
  has_waitlist: true,
  waitlist_max: 20,
  max_participants: 50,
  priority_departments: [],
});

const sessionForm = ref({
  session_date: '',
  start_time: '',
  end_time: '',
  location: '',
});

const ruleForm = ref({
  rule_type: 'PER_SESSION' as StampRuleType,
  name: '',
  description: '',
  required_sessions: '',
  from_session_number: '',
  to_session_number: '',
});

const canManageDetails = computed(() => Boolean(activityId.value && detail.value));

async function loadDetail() {
  if (!activityId.value) {
    return;
  }

  detail.value = await getActivityDetailForStudent(activityId.value);
}

async function handleCreateActivity() {
  if (!orgId.value || !form.value.title.trim()) {
    errorMessage.value = 'Organization and title are required.';
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const created = await createActivity({
      ...form.value,
      org_id: orgId.value,
    });

    activityId.value = created.id;
    message.value = 'Draft created. You can now add sessions and rules.';
    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to create the activity.';
  } finally {
    isLoading.value = false;
  }
}

async function handleAddSession() {
  if (!activityId.value) {
    errorMessage.value = 'Create the activity first.';
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    await addActivitySession(activityId.value, {
      session_date: sessionForm.value.session_date,
      start_time: sessionForm.value.start_time,
      end_time: sessionForm.value.end_time,
      location: sessionForm.value.location || null,
    });
    message.value = 'Session added.';
    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to add the session.';
  } finally {
    isLoading.value = false;
  }
}

async function handleAddRule() {
  if (!activityId.value) {
    errorMessage.value = 'Create the activity first.';
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    await createStampRule(activityId.value, {
      rule_type: ruleForm.value.rule_type,
      name: ruleForm.value.name,
      description: ruleForm.value.description || null,
      required_sessions: ruleForm.value.required_sessions ? Number(ruleForm.value.required_sessions) : null,
      from_session_number: ruleForm.value.from_session_number ? Number(ruleForm.value.from_session_number) : null,
      to_session_number: ruleForm.value.to_session_number ? Number(ruleForm.value.to_session_number) : null,
    });
    message.value = 'Stamp rule added.';
    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to add the rule.';
  } finally {
    isLoading.value = false;
  }
}

async function handlePublish() {
  if (!activityId.value) {
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    await publishActivity(activityId.value);
    message.value = 'Activity published.';
    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to publish the activity.';
  } finally {
    isLoading.value = false;
  }
}

function openRegistrations() {
  if (!activityId.value) {
    return;
  }

  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_REGISTRATIONS)}?activityId=${activityId.value}` });
}

function openInvite() {
  if (!activityId.value) {
    return;
  }

  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_INVITE)}?activityId=${activityId.value}` });
}

function openStampReview() {
  if (!activityId.value) {
    return;
  }

  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_STAMP_REVIEW)}?activityId=${activityId.value}` });
}

onLoad((query) => {
  const parsedOrgId = Number(query?.orgId ?? '');
  const parsedActivityId = Number(query?.activityId ?? '');
  orgId.value = Number.isFinite(parsedOrgId) && parsedOrgId > 0 ? parsedOrgId : null;
  activityId.value = Number.isFinite(parsedActivityId) && parsedActivityId > 0 ? parsedActivityId : null;
  form.value.org_id = orgId.value ?? 0;

  if (activityId.value) {
    void loadDetail();
  }
});
</script>

<template>
  <role-shell
    title="Activity Builder"
    subtitle="Create the draft, attach sessions, configure stamp rules, and publish when ready."
    roleLabel="President"
  >
    <state-banner v-if="message" tone="success" title="Saved" :message="message" />
    <state-banner v-if="errorMessage" tone="danger" title="Builder blocked" :message="errorMessage" />

    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Activity metadata</text>
        <app-input :modelValue="form.title" @update:modelValue="form.title = $event" placeholder="Activity title" />
        <app-input :modelValue="form.description || ''" @update:modelValue="form.description = $event" placeholder="Description" />
        <app-input :modelValue="form.category || ''" @update:modelValue="form.category = $event" placeholder="Category" />
        <scroll-view scroll-x>
          <view class="ds-chip-row">
            <view
              v-for="type in activityTypes"
              :key="type"
              class="ds-chip"
              :style="form.type === type ? 'background:#0052FF;color:#fff;border-color:#0052FF;' : ''"
              @click="form.type = type"
            >
              <text>{{ type }}</text>
            </view>
          </view>
        </scroll-view>
        <app-button v-if="!activityId" variant="primary" size="lg" :block="true" :loading="isLoading" @click="handleCreateActivity">
          Create draft
        </app-button>
        <text v-else class="ds-subtitle">Draft ID #{{ activityId }}</text>
      </view>
    </app-card>

    <app-card variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Add session</text>
        <app-input :modelValue="sessionForm.session_date" @update:modelValue="sessionForm.session_date = $event" placeholder="Session date (YYYY-MM-DD)" />
        <app-input :modelValue="sessionForm.start_time" @update:modelValue="sessionForm.start_time = $event" placeholder="Start time (ISO string)" />
        <app-input :modelValue="sessionForm.end_time" @update:modelValue="sessionForm.end_time = $event" placeholder="End time (ISO string)" />
        <app-input :modelValue="sessionForm.location" @update:modelValue="sessionForm.location = $event" placeholder="Location" />
        <app-button variant="secondary" size="md" :block="true" :loading="isLoading" @click="handleAddSession">Add session</app-button>
      </view>
    </app-card>

    <app-card variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Add stamp rule</text>
        <scroll-view scroll-x>
          <view class="ds-chip-row">
            <view
              v-for="type in ruleTypes"
              :key="type"
              class="ds-chip"
              :style="ruleForm.rule_type === type ? 'background:#0052FF;color:#fff;border-color:#0052FF;' : ''"
              @click="ruleForm.rule_type = type"
            >
              <text>{{ type }}</text>
            </view>
          </view>
        </scroll-view>
        <app-input :modelValue="ruleForm.name" @update:modelValue="ruleForm.name = $event" placeholder="Rule name" />
        <app-input :modelValue="ruleForm.description" @update:modelValue="ruleForm.description = $event" placeholder="Rule description" />
        <app-button variant="secondary" size="md" :block="true" :loading="isLoading" @click="handleAddRule">Add rule</app-button>
      </view>
    </app-card>

    <app-card v-if="detail" variant="default" padding="md">
      <view class="ds-page-stack">
        <text class="ds-kv__value">Current draft</text>
        <text class="ds-subtitle">{{ detail.sessions.length }} sessions · {{ detail.stamp_rules.length }} stamp rules</text>
        <app-button variant="primary" size="md" :block="true" :loading="isLoading" @click="handlePublish">Publish activity</app-button>
        <app-button variant="secondary" size="md" :block="true" @click="openRegistrations">Registrations</app-button>
        <app-button variant="secondary" size="md" :block="true" @click="openInvite">Member invite</app-button>
        <app-button variant="ghost" size="md" :block="true" @click="openStampReview">Stamp review</app-button>
      </view>
    </app-card>

    <empty-state
      v-if="!canManageDetails"
      title="Draft-first workflow"
      message="This backend does not expose activity edit/delete endpoints, so use the draft setup carefully before publishing."
    />
  </role-shell>
</template>
