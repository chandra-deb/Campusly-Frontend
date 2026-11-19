import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import ts from 'typescript';
import * as aiChat from '../utils/ai-chat.ts';

const require = createRequire(import.meta.url);
const filename = 'president-ai-chat.vue';
const source = readFileSync(new URL(`./${filename}`, import.meta.url), 'utf8');
const { descriptor } = parse(source, { filename });
const script = compileScript(descriptor, {
  id: filename,
  inlineTemplate: true,
  templateOptions: {
    compilerOptions: {
      isCustomElement: tag => ['view', 'text', 'scroll-view', 'up-button', 'up-icon', 'up-loading-icon'].includes(tag),
    },
  },
});
const compiled = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)((name) => {
  if (name === 'vue') return require('vue');
  if (name === '@/app/data/api/ai.api') return { chatWithAssistant: async () => ({ response: 'ok', request_id: 'r' }) };
  if (name === '@/app/data/api/speech.api') return { transcribeAudio: async () => 'transcribed voice' };
  if (name === '@/app/core/services/speech-recorder.service') return {
    isRecordingSupported: () => true,
    AudioRecorder: class { async start() {} async stop() { return new Blob(['a']); } cancel() {} },
  };
  if (name === '../utils/ai-chat') return aiChat;
  if (name === '../utils/voice-error') return { formatVoiceError: () => 'TranscriptionError: HTTP 401' };
  throw new Error(`Unexpected dependency: ${name}`);
}, module, module.exports);
const Chat = module.exports.default;

const render = () => renderToString(createSSRApp({ render: () => h(Chat, { orgId: 1 }) }));

test('composer renders an auto-growing, unlimited-length uni-app textarea', async () => {
  const html = await render();

  assert.match(html, /<textarea\b/);
  assert.match(html, /auto-?height(?:="true")?/i);
  assert.match(html, /maxlength="-1"/);
  assert.match(html, /fixed="true"/);
  assert.match(html, /placeholder="Ask the assistant…"/);
  assert.match(html, /confirmtype="send"|confirm-type="send"/i);
  assert.ok(!html.includes('<input'), 'single-line input cannot accept long messages or grow');
  assert.ok(!html.includes('up-input'), 'must not wrap the field in a generic uview input component');
});

test('composer input grows to at most 30% of the viewport and then scrolls', () => {
  assert.match(source, /\.ai-input-wrap\s*\{[^}]*max-height:\s*30vh;/);
  assert.match(source, /\.ai-input-wrap\s*\{[^}]*overflow-y:\s*auto;/);
  assert.match(source, /<textarea\b[^>]*auto-?height/i);
});

test('chat bubbles shrink, wrap, and keep symmetric side margins', () => {
  // The horizontal gutter must live on each row (not on the scroll container),
  // so right-aligned user bubbles get the same margin from the page edge as
  // left-aligned assistant bubbles.
  assert.match(source, /\.ai-messages\s*\{[^}]*padding:\s*24rpx 0;/);
  assert.match(source, /\.ai-row\s*\{[^}]*padding:\s*0 36rpx;/);
  // The bubble is capped to the row's padded content box so it cannot escape
  // the gutter or clip at the right edge.
  assert.match(source, /\.ai-bubble\s*\{[^}]*width:\s*fit-content;[^}]*max-width:\s*100%;[^}]*min-width:\s*0;/);
  assert.match(source, /\.ai-bubble-text\s*\{[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(source, /\.ai-messages\s*\{[^}]*overflow-x:\s*hidden;/);
});

test('composer is visible in the panel markup with the welcome prompt', async () => {
  const html = await render();

  assert.match(html, /class="ai-composer"/);
  assert.match(html, /class="ai-input-wrap"/);
  assert.match(html, /ai-send/);
  assert.match(html, /What would you like to do\?/);
  assert.match(html, />Send<\//);
});

test('voice failures are shown in the page as a detailed diagnostic block', () => {
  assert.match(source, /notice-detail/, 'the page must render the error detail, not just log it');
  assert.match(source, /formatVoiceError\(/, 'the full diagnostic must be built from the error');
  assert.match(source, /noticeDetail\.value\s*=/, 'the diagnostic must be stored in page state');
});

test('failed voice input keeps the audio and offers an in-page retry', () => {
  assert.match(source, /failedAudio/, 'the recorded audio must be retained so the user need not speak again');
  assert.match(source, /retryTranscription/, 'a retry handler must re-send the retained audio');
  assert.match(source, /notice-retry/, 'the notice must render a retry action');
});

test('mic button shows a spinner while transcribing (no extra text)', () => {
  assert.match(source, /up-loading-icon[^>]*v-if="transcribing"/, 'a spinner must render in the mic button while transcribing');
  assert.doesNotMatch(source, /Transcribing voice…/, 'no visible status text should be added');
});

test('welcome offers attendance and blocking discovery chips', async () => {
  const html = await render();

  assert.match(html, /Who was absent/);
  assert.match(html, /attended only some sessions/);
  assert.match(html, /attendance breakdown/);
  assert.match(html, /Preview blocking/);
});

test('welcome hint mentions attendance and blocking', async () => {
  const html = await render();

  assert.match(html, /check attendance/i);
  assert.match(html, /block students/i);
});

test('confirmation bar is gated on a pending confirmation and offers confirm/cancel', async () => {
  const html = await render();

  // Hidden on a fresh chat (no preview has happened yet).
  assert.doesNotMatch(html, /ai-confirm-bar/);

  assert.match(source, /v-if="confirmPending"/);
  assert.match(source, /class="ai-confirm-bar"/);
  assert.match(source, /confirmBlock/);
  assert.match(source, /cancelBlock/);
  assert.match(source, /Yes, block the students from the preview\./);
  assert.match(source, /No, cancel that\./);
  assert.match(source, /Review the list above before confirming/);
});

test('chat header is titled Ask Campusly', async () => {
  const html = await render();
  assert.match(html, /Ask Campusly/);
  assert.doesNotMatch(html, /Ask CAMS/);
});

test('composer renders a microphone button beside the send button', async () => {
  const html = await render();

  assert.match(html, /class="ai-mic\b/, 'a microphone control must be rendered');
  assert.ok(html.indexOf('ai-mic') < html.indexOf('ai-send'), 'mic button should sit beside the send button');
  assert.match(html, /aria-label="Start recording"/);
});

test('sheet fills the viewport-anchored backdrop so the composer is not pushed off-screen', () => {
  assert.match(source, /\.ai-backdrop\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;/);
  assert.match(source, /\.ai-sheet\s*\{[^}]*height:\s*100%;/);
  assert.doesNotMatch(source, /\.ai-sheet\s*\{[^}]*height:\s*100vh;/);
});

test('background page scroll is locked while the chat is open and restored on unmount', async () => {
  const html = await render();
  assert.match(html, /class="ai-composer"/);

  assert.match(source, /onMounted\(/);
  assert.match(source, /onUnmounted\(/);
  assert.match(source, /document\.documentElement\.style\.overflow\s*=\s*'hidden'/);
  assert.match(source, /document\.body\.style\.overflow\s*=\s*'hidden'/);
});
