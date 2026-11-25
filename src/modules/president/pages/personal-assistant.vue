<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import { askAssistant, getAssistantAccess } from '@/app/data/api/personal-assistant.api';
import { usePresidentOrg } from '../composables/use-president-org';

const { org, load } = usePresidentOrg();
const loading = ref(true);
const available = ref(false);
const busy = ref(false);
const draft = ref('');
const error = ref('');
const turns = ref<{ prompt: string; reply: string }[]>([]);
const promptTooLong = computed(() => new TextEncoder().encode(draft.value.trim()).length > 2000);
let active = true;

onLoad(async () => {
    try {
        const workspace = await load();
        if (workspace) available.value = (await getAssistantAccess(workspace.orgId)).available;
    } catch {
        available.value = false;
    } finally {
        loading.value = false;
    }
});
onUnload(() => { active = false; });

async function send() {
    const workspace = org.value;
    const prompt = draft.value.trim();
    if (!workspace || !available.value || !prompt || busy.value || promptTooLong.value) return;

    busy.value = true;
    error.value = '';
    try {
        const result = await askAssistant(workspace.orgId, prompt);
        if (!active) return;
        turns.value.push({ prompt, reply: result.reply });
        draft.value = '';
    } catch {
        if (active) error.value = 'Could not get a reply. Try again.';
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
            <view class="transcript" aria-live="polite">
                <view v-if="!turns.length" class="bubble">
                    <text>Try asking for a workshop checklist. Use sample information in this local demo.</text>
                </view>
                <template v-for="(turn, index) in turns" :key="index">
                    <view class="bubble prompt">{{ turn.prompt }}</view>
                    <view class="bubble reply">{{ turn.reply }}</view>
                </template>
                <text v-if="busy" role="status">Preparing reply…</text>
            </view>
            <view class="assistant-composer">
                <textarea :key="turns.length" v-model="draft" auto-height :maxlength="-1" :disabled="busy"
                    aria-label="Message" placeholder="Write a message" />
                <text v-if="promptTooLong" class="error">Your message exceeds the 2,000-byte limit.</text>
                <text v-if="error" class="error" role="alert">{{ error }}</text>
                <button class="send" :disabled="busy || !draft.trim() || promptTooLong" @click="send">Send</button>
            </view>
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
.send { align-self: flex-end; padding: 0 22px; margin: 0; color: $text-on-primary; background: $primary; }
.send[disabled] { opacity: .55; }
.error { color: #9c2525; }
</style>
