<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import {
  MAX_RECORDING_DURATION_MS,
  MIN_RECORDING_DURATION_MS,
  SpeechRecorder,
  SpeechRecorderError,
  type RecordedAudio,
} from '@/app/core/services/speech-recorder.service';
import {
  TranscriptionError,
  uploadSpeechForTranscription,
  type TranscribeHandle,
} from '@/app/core/services/speech-upload.service';
import { CHAT_DATA_SOURCE } from '../data/chat.config';
import type { ChatMember, ChatMessage } from '../models/chat.types';
import { activeMentionQuery, applyMention } from '../utils/chat-text';
import { formatDuration } from '../utils/chat-time';
import {
  computeWaveBarHeights,
  formatVoiceFeedback,
  nextVoiceLanguage,
  readSavedVoiceLanguage,
  saveVoiceLanguage,
  voiceLanguageOption,
  type VoiceFeedback,
  type VoiceLanguageCode,
} from '../utils/voice-input';
import MentionPicker from './mention-picker.vue';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    placeholder?: string;
    disabled?: boolean;
    sending?: boolean;
    replyTo?: ChatMessage | null;
    draftState?: 'idle' | 'drafting' | 'ready';
    draftSourceLabel?: string;
    members?: ChatMember[];
    assistantEnabled?: boolean;
    showAssistant?: boolean;
    isDirect?: boolean;
    allowMentions?: boolean;
    voiceMode?: 'live' | 'mock';
    voicePrompt?: string;
  }>(),
  {
    placeholder: 'Message…',
    disabled: false,
    sending: false,
    replyTo: null,
    draftState: 'idle',
    draftSourceLabel: '',
    members: () => [],
    assistantEnabled: true,
    showAssistant: true,
    isDirect: false,
    allowMentions: true,
    voiceMode: undefined,
    voicePrompt: 'Campusly.',
  },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void;
  (event: 'send'): void;
  (event: 'cancel-reply'): void;
  (event: 'dismiss-draft'): void;
  (event: 'cancel-recording'): void;
  (event: 'voice-transcript', value: string): void;
  (event: 'voice-send', value: string): void;
}>();

const MOCK_TRANSCRIPTS = [
  'Do we need to bring a laptop?',
  'Can we submit in Java?',
  'When do we get certificates?',
  'What’s the venue for the finals?',
];

const MAX_RECORDING_SECONDS = Math.floor(MAX_RECORDING_DURATION_MS / 1000);
const WARNING_REMAINING_SECONDS = 10;

const inputFocus = ref(false);
const starting = ref(false);
const recording = ref(false);
const transcribing = ref(false);
const pendingIntent = ref<'draft' | 'send'>('draft');
const seconds = ref(0);
const audioLevel = ref(0);
const hasLiveMeter = ref(false);
const waveTick = ref(0);
const voiceLanguage = ref<VoiceLanguageCode>(readSavedVoiceLanguage());
const voiceError = ref<VoiceFeedback | null>(null);
const failedAudio = shallowRef<RecordedAudio | null>(null);
const failedIntent = ref<'draft' | 'send'>('draft');
const retryCooldown = ref(0);
const mockTranscriptIndex = ref(0);

let recorder: SpeechRecorder | null = null;
let activeUpload: TranscribeHandle | null = null;
let recordTimer: ReturnType<typeof setInterval> | null = null;
let waveTimer: ReturnType<typeof setInterval> | null = null;
let cooldownTimer: ReturnType<typeof setInterval> | null = null;
let mockTranscribeTimer: ReturnType<typeof setTimeout> | null = null;
let voiceSessionSeq = 0;

const effectiveVoiceMode = computed<'live' | 'mock'>(
  () => props.voiceMode ?? (CHAT_DATA_SOURCE === 'mock' ? 'mock' : 'live'),
);
const isMockVoice = computed(() => effectiveVoiceMode.value === 'mock');
const languageMeta = computed(() => voiceLanguageOption(voiceLanguage.value));
const remainingSeconds = computed(() => Math.max(0, MAX_RECORDING_SECONDS - seconds.value));
const nearingLimit = computed(
  () => recording.value && remainingSeconds.value <= WARNING_REMAINING_SECONDS,
);
const waveBars = computed(() =>
  computeWaveBarHeights(audioLevel.value, waveTick.value, hasLiveMeter.value),
);

const hasText = computed(() => props.modelValue.trim().length > 0);
const inputHeight = computed(() => {
  const lines = props.modelValue.split('\n').reduce((sum, line) => {
    return sum + Math.max(1, Math.ceil(line.length / 34));
  }, 0);
  return Math.min(220, Math.max(84, lines * 42 + 12));
});
const canSend = computed(
  () =>
    (hasText.value || recording.value) &&
    !props.disabled &&
    !props.sending &&
    !starting.value &&
    !transcribing.value,
);
const canRetryVoice = computed(
  () =>
    Boolean(failedAudio.value) &&
    Boolean(voiceError.value?.canRetry) &&
    !starting.value &&
    !recording.value &&
    !transcribing.value &&
    !props.disabled &&
    !props.sending &&
    retryCooldown.value <= 0,
);
const retryButtonLabel = computed(() =>
  retryCooldown.value > 0 ? `Retry (${retryCooldown.value}s)` : 'Retry',
);
const mentionQuery = computed(() => activeMentionQuery(props.modelValue));
const showMentionPicker = computed(
  () =>
    props.allowMentions &&
    mentionQuery.value !== null &&
    !recording.value &&
    !transcribing.value,
);

const draftLabel = computed(() => {
  if (props.draftState === 'drafting') return 'Assistant is drafting a reply…';
  const source = props.draftSourceLabel.trim() || 'the assistant';
  return `Draft from ${source} · edit before sending`;
});

watch(
  () => props.draftState,
  (state) => {
    if (state === 'drafting') {
      abortAllVoiceWork();
      clearVoiceError();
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

function focusComposerInput() {
  inputFocus.value = false;
  void nextTick(() => {
    inputFocus.value = true;
  });
}

function clearRecordTimers() {
  if (recordTimer) {
    clearInterval(recordTimer);
    recordTimer = null;
  }
  if (waveTimer) {
    clearInterval(waveTimer);
    waveTimer = null;
  }
}

function clearCooldownTimer() {
  if (cooldownTimer) {
    clearInterval(cooldownTimer);
    cooldownTimer = null;
  }
  retryCooldown.value = 0;
}

function startCooldown(secondsToWait: number) {
  clearCooldownTimer();
  const initial = Math.max(1, Math.ceil(secondsToWait));
  retryCooldown.value = initial;
  cooldownTimer = setInterval(() => {
    if (retryCooldown.value <= 1) {
      clearCooldownTimer();
      return;
    }
    retryCooldown.value -= 1;
  }, 1000);
}

function clearVoiceError() {
  voiceError.value = null;
  failedAudio.value = null;
  failedIntent.value = 'draft';
  clearCooldownTimer();
}

function cycleVoiceLanguage() {
  const next = nextVoiceLanguage(voiceLanguage.value);
  voiceLanguage.value = next;
  saveVoiceLanguage(next);
}

function submit() {
  if (!canSend.value) return;
  if (recording.value) {
    void stopAndTranscribe('send');
    return;
  }
  clearVoiceError();
  emit('send');
}

function abortAllVoiceWork() {
  voiceSessionSeq += 1;
  clearRecordTimers();
  if (mockTranscribeTimer) {
    clearTimeout(mockTranscribeTimer);
    mockTranscribeTimer = null;
  }
  if (recorder) {
    recorder.cancel();
    recorder = null;
  }
  if (activeUpload) {
    activeUpload.abort();
    activeUpload = null;
  }
  starting.value = false;
  recording.value = false;
  transcribing.value = false;
  audioLevel.value = 0;
  hasLiveMeter.value = false;
}

function startTimers(sessionSeq: number) {
  clearRecordTimers();
  seconds.value = 0;
  waveTick.value = 0;
  recordTimer = setInterval(() => {
    if (sessionSeq !== voiceSessionSeq || !recording.value) return;
    seconds.value += 1;
    if (seconds.value >= MAX_RECORDING_SECONDS) {
      void stopAndTranscribe('draft');
    }
  }, 1000);
  waveTimer = setInterval(() => {
    if (sessionSeq !== voiceSessionSeq || !recording.value) return;
    waveTick.value += 1;
  }, 110);
}

async function startRecording() {
  if (props.disabled || props.sending || starting.value || transcribing.value) return;
  clearVoiceError();

  if (isMockVoice.value) {
    const seq = ++voiceSessionSeq;
    recording.value = true;
    hasLiveMeter.value = false;
    startTimers(seq);
    return;
  }

  const seq = ++voiceSessionSeq;
  starting.value = true;
  audioLevel.value = 0;
  hasLiveMeter.value = false;
  const nextRecorder = new SpeechRecorder();
  recorder = nextRecorder;

  try {
    await nextRecorder.start({
      onLevel: (level) => {
        if (seq !== voiceSessionSeq) return;
        hasLiveMeter.value = true;
        audioLevel.value = level;
      },
      onAutoStop: (audio) => {
        if (seq !== voiceSessionSeq || !recording.value) return;
        recording.value = false;
        clearRecordTimers();
        audioLevel.value = 0;
        hasLiveMeter.value = false;
        if (recorder === nextRecorder) recorder = null;
        if (audio.durationMs > 0 && audio.durationMs < MIN_RECORDING_DURATION_MS) {
          voiceError.value = formatVoiceFeedback(
            new SpeechRecorderError('too-short', 'Recording was too short.'),
          );
          return;
        }
        void transcribeRecordedAudio(audio, 'draft', seq);
      },
      onError: (err) => {
        if (seq !== voiceSessionSeq) return;
        clearRecordTimers();
        recording.value = false;
        starting.value = false;
        if (recorder === nextRecorder) recorder = null;
        voiceError.value = formatVoiceFeedback(err);
      },
    });
    if (seq !== voiceSessionSeq) {
      nextRecorder.cancel();
      return;
    }
    recording.value = true;
    startTimers(seq);
  } catch (error) {
    if (recorder === nextRecorder) recorder = null;
    nextRecorder.cancel();
    if (seq !== voiceSessionSeq) return;
    console.error('[chat-composer] voice recording failed to start', error);
    voiceError.value = formatVoiceFeedback(error);
  } finally {
    if (seq === voiceSessionSeq) {
      starting.value = false;
    }
  }
}

async function transcribeRecordedAudio(
  audio: RecordedAudio,
  intent: 'draft' | 'send',
  seq: number,
) {
  transcribing.value = true;
  pendingIntent.value = intent;
  clearVoiceError();

  const handle = uploadSpeechForTranscription(audio, {
    language: voiceLanguage.value === 'auto' ? undefined : voiceLanguage.value,
    prompt: props.voicePrompt,
  });
  activeUpload = handle;

  try {
    const transcript = await handle.promise;
    if (seq !== voiceSessionSeq) return;
    if (!transcript) {
      voiceError.value = {
        title: 'No speech detected',
        hint: 'Try speaking a bit closer to the microphone.',
        canRetry: false,
        retryAfterSeconds: null,
      };
      return;
    }
    clearVoiceError();
    if (intent === 'send') {
      emit('voice-send', transcript);
    } else {
      emit('voice-transcript', transcript);
      focusComposerInput();
    }
  } catch (error) {
    if (seq !== voiceSessionSeq) return;
    if (error instanceof TranscriptionError && error.aborted) {
      return;
    }
    console.error('[chat-composer] voice transcription failed', error, {
      kind: audio.kind,
      mimeType: audio.mimeType,
      size: audio.size,
      durationMs: audio.durationMs,
    });
    const feedback = formatVoiceFeedback(error);
    voiceError.value = feedback;
    if (feedback.canRetry) {
      failedAudio.value = audio;
      failedIntent.value = intent;
      if (feedback.retryAfterSeconds) {
        startCooldown(feedback.retryAfterSeconds);
      }
    }
  } finally {
    if (activeUpload === handle) {
      activeUpload = null;
    }
    if (seq === voiceSessionSeq) {
      transcribing.value = false;
    }
  }
}

async function stopAndTranscribe(intent: 'draft' | 'send') {
  if (!recording.value) return;
  const seq = voiceSessionSeq;
  recording.value = false;
  clearRecordTimers();
  audioLevel.value = 0;
  hasLiveMeter.value = false;

  if (isMockVoice.value) {
    transcribing.value = true;
    pendingIntent.value = intent;
    if (mockTranscribeTimer) clearTimeout(mockTranscribeTimer);
    mockTranscribeTimer = setTimeout(() => {
      mockTranscribeTimer = null;
      if (seq !== voiceSessionSeq) return;
      const transcript =
        MOCK_TRANSCRIPTS[mockTranscriptIndex.value % MOCK_TRANSCRIPTS.length] ??
        MOCK_TRANSCRIPTS[0];
      mockTranscriptIndex.value += 1;
      transcribing.value = false;
      if (intent === 'send') {
        emit('voice-send', transcript);
      } else {
        emit('voice-transcript', transcript);
        focusComposerInput();
      }
    }, 650);
    return;
  }

  const currentRecorder = recorder;
  recorder = null;
  if (!currentRecorder) return;

  transcribing.value = true;
  pendingIntent.value = intent;

  let audio: RecordedAudio;
  try {
    audio = await currentRecorder.stop();
  } catch (error) {
    if (seq !== voiceSessionSeq) return;
    transcribing.value = false;
    console.error('[chat-composer] voice recording stop failed', error);
    voiceError.value = formatVoiceFeedback(error);
    return;
  }

  if (seq !== voiceSessionSeq) return;
  if (audio.durationMs > 0 && audio.durationMs < MIN_RECORDING_DURATION_MS) {
    transcribing.value = false;
    voiceError.value = formatVoiceFeedback(
      new SpeechRecorderError('too-short', 'Recording was too short.'),
    );
    return;
  }

  await transcribeRecordedAudio(audio, intent, seq);
}

async function retryTranscription() {
  const audio = failedAudio.value;
  if (!audio || !canRetryVoice.value) return;
  const intent = failedIntent.value;
  const seq = ++voiceSessionSeq;
  await transcribeRecordedAudio(audio, intent, seq);
}

function dismissVoiceError() {
  clearVoiceError();
}

function onMicTap() {
  if (props.disabled || props.sending || starting.value || transcribing.value) return;
  if (recording.value) {
    void stopAndTranscribe('draft');
    return;
  }
  void startRecording();
}

function cancelRecording() {
  abortAllVoiceWork();
  clearVoiceError();
  emit('cancel-recording');
}

onUnmounted(() => {
  abortAllVoiceWork();
  clearVoiceError();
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

    <view v-if="draftState !== 'idle'" class="draft-banner" :class="{ 'draft-banner--busy': draftState === 'drafting' }">
      <view class="draft-icon">
        <text>{{ draftState === 'drafting' ? '✦' : '✎' }}</text>
      </view>
      <text class="draft-text">{{ draftLabel }}</text>
      <text
        v-if="draftState === 'ready'"
        class="draft-discard"
        @click="emit('dismiss-draft')"
      >Discard</text>
      <view v-if="draftState === 'ready'" class="draft-close" @click="emit('dismiss-draft')">
        <up-icon name="close" size="14" color="#6d5bd0" />
      </view>
      <view v-else class="draft-dots">
        <view class="draft-dot" />
        <view class="draft-dot" />
        <view class="draft-dot" />
      </view>
    </view>

    <view v-if="replyTo" class="reply-bar">
      <view class="reply-stripe" />
      <view class="reply-copy">
        <text class="reply-kicker">Replying to {{ replyTo.senderName }}</text>
        <text class="reply-text">{{ replyTo.text }}</text>
      </view>
      <view class="reply-close" @click="emit('cancel-reply')">
        <up-icon name="close" size="15" color="#71717a" />
      </view>
    </view>

    <view
      v-if="recording"
      class="recording-bar"
      :class="{ 'recording-bar--ending': nearingLimit }"
    >
      <view class="recording-dot" />
      <text class="recording-label">
        {{ formatDuration(seconds) }}
        <text v-if="nearingLimit" class="recording-limit"> · {{ remainingSeconds }}s left</text>
      </text>
      <view class="recording-wave">
        <view
          v-for="(barHeight, index) in waveBars"
          :key="index"
          class="wave-bar"
          :style="{ height: `${barHeight}rpx` }"
        />
      </view>
      <view
        v-if="!isMockVoice"
        class="voice-lang-pill"
        :title="`Voice language: ${languageMeta.label}`"
        @click.stop="cycleVoiceLanguage"
      >
        <text>{{ languageMeta.shortLabel }}</text>
      </view>
      <view class="recording-cancel" @click.stop="cancelRecording">
        <text>Cancel</text>
      </view>
    </view>
    <view v-else-if="starting" class="recording-bar recording-bar--calm">
      <view class="transcribing-dots">
        <view class="draft-dot" />
        <view class="draft-dot" />
        <view class="draft-dot" />
      </view>
      <text class="recording-label">Starting mic…</text>
      <view class="recording-cancel recording-cancel--calm" @click.stop="cancelRecording">
        <text>Cancel</text>
      </view>
    </view>
    <view v-else-if="transcribing" class="recording-bar recording-bar--calm">
      <view class="transcribing-dots">
        <view class="draft-dot" />
        <view class="draft-dot" />
        <view class="draft-dot" />
      </view>
      <text class="recording-label">
        {{ pendingIntent === 'send' ? 'Transcribing to send…' : 'Transcribing…' }}
      </text>
      <text v-if="isMockVoice" class="recording-hint">Demo voice</text>
      <text v-else-if="voiceLanguage !== 'auto'" class="recording-hint">{{ languageMeta.shortLabel }}</text>
      <view class="recording-cancel recording-cancel--calm" @click.stop="cancelRecording">
        <text>Cancel</text>
      </view>
    </view>
    <view v-else-if="voiceError" class="voice-error-bar">
      <view class="voice-error-copy">
        <text class="voice-error-title">{{ voiceError.title }}</text>
        <text class="voice-error-hint">{{ voiceError.hint }}</text>
      </view>
      <view class="voice-error-actions">
        <view
          v-if="failedAudio && voiceError.canRetry"
          class="voice-error-retry"
          :class="{ 'voice-error-retry--disabled': !canRetryVoice }"
          @click.stop="retryTranscription"
        >
          <text>{{ retryButtonLabel }}</text>
        </view>
        <view class="voice-error-dismiss" @click.stop="dismissVoiceError">
          <up-icon name="close" size="14" color="#9f1239" />
        </view>
      </view>
    </view>

    <view class="composer">
      <view class="composer-field" :class="{ 'composer-field--recording': recording }">
        <textarea
          class="composer-input"
          :value="modelValue"
          :placeholder="recording ? 'Listening… tap mic for draft or ↑ to send' : placeholder"
          :disabled="disabled || sending || starting || recording"
          :maxlength="2000"
          :focus="inputFocus"
          :show-confirm-bar="false"
          :cursor-spacing="24"
          :style="{ height: `${inputHeight}rpx` }"
          confirm-type="send"
          @input="onInput"
          @confirm="submit"
        />
        <view
          class="mic-btn"
          :class="{
            'mic-btn--recording': recording,
            'mic-btn--busy': starting || transcribing,
          }"
          :aria-label="recording ? 'Stop recording and insert into draft' : 'Start voice input'"
          @click.stop="onMicTap"
        >
          <view v-if="starting || transcribing" class="mic-spinner" />
          <view v-else-if="recording" class="mic-stop-square" />
          <up-icon
            v-else
            name="mic"
            color="#52525b"
            size="20"
          />
        </view>
      </view>
      <view
        class="send-btn"
        :class="{ 'send-btn--active': canSend }"
        :aria-label="recording ? 'Stop recording and send message' : 'Send message'"
        @click.stop="submit"
      >
        <view v-if="sending" class="send-spinner" />
        <up-icon v-else name="arrow-upward" :color="canSend ? '#ffffff' : '#a1a1aa'" size="22" />
      </view>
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
  max-height: 220rpx;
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
  box-shadow: 0 0 0 8rpx rgba(230, 57, 70, 0.14);
}

.mic-btn--busy {
  background: #f4f4f5;
}

.mic-stop-square {
  width: 20rpx;
  height: 20rpx;
  border-radius: 5rpx;
  background: #ffffff;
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

.draft-banner {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 12rpx;
  padding: 12rpx 16rpx;
  border-radius: 16rpx;
  background: #f7f5ff;
  border: 1rpx solid #e7e2ff;
}

.draft-banner--busy {
  background: #fbfaff;
}

.draft-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #ede9fe;
  color: #5b4bd6;
  font-size: 22rpx;
}

.draft-text {
  flex: 1;
  font-size: 21rpx;
  font-weight: 600;
  color: #5b4bd6;
}

.draft-discard {
  flex-shrink: 0;
  font-size: 18rpx;
  font-weight: 800;
  color: #5b4bd6;
}

.draft-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background: #ede9fe;
}

.draft-dots {
  display: flex;
  gap: 5rpx;
  align-items: center;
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
  padding: 12rpx 16rpx;
  border-radius: 18rpx;
  background: #fff1f2;
  border: 1rpx solid #fecdd3;
}

.recording-bar--ending {
  background: #fef2f2;
  border-color: #fca5a5;
}

.recording-bar--calm {
  background: #faf8ff;
  border-color: #e9e3ff;
}

.recording-dot {
  width: 14rpx;
  height: 14rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #e63946;
  animation: blink 1s ease-in-out infinite;
}

.recording-label {
  font-size: 22rpx;
  font-weight: 700;
  color: #9f1239;
  font-variant-numeric: tabular-nums;
}

.recording-limit {
  font-weight: 800;
  color: #dc2626;
}

.recording-bar--calm .recording-label {
  color: #5b4bd6;
}

.recording-wave {
  display: flex;
  align-items: center;
  gap: 5rpx;
  height: 30rpx;
  margin-right: auto;
}

.wave-bar {
  width: 5rpx;
  min-height: 8rpx;
  border-radius: 4rpx;
  background: #e63946;
  transition: height 90ms ease-out;
}

.voice-lang-pill {
  flex-shrink: 0;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.92);
  border: 1rpx solid #fecdd3;
  color: #881337;
  font-size: 19rpx;
  font-weight: 800;
}

.recording-hint {
  margin-left: auto;
  font-size: 19rpx;
  font-weight: 600;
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

.recording-cancel--calm {
  margin-left: auto;
  border-color: #ddd6fe;
  color: #5b4bd6;
}

.voice-error-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  margin-bottom: 12rpx;
  padding: 12rpx 16rpx;
  border-radius: 18rpx;
  background: #fff1f2;
  border: 1rpx solid #fecdd3;
}

.voice-error-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3rpx;
}

.voice-error-title {
  font-size: 22rpx;
  font-weight: 700;
  color: #9f1239;
}

.voice-error-hint {
  font-size: 20rpx;
  line-height: 1.4;
  color: #881337;
}

.voice-error-actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.voice-error-retry {
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  background: #e63946;
  color: #ffffff;
  font-size: 20rpx;
  font-weight: 800;
}

.voice-error-retry--disabled {
  background: #fda4af;
  color: #fff1f2;
}

.voice-error-dismiss {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background: #ffe4e6;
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
</style>
