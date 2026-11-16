<script setup lang="ts">
import type { PublicPostSummary } from '@/app/data/models/writing';
import { formatWritingDate } from '../utils/time';
import AuthorLabel from './author-label.vue';
import WritingText from './writing-text.vue';
import PostActionRow from './post-action-row.vue';
import { computed, ref, onMounted, onBeforeUnmount, nextTick, watch } from 'vue';
import { h5Element } from '../utils/h5';
import { vSocialControls } from '../utils/controls';
const props = withDefaults(defineProps<{ post: PublicPostSummary; pending?: boolean; actionError?: string; canLike?: boolean }>(), { pending: false, actionError: '', canLike: false });
const emit = defineEmits<{ open: [postId: number]; profile: [studentId: number]; activity: [activityId: number]; refresh: []; like: [postId: number]; comment: [postId: number]; menu: [postId: number] }>();
const body = ref<unknown>(null), clipped = ref(false);
const truncated = computed(() => clipped.value || [...props.post.excerpt].length < props.post.body_char_count);
let observer: ResizeObserver | undefined;
async function measure() { await nextTick(); const el = h5Element(body.value); if (el) clipped.value = el.scrollHeight > el.clientHeight + 1; }
onMounted(() => { void measure(); const el = h5Element(body.value); if (typeof ResizeObserver !== 'undefined' && el) { observer = new ResizeObserver(() => { void measure(); }); observer.observe(el); } });
watch(() => props.post.excerpt, measure);
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
    <view v-social-controls class="post-card">
        <view class="post-card__meta">
            <AuthorLabel :author="post.is_anonymous ? null : post.author" :anonymous="post.is_anonymous" @profile="emit('profile', $event)" />
            <button class="overflow" aria-label="Post options" @click="emit('menu', post.id)"><up-icon name="more-dot-fill" size="20" color="#666666" /></button>
        </view>
        <text class="timestamp">{{ formatWritingDate(post.published_at) }}{{ post.edited_at ? ' · Edited' : '' }}</text>
        <view ref="body" class="post-card__preview"><WritingText :text="post.excerpt" /></view>
        <button v-if="truncated" class="see-more" aria-label="Read full post" @click="emit('open', post.id)">See more</button>
        <view v-if="!post.is_anonymous" class="post-card__activities">
            <template v-for="(activity, index) in post.activities" :key="index">
                <text v-if="activity.unavailable">Activity unavailable</text>
                <button v-else :aria-label="`View activity ${activity.title}`" @click="emit('activity', activity.activity_id!)">{{ activity.title }}</button>
            </template>
        </view>
        <PostActionRow :like-count="post.like_count" :read-count="post.read_count" :comment-count="post.comment_count" :liked="post.viewer?.has_liked" :pending="pending" :can-like="canLike" @like="emit('like', post.id)" @comment="emit('comment', post.id)" />
        <text v-if="actionError" role="alert" class="action-error">{{ actionError }}</text>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.post-card { padding: 28rpx; border-radius: 28rpx; background: #fff; margin-bottom: 20rpx; overflow: hidden; color: #262626; }
.post-card__meta, .post-card__counts, .post-card__activities { display: flex; flex-wrap: wrap; gap: 16rpx; color: #64748b; font-size: $label-bold-size; }
.post-card__open { display: block; text-align: left; padding: 16rpx 0; margin: 0; border: 0; background: transparent; font: inherit; line-height: inherit; color: #334155; }
.post-card__open::after { border: 0; }
.post-card__open:focus-visible { outline: 2px solid #2563eb; }
.post-card__title { display: block; font-size: $h3-size; font-weight: 600; color: #0f172a; margin-bottom: 12rpx; overflow-wrap: anywhere; }
.post-card__activities { margin-bottom: 16rpx; }
.post-card__activities button { font-size: inherit; margin: 0; }
.post-card__meta { align-items: center; justify-content: space-between; }
.overflow { margin: 0; min-width: 44px; min-height: 44px; background: transparent; display: flex; align-items: center; justify-content: center; }
.overflow::after, .see-more::after { border: 0; }
.timestamp { display: block; font-size: $label-sm-size; color: #888; margin: -10rpx 0 20rpx 86rpx; }
.post-card__preview { display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; font-size: $body-lg-size; line-height: 1.65; }
.post-card__preview :deep(.writing-text) { line-height: 1.65; }
.see-more { background: transparent; color: #777; font-size: $body-md-size; text-align: left; min-height: 44px; margin: 0; padding: 0; line-height: 44px; }
.post-card__activities { margin: 20rpx 0 0; gap: 12rpx; }
.post-card__activities button { border-radius: 36rpx; background: #fff1ee; color: #a84736; font-size: $label-bold-size; min-height: 44px; padding: 0 20rpx; line-height: 44px; }
.action-error { display: block; font-size: $label-bold-size; color: #b52d37; }
button:focus-visible { outline: 2px solid #E63946; }
</style>
