<script setup lang="ts">
import { computed, ref } from 'vue';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAssistantAction } from '../composables/use-assistant-action';
import type { AssistantActivityDraft, AssistantActionScope } from '@/app/data/api/personal-assistant.api';

const props = defineProps<{ draft: AssistantActivityDraft; organization: string; scope: AssistantActionScope }>();

const types = ['GENERAL', 'COMPETITION', 'WORKSHOP', 'SEMINAR', 'VOLUNTEER'] as const;
const title = ref(props.draft.title);
const description = ref(props.draft.description);
const type = ref(props.draft.activity_type);
const capacity = ref(props.draft.capacity);
const { preview, receipt, busy, uncertain, error, review, edit, confirm } = useAssistantAction(props.scope);
const locked = computed(() => busy.value || !!preview.value || !!receipt.value);
const capacityNumber = computed(() => Number(capacity.value.trim()));
const titleValid = computed(() => title.value.trim().length >= 3);
const capacityValid = computed(() => !capacity.value.trim() ||
    (/^\d+$/.test(capacity.value.trim()) && capacityNumber.value > 0 && capacityNumber.value <= 2147483647));
const reviewed = computed(() => preview.value?.action.kind === 'create_activity' ? preview.value.action : null);

function reviewCreation() {
    if (locked.value || !titleValid.value || !capacityValid.value) return;
    void review({
        kind: 'create_activity',
        title: title.value.trim(),
        description: description.value.trim(),
        activity_type: type.value,
        capacity: capacity.value.trim() ? capacityNumber.value : null,
    });
}

function openActivity(id: number) {
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${id}` });
}
</script>

<template>
    <view class="activity-draft">
        <text class="draft-caption">{{ organization }} · Activity draft</text>
        <label>
            <text>Title</text>
            <input :disabled="locked" class="activity-title" v-model="title" aria-label="Activity title" :maxlength="255" />
        </label>
        <text v-if="!titleValid" class="draft-error" role="alert">Enter at least three characters for the title.</text>
        <label>
            <text>Description</text>
            <textarea :disabled="locked" v-model="description" aria-label="Activity description" auto-height :maxlength="2000" />
        </label>
        <label>
            <text>Activity type</text>
            <picker :disabled="locked" :range="[...types]" :value="types.indexOf(type)"
                @change="type = types[Number($event.detail.value)]">
                <view class="draft-control">{{ type }}</view>
            </picker>
        </label>
        <label>
            <text>Capacity</text>
            <input :disabled="locked" v-model="capacity" aria-label="Activity capacity" inputmode="numeric" :maxlength="32"
                placeholder="Unlimited if blank" />
        </label>
        <text v-if="!capacityValid" class="draft-error" role="alert">Enter a positive whole number or leave capacity blank.</text>
        <text v-if="error" class="draft-error" role="alert">{{ error }}</text>
        <view v-if="receipt" class="action-result" role="status">
            <text>Activity created as a draft.</text>
            <button size="mini" @click="openActivity(receipt.activity_id)">Open activity</button>
        </view>
        <view v-else-if="preview && reviewed" class="action-review">
            <text class="review-heading">Create an unpublished activity in {{ preview.organization }}?</text>
            <text>{{ reviewed.title }} · {{ reviewed.activity_type }}</text>
            <text v-if="reviewed.description">{{ reviewed.description }}</text>
            <text>Capacity: {{ reviewed.capacity ?? 'Unlimited' }}</text>
            <text class="draft-caption">Approval expires after two minutes.</text>
            <view class="review-controls">
                <button v-if="!uncertain" size="mini" :disabled="busy" @click="edit">Edit draft</button>
                <button size="mini" class="confirm-action" :disabled="busy" @click="confirm">
                    {{ busy ? 'Confirming…' : uncertain ? 'Retry confirmation' : 'Confirm create activity' }}
                </button>
            </view>
        </view>
        <template v-else>
            <text class="draft-caption">Draft only. Edits clear when you leave the chat.</text>
            <button size="mini" class="review-creation" :disabled="busy || !titleValid || !capacityValid" @click="reviewCreation">
                {{ busy ? 'Preparing review…' : 'Review creation' }}
            </button>
        </template>
    </view>
</template>

<style scoped>
.activity-draft, label { display: flex; flex-direction: column; gap: 6px; }
.activity-draft { gap: 8px; margin-top: 8px; }
input, textarea, .draft-control {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    border: 1px solid #c5d0dd;
    padding: 8px;
    border-radius: 8px;
    background: #fff;
}
.action-review, .action-result {
    display: flex; flex-direction: column; gap: 6px; padding: 10px; background: #fff;
    border: 1px solid #c5d0dd; border-radius: 8px;
}
.review-heading { font-weight: 700; }
.review-controls { display: flex; flex-wrap: wrap; gap: 6px; }
.review-controls button, .review-creation, .action-result button { margin: 0; }
.confirm-action { color: #fff; background: #b42332; }
.draft-caption { color: #48556a; font-size: 13px; }
.draft-error { color: #9c2525; font-size: 13px; }
</style>
