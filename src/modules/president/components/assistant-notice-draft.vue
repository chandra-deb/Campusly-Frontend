<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AssistantNoticeDraft } from '@/app/data/api/personal-assistant.api';

const props = defineProps<{ draft: AssistantNoticeDraft }>();
const body = ref(props.draft.body);
const valid = computed(() => !!body.value.trim() && [...body.value.trim()].length <= 4000);
</script>

<template>
    <view class="notice-draft">
        <text class="draft-caption">{{ draft.activity_title }} · Notice draft</text>
        <label>
            <text>Notice text</text>
            <textarea class="notice-text" v-model="body" aria-label="Notice text" auto-height :maxlength="4000" />
        </label>
        <text v-if="!valid" class="draft-error" role="alert">Enter a notice of up to 4,000 characters.</text>
        <text class="draft-caption">Draft only. Edits clear when you leave the chat.</text>
    </view>
</template>

<style scoped>
.notice-draft, label { display: flex; flex-direction: column; gap: 6px; }
.notice-draft { margin-top: 8px; }
textarea {
    box-sizing: border-box; width: 100%; min-height: 65px; padding: 8px;
    border: 1px solid #c5d0dd; border-radius: 8px; background: #fff;
}
.draft-caption { color: #48556a; font-size: 13px; }
.draft-error { color: #9c2525; font-size: 13px; }
</style>
