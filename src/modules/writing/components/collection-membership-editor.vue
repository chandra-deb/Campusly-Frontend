<script setup lang="ts">
import { reactive, watch } from 'vue';
import type { OwnerPostDetail, PublicPostSummary } from '@/app/data/models/writing';
import { formatWritingDate } from '../utils/time';
const props = defineProps<{ members: PublicPostSummary[]; candidates: OwnerPostDetail[]; busy: boolean; membersMore: boolean; candidatesMore: boolean }>();
const emit = defineEmits<{ membership: [postId: number, position: number | null, remove?: boolean]; more: [kind: 'members' | 'candidates', refresh?: boolean] }>();
const positions = reactive<Record<number, string>>({});
watch(() => props.members, () => { for (const key of Object.keys(positions)) delete positions[Number(key)]; });
function put(id: number) { const raw = positions[id]?.trim() ?? ''; emit('membership', id, raw === '' ? null : Number(raw)); }
</script>
<template>
    <view>
        <text>Visible members, in server order</text>
        <text>Hidden members are not shown and remain linked. They reappear if restored. Membership changes take effect immediately.</text>
        <text>Set a non-negative integer position; blank means unpositioned (last). Ties are ordered by post ID. Existing position values are not returned by the list API.</text>
        <view v-for="post in members" :key="post.id" class="member">
            <text>{{ post.excerpt }} · {{ formatWritingDate(post.published_at) }}</text>
            <input v-model="positions[post.id]" :disabled="busy" type="text" :aria-label="`New position for post ${post.id}`" placeholder="New position, blank = last" />
            <button :disabled="busy" @click="put(post.id)">Set position</button>
            <button :disabled="busy" @click="emit('membership', post.id, null, true)">Remove from collection</button>
        </view>
        <text v-if="!members.length">No visible members.</text>
        <button v-if="membersMore" :disabled="busy" @click="emit('more', 'members')">More members</button>
        <button :disabled="busy" @click="emit('more', 'members', true)">Refresh membership order</button>
        <text>Add your visible, named, published posts</text>
        <view v-for="post in candidates.filter(p => !members.some(m => m.id === p.id))" :key="post.id"><text>{{ post.body.slice(0, 160) }} · {{ formatWritingDate(post.published_at ?? post.created_at) }}</text><button :disabled="busy" @click="emit('membership', post.id, null)">Add post (unpositioned)</button></view>
        <text v-if="!candidates.length">No eligible posts loaded.</text>
        <button v-if="candidatesMore" :disabled="busy" @click="emit('more', 'candidates')">More eligible posts</button>
        <button :disabled="busy" @click="emit('more', 'candidates', true)">Refresh eligible posts</button>
    </view>
</template>
<style scoped>text { display: block; line-height: 1.6; } .member { margin: 12px 0; padding: 12px; border: 1px solid #ddd; border-radius: 10px; } input { padding: 12px; background: #f1f5f9; } button { margin-top: 8px; }</style>
