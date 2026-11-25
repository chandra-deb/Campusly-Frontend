<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, nextTick, ref } from 'vue';
import {
    askAssistant, createAssistantConversation, deleteAssistantConversation, getAssistantAccess,
    listAssistantConversations, readAssistantConversation, renameAssistantConversation,
    type AssistantConversation, type AssistantConversationSummary, type AssistantPrompt,
} from '@/app/data/api/personal-assistant.api';
import { ApiError } from '@/app/data/api/http.client';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import AssistantActivityDraft from '../components/assistant-activity-draft.vue';
import AssistantDiscussionDraft from '../components/assistant-discussion-draft.vue';
import AssistantMemory from '../components/assistant-memory.vue';
import AssistantMemorySuggestion from '../components/assistant-memory-suggestion.vue';
import { usePresidentOrg } from '../composables/use-president-org';

const { org, workspaces, load, selectOrganization } = usePresidentOrg();
const loading = ref(true);
const available = ref(false);
const choosingWorkspace = ref(false);
const sending = ref(false);
const updating = ref(false);
const draft = ref('');
const replyError = ref('');
const managementError = ref('');
const memoryRevision = ref(0);
const pending = ref<AssistantPrompt | null>(null);
const conversations = ref<AssistantConversationSummary[]>([]);
const conversation = ref<AssistantConversation | null>(null);
const turns = computed(() => conversation.value?.turns ?? []);
const savedCount = computed(() => turns.value.filter(turn => !turn.transient).length);
const full = computed(() => savedCount.value >= 100);
const promptTooLong = computed(() => new TextEncoder().encode(draft.value.trim()).length > 2000);
const locked = computed(() => updating.value || sending.value);
let active = true;

function resetChat(next: AssistantConversation | null = null) {
    conversation.value = next;
    draft.value = '';
    pending.value = null;
    replyError.value = '';
}

function status(failure: unknown) {
    return failure instanceof ApiError ? failure.statusCode : undefined;
}

function accessLost(failure: unknown) {
    if (status(failure) !== 401 && status(failure) !== 403) return false;
    clearWorkspace();
    return true;
}

function clearWorkspace() {
    available.value = false;
    conversations.value = [];
    resetChat();
}

async function readList(orgId: number) {
    const items = await listAssistantConversations(orgId);
    if (!active) return;
    conversations.value = items;
    if (items.some(item => item.id === conversation.value?.id)) return;
    if (!items.length) {
        resetChat();
        return;
    }
    const next = await readAssistantConversation(orgId, items[0].id);
    if (active) resetChat(next);
}

async function loadWorkspace() {
    const workspace = org.value;
    if (!workspace || locked.value) return;
    updating.value = true;
    managementError.value = '';
    clearWorkspace();
    try {
        const access = await getAssistantAccess(workspace.orgId);
        if (!active) return;
        available.value = access.available;
        if (available.value) await readList(workspace.orgId);
    } catch (failure) {
        if (active && !accessLost(failure) && status(failure) !== 404) {
            managementError.value = 'Could not load conversations.';
        }
    } finally {
        updating.value = false;
    }
}

onLoad(async () => {
    await load();
    if (active) await loadWorkspace();
    loading.value = false;
});
onUnload(() => { active = false; });

async function openMemorySource(conversationId: string, turnId: string) {
    if (locked.value) return;
    await pickConversation(conversationId);
    if (!active || conversation.value?.id !== conversationId) return;
    await nextTick();
    uni.pageScrollTo({ selector: '#assistant-turn-' + turnId, duration: 200 });
}

function changeWorkspace(id: number) {
    if (locked.value) return;
    choosingWorkspace.value = false;
    if (org.value?.orgId !== id && selectOrganization(id)) void loadWorkspace();
}

async function pickConversation(id: string) {
    const workspace = org.value;
    if (!workspace || locked.value || conversation.value?.id === id) return;
    updating.value = true;
    managementError.value = '';
    try {
        const result = await readAssistantConversation(workspace.orgId, id);
        if (active) resetChat(result);
    } catch (failure) {
        if (active && !accessLost(failure)) {
            managementError.value = 'Could not open this conversation.';
        }
    } finally {
        updating.value = false;
    }
}

async function newConversation() {
    const workspace = org.value;
    if (!workspace || locked.value || conversations.value.length >= 20) return;
    updating.value = true;
    managementError.value = '';
    try {
        const result = await createAssistantConversation(workspace.orgId);
        if (!active) return;
        conversations.value.push({ id: result.id, title: result.title });
        resetChat(result);
    } catch (failure) {
        if (!active || accessLost(failure)) return;
        managementError.value = status(failure) === 409 ? 'You can keep up to 20 conversations here.' :
            'Could not confirm the new conversation. Check the list before trying again.';
        try {
            await readList(workspace.orgId);
        } catch { /* the reload action remains available */ }
    } finally {
        updating.value = false;
    }
}

function renameConversation() {
    const workspace = org.value;
    const current = conversation.value;
    if (!workspace || !current || locked.value) return;
    uni.showModal({
        title: 'Rename conversation',
        editable: true,
        content: current.title,
        confirmText: 'Save',
        success: async ({ confirm, content }) => {
            if (!confirm || !active || locked.value || conversation.value?.id !== current.id) return;
            const title = content?.trim() ?? '';
            if (!title || Array.from(title).length > 80 || /[\u0000-\u001f]/.test(title)) {
                managementError.value = 'Use a title of 1–80 characters on one line.';
                return;
            }
            updating.value = true;
            managementError.value = '';
            try {
                const summary = await renameAssistantConversation(workspace.orgId, current.id, title);
                if (!active) return;
                current.title = summary.title;
                conversations.value = conversations.value.map(item => item.id === summary.id ? summary : item);
            } catch (failure) {
                if (active && !accessLost(failure)) managementError.value = 'Could not rename the conversation.';
            } finally {
                updating.value = false;
            }
        },
    });
}

function removeConversation() {
    const workspace = org.value;
    const current = conversation.value;
    if (!workspace || !current || locked.value) return;
    uni.showModal({
        title: 'Delete this conversation?',
        content: 'This permanently removes its messages and any preferences saved from them.',
        confirmText: 'Delete',
        success: async ({ confirm }) => {
            if (!confirm || !active || locked.value || conversation.value?.id !== current.id) return;
            updating.value = true;
            managementError.value = '';
            try {
                try {
                    await deleteAssistantConversation(workspace.orgId, current.id);
                } catch (failure) {
                    if (status(failure) !== 404) throw failure;
                }
                if (!active) return;
                conversations.value = conversations.value.filter(item => item.id !== current.id);
                memoryRevision.value++;
                resetChat();
                await readList(workspace.orgId);
            } catch (failure) {
                if (active && !accessLost(failure)) managementError.value = 'Could not update conversations. Reload the list to check.';
            } finally {
                updating.value = false;
            }
        },
    });
}

function send(event: { detail: { value: { message?: string } } }) {
    // The form reads the current field. H5 throttles textarea v-model updates.
    draft.value = event.detail.value.message ?? '';
    const prompt = draft.value.trim();
    if (!conversation.value || !prompt || pending.value || locked.value || full.value || promptTooLong.value) return;
    pending.value = { turn_id: crypto.randomUUID(), prompt };
    draft.value = '';
    void deliver();
}

function openActivity(id: number) {
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${id}` });
}

function edit() {
    if (!pending.value || locked.value) return;
    draft.value = pending.value.prompt;
    pending.value = null;
    replyError.value = '';
}

async function deliver() {
    const workspace = org.value;
    const turn = pending.value;
    const current = conversation.value;
    if (!workspace || !turn || !current || locked.value || full.value) return;

    sending.value = true;
    replyError.value = '';
    try {
        const result = await askAssistant(workspace.orgId, current.id, turn);
        if (result.turn_id !== turn.turn_id || result.prompt !== turn.prompt) throw new Error('Unexpected assistant reply');
        if (!active) return;
        if (!current.turns.some(item => item.turn_id === turn.turn_id)) {
            if (result.transient && current.turns.filter(item => item.transient).length >= 20) {
                current.turns.splice(current.turns.findIndex(item => item.transient), 1);
            }
            current.turns.push(result);
        }
        pending.value = null;
    } catch (failure) {
        if (!active || accessLost(failure)) return;
        if (status(failure) === 404) {
            conversations.value = conversations.value.filter(item => item.id !== current.id);
            resetChat();
            managementError.value = 'The conversation is no longer available.';
            return;
        }
        if (failure instanceof ApiError && failure.statusCode === 409) {
            const data = failure.data as { detail?: { code?: string } } | null;
            if (data?.detail?.code === 'personal_preferences_changed') {
                replyError.value = 'Your preferences changed. Retry to use the latest choices.';
                return;
            }
            try {
                const latest = await readAssistantConversation(workspace.orgId, current.id);
                if (!active) return;
                conversation.value = latest;
                if (latest.turns.some(item => item.turn_id === turn.turn_id && item.prompt === turn.prompt)) {
                    pending.value = null;
                    return;
                }
            } catch (refreshError) {
                if (!active || accessLost(refreshError)) return;
            }
            replyError.value = 'The conversation changed. Check the history before retrying.';
            return;
        }
        replyError.value = status(failure) === 504 ? 'The assistant took too long. You can retry.' :
            status(failure) === 503 ? 'The assistant is busy. You can retry.' :
                'Could not get a reply. Check your connection or retry.';
    } finally {
        sending.value = false;
    }
}
</script>

<template>
    <view class="assistant">
        <text v-if="loading" role="status">Checking access…</text>
        <template v-else>
            <header class="workspace">
                <text class="title">Ask Campusly</text>
                <view class="workspace-row">
                    <text v-if="org">{{ org.orgName }} · Private chat</text>
                    <button v-if="workspaces.length > 1" class="workspace-picker" :disabled="locked"
                        :aria-expanded="choosingWorkspace" @click="choosingWorkspace = !choosingWorkspace">
                        Switch organization
                    </button>
                </view>
                <view v-if="choosingWorkspace" class="workspace-options">
                    <button v-for="workspace in workspaces" :key="workspace.orgId" class="workspace-option"
                        :disabled="locked || org?.orgId === workspace.orgId"
                        @click="changeWorkspace(workspace.orgId)">{{ workspace.orgName }}</button>
                </view>
            </header>
            <text v-if="updating" role="status">Updating conversations…</text>
            <view v-if="managementError" class="management-error">
                <text class="error" role="alert">{{ managementError }}</text>
                <button class="reload-list" :disabled="locked" @click="loadWorkspace">Reload conversations</button>
            </view>
            <text v-if="!available && !updating && !managementError">The personal assistant is unavailable for this account.</text>
            <template v-if="available">
                <AssistantMemory v-if="org" :key="org.orgId" :org-id="org.orgId" :revision="memoryRevision"
                    :locked="locked" @access-lost="clearWorkspace" @open-source="openMemorySource" />
                <view class="conversation-heading">
                    <text class="section-title">Conversations</text>
                    <button class="new-chat" :disabled="locked || conversations.length >= 20" @click="newConversation">New chat</button>
                </view>
                <view v-if="conversations.length" class="conversation-list">
                    <button v-for="item in conversations" :key="item.id" class="conversation-item"
                        :class="{ selected: conversation?.id === item.id }" :disabled="locked"
                        :aria-current="conversation?.id === item.id ? 'true' : undefined"
                        @click="pickConversation(item.id)">{{ item.title }}</button>
                </view>
                <text v-else-if="!updating" class="empty-list">Start a conversation to plan an activity.</text>

                <template v-if="conversation">
                    <view class="conversation-tools">
                        <text class="section-title active-title">{{ conversation.title }}</text>
                        <view class="chat-actions">
                            <button class="rename-chat" :disabled="locked" @click="renameConversation">Rename</button>
                            <button class="delete-chat" :disabled="locked" @click="removeConversation">Delete</button>
                        </view>
                    </view>
                    <view class="transcript" aria-live="polite">
                        <view v-if="!turns.length && !pending" class="bubble">
                            <text>Try “When and where is the next workshop?” or “Draft a workshop called Intro to Python for 30 people.” Use sample information.</text>
                        </view>
                        <template v-for="turn in turns" :key="turn.turn_id">
                            <view :id="'assistant-turn-' + turn.turn_id" class="bubble prompt">{{ turn.prompt }}</view>
                            <AssistantMemorySuggestion
                                v-if="org && !turn.transient && /^i\s+always\s+prefer\s+/i.test(turn.prompt)"
                                :key="conversation.id + ':' + turn.turn_id"
                                :org-id="org.orgId" :conversation-id="conversation.id" :turn-id="turn.turn_id"
                                :disabled="locked" @access-lost="clearWorkspace" @saved="memoryRevision++" />
                            <view class="bubble reply">
                                <text>{{ turn.reply }}</text>
                                <AssistantActivityDraft v-if="turn.draft?.kind === 'activity' && org" :draft="turn.draft" :organization="org.orgName"
                                    :scope="{ orgId: org.orgId, conversationId: conversation.id, actionId: turn.turn_id }" />
                                <AssistantDiscussionDraft v-if="turn.draft && turn.draft.kind !== 'activity' && org" :draft="turn.draft"
                                    :scope="{ orgId: org.orgId, conversationId: conversation.id, actionId: turn.turn_id }" />
                                <view v-if="turn.sources?.length" class="assistant-sources">
                                    <template v-for="source in turn.sources" :key="source.id">
                                        <button v-if="source.kind === 'activity'" class="activity-source"
                                            @click="openActivity(source.id)">Open {{ source.label }}</button>
                                        <text v-else>{{ source.label }}{{ source.current ? ' · Current workspace' : '' }}</text>
                                    </template>
                                    <text class="source-caption">Source · {{ turn.sources[0].kind === 'activity'
                                        ? 'Campusly activity record' : 'Campusly organization roles' }}</text>
                                </view>
                            </view>
                        </template>
                        <view v-if="pending" class="bubble prompt">{{ pending.prompt }}</view>
                        <text v-if="sending" role="status">Preparing reply…</text>
                        <view v-else-if="pending" class="retry">
                            <text class="error" role="alert">{{ replyError }}</text>
                            <view class="retry-actions">
                                <button :disabled="locked" @click="edit">Edit message</button>
                                <button class="retry-send" :disabled="full || locked" @click="deliver">Retry</button>
                            </view>
                        </view>
                    </view>
                    <text v-if="savedCount > 2" class="source-caption">
                        Replies use up to eight recent saved turns within a text limit. Earlier messages stay in this chat.
                    </text>
                    <text v-if="full" role="status">This conversation has reached 100 turns.</text>
                    <form v-else-if="!pending" class="assistant-composer" @submit="send">
                        <view class="composer-fields">
                            <textarea :key="conversation.id + ':' + turns.length" v-model="draft" auto-height :maxlength="-1" :disabled="locked"
                                name="message" aria-label="Message" placeholder="Write a message" />
                            <text v-if="promptTooLong" class="error">Your message exceeds the 2,000-byte limit.</text>
                            <button class="send" form-type="submit" :disabled="locked || !draft.trim() || promptTooLong">Send</button>
                        </view>
                    </form>
                </template>
            </template>
        </template>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.assistant { max-width: 680px; margin: 0 auto; padding: 20px 16px 28px; font-family: system-ui, sans-serif; color: $text-primary; }
.workspace, .transcript, .composer-fields { display: flex; flex-direction: column; gap: 10px; }
.workspace { padding-bottom: 16px; border-bottom: 1px solid #dce3ed; }
.workspace-row, .conversation-heading, .conversation-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.workspace-picker { margin: 0; color: #70303a; background: #f6e9eb; font-size: 14px; }
.workspace-options { display: flex; flex-wrap: wrap; gap: 6px; }
.workspace-option { margin: 0; font-size: 14px; }
.title { font-size: 24px; font-weight: 750; }
.section-title { font-weight: 700; }
.conversation-heading { margin: 16px 0 8px; }
.conversation-list { display: flex; flex-direction: column; gap: 4px; max-height: 132px; overflow-y: auto; }
.conversation-item { width: 100%; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.conversation-item.selected { color: #752631; background: #f6e9eb; font-weight: 650; }
.conversation-tools { margin-top: 16px; border-top: 1px solid #dce3ed; padding-top: 12px; }
.active-title { min-width: 0; overflow-wrap: anywhere; }
.chat-actions, .retry-actions { display: flex; justify-content: flex-end; gap: 8px; }
.chat-actions button, .retry-actions button, .conversation-list button, .conversation-heading button, .reload-list { margin: 0; font-size: 14px; }
.empty-list { color: $text-secondary; }
.transcript { min-height: 126px; padding: 16px 0; }
.bubble { align-self: flex-start; max-width: 92%; background: #eff3f8; border-radius: 16px; padding: 12px 14px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
.assistant-sources { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.activity-source { margin: 0; font-size: 14px; white-space: normal; overflow-wrap: anywhere; }
.source-caption { color: $text-secondary; font-size: 12px; }
.prompt { align-self: flex-end; color: $text-on-primary; background: $primary; }
.assistant-composer textarea { box-sizing: border-box; width: 100%; padding: 10px; min-height: 52px; border: 1px solid #c5d0dd; border-radius: 10px; }
.send, .retry-send, .new-chat { align-self: flex-end; padding: 0 16px; margin: 0; color: $text-on-primary; background: $primary; }
.send[disabled], .new-chat[disabled], .retry-send[disabled] { opacity: .55; }
.retry, .management-error { border: 1px solid #e3c7c7; border-radius: 12px; padding: 12px; }
.management-error { margin-top: 12px; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.retry-actions { margin-top: 8px; }
.error, .delete-chat { color: #9c2525; }
</style>
