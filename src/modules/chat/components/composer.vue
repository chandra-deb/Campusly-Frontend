<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import type { ChatMember, ChatMessage } from '../models/chat.types';
import type { DraftSourceChip } from '../utils/draft-sources';
import { activeMentionQuery, applyMention } from '../utils/chat-text';
import { formatDuration } from '../utils/chat-time';
import MentionPicker from './mention-picker.vue';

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

const TRANSCRIPTS = [
  'Do we need to bring a laptop?',
  'Can we submit in Java?',
  'When do we get certificates?',
  'What’s the venue for the finals?',
];

const inputFocus = ref(false);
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
const rawInputHeight = computed(() => estimatedLines.value * 42 + 12);
const draftExpanded = ref(false);
const draftOverflows = computed(
  () => props.draftState === 'ready' && rawInputHeight.value > 180,
);
const inputHeight = computed(() => {
  const maxHeight =
    props.draftState === 'ready' ? (draftExpanded.value ? 600 : 180) : 220;
  return Math.min(maxHeight, Math.max(84, rawInputHeight.value));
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
  const detail = (event as { detail?: { value?: string } }).detail;
  update(detail?.value ?? '');
}

function selectMention(name: string) {
  inputFocus.value = false;
  update(applyMention(props.modelValue, name));
  void nextTick(() => {
    inputFocus.value = true;
  });
}

function submit() {
  if (!canSend.value) return;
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
  <view class="composer-wrap">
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
          :aria-label="draftExpanded ? 'Collapse draft' : 'Show full draft'"
          @click="draftExpanded = !draftExpanded"
        >
          <text>{{ draftExpanded ? 'Collapse' : 'Expand' }}</text>
        </view>
        <view
          class="draft-discard-btn"
          role="button"
          :aria-label="draftState === 'drafting' ? 'Cancel drafting' : 'Discard AI draft'"
          @click="emit('dismiss-draft')"
        >
          <text>{{ draftState === 'drafting' ? 'Cancel' : 'Discard' }}</text>
        </view>
      </view>
      <view
        v-if="replyTo"
        class="draft-context"
        role="button"
        aria-label="Jump to the message this replies to"
        @click="emit('jump-to-reply')"
      >
        <text class="draft-context-arrow">↳</text>
        <text class="draft-context-name">{{ replyTo.senderName }}:</text>
        <text class="draft-context-text">“{{ replyTo.text }}”</text>
      </view>
    </view>

    <view v-if="replyTo && !isDraftActive" class="reply-bar">
      <view class="reply-stripe" />
      <view class="reply-copy">
        <text class="reply-kicker">Replying to {{ replyTo.senderName }}</text>
        <text class="reply-text">{{ replyTo.text }}</text>
      </view>
      <view class="reply-close" @click="emit('cancel-reply')">
        <up-icon name="close" size="15" color="#71717a" />
      </view>
    </view>

    <view v-if="recording" class="recording-bar">
      <view class="recording-dot" />
      <text class="recording-label">Listening… {{ formatDuration(seconds) }}</text>
      <view class="recording-wave">
        <view v-for="index in 5" :key="index" class="wave-bar" :style="{ animationDelay: `${index * 90}ms` }" />
      </view>
      <text class="recording-hint">Tap mic to stop</text>
      <view class="recording-cancel" @click="cancelRecording">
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

    <view v-if="draftState !== 'drafting'" class="composer">
      <view
        class="composer-field"
        :class="{
          'composer-field--recording': recording,
          'composer-field--draft': draftState === 'ready',
        }"
      >
        <textarea
          class="composer-input"
          :value="modelValue"
          :placeholder="recording ? 'Recording…' : placeholder"
          :disabled="disabled || sending || recording"
          :maxlength="2000"
          :focus="inputFocus"
          :show-confirm-bar="false"
          :cursor-spacing="24"
          :style="{ height: `${inputHeight}rpx` }"
          confirm-type="send"
          @input="onInput"
          @confirm="submit"
        />
        <!-- TODO(F8): replace the mock voice capture/transcript with real audio input when available -->
        <view
          class="mic-btn"
          :class="{ 'mic-btn--recording': recording, 'mic-btn--busy': transcribing }"
          role="button"
          :aria-label="recording ? 'Stop recording' : 'Record voice message'"
          @click.stop="onMicTap"
        >
          <view v-if="transcribing" class="mic-spinner" />
          <up-icon
            v-else
            name="mic"
            :color="recording ? '#ffffff' : '#52525b'"
            size="20"
          />
        </view>
      </view>
      <view
        class="send-btn"
        :class="{
          'send-btn--active': canSend,
          'send-btn--draft': draftState === 'ready',
        }"
        role="button"
        :aria-label="draftState === 'ready' ? 'Send reply' : 'Send message'"
        @click.stop="submit"
      >
        <view v-if="sending" class="send-spinner" />
        <template v-else>
          <text v-if="draftState === 'ready'" class="send-label">Send</text>
          <up-icon name="arrow-upward" :color="canSend ? '#ffffff' : '#a1a1aa'" size="22" />
        </template>
      </view>
    </view>

    <view v-if="draftState === 'ready' && draftSources.length" class="draft-sources">
      <text class="draft-sources-label">Grounded in</text>
      <scroll-view scroll-x class="draft-sources-scroll" :show-scrollbar="false">
        <view class="draft-sources-row">
          <view
            v-for="(source, index) in visibleDraftSources"
            :key="`${source.kind}-${index}`"
            class="draft-source-chip"
            role="button"
            :aria-label="`View ${source.kindLabel} source: ${source.label}`"
            @click="emit('open-draft-sources')"
          >
            <text class="draft-source-icon">{{ source.kind === 'activity' ? '◈' : '✦' }}</text>
            <text class="draft-source-name">{{ source.label }}</text>
            <text class="draft-source-arrow">›</text>
          </view>
          <view
            v-if="extraDraftSourceCount > 0"
            class="draft-source-chip draft-source-chip--more"
            role="button"
            :aria-label="`View all ${draftSources.length} draft sources`"
            @click="emit('open-draft-sources')"
          >
            <text>+{{ extraDraftSourceCount }}</text>
          </view>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.composer-wrap {
  position: relative;
  flex-shrink: 0;
  padding: 14rpx 20rpx calc(14rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: rgba(255, 255, 255, 0.98);
  border-top: 1rpx solid #efeff1;
  box-sizing: border-box;
}

.composer {
  display: flex;
  align-items: flex-end;
  gap: 12rpx;
}

.composer-field {
  flex: 1;
  min-width: 0;
  min-height: 84rpx;
  max-height: 640rpx;
  display: flex;
  align-items: flex-end;
  gap: 8rpx;
  padding: 10rpx 10rpx 10rpx 22rpx;
  border-radius: 28rpx;
  background: #f4f4f5;
  border: 1rpx solid transparent;
  box-sizing: border-box;
  overflow: hidden;
}

.composer-field :deep(textarea) {
  word-break: normal !important;
  overflow-wrap: break-word !important;
}

.composer-field--recording {
  background: #fff5f5;
  border-color: #fecaca;
}

.composer-field--draft {
  background: #f7f5ff;
  border-color: #e7e2ff;
}

.composer-input {
  flex: 1;
  min-width: 0;
  height: 84rpx;
  padding: 8rpx 0;
  font-size: 28rpx;
  line-height: 1.5;
  color: #18181b;
  background: transparent;
  box-sizing: border-box;
}

.mic-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64rpx;
  height: 64rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 2rpx 8rpx rgba(24, 24, 27, 0.06);
}

.mic-btn--recording {
  background: #e63946;
  box-shadow: 0 0 0 8rpx rgba(230, 57, 70, 0.12);
}

.mic-btn--busy {
  background: #f4f4f5;
}

.mic-spinner {
  width: 24rpx;
  height: 24rpx;
  border-radius: 50%;
  border: 3rpx solid #d4d4d8;
  border-top-color: #e63946;
  animation: spin 0.8s linear infinite;
}

.send-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #f0f0f2;
  transition: background 0.18s ease, transform 0.18s ease;
}

.send-btn--active {
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  box-shadow: 0 10rpx 24rpx rgba(230, 57, 70, 0.28);
}

.send-btn--active:active {
  transform: scale(0.94);
}

.send-btn--draft {
  width: auto;
  min-width: 132rpx;
  padding: 0 20rpx;
  gap: 6rpx;
  border-radius: 999rpx;
}

.send-label {
  font-size: 24rpx;
  font-weight: 800;
  color: #ffffff;
  line-height: 1;
}

.send-spinner {
  width: 24rpx;
  height: 24rpx;
  border-radius: 50%;
  border: 3rpx solid rgba(255, 255, 255, 0.45);
  border-top-color: #ffffff;
  animation: spin 0.8s linear infinite;
}

.reply-bar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14rpx;
  margin-bottom: 12rpx;
  padding: 14rpx 16rpx 14rpx 20rpx;
  border-radius: 18rpx;
  background: #fafafa;
  border: 1rpx solid #efeff1;
  overflow: hidden;
}

.reply-stripe {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 6rpx;
  background: #e63946;
}

.reply-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  min-width: 0;
}

.reply-kicker {
  font-size: 20rpx;
  font-weight: 800;
  color: #e63946;
}

.reply-text {
  font-size: 23rpx;
  color: #71717a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reply-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #f0f0f2;
}

.draft-head {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  margin-bottom: 10rpx;
  padding: 0 4rpx;
}

.draft-head-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}

.draft-badge {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  flex-shrink: 0;
  padding: 5rpx 12rpx;
  border-radius: 999rpx;
  background: #ede9fe;
  color: #5b4bd6;
}

.draft-badge--busy {
  background: #f3f0ff;
}

.draft-badge-icon {
  font-size: 18rpx;
  line-height: 1;
}

.draft-badge-label {
  font-size: 20rpx;
  font-weight: 800;
  line-height: 1.2;
}

.draft-edited-pill {
  flex-shrink: 0;
  padding: 4rpx 10rpx;
  border-radius: 999rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 18rpx;
  font-weight: 700;
}

.draft-hint {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 19rpx;
  color: #71717a;
}

.draft-expand-btn {
  flex-shrink: 0;
  padding: 5rpx 12rpx;
  border-radius: 999rpx;
  background: #f3f0ff;
  font-size: 18rpx;
  font-weight: 800;
  color: #5b4bd6;
}

.draft-expand-btn:active {
  background: #ede9fe;
}

.draft-discard-btn {
  flex-shrink: 0;
  margin-left: auto;
  padding: 8rpx 10rpx;
  border-radius: 12rpx;
  font-size: 20rpx;
  font-weight: 800;
  color: #5b4bd6;
}

.draft-discard-btn:active {
  background: #f4f0ff;
}

.draft-context {
  display: flex;
  align-items: center;
  gap: 6rpx;
  min-width: 0;
  font-size: 20rpx;
  line-height: 1.35;
}

.draft-context-arrow {
  flex-shrink: 0;
  color: #8b7cf6;
  font-size: 20rpx;
}

.draft-context-name {
  flex-shrink: 0;
  font-weight: 700;
  color: #52525b;
}

.draft-context-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #71717a;
}

.draft-dots {
  display: flex;
  gap: 5rpx;
  align-items: center;
}

.draft-dots--badge {
  gap: 4rpx;
  margin-left: 2rpx;
}

.draft-dots--badge .draft-dot {
  width: 6rpx;
  height: 6rpx;
  background: #7c6be6;
}

.draft-sources {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-top: 10rpx;
  min-width: 0;
}

.draft-sources-label {
  flex-shrink: 0;
  font-size: 18rpx;
  font-weight: 700;
  color: #71717a;
  letter-spacing: 0.02em;
}

.draft-sources-scroll {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}

.draft-sources-row {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding-right: 4rpx;
}

.draft-source-chip {
  display: inline-flex;
  align-items: center;
  gap: 5rpx;
  flex-shrink: 0;
  padding: 7rpx 12rpx;
  border-radius: 999rpx;
  background: #fbfaff;
  border: 1rpx solid #e7e2ff;
  color: #4c3fb3;
  font-size: 19rpx;
  font-weight: 600;
  line-height: 1.2;
}

.draft-source-chip:active {
  background: #ede9fe;
}

.draft-source-icon {
  font-size: 15rpx;
  color: #6d5bd0;
}

.draft-source-name {
  max-width: 230rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.draft-source-arrow {
  font-size: 19rpx;
  color: #8b7cf6;
}

.draft-source-chip--more {
  color: #5b4bd6;
}

.draft-dot {
  width: 8rpx;
  height: 8rpx;
  border-radius: 50%;
  background: #a78bfa;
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
  gap: 12rpx;
  margin-bottom: 12rpx;
  padding: 14rpx 18rpx;
  border-radius: 18rpx;
  background: #fff1f2;
  border: 1rpx solid #fecdd3;
}

.recording-bar--calm {
  background: #faf8ff;
  border-color: #e9e3ff;
}

.recording-dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  background: #e63946;
  animation: blink 1s ease-in-out infinite;
}

.recording-label {
  font-size: 22rpx;
  font-weight: 700;
  color: #9f1239;
}

.recording-bar--calm .recording-label {
  color: #5b4bd6;
}

.recording-wave {
  display: flex;
  align-items: center;
  gap: 4rpx;
  height: 26rpx;
}

.wave-bar {
  width: 5rpx;
  height: 10rpx;
  border-radius: 4rpx;
  background: #e63946;
  animation: wave 0.9s ease-in-out infinite;
}

.recording-hint {
  margin-left: auto;
  font-size: 19rpx;
  color: #71717a;
}

.recording-cancel {
  flex-shrink: 0;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #fecdd3;
  color: #9f1239;
  font-size: 19rpx;
  font-weight: 800;
}

.transcribing-dots {
  display: flex;
  gap: 5rpx;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes pulse {
  0%, 100% { opacity: 0.35; transform: translateY(0); }
  50% { opacity: 1; transform: translateY(-3rpx); }
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

@keyframes wave {
  0%, 100% { height: 8rpx; }
  50% { height: 24rpx; }
}
</style>
