<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
    listAssistantMemory, removeAssistantMemory, saveAssistantMemory, updateAssistantMemory,
    type AssistantPreference, type MemoryKind,
} from '@/app/data/api/personal-assistant.api';
import { ApiError } from '@/app/data/api/http.client';
import { preferenceGroups, preferenceLabel } from './assistant-memory-choices';

const props = defineProps<{ orgId: number; revision: number; locked: boolean }>();
const emit = defineEmits<{ accessLost: []; openSource: [conversationId: string, turnId: string] }>();

const entries = ref<AssistantPreference[]>([]);
const open = ref(false);
const busy = ref(false);
const loaded = ref(false);
const error = ref('');
const status = ref('');
const editing = ref<{ item: AssistantPreference; value: string } | null>(null);
const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
let active = true;
let requestedRevision = props.revision;
onBeforeUnmount(() => { active = false; });
const rows = computed(() => preferenceGroups.map(group => ({
    ...group,
    saved: entries.value.find(item => item.kind === group.kind),
})));

watch([() => props.revision, busy], ([revision, working]) => {
    if (open.value && !working && revision !== requestedRevision) void load();
});

function report(failure: unknown, message: string) {
    if (!active) return;
    if (failure instanceof ApiError && [401, 403].includes(failure.statusCode)) {
        entries.value = [];
        emit('accessLost');
        return;
    }
    error.value = message;
}

async function load() {
    requestedRevision = props.revision;
    editing.value = null;
    status.value = '';
    busy.value = true;
    error.value = '';
    try {
        entries.value = await listAssistantMemory(props.orgId);
        loaded.value = true;
    } catch (failure) {
        loaded.value = false;
        report(failure, 'Could not load your preferences.');
    } finally {
        busy.value = false;
    }
}

function toggle() {
    open.value = !open.value;
    status.value = '';
    if (open.value) void load();
}

function startEdit(item: AssistantPreference) {
    editing.value = { item, value: item.value };
    status.value = '';
    error.value = '';
}

async function save(kind: MemoryKind, value: string, previous?: AssistantPreference) {
    busy.value = true;
    error.value = '';
    status.value = '';
    try {
        const item = previous ? await updateAssistantMemory(props.orgId, previous, value) :
            await saveAssistantMemory(props.orgId, kind, value);
        editing.value = null;
        entries.value = [...entries.value.filter(entry => entry.kind !== kind), item];
        status.value = (previous ? 'Updated to ' : 'Saved ') + preferenceLabel(item) + '.';
    } catch (failure) {
        report(failure, failure instanceof ApiError && failure.statusCode === 409 ?
            'This preference changed. Reload before saving.' :
            'Could not confirm the save. Reload to check your preferences.');
    } finally {
        busy.value = false;
    }
}

function remove(item: AssistantPreference) {
    uni.showModal({
        title: 'Remove this preference?',
        content: preferenceLabel(item),
        confirmText: 'Remove',
        success: async ({ confirm }) => {
            if (!confirm || !active || busy.value) return;
            busy.value = true;
            error.value = '';
            status.value = '';
            try {
                await removeAssistantMemory(props.orgId, item.id);
                entries.value = entries.value.filter(entry => entry.id !== item.id);
                if (editing.value?.item.id === item.id) editing.value = null;
                status.value = 'Removed ' + preferenceLabel(item) + '.';
            } catch (failure) {
                report(failure, 'Could not confirm removal. Reload to check your preferences.');
            } finally {
                busy.value = false;
            }
        },
    });
}
</script>

<template>
    <section class="memory">
        <button class="memory-toggle" :aria-expanded="open" :disabled="busy" @click="toggle">
            {{ open ? 'Hide personal memory' : 'Personal memory' }}
        </button>
        <view v-if="open" class="memory-body">
            <text class="memory-note">Your saved preferences shape workshop checklist replies in this organization.</text>
            <text v-if="busy" role="status">Updating preferences…</text>
            <view v-if="error" class="memory-error">
                <text role="alert">{{ error }}</text>
                <button :disabled="busy" @click="load">Reload</button>
            </view>
            <template v-if="loaded">
                <view v-for="group in rows" :key="group.kind" class="memory-row">
                    <text class="memory-label">{{ group.label }}</text>
                    <view v-if="group.saved" class="memory-actions">
                        <text class="saved-preference">{{ preferenceLabel(group.saved) }}</text>
                        <button class="memory-edit" :disabled="busy" :aria-label="'Edit ' + group.label"
                            @click="startEdit(group.saved)">Edit</button>
                        <button class="memory-remove" :disabled="busy" :aria-label="'Remove ' + group.label"
                            @click="remove(group.saved)">Remove</button>
                    </view>
                    <view v-else class="memory-actions">
                        <button v-for="choice in group.choices" :key="choice.value" class="memory-save"
                            :disabled="busy" :aria-label="'Save ' + choice.label"
                            @click="save(group.kind, choice.value)">{{ choice.label }}</button>
                    </view>
                    <text v-if="group.saved" class="memory-note memory-provenance">
                        {{ group.saved.source.kind === 'manual' ? 'Saved manually' : 'From a chat suggestion' }}
                        · Updated {{ timestamp.format(new Date(group.saved.updated_at)) }}
                    </text>
                    <button v-if="group.saved?.source.kind === 'chat_suggestion'" class="memory-source"
                        :disabled="busy || locked"
                        @click="emit('openSource', group.saved.source.conversation_id, group.saved.source.turn_id)">Open source message</button>
                    <view v-if="editing?.item.kind === group.kind" class="memory-editor">
                        <view class="memory-actions" role="group" :aria-label="'Choose ' + group.label">
                            <button v-for="choice in group.choices" :key="choice.value" class="memory-option"
                                :class="{ selected: editing.value === choice.value }" :disabled="busy"
                                :aria-pressed="editing.value === choice.value"
                                @click="editing.value = choice.value">{{ choice.label }}</button>
                        </view>
                        <view class="memory-actions">
                            <button :disabled="busy" @click="editing = null">Cancel</button>
                            <button class="memory-apply" :disabled="busy || editing.value === editing.item.value"
                                @click="save(group.kind, editing.value, editing.item)">Save changes</button>
                        </view>
                    </view>
                </view>
            </template>
            <text v-if="status" class="memory-note" role="status">{{ status }}</text>
        </view>
    </section>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.memory { margin-top: 16px; }
.memory-toggle { margin: 0; color: #752631; background: #f6e9eb; font-size: 14px; }
.memory-body { display: grid; gap: 12px; margin-top: 8px; padding: 14px; border: 1px solid #dce3ed; border-radius: 12px; }
.memory-row, .memory-error { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.memory-label { font-weight: 650; }
.memory-provenance, .memory-editor { width: 100%; }
.memory-editor { display: grid; gap: 8px; padding: 8px; background: #eff3f8; border-radius: 8px; }
.memory-option.selected { background: #f6e9eb; color: #752631; }
.memory-apply { color: $text-on-primary; background: $primary; }
.memory-apply[disabled] { opacity: .55; }
.memory-note { color: $text-secondary; font-size: 13px; }
.memory-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.memory-actions button, .memory-error button, .memory-source { margin: 0; font-size: 13px; }
.memory-error, .memory-remove { color: #9c2525; }
</style>
