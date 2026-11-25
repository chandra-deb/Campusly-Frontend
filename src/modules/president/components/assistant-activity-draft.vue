<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AssistantActivityDraft } from '@/app/data/api/personal-assistant.api';

const props = defineProps<{ draft: AssistantActivityDraft; organization: string }>();

const types = ['GENERAL', 'COMPETITION', 'WORKSHOP', 'SEMINAR', 'VOLUNTEER'] as const;
const title = ref(props.draft.title);
const description = ref(props.draft.description);
const type = ref(props.draft.activity_type);
const capacity = ref(props.draft.capacity);
const capacityNumber = computed(() => Number(capacity.value.trim()));
const titleValid = computed(() => title.value.trim().length >= 3);
const capacityValid = computed(() => !capacity.value.trim() ||
    (/^\d+$/.test(capacity.value.trim()) && capacityNumber.value > 0 && capacityNumber.value <= 2147483647));
</script>

<template>
    <view class="activity-draft">
        <text class="draft-caption">{{ organization }} · Activity draft</text>
        <label>
            <text>Title</text>
            <input class="activity-title" v-model="title" aria-label="Activity title" :maxlength="255" />
        </label>
        <text v-if="!titleValid" class="draft-error" role="alert">Enter at least three characters for the title.</text>
        <label>
            <text>Description</text>
            <textarea v-model="description" aria-label="Activity description" auto-height :maxlength="2000" />
        </label>
        <label>
            <text>Activity type</text>
            <picker :range="[...types]" :value="types.indexOf(type)"
                @change="type = types[Number($event.detail.value)]">
                <view class="draft-control">{{ type }}</view>
            </picker>
        </label>
        <label>
            <text>Capacity</text>
            <input v-model="capacity" aria-label="Activity capacity" inputmode="numeric" :maxlength="32"
                placeholder="Unlimited if blank" />
        </label>
        <text v-if="!capacityValid" class="draft-error" role="alert">Enter a positive whole number or leave capacity blank.</text>
        <text class="draft-caption">Draft only. Edits clear when you leave the chat.</text>
    </view>
</template>

<style scoped>
.activity-draft, label { display: flex; flex-direction: column; gap: 6px; }
.activity-draft { gap: 8px; margin-top: 8px; }
input, textarea, .draft-control {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    border: 1px solid #c5d0dd;
    padding: 8px;
    border-radius: 8px;
    background: #fff;
}
.draft-caption { color: #48556a; font-size: 13px; }
.draft-error { color: #9c2525; font-size: 13px; }
</style>
