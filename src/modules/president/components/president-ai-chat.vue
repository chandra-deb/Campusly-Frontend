<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { chatWithAssistant } from '@/app/data/api/ai.api';
import { transcribeAudio } from '@/app/data/api/speech.api';
import { AudioRecorder, isRecordingSupported } from '@/app/core/services/speech-recorder.service';
import { appendChatTurn, isConfirmationPending, toRequestHistory, type ChatMessage } from '../utils/ai-chat';
import { formatVoiceError } from '../utils/voice-error';

const props = defineProps<{ orgId: number }>();
const emit = defineEmits<{ close: [] }>();

const suggestions = [
  'Who was absent from the current activity?',
  'Show students who attended only some sessions',
  'Give me the full attendance breakdown',
  'Preview blocking absent students, reason "No-show", max 2 activities',
  'List my activities. Keep it short.',
  'Draft a workshop for next week',
];

const messages = ref<ChatMessage[]>([]);
const draft = ref('');
const sending = ref(false);
const notice = ref('');
const noticeDetail = ref('');
// Shown only after a preview reply asks for confirmation. Derived from the
// assistant's text (the endpoint returns no tool results) and cleared at the
// start of every turn so it cannot linger into the result or a new request.
const confirmPending = ref(false);
// Kept in memory only: on a failed upload/transcription the user can retry
// without repeating what they said. Nothing is stored on the server.
const failedAudio = ref<Blob | null>(null);
const scrollTop = ref(0);
const recording = ref(false);
const transcribing = ref(false);
let recorder: AudioRecorder | null = null;

// The chat is a full-screen overlay, so the page behind it must not scroll
// (focusing the composer otherwise scrolls the whole document into view).
// Capture the previous values so nesting/closing restores them cleanly.
let previousHtmlOverflow = '';
let previousBodyOverflow = '';

onMounted(() => {
  if (typeof document === 'undefined') return;
  previousHtmlOverflow = document.documentElement.style.overflow;
  previousBodyOverflow = document.body.style.overflow;
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';
});

onUnmounted(() => {
  // Never leave the microphone open if the chat is closed mid-recording.
  recorder?.cancel();
  recorder = null;
  if (typeof document === 'undefined') return;
  document.documentElement.style.overflow = previousHtmlOverflow;
  document.body.style.overflow = previousBodyOverflow;
});

async function scrollToBottom() {
  await nextTick();
  scrollTop.value += 100000;
}

function useSuggestion(text: string) {
  draft.value = text;
}

function onInput(event: unknown) {
  const inputEvent = event as { detail?: { value?: string }; target?: { value?: string } };
  draft.value = inputEvent.detail?.value ?? inputEvent.target?.value ?? '';
}

function clearNotice() {
  notice.value = '';
  noticeDetail.value = '';
  failedAudio.value = null;
}

async function toggleRecording() {
  if (sending.value || transcribing.value) return;

  if (recording.value) {
    await stopAndTranscribe();
    return;
  }

  if (!isRecordingSupported()) {
    notice.value = 'Voice input is not supported in this browser.';
    return;
  }

  const next = new AudioRecorder();
  try {
    await next.start();
  } catch {
    next.cancel();
    notice.value = 'Microphone access is unavailable. Please check your browser settings.';
    return;
  }

  recorder = next;
  clearNotice();
  recording.value = true;
}

async function stopAndTranscribe() {
  const current = recorder;
  recorder = null;
  recording.value = false;
  if (!current) return;

  transcribing.value = true;
  clearNotice();
  let audio: Blob | null = null;
  try {
    audio = await current.stop();
    const transcript = await transcribeAudio(audio);
    if (!transcript) {
      notice.value = 'No speech was detected. Please try again.';
      return;
    }
    draft.value = draft.value.trim() ? `${draft.value.trim()} ${transcript}` : transcript;
  } catch (error) {
    const audioInfo = { size: audio?.size ?? 0, type: audio?.type ?? '' };
    console.error('[president-ai-chat] voice transcription failed', error, audioInfo);
    failedAudio.value = audio;
    notice.value = 'Could not transcribe voice. Details:';
    noticeDetail.value = formatVoiceError(error, audioInfo);
  } finally {
    transcribing.value = false;
  }
}

async function retryTranscription() {
  const audio = failedAudio.value;
  if (!audio || sending.value || transcribing.value) return;

  transcribing.value = true;
  clearNotice();
  try {
    const transcript = await transcribeAudio(audio);
    if (!transcript) {
      notice.value = 'No speech was detected. Please try again.';
      return;
    }
    draft.value = draft.value.trim() ? `${draft.value.trim()} ${transcript}` : transcript;
  } catch (error) {
    const audioInfo = { size: audio.size, type: audio.type };
    console.error('[president-ai-chat] voice transcription retry failed', error, audioInfo);
    failedAudio.value = audio;
    notice.value = 'Retry failed. Details:';
    noticeDetail.value = formatVoiceError(error, audioInfo);
  } finally {
    transcribing.value = false;
  }
}

async function send() {
  const text = draft.value.trim();
  if (!text || sending.value) return;

  // Snapshot the transcript before this turn. The endpoint returns only the
  // final assistant text, so the client stores user/assistant messages only.
  const priorMessages = messages.value;
  const priorHistory = toRequestHistory(priorMessages);

  draft.value = '';
  clearNotice();
  confirmPending.value = false;
  sending.value = true;
  messages.value = [...priorMessages, { role: 'user', content: text }];
  await scrollToBottom();

  try {
    const result = await chatWithAssistant(props.orgId, text, priorHistory);
    messages.value = appendChatTurn(priorMessages, text, result.response);
    confirmPending.value = isConfirmationPending(result.response);
  } catch {
    notice.value = 'Could not reach the assistant. Please try again.';
  } finally {
    sending.value = false;
    await scrollToBottom();
  }
}

// Both actions go through the normal send path so the preview exchange stays in
// the history the assistant receives on this turn.
function confirmBlock() {
  if (sending.value) return;
  draft.value = 'Yes, block the students from the preview.';
  void send();
}

function cancelBlock() {
  if (sending.value) return;
  draft.value = 'No, cancel that.';
  void send();
}
</script>

<template>
  <view class="ai-backdrop">
    <view class="ai-sheet">
      <view class="ai-header">
        <view class="ai-heading">
          <text class="ai-eyebrow">President assistant</text>
          <text class="ai-title">Ask Campusly</text>
        </view>
        <up-icon name="close" size="22" color="#8a8f99" aria-label="Close chat" title="Close chat" @click="emit('close')" />
      </view>

      <scroll-view class="ai-messages" scroll-y :scroll-top="scrollTop">
        <view v-if="!messages.length" class="ai-welcome">
          <text class="welcome-icon">✦</text>
          <text class="welcome-title">What would you like to do?</text>
          <text class="welcome-hint">Ask about your activities, check attendance, or block students who didn't show up.</text>
          <view class="suggestion-list">
            <view v-for="suggestion in suggestions" :key="suggestion" class="suggestion" hover-class="suggestion-hover" @click="useSuggestion(suggestion)">
              <text>{{ suggestion }}</text>
            </view>
          </view>
        </view>

        <view v-for="(message, index) in messages" :key="index" class="ai-row" :class="message.role">
          <view class="ai-bubble" :class="{ 'is-error': message.isError }">
            <text class="ai-bubble-text">{{ message.content }}</text>
          </view>
        </view>

        <view v-if="sending" class="ai-row assistant">
          <view class="ai-bubble is-working">
            <up-loading-icon mode="circle" size="16" />
            <text class="working-text">Working…</text>
          </view>
        </view>
      </scroll-view>

      <view v-if="notice" class="ai-notice">
        <view class="notice-body">
          <text>{{ notice }}</text>
          <text v-if="noticeDetail" class="notice-detail">{{ noticeDetail }}</text>
        </view>
        <view class="notice-actions">
          <text v-if="failedAudio" class="notice-retry" @click="retryTranscription">{{ transcribing ? 'Retrying…' : 'Retry' }}</text>
          <text class="notice-dismiss" @click="clearNotice">Dismiss</text>
        </view>
      </view>

      <view v-if="confirmPending" class="ai-confirm-bar">
        <text class="confirm-copy">Review the list above before confirming. This will block the students from the preview.</text>
        <view class="confirm-actions">
          <text class="confirm-cancel" hover-class="confirm-hover" @click="cancelBlock">Cancel</text>
          <up-button class="confirm-submit" type="primary" size="small" shape="circle" @click="confirmBlock">Confirm block</up-button>
        </view>
      </view>

      <view class="ai-composer">
        <view class="ai-input-wrap">
          <textarea
            class="ai-input"
            :value="draft"
            placeholder="Ask the assistant…"
            placeholder-style="color: #9aa0a8"
            :maxlength="-1"
            auto-height
            :fixed="true"
            confirm-type="send"
            :disabled="sending"
            :adjust-position="true"
            :cursor-spacing="16"
            @input="onInput"
            @confirm="send"
          />
        </view>
        <view
          class="ai-mic"
          :class="{ 'is-recording': recording, 'is-busy': sending }"
          hover-class="ai-mic-hover"
          role="button"
          :aria-label="recording ? 'Stop recording' : transcribing ? 'Transcribing' : 'Start recording'"
          :title="recording ? 'Stop recording' : transcribing ? 'Transcribing' : 'Start recording'"
          @click="toggleRecording"
        >
          <up-loading-icon v-if="transcribing" mode="circle" size="20" color="#8a8f99" />
          <up-icon v-else :name="recording ? 'pause' : 'mic'" size="20" :color="recording ? '#b52d37' : '#8a8f99'" />
        </view>
        <up-button class="ai-send" type="primary" size="small" shape="circle" :loading="sending" :disabled="!draft.trim() || sending" @click="send">Send</up-button>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.ai-backdrop { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: stretch; justify-content: center; background: rgba(0, 0, 0, .45); }
/* Fill the fixed, viewport-anchored backdrop rather than 100vh: on mobile
   100vh is the large viewport (toolbars hidden), which pushes the composer
   below the visible area and makes focusing the field scroll the whole page. */
.ai-sheet { display: flex; flex-direction: column; box-sizing: border-box; width: 100%; max-width: 760px; height: 100%; min-height: 0; overflow: hidden; background: $background; box-shadow: 0 -12rpx 40rpx rgba(0, 0, 0, .18); }

.ai-header { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; padding: 28rpx 24rpx 20rpx; background: $surface; border-bottom: 1rpx solid $surface-dim; }
.ai-heading { display: flex; flex-direction: column; gap: 4rpx; }
.ai-eyebrow { color: $primary; font-size: 20rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.ai-title { color: $text-primary; font-size: 32rpx; font-weight: 800; }

/* Keep horizontal gutters off the scroll container: uni-app's H5 scroll-view
   does not reliably reserve its right padding for right-aligned flex children,
   which lets the user bubble hug/clip at the page edge. Each row owns its own
   symmetric padding below instead. */
.ai-messages { flex: 1; height: 0; min-height: 0; padding: 24rpx 0; overflow-x: hidden; }

.ai-welcome { display: flex; flex-direction: column; align-items: center; gap: 12rpx; padding: 60rpx 20rpx 24rpx; text-align: center; }
.welcome-icon { display: flex; align-items: center; justify-content: center; width: 88rpx; height: 88rpx; border-radius: 24rpx; background: $primary-gradient; color: $text-on-primary; font-size: 44rpx; box-shadow: 0 10rpx 20rpx rgba($primary, .22); }
.welcome-title { margin-top: 8rpx; color: $text-primary; font-size: 30rpx; font-weight: 800; }
.welcome-hint { color: $text-secondary; font-size: 22rpx; line-height: 1.5; }
.suggestion-list { display: flex; flex-direction: column; gap: 12rpx; width: 100%; margin-top: 18rpx; }
.suggestion { padding: 18rpx 20rpx; border-radius: 16rpx; background: $surface; border: 1rpx solid $surface-dim; color: $text-primary; font-size: 23rpx; text-align: left; }
.suggestion-hover { background: $surface-container; }

/* The gutter now lives here, so both left- and right-aligned bubbles get the
   exact same spacing from the page edge. */
.ai-row { display: flex; width: 100%; box-sizing: border-box; min-width: 0; padding: 0 36rpx; margin-bottom: 20rpx; }
.ai-row.user { justify-content: flex-end; }
.ai-row.assistant { justify-content: flex-start; }
/* fit-content + a full 100% cap (of the row's padded content box) keeps the
   bubble inside the gutter and forces long text to wrap instead of overflowing. */
.ai-bubble { width: fit-content; max-width: 100%; min-width: 0; box-sizing: border-box; padding: 18rpx 22rpx; border-radius: 20rpx; background: $surface; border: 1rpx solid $surface-dim; }
.ai-row.user .ai-bubble { background: $primary-gradient; border-color: transparent; box-shadow: 0 8rpx 16rpx rgba($primary, .18); }
.ai-bubble-text { display: block; color: $text-primary; font-size: 25rpx; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-all; }
.ai-row.user .ai-bubble-text { color: $text-on-primary; }
.ai-bubble.is-error { background: #fdecea; border-color: #f5c6c1; }
.ai-bubble.is-error .ai-bubble-text { color: #b52d37; }
.ai-bubble.is-working { display: flex; align-items: center; gap: 12rpx; background: $surface-container; }
.working-text { color: $text-secondary; font-size: 23rpx; }

/* Sticky above the composer: a flex sibling that never shrinks, so the list of
   candidates in the scroll area above stays visible while confirming. */
.ai-confirm-bar { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 0 20rpx 12rpx; padding: 18rpx 20rpx; border-radius: 14rpx; background: #fff8e6; border: 1rpx solid #f0d9a0; }
.confirm-copy { flex: 1; min-width: 0; color: $text-primary; font-size: 22rpx; line-height: 1.5; }
.confirm-actions { flex-shrink: 0; display: flex; align-items: center; gap: 12rpx; }
.confirm-cancel { padding: 10rpx 16rpx; color: $text-secondary; font-size: 22rpx; font-weight: 700; }
.confirm-hover { opacity: .7; }
.confirm-submit { width: 180rpx; min-width: 180rpx; padding: 0; }

.ai-notice { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; margin: 0 20rpx 12rpx; padding: 16rpx 20rpx; border-radius: 14rpx; background: #fdecea; color: #b52d37; font-size: 22rpx; }
.notice-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.notice-detail { max-height: 260rpx; overflow-y: auto; color: #8e2a31; font-size: 20rpx; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-all; }
.notice-actions { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 12rpx; }
.notice-retry { font-weight: 700; text-decoration: underline; }
.notice-dismiss { flex-shrink: 0; font-weight: 700; }

.ai-composer { flex-shrink: 0; position: relative; z-index: 2; display: flex; align-items: center; gap: 14rpx; padding: 18rpx 20rpx calc(18rpx + env(safe-area-inset-bottom)); background: $surface; border-top: 1rpx solid $surface-dim; }
.ai-input-wrap { flex: 1; min-width: 0; display: flex; align-items: stretch; min-height: 80rpx; max-height: 360rpx; max-height: 30vh; max-height: 30dvh; overflow-y: auto; padding: 18rpx 24rpx; box-sizing: border-box; border: 1rpx solid $border; border-radius: 28rpx; background: #fff; }
.ai-input { flex: 1; min-width: 0; width: 100%; min-height: 44rpx; line-height: 44rpx; background: transparent; color: $text-primary; font-size: 26rpx; }
.ai-mic { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; width: 80rpx; height: 80rpx; box-sizing: border-box; border-radius: 50%; background: $surface-container; border: 1rpx solid $border; }
.ai-mic-hover { background: $surface-dim; }
.ai-mic.is-recording { background: #fdecea; border-color: #f5c6c1; animation: ai-mic-pulse 1.2s ease-in-out infinite; }
.ai-mic.is-busy { opacity: .5; }
@keyframes ai-mic-pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba($primary, .28); } 50% { box-shadow: 0 0 0 12rpx rgba($primary, 0); } }
.ai-send { flex: 0 0 auto; width: 140rpx; min-width: 140rpx; padding: 0; }
</style>
