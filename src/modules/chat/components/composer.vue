<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type { ChatMember, ChatMessage } from '../models/chat.types';
import type { DraftSourceChip } from '../utils/draft-sources';
import { activeMentionQuery, applyMention } from '../utils/chat-text';
import { formatDuration } from '../utils/chat-time';
import {
  EMOJI_TEXT_LIMIT,
  insertEmojiAtSelection,
  loadRecentEmojis,
  saveRecentEmojis,
  withRecentEmoji,
} from '../utils/emoji';
import { CHAT_DATA_SOURCE } from '../data/chat.config';
import MentionPicker from './mention-picker.vue';
import EmojiPicker from './emoji-picker.vue';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    placeholder?: string;
    disabled?: boolean;
    sending?: boolean;
    replyTo?: ChatMessage | null;
    draftState?: 'idle' | 'drafting' | 'ready';
    draftSources?: DraftSourceChip[];
    draftPrefill?: string;
    members?: ChatMember[];
    assistantEnabled?: boolean;
    showAssistant?: boolean;
    isDirect?: boolean;
    allowMentions?: boolean;
  }>(),
  {
    placeholder: 'Message…',
    disabled: false,
    sending: false,
    replyTo: null,
    draftState: 'idle',
    draftSources: () => [],
    draftPrefill: '',
    members: () => [],
    assistantEnabled: true,
    showAssistant: true,
    isDirect: false,
    allowMentions: true,
  },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void;
  (event: 'send'): void;
  (event: 'cancel-reply'): void;
  (event: 'dismiss-draft'): void;
  (event: 'open-draft-sources'): void;
  (event: 'jump-to-reply'): void;
  (event: 'cancel-recording'): void;
  (event: 'voice-transcript', value: string): void;
}>();

const isMock = CHAT_DATA_SOURCE === 'mock';

const TRANSCRIPTS = [
  'Do we need to bring a laptop?',
  'Can we submit in Java?',
  'When do we get certificates?',
  'What’s the venue for the finals?',
];

const inputFocus = ref(false);
const emojiOpen = ref(false);
const recentEmojis = ref<string[]>([]);
const caretPosition = ref<number | null>(null);
const recording = ref(false);
const transcribing = ref(false);
const seconds = ref(0);
const transcriptIndex = ref(0);
let recordTimer: ReturnType<typeof setInterval> | null = null;
let transcribeTimer: ReturnType<typeof setTimeout> | null = null;

const hasText = computed(() => props.modelValue.trim().length > 0);
const estimatedLines = computed(() =>
  props.modelValue.split('\n').reduce((sum, line) => {
    return sum + Math.max(1, Math.ceil(line.length / 27));
  }, 0),
);
const rawInputHeight = computed(() => estimatedLines.value * 22 + 12);
const draftExpanded = ref(false);
const draftOverflows = computed(
  () => props.draftState === 'ready' && rawInputHeight.value > 132,
);
const inputHeight = computed(() => {
  const maxHeight =
    props.draftState === 'ready' ? (draftExpanded.value ? 280 : 132) : 132;
  return Math.min(maxHeight, Math.max(44, rawInputHeight.value));
});
const canSend = computed(() => hasText.value && !props.disabled && !props.sending);
const isDraftActive = computed(() => props.draftState !== 'idle');
const isDraftEdited = computed(
  () =>
    props.draftState === 'ready' &&
    props.draftPrefill.trim().length > 0 &&
    props.modelValue.trim() !== props.draftPrefill.trim(),
);
const visibleDraftSources = computed(() => props.draftSources.slice(0, 2));
const extraDraftSourceCount = computed(() =>
  Math.max(0, props.draftSources.length - visibleDraftSources.value.length),
);
const draftBadgeLabel = computed(() =>
  props.draftState === 'drafting' ? 'Drafting reply' : 'AI draft',
);
const mentionQuery = computed(() => activeMentionQuery(props.modelValue));
const showMentionPicker = computed(
  () =>
    props.allowMentions &&
    !isDraftActive.value &&
    mentionQuery.value !== null &&
    !recording.value &&
    !transcribing.value,
);
const showAiChip = computed(
  () =>
    props.allowMentions &&
    props.assistantEnabled &&
    props.showAssistant &&
    !isDraftActive.value &&
    !recording.value &&
    !transcribing.value &&
    !props.disabled &&
    !props.sending,
);

watch(
  () => props.draftState,
  (state) => {
    if (state === 'drafting') {
      stopRecording();
    }
    if (state !== 'ready') {
      draftExpanded.value = false;
    }
  },
);

function update(value: string) {
  emit('update:modelValue', value);
}

function onInput(event: unknown) {
  const detail = (event as { detail?: { value?: string; cursor?: number | null } }).detail;
  if (typeof detail?.cursor === 'number') {
    caretPosition.value = detail.cursor;
  }
  update(detail?.value ?? '');
}

function onFocus() {
  if (emojiOpen.value) {
    emojiOpen.value = false;
  }
}

function onBlur(event: unknown) {
  const detail = (event as { detail?: { cursor?: number | null } }).detail;
  if (typeof detail?.cursor === 'number') {
    caretPosition.value = detail.cursor;
  }
}

function toggleEmojiPicker() {
  if (props.disabled || props.sending) return;
  if (emojiOpen.value) {
    emojiOpen.value = false;
    return;
  }
  emojiOpen.value = true;
  inputFocus.value = false;
  if (typeof uni !== 'undefined' && typeof uni.hideKeyboard === 'function') {
    uni.hideKeyboard();
  }
}

function closeEmojiPicker() {
  emojiOpen.value = false;
}

function insertEmoji(emoji: string) {
  if (props.disabled || props.sending) return;
  const result = insertEmojiAtSelection(
    props.modelValue,
    emoji,
    caretPosition.value,
    null,
    EMOJI_TEXT_LIMIT,
  );
  if (!result.inserted) return;
  caretPosition.value = result.cursor;
  update(result.value);
  const nextRecents = withRecentEmoji(recentEmojis.value, emoji);
  recentEmojis.value = nextRecents;
  saveRecentEmojis(nextRecents);
}

onMounted(() => {
  recentEmojis.value = loadRecentEmojis();
});

watch(
  () => props.modelValue,
  (value) => {
    if (!value) {
      caretPosition.value = null;
      return;
    }
    if (caretPosition.value !== null) {
      caretPosition.value = Math.min(caretPosition.value, value.length);
    }
  },
);

watch(
  () => [props.disabled, props.sending, recording.value, transcribing.value, props.draftState] as const,
  ([disabled, sending, isRecording, isTranscribing, draftState]) => {
    if (disabled || sending || isRecording || isTranscribing || draftState === 'drafting') {
      emojiOpen.value = false;
    }
  },
);

function selectMention(name: string) {
  inputFocus.value = false;
  update(applyMention(props.modelValue, name));
  void nextTick(() => {
    inputFocus.value = true;
  });
}

function insertAssistantMention() {
  if (!showAiChip.value) return;
  selectMention('Assistant');
}

function submit() {
  if (!canSend.value) return;
  emojiOpen.value = false;
  emit('send');
}

function clearRecordingTimer() {
  if (recordTimer) {
    clearInterval(recordTimer);
    recordTimer = null;
  }
}

function stopRecording() {
  if (!recording.value) return;
  recording.value = false;
  clearRecordingTimer();
}

function startRecording() {
  if (!isMock) return;
  if (props.disabled || props.sending) return;
  if (recording.value) {
    stopRecording();
    finishRecording();
    return;
  }
  if (transcribing.value) return;
  recording.value = true;
  seconds.value = 0;
  clearRecordingTimer();
  recordTimer = setInterval(() => {
    seconds.value += 1;
    if (seconds.value >= 30) {
      stopRecording();
      finishRecording();
    }
  }, 1000);
}

function finishRecording() {
  transcribing.value = true;
  if (transcribeTimer) clearTimeout(transcribeTimer);
  transcribeTimer = setTimeout(() => {
    const transcript = TRANSCRIPTS[transcriptIndex.value % TRANSCRIPTS.length] ?? TRANSCRIPTS[0];
    transcriptIndex.value += 1;
    emit('voice-transcript', transcript);
    transcribing.value = false;
    transcribeTimer = null;
  }, 650);
}

function onMicTap() {
  startRecording();
}

function cancelRecording() {
  stopRecording();
  if (transcribeTimer) {
    clearTimeout(transcribeTimer);
    transcribeTimer = null;
  }
  transcribing.value = false;
  emit('cancel-recording');
}

onUnmounted(() => {
  clearRecordingTimer();
  if (transcribeTimer) clearTimeout(transcribeTimer);
});
</script>

<template>
  <view class="composer-wrap" :class="{ 'composer-wrap--emoji-open': emojiOpen }">
    <MentionPicker
      :show="showMentionPicker"
      :query="mentionQuery ?? ''"
      :members="members"
      :assistant-enabled="assistantEnabled"
      :show-assistant="showAssistant"
      @select="selectMention"
    />

    <view v-if="isDraftActive" class="draft-head" aria-live="polite">
      <view class="draft-head-row">
        <view
          class="draft-badge"
          :class="{ 'draft-badge--busy': draftState === 'drafting' }"
        >
          <text class="draft-badge-icon">{{ draftState === 'drafting' ? '✦' : '✎' }}</text>
          <text class="draft-badge-label">{{ draftBadgeLabel }}</text>
          <view
            v-if="draftState === 'drafting'"
            class="draft-dots draft-dots--badge"
            aria-hidden="true"
          >
            <view class="draft-dot" />
            <view class="draft-dot" />
            <view class="draft-dot" />
          </view>
        </view>
        <view v-if="isDraftEdited" class="draft-edited-pill">
          <text>Edited</text>
        </view>
        <text v-if="draftState === 'ready'" class="draft-hint">
          {{ isDraftEdited ? 'Ready to send' : 'Review before sending' }}
        </text>
        <view
          v-if="draftOverflows"
          class="draft-expand-btn"
          role="button"
          tabindex="0"
          :aria-label="draftExpanded ? 'Collapse draft' : 'Show full draft'"
          @click="draftExpanded = !draftExpanded"
          @keydown.enter.prevent="draftExpanded = !draftExpanded"
          @keydown.space.prevent="draftExpanded = !draftExpanded"
        >
          <text>{{ draftExpanded ? 'Collapse' : 'Expand' }}</text>
        </view>
        <view
          class="draft-discard-btn"
          role="button"
          tabindex="0"
          :aria-label="draftState === 'drafting' ? 'Cancel drafting' : 'Discard AI draft'"
          @click="emit('dismiss-draft')"
          @keydown.enter.prevent="emit('dismiss-draft')"
          @keydown.space.prevent="emit('dismiss-draft')"
        >
          <text>{{ draftState === 'drafting' ? 'Cancel' : 'Discard' }}</text>
        </view>
      </view>
      <view
        v-if="replyTo"
        class="draft-context"
        role="button"
        tabindex="0"
        aria-label="Jump to the message this replies to"
        @click="emit('jump-to-reply')"
        @keydown.enter.prevent="emit('jump-to-reply')"
        @keydown.space.prevent="emit('jump-to-reply')"
      >
        <text class="draft-context-arrow">↳</text>
        <text class="draft-context-name">{{ replyTo.senderName }}:</text>
        <text class="draft-context-text">“{{ replyTo.text }}”</text>
      </view>
    </view>

    <view v-if="replyTo && !isDraftActive" class="reply-bar">
      <text class="reply-mark">↳</text>
      <view class="reply-copy">
        <text class="reply-kicker">Replying to {{ replyTo.senderName }}</text>
        <text class="reply-text">{{ replyTo.text }}</text>
      </view>
      <view
        class="reply-close"
        role="button"
        tabindex="0"
        aria-label="Cancel reply"
        @click="emit('cancel-reply')"
        @keydown.enter.prevent="emit('cancel-reply')"
        @keydown.space.prevent="emit('cancel-reply')"
      >
        <up-icon name="close" size="15" color="#57534E" />
      </view>
    </view>

    <view v-if="recording" class="recording-bar">
      <view class="recording-dot" />
      <text class="recording-label">Listening… {{ formatDuration(seconds) }}</text>
      <view class="recording-wave">
        <view v-for="index in 5" :key="index" class="wave-bar" :style="{ animationDelay: `${index * 90}ms` }" />
      </view>
      <text class="recording-hint">Tap mic to stop</text>
      <view
        class="recording-cancel"
        role="button"
        tabindex="0"
        aria-label="Cancel recording"
        @click="cancelRecording"
        @keydown.enter.prevent="cancelRecording"
        @keydown.space.prevent="cancelRecording"
      >
        <text>Cancel</text>
      </view>
    </view>
    <view v-else-if="transcribing" class="recording-bar recording-bar--calm">
      <view class="transcribing-dots">
        <view class="draft-dot" />
        <view class="draft-dot" />
        <view class="draft-dot" />
      </view>
      <text class="recording-label">Transcribing…</text>
      <text class="recording-hint">Mock voice input</text>
    </view>

    <view
      v-if="draftState !== 'drafting'"
      :class="[
        'composer',
        {
          'composer--recording': recording,
          'composer--draft': draftState === 'ready',
        },
      ]"
    >
      <view
        v-if="showAiChip"
        class="composer-ai-chip"
        role="button"
        tabindex="0"
        aria-label="Mention Assistant"
        @click.stop="insertAssistantMention"
        @keydown.enter.stop.prevent="insertAssistantMention"
        @keydown.space.stop.prevent="insertAssistantMention"
      >
        <text class="composer-ai-spark">✦</text>
        <text class="composer-ai-label">AI</text>
      </view>
      <view class="composer-field">
        <textarea
          class="composer-input"
          :value="modelValue"
          :placeholder="recording ? 'Recording…' : placeholder"
          :disabled="disabled || sending || recording"
          :maxlength="2000"
          :focus="inputFocus"
          :show-confirm-bar="false"
          :cursor-spacing="24"
          :style="{ height: `${inputHeight}px` }"
          confirm-type="send"
          @input="onInput"
          @focus="onFocus"
          @blur="onBlur"
          @confirm="submit"
        />
      </view>
      <view
        class="emoji-btn"
        :class="{ 'emoji-btn--active': emojiOpen }"
        role="button"
        tabindex="0"
        :aria-label="emojiOpen ? 'Close emoji picker' : 'Open emoji picker'"
        :aria-expanded="emojiOpen ? 'true' : 'false'"
        @click.stop="toggleEmojiPicker"
        @keydown.enter.stop.prevent="toggleEmojiPicker"
        @keydown.space.stop.prevent="toggleEmojiPicker"
      >
        <svg width="21" height="21" viewBox="0 0 21 21" fill="none" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="8.2" stroke="currentColor" stroke-width="1.7" />
          <circle cx="7.6" cy="8.4" r="1.15" fill="currentColor" />
          <circle cx="13.4" cy="8.4" r="1.15" fill="currentColor" />
          <path
            d="M6.7 12.4c.9 1.5 2.3 2.3 3.8 2.3s2.9-.8 3.8-2.3"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
        </svg>
      </view>
      <!-- TODO(F8): replace the mock voice capture/transcript with real audio input when available -->
      <view
        v-if="isMock"
        class="mic-btn"
        :class="{ 'mic-btn--recording': recording, 'mic-btn--busy': transcribing }"
        role="button"
        tabindex="0"
        :aria-label="recording ? 'Stop recording' : 'Record voice message'"
        @click.stop="onMicTap"
        @keydown.enter.stop.prevent="onMicTap"
        @keydown.space.stop.prevent="onMicTap"
      >
        <view v-if="transcribing" class="mic-spinner" />
        <up-icon
          v-else
          name="mic"
          :color="recording ? '#FFFFFF' : '#57534E'"
          size="18"
        />
      </view>
      <view
        class="send-btn"
        :class="{
          'send-btn--active': canSend,
          'send-btn--draft': draftState === 'ready',
        }"
        role="button"
        tabindex="0"
        :aria-label="draftState === 'ready' ? 'Send reply' : 'Send message'"
        @click.stop="submit"
        @keydown.enter.stop.prevent="submit"
        @keydown.space.stop.prevent="submit"
      >
        <view v-if="sending" class="send-spinner" />
        <template v-else>
          <text class="send-label">Send</text>
          <up-icon name="arrow-upward" color="#FFFFFF" size="16" />
        </template>
      </view>
    </view>

    <EmojiPicker
      v-if="emojiOpen"
      :recent="recentEmojis"
      @select="insertEmoji"
      @close="closeEmojiPicker"
    />

    <view v-if="draftState === 'ready' && draftSources.length" class="draft-sources">
      <text class="draft-sources-label">Grounded in</text>
      <scroll-view scroll-x class="draft-sources-scroll" :show-scrollbar="false">
        <view class="draft-sources-row">
          <view
            v-for="(source, index) in visibleDraftSources"
            :key="`${source.kind}-${index}`"
            class="draft-source-chip"
            role="button"
            tabindex="0"
            :aria-label="`View ${source.kindLabel} source: ${source.label}`"
            @click="emit('open-draft-sources')"
            @keydown.enter.prevent="emit('open-draft-sources')"
            @keydown.space.prevent="emit('open-draft-sources')"
          >
            <text class="draft-source-icon">{{ source.kind === 'activity' ? '◈' : '✦' }}</text>
            <text class="draft-source-name">{{ source.label }}</text>
            <text class="draft-source-arrow">›</text>
          </view>
          <view
            v-if="extraDraftSourceCount > 0"
            class="draft-source-chip draft-source-chip--more"
            role="button"
            tabindex="0"
            :aria-label="`View all ${draftSources.length} draft sources`"
            @click="emit('open-draft-sources')"
            @keydown.enter.prevent="emit('open-draft-sources')"
            @keydown.space.prevent="emit('open-draft-sources')"
          >
            <text>+{{ extraDraftSourceCount }}</text>
          </view>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.composer-wrap {
  @include chat-token-vars;
  position: relative;
  flex-shrink: 0;
  padding: 10px 16px calc(10px + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: $chat-surface;
  border-top: 1px solid $chat-divider;
  box-shadow: $chat-elev-lift;
  box-sizing: border-box;
  font-family: var(--chat-font);
}

.composer-wrap--emoji-open {
  padding-bottom: 0;
}

.composer {
  display: flex;
  align-items: flex-end;
  gap: 5px;
  min-height: 54px;
  padding: 5px 5px 5px 8px;
  border-radius: $chat-radius-card;
  background: $chat-composer-bg;
  border: 1px solid $chat-composer-border;
  box-sizing: border-box;
}

.composer--recording {
  background: $chat-err-bg;
  border-color: $chat-err-border;
}

.composer--draft {
  background: $chat-blush-subtle;
  border-color: $chat-blush-border;
}

.composer-ai-chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  flex-shrink: 0;
  min-width: 44px;
  min-height: 44px;
  padding: 0 7px;
  border: none;
  background: transparent;
  color: $chat-composer-chip-fg;
  font-family: $chat-font;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  box-sizing: border-box;
  isolation: isolate;
  @include chat-focus-ring;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 5px;
    bottom: 5px;
    border-radius: 9px;
    background: $chat-surface;
    border: 1px solid $chat-composer-chip-border;
    z-index: -1;
  }
}

.composer-ai-spark {
  font-size: $chat-text-meta;
  line-height: 1;
}

.composer-ai-label {
  font-size: $chat-text-meta;
  line-height: 1;
}

.composer-field {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  max-height: 280px;
  display: flex;
  align-items: flex-end;
  padding: 0;
  border: none;
  background: transparent;
  box-sizing: border-box;
}

.composer-field :deep(textarea) {
  word-break: normal !important;
  overflow-wrap: break-word !important;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  color: $chat-ink;
}

.composer-field :deep(.uni-textarea-placeholder) {
  color: $chat-muted;
  font-size: $chat-text-subhead;
}

.composer-input :deep(.uni-textarea-wrapper) {
  width: 100%;
  height: 100%;
}

.composer-input :deep(.uni-textarea-textarea) {
  width: 100%;
  height: 100%;
  min-height: 44px;
  padding: 11px 0;
  box-sizing: border-box;
  background: transparent;
  border: 0;
  outline: none;
  resize: none;
}

.composer-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0;
  font-family: $chat-font;
  font-size: $chat-text-subhead;
  font-weight: 400;
  line-height: $chat-text-subhead-line;
  color: $chat-ink;
  background: transparent;
  box-sizing: border-box;
}

.emoji-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: $chat-radius-control;
  background: transparent;
  border: none;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.emoji-btn--active {
  background: $chat-blush;
  color: $chat-brand-red;
  box-shadow: inset 0 0 0 1px $chat-blush-border;
}

.mic-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: $chat-radius-control;
  background: transparent;
  border: none;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.mic-btn--recording {
  background: $chat-brand-red;
  box-shadow: 0 0 0 3px rgba(230, 57, 70, 0.12);
}

.mic-btn--busy {
  background: $chat-soft;
}

.mic-spinner {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid $chat-border;
  border-top-color: $chat-brand-red;
  animation: spin 0.8s linear infinite;
}

.send-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 64px;
  height: 44px;
  padding: 0 12px;
  flex-shrink: 0;
  border-radius: $chat-radius-control;
  border: none;
  background: $chat-gradient-signature;
  color: #FFFFFF;
  box-sizing: border-box;
  transition: opacity 0.18s ease, transform 0.18s ease;
  @include chat-focus-ring;
}

.send-btn--active {
  box-shadow: $chat-elev-cta;
}

.send-btn--active:active {
  transform: scale(0.96);
}

.send-label {
  font-size: $chat-text-label;
  font-weight: 700;
  color: #FFFFFF;
  line-height: 1;
}

.send-spinner {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.45);
  border-top-color: #FFFFFF;
  animation: spin 0.8s linear infinite;
}

.reply-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  padding: 10px 10px 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  box-sizing: border-box;
}

.reply-mark {
  flex-shrink: 0;
  font-size: $chat-text-body;
  line-height: 1;
  font-weight: 700;
  color: $chat-brand-red;
}

.reply-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.reply-kicker {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
}

.reply-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reply-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.draft-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 8px;
  padding: 0 2px;
}

.draft-head-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.draft-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: $chat-radius-pill;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
}

.draft-badge--busy {
  background: $chat-blush;
}

.draft-badge-icon {
  font-size: $chat-text-meta;
  line-height: 1;
}

.draft-badge-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.draft-edited-pill {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.draft-hint {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.draft-expand-btn,
.draft-discard-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 8px;
  border: none;
  background: transparent;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  @include chat-focus-ring;
}

.draft-expand-btn {
  color: $chat-brand-ink;
}

.draft-expand-btn:active {
  background: $chat-blush-subtle;
  border-radius: $chat-radius-sm;
}

.draft-discard-btn {
  margin-left: auto;
  color: $chat-err-fg;
}

.draft-discard-btn:active {
  background: $chat-err-bg;
  border-radius: $chat-radius-sm;
}

.draft-context {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  min-height: 44px;
  padding: 0 6px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  @include chat-focus-ring;
}

.draft-context:active {
  background: $chat-soft;
}

.draft-context-arrow {
  flex-shrink: 0;
  color: $chat-brand-ink;
  font-size: $chat-text-label;
}

.draft-context-name {
  flex-shrink: 0;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.draft-context-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: $chat-muted;
}

.draft-dots {
  display: flex;
  gap: 4px;
  align-items: center;
}

.draft-dots--badge {
  margin-left: 2px;
}

.draft-dots--badge .draft-dot {
  width: 4px;
  height: 4px;
  background: $chat-brand-red;
}

.draft-sources {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
  min-width: 0;
}

.draft-sources-label {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: $chat-muted;
}

.draft-sources-scroll {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}

.draft-sources-row {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding-right: 4px;
}

.draft-source-chip {
  @include chat-chip-hit(34px);
  flex-shrink: 0;
  gap: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;

  &::before {
    background: $chat-surface;
    border-color: $chat-border;
  }
}

.draft-source-chip:active {
  &::before {
    background: $chat-soft;
  }
}

.draft-source-icon {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-brand-ink;
}

.draft-source-name {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-source-arrow {
  font-size: $chat-text-label;
  color: $chat-muted;
}

.draft-source-chip--more {
  color: $chat-brand-ink;
}

.draft-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: $chat-brand-red;
  animation: pulse 1.1s ease-in-out infinite;
}

.draft-dot:nth-child(2) {
  animation-delay: 140ms;
}

.draft-dot:nth-child(3) {
  animation-delay: 280ms;
}

.recording-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  padding: 8px 10px 8px 12px;
  border-radius: $chat-radius-md;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  box-sizing: border-box;
}

.recording-bar--calm {
  background: $chat-blush-subtle;
  border-color: $chat-blush-border;
}

.recording-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: $chat-brand-red;
  animation: blink 1s ease-in-out infinite;
}

.recording-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-err-fg;
}

.recording-bar--calm .recording-label {
  color: $chat-brand-ink;
}

.recording-wave {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 16px;
}

.wave-bar {
  width: 3px;
  height: 6px;
  border-radius: 2px;
  background: $chat-brand-red;
  animation: wave 0.9s ease-in-out infinite;
}

.recording-hint {
  margin-left: auto;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.recording-cancel {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  border-radius: $chat-radius-pill;
  background: transparent;
  color: $chat-err-fg;
  font-size: $chat-text-label;
  font-weight: 600;
  @include chat-focus-ring;
}

.transcribing-dots {
  display: flex;
  gap: 4px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes pulse {
  0%, 100% { opacity: 0.35; transform: translateY(0); }
  50% { opacity: 1; transform: translateY(-2px); }
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

@keyframes wave {
  0%, 100% { height: 5px; }
  50% { height: 14px; }
}
</style>
