import { ref } from 'vue';
import { ApiError } from '@/app/data/api/http.client';
import {
    confirmAssistantAction, previewAssistantAction,
    type AssistantAction, type AssistantActionPreview, type AssistantActionReceipt, type AssistantActionScope,
} from '@/app/data/api/personal-assistant.api';

export function useAssistantAction(scope: AssistantActionScope) {
    const preview = ref<AssistantActionPreview | null>(null);
    const receipt = ref<AssistantActionReceipt | null>(null);
    const busy = ref(false);
    const uncertain = ref(false);
    const error = ref('');

    async function review(action: AssistantAction) {
        if (busy.value || preview.value || receipt.value) return;
        busy.value = true;
        error.value = '';
        try {
            preview.value = await previewAssistantAction(scope, action);
        } catch (failure) {
            error.value = failure instanceof ApiError && (failure.statusCode === 401 || failure.statusCode === 403)
                ? 'Your current permissions do not allow this action.'
                : failure instanceof ApiError && failure.statusCode === 404 ? 'Open the activity discussion and check your membership.'
                    : 'Could not prepare the review. Check the draft and retry.';
        } finally {
            busy.value = false;
        }
    }

    function edit() {
        if (busy.value || uncertain.value) return;
        preview.value = null;
        error.value = '';
    }

    async function confirm() {
        const approved = preview.value;
        if (busy.value || !approved || receipt.value) return;
        busy.value = true;
        error.value = '';
        try {
            const result = await confirmAssistantAction(scope, approved);
            if (result.action_id !== scope.actionId || result.kind !== approved.action.kind) {
                throw new Error('Unexpected action receipt');
            }
            uncertain.value = false;
            preview.value = null;
            receipt.value = result;
        } catch (failure) {
            if (failure instanceof ApiError && (failure.statusCode === 401 || failure.statusCode === 403)) {
                uncertain.value = false;
                preview.value = null;
                error.value = 'Your current permissions do not allow this action.';
            } else if (failure instanceof ApiError && (failure.statusCode === 404 || failure.statusCode === 409)) {
                uncertain.value = false;
                preview.value = null;
                error.value = 'Please review the action again before confirming.';
            } else {
                uncertain.value = true;
                error.value = 'Success is unconfirmed. Retry using this same approval.';
            }
        } finally {
            busy.value = false;
        }
    }

    return { preview, receipt, busy, uncertain, error, review, edit, confirm };
}
