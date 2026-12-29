<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  EMOJI_CATEGORIES,
  RECENT_CATEGORY_ID,
  emojiForChar,
  emojisForCategory,
  searchEmojis,
} from '../utils/emoji';
import type { EmojiEntry } from '../utils/emoji';

const props = withDefaults(
  defineProps<{
    recent?: string[];
  }>(),
  {
    recent: () => [],
  },
);

const emit = defineEmits<{
  (event: 'select', emoji: string): void;
  (event: 'close'): void;
}>();

const query = ref('');
const activeCategory = ref(
  props.recent.length > 0 ? RECENT_CATEGORY_ID : (EMOJI_CATEGORIES[0]?.id ?? 'faces'),
);

const tabs = computed(() => [
  { id: RECENT_CATEGORY_ID, label: 'Recent emoji', icon: '' },
  ...EMOJI_CATEGORIES.map((category) => ({
    id: category.id,
    label: category.label,
    icon: category.icon,
  })),
]);

const isSearching = computed(() => query.value.trim().length > 0);

const recentEmojis = computed<EmojiEntry[]>(() =>
  props.recent
    .map((char) => emojiForChar(char))
    .filter((entry): entry is EmojiEntry => Boolean(entry)),
);

const visibleEmojis = computed<EmojiEntry[]>(() => {
  if (isSearching.value) return searchEmojis(query.value);
  if (activeCategory.value === RECENT_CATEGORY_ID) return recentEmojis.value;
  return emojisForCategory(activeCategory.value);
});

const categoryLabel = computed(() => {
  if (isSearching.value) return 'Search results';
  if (activeCategory.value === RECENT_CATEGORY_ID) return 'Recent emoji';
  return EMOJI_CATEGORIES.find((category) => category.id === activeCategory.value)?.label ?? 'Emoji';
});

const gridHeight = computed(() => {
  const rows = Math.min(4, Math.max(1, Math.ceil(visibleEmojis.value.length / 8)));
  return rows * 42 + (rows - 1) * 4;
});

const emptyCopy = computed(() => {
  if (isSearching.value) {
    return { title: 'No emoji found', hint: 'Try another word, like “happy” or “food”.' };
  }
  if (activeCategory.value === RECENT_CATEGORY_ID) {
    return { title: 'No recent emoji yet', hint: 'Emoji you pick will show up here.' };
  }
  return { title: 'No emoji here', hint: 'Pick another category.' };
});

function selectCategory(id: string) {
  activeCategory.value = id;
  query.value = '';
}

function selectEmoji(emoji: string) {
  emit('select', emoji);
}

function close() {
  emit('close');
}
</script>

<template>
  <view class="emoji-tray" role="region" aria-label="Emoji picker">
    <view class="emoji-tray-head">
      <text class="emoji-tray-title">Emoji</text>
      <view class="emoji-search">
        <up-icon name="search" color="#6E6862" size="17" />
        <input
          v-model="query"
          class="emoji-search-input"
          placeholder="Search emoji"
          placeholder-class="emoji-search-placeholder"
          confirm-type="search"
        />
        <view
          v-if="query"
          class="emoji-search-clear"
          role="button"
          tabindex="0"
          aria-label="Clear emoji search"
          @click="query = ''"
          @keydown.enter.prevent="query = ''"
          @keydown.space.prevent="query = ''"
        >
          <up-icon name="close-circle-fill" color="#6E6862" size="17" />
        </view>
      </view>
      <view
        class="emoji-close-btn"
        role="button"
        tabindex="0"
        aria-label="Close emoji picker"
        @click="close"
        @keydown.enter.prevent="close"
        @keydown.space.prevent="close"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M4.5 7l4.5 4.5L13.5 7"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </view>
    </view>

    <view class="emoji-tabs" role="tablist" aria-label="Emoji categories">
      <view
        v-for="tab in tabs"
        :key="tab.id"
        class="emoji-tab"
        :class="{ 'emoji-tab--active': !isSearching && activeCategory === tab.id }"
        role="tab"
        tabindex="0"
        :aria-selected="!isSearching && activeCategory === tab.id ? 'true' : 'false'"
        :aria-label="tab.label"
        @click="selectCategory(tab.id)"
        @keydown.enter.prevent="selectCategory(tab.id)"
        @keydown.space.prevent="selectCategory(tab.id)"
      >
        <svg
          v-if="tab.id === RECENT_CATEGORY_ID"
          width="17"
          height="17"
          viewBox="0 0 17 17"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="8.5" cy="8.5" r="6.7" stroke="currentColor" stroke-width="1.5" />
          <path
            d="M8.5 4.8v3.9l2.5 1.6"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <text v-else class="emoji-tab-glyph">{{ tab.icon }}</text>
      </view>
    </view>

    <scroll-view
      v-if="visibleEmojis.length"
      scroll-y
      class="emoji-grid-scroll"
      :style="{ height: `${gridHeight}px` }"
      :show-scrollbar="false"
    >
      <view class="emoji-grid" role="group" :aria-label="categoryLabel">
        <view
          v-for="emoji in visibleEmojis"
          :key="emoji.char"
          class="emoji-cell"
          role="button"
          tabindex="0"
          :aria-label="`Insert ${emoji.name}`"
          @click="selectEmoji(emoji.char)"
          @keydown.enter.prevent="selectEmoji(emoji.char)"
          @keydown.space.prevent="selectEmoji(emoji.char)"
        >
          <text class="emoji-glyph">{{ emoji.char }}</text>
        </view>
      </view>
    </scroll-view>
    <view v-else class="emoji-empty" aria-live="polite">
      <text class="emoji-empty-title">{{ emptyCopy.title }}</text>
      <text class="emoji-empty-hint">{{ emptyCopy.hint }}</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.emoji-tray {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 9px -16px 0;
  padding: 10px 16px calc(12px + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  border-top: 1px solid $chat-divider;
  background: $chat-surface;
  box-sizing: border-box;
}

.emoji-tray-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.emoji-tray-title {
  flex-shrink: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
}

.emoji-search {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 2px 0 10px;
  border-radius: $chat-radius-md;
  background: $chat-search-bg;
  border: 1px solid $chat-search-border;
  box-sizing: border-box;
}

.emoji-search-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  color: $chat-ink;
  background: transparent;
}

:deep(.emoji-search-placeholder) {
  color: $chat-muted;
  font-size: $chat-text-subhead;
}

.emoji-search-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  @include chat-focus-ring;
}

.emoji-close-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: $chat-radius-control;
  background: $chat-soft;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.emoji-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
}

.emoji-tab {
  flex: 1;
  min-width: 0;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: $chat-radius-control;
  border: 1px solid transparent;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.emoji-tab--active {
  background: $chat-blush;
  border-color: $chat-blush-border;
  color: $chat-brand-red;
}

.emoji-tab-glyph {
  font-family: 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif;
  font-size: $chat-text-heading;
  line-height: 1;
}

.emoji-grid-scroll {
  height: 180px;
}



.emoji-grid {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  grid-auto-rows: 42px;
  gap: 4px;
  box-sizing: border-box;
}

.emoji-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: $chat-radius-sm;
}

.emoji-cell:active {
  background: $chat-soft;
}

.emoji-glyph {
  font-family: 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif;
  font-size: $chat-text-title;
  line-height: 1;
}

.emoji-empty {
  height: 180px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 0 16px;
  text-align: center;
  box-sizing: border-box;
}

.emoji-empty-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 700;
  color: $chat-ink;
}

.emoji-empty-hint {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}
</style>
