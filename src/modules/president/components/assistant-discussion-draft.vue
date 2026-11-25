<script setup lang="ts">
import { computed, ref } from 'vue';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAssistantAction } from '../composables/use-assistant-action';
import type { AssistantActionScope, AssistantDiscussionDraft } from '@/app/data/api/personal-assistant.api';

const props = defineProps<{ draft: AssistantDiscussionDraft; scope: AssistantActionScope }>();
const body = ref(props.draft.body);
const isNotice = computed(() => props.draft.kind === 'notice');
const actionKind = computed(() => isNotice.value ? 'publish_notice' : 'send_group_message');
const { preview, receipt, busy, uncertain, error, review, edit, confirm } = useAssistantAction(props.scope);
const locked = computed(() => busy.value || !!preview.value || !!receipt.value);
const reviewed = computed(() => {
    const action = preview.value?.action;
    return action && action.kind !== 'create_activity' ? action : null;
});
const valid = computed(() => !!body.value.trim() && [...body.value.trim()].length <= 4000 &&
    !/^\/private(?:\s|$)/.test(body.value.trim()));

function reviewPost() {
    if (locked.value || !valid.value) return;
    void review({ kind: actionKind.value, activity_id: props.draft.activity_id, body: body.value.trim() });
}

function openDiscussion() {
    const target = receipt.value;
    const focus = target ? `&messageId=${encodeURIComponent(target.result_id)}` : '';
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.DISCUSSION_ROOM)}?activityId=${props.draft.activity_id}&manage=1${focus}` });
}
</script>

<template>
    <view class="discussion-draft" :class="isNotice ? 'notice-draft' : 'group-message-draft'">
        <text class="draft-caption">{{ draft.activity_title }} · {{ isNotice ? 'Notice draft' : 'Group message draft' }}</text>
        <label>
            <text>{{ isNotice ? 'Notice text' : 'Message text' }}</text>
            <textarea :disabled="locked" :class="isNotice ? 'notice-text' : 'group-message-text'" v-model="body"
                :aria-label="isNotice ? 'Notice text' : 'Message text'" auto-height :maxlength="4000" />
        </label>
        <text v-if="!valid" class="draft-error" role="alert">Enter public text of up to 4,000 characters.</text>
        <text v-if="error" class="draft-error" role="alert">{{ error }}</text>
        <view v-if="receipt" class="action-result" role="status">
            <text>{{ isNotice ? 'Notice published.' : 'Group message sent.' }}</text>
            <button size="mini" class="open-post" @click="openDiscussion">{{ isNotice ? 'View notice in discussion' : 'View message in discussion' }}</button>
        </view>
        <view v-else-if="preview && reviewed" class="action-review">
            <text class="review-heading">{{ isNotice ? 'Publish this notice?' : 'Send this group message?' }}</text>
            <text>{{ preview.organization }} · {{ preview.activity_title }} discussion</text>
            <text>Sender: {{ preview.sender }} · All joined members</text>
            <text class="review-body">{{ reviewed.body }}</text>
            <text class="draft-caption">Approval expires after two minutes.</text>
            <view class="review-controls">
                <button v-if="!uncertain" size="mini" :disabled="busy" @click="edit">{{ isNotice ? 'Edit notice' : 'Edit message' }}</button>
                <button size="mini" class="confirm-post" :class="isNotice ? 'confirm-notice' : 'confirm-message'" :disabled="busy" @click="confirm">
                    {{ busy ? 'Confirming…' : uncertain ? 'Retry confirmation' : isNotice ? 'Confirm publish notice' : 'Confirm send message' }}
                </button>
            </view>
        </view>
        <template v-else>
            <text class="draft-caption">Draft only. Edits clear when you leave the chat.</text>
            <view class="review-controls">
                <button size="mini" :class="isNotice ? 'review-notice' : 'review-message'" :disabled="busy || !valid" @click="reviewPost">
                    {{ busy ? 'Preparing review…' : isNotice ? 'Review publication' : 'Review message' }}
                </button>
                <button v-if="error" size="mini" @click="openDiscussion">Open discussion</button>
            </view>
        </template>
    </view>
</template>

<style scoped>
.discussion-draft, label { display: flex; flex-direction: column; gap: 6px; }
.discussion-draft { margin-top: 8px; }
textarea {
    box-sizing: border-box; width: 100%; min-height: 65px; padding: 8px;
    border: 1px solid #c5d0dd; border-radius: 8px; background: #fff;
}
.action-review, .action-result {
    display: flex; flex-direction: column; gap: 6px; padding: 10px; background: #fff;
    border: 1px solid #c5d0dd; border-radius: 8px;
}
.review-heading { font-weight: 700; }
.review-body { white-space: pre-wrap; }
.review-controls { display: flex; flex-wrap: wrap; gap: 6px; }
.review-controls button, .action-result button { margin: 0; }
.confirm-post { color: #fff; background: #b42332; }
.discussion-draft :deep(textarea) { word-break: normal; overflow-wrap: break-word; }
.draft-caption { color: #48556a; font-size: 13px; }
.draft-error { color: #9c2525; font-size: 13px; }
</style>
