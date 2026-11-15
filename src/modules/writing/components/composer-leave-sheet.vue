<script setup lang="ts">
import { ref, watch, nextTick, onBeforeUnmount } from 'vue';
import { h5Element } from '../utils/h5';
import { vSocialControls } from '../utils/controls';
const props = defineProps<{ open: boolean; published: boolean; busy: boolean; error?: string }>();
const emit = defineEmits<{ choose: [choice: 'save' | 'discard' | 'keep'] }>();
const sheet = ref<unknown>(null);
let previous: HTMLElement | null = null;
function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !props.busy) { event.preventDefault(); emit('choose', 'keep'); }
    if ((event.key === 'Enter' || event.key === ' ') && !props.busy) {
        const choice = (event.target as HTMLElement)?.closest<HTMLElement>('[data-sheet-choice]')?.dataset.sheetChoice;
        if (choice === 'save' || choice === 'discard' || choice === 'keep') { event.preventDefault(); emit('choose', choice); }
    }
    if (event.key !== 'Tab') return;
    const el = h5Element(sheet.value);
    const buttons = Array.from(el?.querySelectorAll<HTMLElement>('[data-sheet-choice][tabindex="0"]') ?? []);
    if (!buttons.length) { event.preventDefault(); return; }
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (event.shiftKey && (document.activeElement === first || !el?.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
}
watch(() => props.open, async open => {
    if (typeof document === 'undefined') return;
    if (open) { previous = document.activeElement as HTMLElement; await nextTick(); h5Element(sheet.value)?.querySelector<HTMLElement>('[data-keep]')?.focus(); document.addEventListener('keydown', keydown); }
    else { document.removeEventListener('keydown', keydown); previous?.focus(); }
});
onBeforeUnmount(() => { if (typeof document !== 'undefined') document.removeEventListener('keydown', keydown); });
</script>
<template><view v-if="open" v-social-controls class="leave-backdrop"><view ref="sheet" class="leave-sheet" role="dialog" aria-modal="true" aria-labelledby="leave-title"><text id="leave-title" class="sheet-title">{{ published ? 'Discard changes?' : 'Keep this writing?' }}</text><text class="sheet-copy">{{ published ? 'Your published post stays unchanged unless you save changes.' : 'Save privately, discard local changes, or keep writing. An existing saved draft will not be deleted.' }}</text><text v-if="error" role="alert">{{ error }}</text><button v-if="!published" data-sheet-choice="save" :tabindex="busy ? -1 : 0" class="primary" :disabled="busy" @click="emit('choose', 'save')">{{ busy ? 'Saving…' : 'Save draft' }}</button><button data-sheet-choice="discard" :tabindex="busy ? -1 : 0" :disabled="busy" @click="emit('choose', 'discard')">{{ published ? 'Discard changes' : 'Discard' }}</button><button data-keep data-sheet-choice="keep" :tabindex="busy ? -1 : 0" :disabled="busy" @click="emit('choose', 'keep')">{{ published ? 'Keep editing' : 'Keep writing' }}</button></view></view></template>
<style scoped>.leave-backdrop{position:fixed;inset:0;background:#0006;z-index:1000;display:flex;align-items:flex-end;justify-content:center}.leave-sheet{width:100%;max-width:560px;box-sizing:border-box;background:white;padding:20px 16px calc(16px + env(safe-area-inset-bottom));border-radius:18px 18px 0 0;display:flex;flex-direction:column;gap:10px}.sheet-title{font-size:18px;font-weight:600}.sheet-copy{font-size:13px;color:#666;line-height:1.6}.leave-sheet button{width:100%;margin:0;min-height:44px;font-size:15px;border-radius:12px}.primary{background:linear-gradient(135deg,#E63946,#FF8C42);color:white}button:focus-visible{outline:2px solid #E63946;outline-offset:2px}[role=alert]{color:#b52d37;font-size:13px}</style>
