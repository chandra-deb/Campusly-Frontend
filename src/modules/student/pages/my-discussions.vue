<script setup lang="ts">
import { ref } from 'vue';
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { usePresidentShortcutTab } from '../composables/use-president-shortcut-tab';

/**
 * L5 review — UI-only mock for "My Discussions".
 *
 * The membership API does not exist yet, so the rows below are static sample
 * data. When the backend lands, replace `joinedDiscussions` with an authorized
 * membership query. Privacy note for that future work: a list preview, its
 * timestamp, sorting and unread state must be derived ONLY from messages the
 * requesting student is allowed to see — never from another student's private
 * organizer inquiry. Until then, every mock preview here is a public message.
 */
interface JoinedDiscussion {
  activityId: number;
  roomId: string;
  name: string;
  organization: string;
  kind: string;
  previewSender: string;
  preview: string;
  time: string;
  unread: number;
}

const joinedDiscussions = ref<JoinedDiscussion[]>([
  {
    activityId: 1042,
    roomId: 'a1b2c3d4-0000-4000-8000-000000001042',
    name: 'Campus Clean-Up Drive',
    organization: 'Green Campus Club',
    kind: 'Activity',
    previewSender: 'Priya',
    preview: 'Meet at the east gate at 8am — gloves provided!',
    time: '10:42',
    unread: 2,
  },
  {
    activityId: 1087,
    roomId: 'a1b2c3d4-0000-4000-8000-000000001087',
    name: 'Inter-College Debate Finals',
    organization: 'Debate Society',
    kind: 'Competition',
    previewSender: 'Coach',
    preview: 'Great work everyone. See you at the finals!',
    time: 'Yesterday',
    unread: 0,
  },
  {
    activityId: 1130,
    roomId: 'a1b2c3d4-0000-4000-8000-000000001130',
    name: 'Intro to Photography',
    organization: 'Photography Club',
    kind: 'Workshop',
    previewSender: 'You',
    preview: 'Is the venue confirmed for Saturday?',
    time: 'Mon',
    unread: 0,
  },
]);

const { isVisible: showPresidentTab, refresh: refreshPresidentShortcut } = usePresidentShortcutTab();

onShow(() => { refreshPresidentShortcut(); });
onPullDownRefresh(() => { uni.stopPullDownRefresh(); });

function openDiscussion(discussion: JoinedDiscussion): void {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.DISCUSSION_ROOM)}?activityId=${discussion.activityId}`
      + `&roomId=${encodeURIComponent(discussion.roomId)}`,
  });
}

function handleTabChange(tabIndex: number | string): void {
  const n = Number(tabIndex);
  const route = n === 0 ? APP_ROUTES.STUDENT_HOME
    : n === 1 ? APP_ROUTES.STUDENT_ACTIVITY_BROWSE
    : n === 4 ? APP_ROUTES.STUDENT_PROGRESS_LIST
    : n === 3 ? APP_ROUTES.PRESIDENT_ACTIVITY_LIST
    : n === 2 ? APP_ROUTES.STUDENT_ME
    : null;
  if (route) uni.redirectTo({ url: toPageUrl(route) });
}
</script>

<template>
  <view class="discussions-page">
    <view class="top-block">
      <text class="page-title">My Discussions</text>
      <text class="page-subtitle">Jump back into the activity chats you've joined.</text>
      <view class="mock-note"><up-icon name="info-circle" size="28" color="#a34418" /><text>Preview layout — groups load from the server once the membership API is ready.</text></view>
    </view>

    <view class="discussion-list">
      <view
        v-for="discussion in joinedDiscussions"
        :key="discussion.activityId"
        class="discussion-item"
        role="button"
        :aria-label="`Open ${discussion.name} discussion`"
        @click="openDiscussion(discussion)"
      >
        <view class="discussion-avatar"><up-icon name="chat" size="36" color="#ffffff" /></view>
        <view class="discussion-body">
          <view class="discussion-heading">
            <text class="discussion-name">{{ discussion.name }}</text>
            <text class="discussion-time">{{ discussion.time }}</text>
          </view>
          <text class="discussion-meta">{{ discussion.organization }} · {{ discussion.kind }}</text>
          <view class="discussion-preview-row">
            <text class="discussion-preview"><text class="preview-sender">{{ discussion.previewSender }}:</text> {{ discussion.preview }}</text>
            <view v-if="discussion.unread" class="unread-badge" :aria-label="`${discussion.unread} unread messages`">{{ discussion.unread }}</view>
          </view>
        </view>
        <up-icon class="discussion-arrow" name="arrow-right" size="28" color="#c8c9cc" />
      </view>

      <view v-if="!joinedDiscussions.length" class="empty-state">
        <view class="empty-icon"><up-icon name="chat" size="56" color="#c8c9cc" /></view>
        <text class="empty-title">No discussions yet</text>
        <text class="empty-copy">Join an activity discussion from its invitation link and it will show up here.</text>
      </view>
    </view>

    <up-tabbar
      :value="5"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Home" icon="list-dot" :name="0" />
      <up-tabbar-item text="Discussions" icon="chat" :name="5" />
      <up-tabbar-item text="Activities" icon="grid" :name="1" />
      <up-tabbar-item text="Progress" icon="clock" :name="4" />
      <up-tabbar-item v-if="showPresidentTab" text="Manage" icon="setting" :name="3" />
      <up-tabbar-item text="Me" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.discussions-page {
  box-sizing: border-box;
  width: 100%;
  min-height: 100vh;
  margin: auto;
  padding: 0 0 calc(80px + env(safe-area-inset-bottom));
  background: $background;
  color: $text-primary;
  font-family: $font-family;
}

.top-block {
  padding: env(safe-area-inset-top) $container-margin $spacing-sm;
  background: $surface;
}

.page-title {
  display: block;
  font-size: $h1-size;
  font-weight: $h1-weight;
  line-height: $h1-line;
}

.page-subtitle {
  display: block;
  margin-top: $spacing-base;
  color: $text-secondary;
  font-size: $body-md-size;
  line-height: $body-md-line;
}

.mock-note {
  display: flex;
  align-items: flex-start;
  gap: $spacing-xs;
  margin-top: $spacing-sm;
  padding: $spacing-sm;
  border-radius: $radius-md;
  background: #fff7ee;
  color: #a34418;
  font-size: $label-bold-size;
  line-height: 1.5;
}

.discussion-list {
  padding: $spacing-sm $container-margin;
}

.discussion-item {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  margin-bottom: $spacing-xs;
  padding: $spacing-sm;
  border-radius: $radius-lg;
  background: $surface;
  box-shadow: $shadow-ambient;
}

.discussion-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 88rpx;
  height: 88rpx;
  flex-shrink: 0;
  border-radius: 24rpx;
  background: $primary-gradient;
}

.discussion-body {
  flex: 1;
  min-width: 0;
}

.discussion-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: $spacing-xs;
}

.discussion-name {
  min-width: 0;
  overflow: hidden;
  color: $text-primary;
  font-size: $body-lg-size;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.discussion-time {
  flex-shrink: 0;
  color: $text-hint;
  font-size: $label-sm-size;
}

.discussion-meta {
  display: block;
  margin-top: 4rpx;
  color: $text-secondary;
  font-size: $label-bold-size;
}

.discussion-preview-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin-top: 8rpx;
}

.discussion-preview {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: $text-secondary;
  font-size: $body-md-size;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-sender {
  color: $text-primary;
  font-weight: 600;
}

.unread-badge {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 40rpx;
  height: 40rpx;
  flex-shrink: 0;
  padding: 0 10rpx;
  border-radius: $radius-full;
  background: $badge;
  color: $badge-text;
  font-size: $label-sm-size;
  font-weight: 700;
}

.discussion-arrow {
  flex-shrink: 0;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 96rpx 48rpx;
  text-align: center;
}

.empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 128rpx;
  height: 128rpx;
  border-radius: 50%;
  background: #f0f0f0;
}

.empty-title {
  margin-top: $spacing-sm;
  color: $text-primary;
  font-size: $h3-size;
  font-weight: 700;
}

.empty-copy {
  margin-top: $spacing-xs;
  color: $text-secondary;
  font-size: $body-md-size;
  line-height: $body-md-line;
}

.discussion-item:focus-visible {
  outline: 2px solid $primary;
  outline-offset: 2px;
}
</style>
