<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import {
    askAssistant, deleteAssistantConversation, getAssistantAccess,
    openAssistantConversation, readAssistantConversation,
    type AssistantConversation, type AssistantPrompt,
} from '@/app/data/api/personal-assistant.api';
import { ApiError } from '@/app/data/api/http.client';
import { usePresidentOrg } from '../composables/use-president-org';

const { org, load } = usePresidentOrg();
const loading = ref(true);
const available = ref(false);
const busy = ref(false);
const draft = ref('');
const error = ref('');
const pending = ref<AssistantPrompt | null>(null);
const conversation = ref<AssistantConversation | null>(null);
const turns = computed(() => conversation.value?.turns ?? []);
const full = computed(() => turns.value.length >= 100);
const changingConversation = ref(false);
const conversationError = ref('');
const promptTooLong = computed(() => new TextEncoder().encode(draft.value.trim()).length > 2000);
let active = true;

onLoad(async () => {
    try {
        const workspace = await load();
        if (workspace) available.value = (await getAssistantAccess(workspace.orgId)).available;
        if (available.value) await openConversation();
    } catch {
        available.value = false;
    } finally {
        loading.value = false;
    }
});
onUnload(() => { active = false; });

async function openConversation() {
    const workspace = org.value;
    if (!workspace || changingConversation.value) return;
    changingConversation.value = true;
    conversationError.value = '';
    try {
        const result = await openAssistantConversation(workspace.orgId);
        if (active) conversation.value = result;
    } catch {
        if (active) conversationError.value = 'Could not open your conversation.';
    } finally {
        changingConversation.value = false;
    }
}

function removeConversation() {
    const workspace = org.value;
    const current = conversation.value;
    if (!workspace || !current || busy.value || changingConversation.value) return;
    uni.showModal({
        title: 'Delete this conversation?',
        content: 'This permanently removes its messages.',
        confirmText: 'Delete',
        success: async ({ confirm }) => {
            if (!confirm || !active || busy.value || conversation.value?.id !== current.id) return;
            changingConversation.value = true;
            conversationError.value = '';
            try {
                await deleteAssistantConversation(workspace.orgId, current.id);
                if (!active) return;
                conversation.value = null;
                draft.value = '';
                pending.value = null;
            } catch (failure) {
                if (active) {
                    if (failure instanceof ApiError && failure.statusCode === 404) {
                        conversation.value = null;
                        draft.value = '';
                        pending.value = null;
                    } else {
                        conversationError.value = 'Could not delete the conversation.';
                    }
                }
            } finally {
                changingConversation.value = false;
            }
        },
    });
}

function send() {
    const prompt = draft.value.trim();
    if (!conversation.value || !prompt || pending.value || busy.value || changingConversation.value || full.value || promptTooLong.value) return;
    pending.value = { turn_id: crypto.randomUUID(), prompt };
    draft.value = '';
    void deliver();
}

function edit() {
    if (!pending.value || busy.value) return;
    draft.value = pending.value.prompt;
    pending.value = null;
    error.value = '';
}

async function deliver() {
    const workspace = org.value;
    const turn = pending.value;
    const current = conversation.value;
    if (!workspace || !turn || !current || busy.value || changingConversation.value || full.value) return;

    busy.value = true;
    error.value = '';
    try {
        const result = await askAssistant(workspace.orgId, current.id, turn);
        if (result.turn_id !== turn.turn_id) throw new Error('Unexpected assistant reply');
        if (!active) return;
        if (!current.turns.some(item => item.turn_id === turn.turn_id)) {
            current.turns.push(result);
        }
        pending.value = null;
    } catch (failure) {
        if (!active) return;
        const status = failure instanceof ApiError ? failure.statusCode : undefined;
        if (status === 401 || status === 403) {
            conversation.value = null;
            pending.value = null;
            available.value = false;
            return;
        }
        if (status === 404) {
            conversation.value = null;
            pending.value = null;
            conversationError.value = 'The conversation is no longer available.';
            return;
        }
        if (status === 409) {
            try {
                const latest = await readAssistantConversation(workspace.orgId, current.id);
                if (active) conversation.value = latest;
            } catch { /* retain the current transcript when refresh also fails */ }
            error.value = 'The conversation changed. Check the history before retrying.';
            return;
        }
        error.value = status === 504 ? 'The assistant took too long. You can retry.' :
            status === 503 ? 'The assistant is busy. You can retry.' :
                'Could not get a reply. Check your connection or retry.';
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <view class="assistant">
        <text v-if="loading" role="status">Checking access…</text>
        <text v-else-if="!available">The personal assistant is unavailable for this account.</text>
        <template v-else>
            <header class="workspace">
                <text class="title">Ask Campusly</text>
                <text>{{ org?.orgName }} · Private chat</text>
            </header>
            <text v-if="conversationError" class="error" role="alert">{{ conversationError }}</text>
            <text v-if="changingConversation" role="status">Updating conversation…</text>
            <button v-if="!conversation && !changingConversation" class="start-chat" @click="openConversation">
                Open chat
            </button>
            <template v-if="conversation">
                <view class="conversation-tools">
                    <text>{{ conversation.title }}</text>
                    <button class="delete-chat" :disabled="busy || changingConversation" @click="removeConversation">
                        Delete conversation
                    </button>
                </view>
                <view class="transcript" aria-live="polite">
                    <view v-if="!turns.length && !pending" class="bubble">
                        <text>Try asking for a workshop checklist. Use sample information in this local demo.</text>
                    </view>
                    <template v-for="turn in turns" :key="turn.turn_id">
                        <view class="bubble prompt">{{ turn.prompt }}</view>
                        <view class="bubble reply">{{ turn.reply }}</view>
                    </template>
                    <view v-if="pending" class="bubble prompt">{{ pending.prompt }}</view>
                    <text v-if="busy" role="status">Preparing reply…</text>
                    <view v-else-if="pending" class="retry">
                        <text class="error" role="alert">{{ error }}</text>
                        <view class="retry-actions">
                            <button class="edit" @click="edit">Edit message</button>
                            <button class="retry-send" :disabled="full || changingConversation" @click="deliver">Retry</button>
                        </view>
                    </view>
                </view>
                <text v-if="full" role="status">This conversation has reached 100 turns.</text>
                <view v-else-if="!pending" class="assistant-composer">
                    <textarea :key="turns.length" v-model="draft" auto-height :maxlength="-1" :disabled="busy"
                        aria-label="Message" placeholder="Write a message" />
                    <text v-if="promptTooLong" class="error">Your message exceeds the 2,000-byte limit.</text>
                    <button class="send" :disabled="busy || changingConversation || !draft.trim() || promptTooLong" @click="send">Send</button>
                </view>
            </template>
        </template>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.assistant { max-width: 680px; margin: 0 auto; padding: 20px 16px 28px; font-family: system-ui, sans-serif; color: $text-primary; }
.workspace, .transcript, .assistant-composer { display: flex; flex-direction: column; gap: 10px; }
.workspace { padding-bottom: 16px; border-bottom: 1px solid #dce3ed; }
.title { font-size: 24px; font-weight: 750; }
.transcript { min-height: 160px; padding: 18px 0; }
.bubble { align-self: flex-start; max-width: 92%; background: #eff3f8; border-radius: 16px; padding: 12px 14px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
.prompt { align-self: flex-end; color: $text-on-primary; background: $primary; }
.assistant-composer textarea { box-sizing: border-box; width: 100%; padding: 10px; min-height: 52px; border: 1px solid #c5d0dd; border-radius: 10px; }
.send, .retry-send { align-self: flex-end; padding: 0 22px; margin: 0; color: $text-on-primary; background: $primary; }
.send[disabled] { opacity: .55; }
.retry { border: 1px solid #e3c7c7; border-radius: 12px; padding: 12px; }
.retry-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.retry-actions button { margin: 0; font-size: 14px; }
.conversation-tools { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; }
.conversation-tools button, .start-chat { margin: 0; font-size: 14px; }
.delete-chat { color: #9c2525; }
.error { color: #9c2525; }
</style>
