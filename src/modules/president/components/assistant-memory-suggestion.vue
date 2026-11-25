<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import {
    acceptMemorySuggestion, previewMemorySuggestion, type MemoryChoice,
} from '@/app/data/api/personal-assistant.api';
import { ApiError } from '@/app/data/api/http.client';
import { preferenceLabel } from './assistant-memory-choices';

const props = defineProps<{ orgId: number; conversationId: string; turnId: string; disabled: boolean }>();
const emit = defineEmits<{ saved: []; accessLost: [] }>();
const pending = ref<MemoryChoice | null>(null);
const busy = ref(false);
const message = ref('');
const error = ref('');
let active = true;
onBeforeUnmount(() => { active = false; });

function report(failure: unknown, fallback: string) {
    if (!active) return;
    if (failure instanceof ApiError) {
        if (failure.statusCode === 401 || failure.statusCode === 403) {
            emit('accessLost');
            return;
        }
        if (failure.statusCode === 409) {
            error.value = 'There is already a saved choice of this kind. You can edit it in Personal memory.';
            return;
        }
    }
    error.value = fallback;
}

async function preview() {
    if (busy.value || props.disabled) return;
    busy.value = true;
    message.value = '';
    error.value = '';
    try {
        const result = await previewMemorySuggestion(props.orgId, props.conversationId, props.turnId);
        pending.value = result.suggestion;
        if (!pending.value) message.value = 'No supported lasting preference found in this message.';
    } catch (failure) {
        report(failure, 'Could not check this message for a preference.');
    } finally {
        busy.value = false;
    }
}

async function accept() {
    const choice = pending.value;
    if (!choice || busy.value || props.disabled) return;
    busy.value = true;
    error.value = '';
    try {
        const item = await acceptMemorySuggestion(props.orgId, props.conversationId, props.turnId, choice);
        pending.value = null;
        const fromThisTurn = item.source.kind === 'chat_suggestion' &&
            item.source.conversation_id === props.conversationId && item.source.turn_id === props.turnId;
        message.value = fromThisTurn ? 'Saved ' + preferenceLabel(item) + '.' : 'This preference is already saved.';
        if (active) emit('saved');
    } catch (failure) {
        report(failure, 'Could not confirm the save. Check Personal memory before trying again.');
    } finally {
        busy.value = false;
    }
}

function reject() {
    pending.value = null;
    error.value = '';
    message.value = 'Suggestion dismissed.';
}
</script>

<template>
    <section class="memory-suggestion">
        <button v-if="!pending" class="suggest-preference" :disabled="busy || disabled" @click="preview">
            Suggest preference
        </button>
        <view v-else class="suggestion-review">
            <text class="suggestion-choice">{{ preferenceLabel(pending) }}</text>
            <text class="suggestion-note">Save for future replies in this organization? Deleting this chat also removes the preference.</text>
            <view class="suggestion-actions">
                <button class="reject-preference" :disabled="busy || disabled" @click="reject">Dismiss</button>
                <button class="accept-preference" :disabled="busy || disabled" @click="accept">Save preference</button>
            </view>
        </view>
        <text v-if="busy" class="suggestion-note" role="status">
            {{ pending ? 'Saving preference…' : 'Checking preference…' }}
        </text>
        <text v-if="message" class="suggestion-note" role="status">{{ message }}</text>
        <text v-if="error" class="suggestion-error" role="alert">{{ error }}</text>
    </section>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.memory-suggestion { align-self: flex-end; max-width: 100%; display: grid; gap: 6px; }
.suggest-preference { justify-self: end; }
.memory-suggestion button { margin: 0; font-size: 13px; }
.suggestion-review { box-sizing: border-box; display: grid; gap: 8px; max-width: 330px; padding: 12px; border: 1px solid #dce3ed; border-radius: 12px; }
.suggestion-choice { font-weight: 650; }
.suggestion-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.accept-preference { color: $text-on-primary; background: $primary; }
.suggestion-note { color: $text-secondary; font-size: 13px; }
.suggestion-error { color: #9c2525; font-size: 13px; }
</style>
