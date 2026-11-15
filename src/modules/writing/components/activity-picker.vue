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
    <view>
        <text>Link an activity (up to {{ Math.min(3, max) }}). Requires a valid attendance check; no credit is granted.</text>
        <text v-if="anonymous">Linking an activity requires your name. You'll be asked before switching.</text>
        <view v-for="id in modelValue" :key="id"><text>{{ choices.find(a => a.activity_id === id)?.title ?? `Selected activity ${id} — eligibility will be rechecked` }}</text><button :disabled="disabled" @click="emit('update:modelValue', modelValue.filter(value => value !== id))">Remove activity</button></view>
        <button v-for="activity in choices" :key="activity.activity_id" :disabled="disabled || (!modelValue.includes(activity.activity_id) && modelValue.length >= Math.min(3, max))" :aria-pressed="modelValue.includes(activity.activity_id)" @click="toggle(activity.activity_id)">{{ modelValue.includes(activity.activity_id) ? '✓ ' : '+ ' }}{{ activity.title }}</button>
        <text v-if="error" role="alert">{{ error }}</text>
        <text v-else-if="!busy && !choices.length">No eligible activities loaded.</text>
        <button :disabled="disabled || busy" @click="load(true)">Refresh eligible activities</button>
        <button v-if="more" :disabled="disabled || busy" @click="load()">{{ busy ? 'Loading…' : 'More activities' }}</button>
    </view>
</template>
<style scoped>text { display: block; line-height: 1.6;font-size:12px;color:#666 } button { margin:6px 6px 0 0;display:inline-block;min-height:44px;font-size:12px;background:#fff1ee;border-radius:20px;color:#a84736 }button:focus-visible{outline:2px solid #E63946}</style>
