<script setup lang="ts">
import type { PublicPostSummary } from '@/app/data/models/writing';
import { formatWritingDate } from '../utils/time';
import AuthorLabel from './author-label.vue';
import WritingText from './writing-text.vue';
defineProps<{ post: PublicPostSummary }>();
const emit = defineEmits<{ open: [postId: number]; profile: [studentId: number]; activity: [activityId: number]; refresh: [] }>();
</script>

<template>
    <view class="post-card">
        <view class="post-card__meta">
            <AuthorLabel :author="post.is_anonymous ? null : post.author" :anonymous="post.is_anonymous" @profile="emit('profile', $event)" />
            <text>{{ formatWritingDate(post.published_at) }}</text><text v-if="post.edited_at">Edited</text>
        </view>
        <button class="post-card__open" :aria-label="`Read ${post.title}`" @click="emit('open', post.id)">
            <text class="post-card__title">{{ post.title }}</text>
            <WritingText :text="post.excerpt" />
        </button>
        <view v-if="!post.is_anonymous" class="post-card__activities">
            <template v-for="(activity, index) in post.activities" :key="index">
                <text v-if="activity.unavailable">Activity unavailable</text>
                <button v-else :aria-label="`View activity ${activity.title}`" @click="emit('activity', activity.activity_id!)">{{ activity.title }}</button>
            </template>
        </view>
        <view class="post-card__counts"><text>{{ post.like_count }} likes</text><text>{{ post.read_count }} reads</text><text>{{ post.comment_count }} comments</text></view>
    </view>
</template>

<style scoped>
.post-card { padding: 32rpx; border-radius: 24rpx; background: #fff; border: 1px solid #e2e8f0; margin-bottom: 24rpx; overflow: hidden; }
.post-card__meta, .post-card__counts, .post-card__activities { display: flex; flex-wrap: wrap; gap: 16rpx; color: #64748b; font-size: 24rpx; }
.post-card__open { display: block; text-align: left; padding: 16rpx 0; margin: 0; border: 0; background: transparent; font: inherit; line-height: inherit; color: #334155; }
.post-card__open::after { border: 0; }
.post-card__open:focus-visible { outline: 2px solid #2563eb; }
.post-card__title { display: block; font-size: 34rpx; font-weight: 600; color: #0f172a; margin-bottom: 12rpx; overflow-wrap: anywhere; }
.post-card__activities { margin-bottom: 16rpx; }
.post-card__activities button { font-size: inherit; margin: 0; }
</style>
