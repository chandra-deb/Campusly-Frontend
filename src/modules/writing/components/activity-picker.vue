<script setup lang="ts">
import { ref, onUnmounted, watch } from 'vue';
import { getWritingActivities } from '@/app/data/api/writing';
import type { EligibleActivity } from '@/app/data/models/writing';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '@/modules/writing/utils/memory';
import { writingErrorMessage } from '../composables/use-post-editor';
const props = defineProps<{ modelValue: number[]; anonymous: boolean; disabled?: boolean; max: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: number[]]; requestNamed: [activityId: number] }>();
const choices = ref<EligibleActivity[]>([]), busy = ref(false), error = ref(''), more = ref(true);
let epoch = 0, cursor: string | undefined;
function reset() { epoch++; choices.value = []; busy.value = false; more.value = true; error.value = ''; cursor = undefined; }
const unregister = registerWritingStateReset(reset);
onUnmounted(() => { reset(); unregister(); });
async function load(refresh = false) {
    if (props.disabled || busy.value) return;
    if (refresh) reset();
    busy.value = true; error.value = ''; const e = epoch, g = writingStateGeneration();
    try {
        const page = await getWritingActivities({ cursor });
        if (e !== epoch || !isWritingStateCurrent(g)) return;
        const seen = new Set(choices.value.map(a => a.activity_id));
        choices.value = [...choices.value, ...page.items.filter(a => !seen.has(a.activity_id))];
        more.value = page.has_more; cursor = page.next_cursor ?? undefined;
    } catch (err) { if (e === epoch && isWritingStateCurrent(g)) error.value = writingErrorMessage(err); }
    finally { if (e === epoch && isWritingStateCurrent(g)) busy.value = false; }
}
function toggle(id: number) {
    if (props.disabled) return;
    const selected = props.modelValue.includes(id);
    if (!selected && props.modelValue.length >= Math.min(3, props.max)) return;
    if (props.anonymous && !selected) { emit('requestNamed', id); return; }
    emit('update:modelValue', selected ? props.modelValue.filter(value => value !== id) : [...props.modelValue, id]);
}
watch(() => props.disabled, disabled => { if (!disabled && choices.value.length === 0) void load(); }, { immediate: true });
</script>
<template>
    <view class="ap-root">
        <view v-if="error" role="alert" class="ap-error">{{ error }}</view>
        <view v-else-if="busy && !choices.length" class="ap-loading">Loading activities…</view>
        <view v-else-if="!choices.length" class="ap-empty">No eligible activities. You need a valid attendance check to link an activity.</view>
        <view v-else class="ap-list">
            <button
                v-for="activity in choices"
                :key="activity.activity_id"
                :disabled="disabled || (!modelValue.includes(activity.activity_id) && modelValue.length >= Math.min(3, max))"
                :aria-pressed="modelValue.includes(activity.activity_id)"
                :class="['ap-item', { 'ap-item--selected': modelValue.includes(activity.activity_id) }]"
                @click="toggle(activity.activity_id)"
            >
                <text class="ap-item-check">{{ modelValue.includes(activity.activity_id) ? '✓' : '+' }}</text>
                <text class="ap-item-title">{{ activity.title }}</text>
            </button>
        </view>
        <view class="ap-footer">
            <button :disabled="disabled || busy" class="ap-refresh" @click="load(true)">
                {{ busy ? 'Loading…' : 'Refresh' }}
            </button>
            <button v-if="more && choices.length" :disabled="disabled || busy" class="ap-more" @click="load()">
                More
            </button>
        </view>
    </view>
</template>
<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.ap-root { padding: 0 14px; }

.ap-error  { font-size: 12px; color: #b52d37; padding: 8px 0; }
.ap-loading{ font-size: 12px; color: #888; padding: 8px 0; }
.ap-empty  { font-size: 12px; color: #888; padding: 8px 0; line-height: 1.5; }

.ap-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 220px;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 2px 0;
}

.ap-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    text-align: left;
    margin: 0;
    background: #fff;
    border: 1.5px solid #ebebeb;
    border-radius: 10px;
    padding: 10px 12px;
    min-height: 44px;
    font-size: 13px;
    color: #333;
    transition: border-color 0.12s, background 0.12s;
}
.ap-item::after { border: 0; }
.ap-item:focus-visible { outline: 2px solid $primary; outline-offset: 2px; }
.ap-item--selected {
    background: #fff1ee;
    border-color: #e63946;
    color: #a84736;
}
.ap-item[disabled] { opacity: 0.45; }

.ap-item-check {
    font-size: 14px;
    font-weight: 700;
    min-width: 16px;
    text-align: center;
    flex-shrink: 0;
}
.ap-item-title {
    font-size: 13px;
    line-height: 1.4;
    overflow-wrap: anywhere;
}

.ap-footer {
    display: flex;
    gap: 8px;
    padding: 8px 0 4px;
}
.ap-refresh, .ap-more {
    margin: 0;
    font-size: 12px;
    background: #f5f5f5;
    border-radius: 20px;
    padding: 0 12px;
    min-height: 32px;
    color: #555;
}
.ap-refresh::after, .ap-more::after { border: 0; }
.ap-refresh[disabled] { opacity: 0.5; }
</style>
