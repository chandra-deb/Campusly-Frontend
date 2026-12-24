import test from 'node:test';
import assert from 'node:assert/strict';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const storage = new Map();
globalThis.uni = {
    showToast() {},
    getStorageSync(key) {
        return storage.get(key) ?? '';
    },
    setStorageSync(key, value) {
        storage.set(key, value);
    },
};

function flushMicrotasks() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

test('voice-input helpers build safe public context hints, merge drafts, and map errors', () => {
    const h = harness();
    const util = h.load('modules/chat/utils/voice-input.ts');

    const groupHint = util.buildVoicePromptHint({
        isDirect: false,
        activityTitles: ['Code Sprint 2026', 'code sprint 2026', 'AI   Workshop'],
        assistantEnabled: true,
    });
    assert.equal(groupHint, 'Campusly. Activities: Code Sprint 2026, AI Workshop. @assistant.');

    const dmHint = util.buildVoicePromptHint({
        isDirect: true,
        activityTitles: ['Private Should Not Appear'],
    });
    assert.equal(dmHint, 'Campusly.');

    const paHint = util.buildVoicePromptHint({ isPersonalAssistant: true });
    assert.match(paHint, /Campusly Personal Assistant/);

    assert.equal(util.mergeTranscriptWithDraft('', 'hello'), 'hello');
    assert.equal(util.mergeTranscriptWithDraft('Hi there', 'how are you?'), 'Hi there how are you?');

    const bars = util.computeWaveBarHeights(0.9, 1, true);
    assert.equal(bars.length, 5);
    assert.ok(bars.every((height) => height >= 8 && height <= 28));

    const rl = util.formatVoiceFeedback({ statusCode: 429, retryAfterSeconds: 12 });
    assert.equal(rl.canRetry, true);
    assert.equal(rl.retryAfterSeconds, 12);

    const denied = util.formatVoiceFeedback({ code: 'permission-denied' });
    assert.equal(denied.canRetry, false);
    assert.match(denied.title, /denied/i);
});

function setupComposer({
    props = {},
    recorderFactory,
    uploadImpl,
} = {}) {
    const emitted = [];
    class MockTranscriptionError extends Error {
        constructor(message, statusCode, detail = '', opts = {}) {
            super(message);
            this.name = 'TranscriptionError';
            this.statusCode = statusCode;
            this.detail = detail;
            this.retryAfterSeconds = opts.retryAfterSeconds ?? null;
            this.aborted = opts.aborted === true;
        }
    }
    class MockRecorderError extends Error {
        constructor(code, message) {
            super(message);
            this.name = 'SpeechRecorderError';
            this.code = code;
        }
    }

    const h = harness({
        '@/app/core/services/speech-recorder.service': {
            MAX_RECORDING_DURATION_MS: 60_000,
            MIN_RECORDING_DURATION_MS: 400,
            SpeechRecorderError: MockRecorderError,
            SpeechRecorder: function SpeechRecorderProxy() {
                return recorderFactory();
            },
        },
        '@/app/core/services/speech-upload.service': {
            TranscriptionError: MockTranscriptionError,
            uploadSpeechForTranscription: (audio, opts) => uploadImpl(audio, opts, MockTranscriptionError),
        },
        '../data/chat.config': {
            CHAT_DATA_SOURCE: 'api',
            CHAT_VOICE_LANGUAGE_STORAGE_KEY: 'cams.chat.voiceLanguage',
        },
    });

    const mod = h.load('modules/chat/components/composer.vue', true).default;
    const reactiveProps = Vue.reactive({
        modelValue: '',
        voiceMode: 'live',
        voicePrompt: 'Campusly. Activities: Code Sprint.',
        ...props,
    });
    const scope = Vue.effectScope();
    const vm = scope.run(() =>
        mod.setup(reactiveProps, {
            expose() {},
            emit: (event, ...args) => emitted.push({ event, args }),
        }),
    );

    return {
        vm,
        props: reactiveProps,
        emitted,
        cleanup: () => scope.stop(),
        MockTranscriptionError,
        MockRecorderError,
    };
}

test('Composer live voice flow records, transcribes into draft, and supports quick voice-send', async () => {
    storage.clear();
    const uploadCalls = [];
    const fakeAudio = {
        kind: 'blob',
        blob: new Blob(['webm'], { type: 'audio/webm' }),
        mimeType: 'audio/webm',
        size: 4,
        durationMs: 1400,
    };

    const ctx = setupComposer({
        recorderFactory: () => ({
            async start(cbs) {
                cbs.onLevel?.(0.75);
            },
            async stop() {
                return fakeAudio;
            },
            cancel() {},
        }),
        uploadImpl: (audio, opts) => {
            uploadCalls.push({ audio, opts });
            return {
                promise: Promise.resolve('When is the deadline?'),
                abort() {},
            };
        },
    });

    try {
        // 1. Tap mic -> start recording -> tap mic again -> insert into draft
        ctx.vm.onMicTap();
        await flushMicrotasks();
        assert.equal(ctx.vm.recording.value, true);
        assert.equal(ctx.vm.hasLiveMeter.value, true);

        ctx.vm.onMicTap();
        await flushMicrotasks();
        assert.equal(ctx.vm.recording.value, false);
        assert.equal(ctx.vm.transcribing.value, false);
        assert.deepEqual(ctx.emitted, [{ event: 'voice-transcript', args: ['When is the deadline?'] }]);
        assert.equal(uploadCalls[0].opts.prompt, 'Campusly. Activities: Code Sprint.');
        assert.equal(uploadCalls[0].opts.language, undefined);

        // 2. Start recording -> cycle language to EN -> tap Send while recording -> emits voice-send
        ctx.vm.onMicTap();
        await flushMicrotasks();
        ctx.vm.cycleVoiceLanguage();
        assert.equal(ctx.vm.voiceLanguage.value, 'en');
        assert.equal(storage.get('cams.chat.voiceLanguage'), 'en');

        ctx.vm.submit();
        await flushMicrotasks();
        assert.equal(uploadCalls[1].opts.language, 'en');
        assert.deepEqual(ctx.emitted[1], { event: 'voice-send', args: ['When is the deadline?'] });
    } finally {
        ctx.vm.cancelRecording();
        ctx.cleanup();
    }
});

test('Composer retains failed recording for Retry and re-uploads exact same audio on Retry', async () => {
    storage.clear();
    const fakeAudio = {
        kind: 'blob',
        blob: new Blob(['kept-audio'], { type: 'audio/webm' }),
        mimeType: 'audio/webm',
        size: 10,
        durationMs: 2000,
    };
    let attempt = 0;
    const uploadedAudios = [];

    const ctx = setupComposer({
        recorderFactory: () => ({
            async start() {},
            async stop() {
                return fakeAudio;
            },
            cancel() {},
        }),
        uploadImpl: (audio, _opts, Err) => {
            attempt += 1;
            uploadedAudios.push(audio);
            if (attempt === 1) {
                return {
                    promise: Promise.reject(new Err('Upstream down', 502, 'Bad gateway')),
                    abort() {},
                };
            }
            return {
                promise: Promise.resolve('Retried successfully'),
                abort() {},
            };
        },
    });

    try {
        ctx.vm.onMicTap();
        await flushMicrotasks();
        ctx.vm.onMicTap();
        await flushMicrotasks();

        assert.equal(ctx.vm.voiceError.value?.canRetry, true);
        assert.equal(ctx.vm.failedAudio.value, fakeAudio);
        assert.equal(ctx.emitted.length, 0);

        await ctx.vm.retryTranscription();
        await flushMicrotasks();

        assert.equal(ctx.vm.voiceError.value, null);
        assert.equal(ctx.vm.failedAudio.value, null);
        assert.equal(uploadedAudios.length, 2);
        assert.equal(uploadedAudios[0], uploadedAudios[1]);
        assert.deepEqual(ctx.emitted, [{ event: 'voice-transcript', args: ['Retried successfully'] }]);
    } finally {
        ctx.vm.cancelRecording();
        ctx.cleanup();
    }
});

test('Composer aborts in-flight transcription cleanly on Cancel and rejects recordings under 400ms', async () => {
    storage.clear();
    let aborted = 0;
    let stopDurationMs = 2000;

    const ctx = setupComposer({
        recorderFactory: () => ({
            async start() {},
            async stop() {
                return {
                    kind: 'blob',
                    blob: new Blob(['x'], { type: 'audio/webm' }),
                    mimeType: 'audio/webm',
                    size: 1,
                    durationMs: stopDurationMs,
                };
            },
            cancel() {},
        }),
        uploadImpl: (_audio, _opts, Err) => {
            let rejectFn;
            const promise = new Promise((_res, rej) => {
                rejectFn = rej;
            });
            return {
                promise,
                abort() {
                    aborted += 1;
                    rejectFn(new Err('Cancelled', 0, '', { aborted: true }));
                },
            };
        },
    });

    try {
        // Cancel mid-transcription
        ctx.vm.onMicTap();
        await flushMicrotasks();
        ctx.vm.onMicTap();
        await flushMicrotasks();
        assert.equal(ctx.vm.transcribing.value, true);

        ctx.vm.cancelRecording();
        await flushMicrotasks();
        assert.equal(aborted, 1);
        assert.equal(ctx.vm.transcribing.value, false);
        assert.equal(ctx.vm.voiceError.value, null);

        // Recording shorter than MIN_RECORDING_DURATION_MS does not upload
        stopDurationMs = 150;
        ctx.vm.onMicTap();
        await flushMicrotasks();
        ctx.vm.onMicTap();
        await flushMicrotasks();
        assert.equal(ctx.vm.transcribing.value, false);
        assert.match(ctx.vm.voiceError.value?.title ?? '', /too short/i);
    } finally {
        ctx.vm.cancelRecording();
        ctx.cleanup();
    }
});

test('Composer preserves retry audio as unproxied native Blob for FormData and handles 429 cooldown', async () => {
    storage.clear();
    const nativeBlob = new Blob(['retry-bytes'], { type: 'audio/webm' });
    const fakeAudio = {
        kind: 'blob',
        blob: nativeBlob,
        mimeType: 'audio/webm',
        size: nativeBlob.size,
        durationMs: 1200,
    };

    const ctx = setupComposer({
        recorderFactory: () => ({
            async start() {},
            async stop() {
                return fakeAudio;
            },
            cancel() {},
        }),
        uploadImpl: (_audio, _opts, Err) => ({
            promise: Promise.reject(
                new Err('Rate limited', 429, 'Too many requests', { retryAfterSeconds: 8 }),
            ),
            abort() {},
        }),
    });

    try {
        ctx.vm.onMicTap();
        await flushMicrotasks();
        ctx.vm.onMicTap();
        await flushMicrotasks();

        assert.equal(ctx.vm.failedAudio.value?.blob, nativeBlob);
        assert.equal(ctx.vm.retryCooldown.value, 8);
        assert.equal(ctx.vm.canRetryVoice.value, false);
        assert.equal(ctx.vm.retryButtonLabel.value, 'Retry (8s)');

        ctx.vm.dismissVoiceError();
        assert.equal(ctx.vm.failedAudio.value, null);
        assert.equal(ctx.vm.retryCooldown.value, 0);
    } finally {
        ctx.vm.cancelRecording();
        ctx.cleanup();
    }
});

test('room.vue wires voicePrompt and onVoiceSend, preserving transcribed text if send fails', async () => {
    const sentMessages = [];
    let shouldFailSend = true;
    const fakeRepo = {
        source: 'api',
        async getRoom() {
            return {
                conversation: {
                    id: 'grp-voice-1',
                    kind: 'group',
                    title: 'Code Sprint Group',
                    subtitle: 'CESS',
                    lastMessage: '',
                    lastMessageAt: null,
                    lastMessageSenderId: null,
                    unreadCount: 0,
                    assistantMode: 'auto',
                    assistantPaused: false,
                    isLeader: false,
                    isAdmin: false,
                    memberCount: 12,
                    activityTitles: ['Code Sprint 2026'],
                    peerId: null,
                    openQuestionCount: 0,
                },
                group: {
                    id: 'grp-voice-1',
                    name: 'Code Sprint Group',
                    description: '',
                    orgName: 'CESS',
                    activityIds: [1],
                    members: [
                        { id: 'u1', name: 'Student', role: 'member' },
                        { id: 'org-1-assistant', name: 'Assistant', role: 'member', isAgent: true },
                    ],
                    assistantEnabled: true,
                    assistant: { mode: 'auto', pausedUntil: null },
                },
                messages: [],
                activities: [
                    { id: 1, title: 'Code Sprint 2026', dateLabel: 'Tomorrow', venue: 'Lab 2' },
                ],
                knowledge: [],
                viewerStatuses: [],
                viewer: { id: 'u1', name: 'Student' },
            };
        },
        subscribe() {
            return () => {};
        },
        async enterRoom() {},
        async exitRoom() {},
        async markRead() {},
        async sendMessage(input) {
            sentMessages.push(input);
            if (shouldFailSend) {
                throw new Error('Network offline');
            }
            return {
                id: 'msg-sent-voice',
                conversationId: input.conversationId,
                senderId: 'u1',
                senderName: 'Student',
                senderKind: 'human',
                text: input.text,
                createdAt: '2026-12-24T01:00:00Z',
                seq: 1,
                mentions: [],
            };
        },
    };

    const h = harness({
        '../data/chat.repository': { getChatRepository: () => fakeRepo },
        '../data/chat.session': {
            useChatSession: () => ({
                viewer: { value: { id: 'u1', name: 'Student' } },
                role: { value: 'student' },
            }),
        },
        '../data/chat.config': {
            CHAT_DATA_SOURCE: 'api',
            CHAT_HINTS_DISMISSED_KEY: 'chat-hints',
            CHAT_VOICE_LANGUAGE_STORAGE_KEY: 'cams.chat.voiceLanguage',
        },
    });

    const scope = Vue.effectScope();
    const roomVm = scope.run(() => h.setup('modules/chat/pages/room.vue'));
    try {
        for (const fn of h.hooks.onLoad ?? []) fn({ conversationId: 'grp-voice-1' });
        await flushMicrotasks();
        await flushMicrotasks();

        assert.equal(
            roomVm.voicePrompt.value,
            'Campusly. Activities: Code Sprint 2026. @assistant.',
        );

        // If send fails, voice text remains safely in draft
        roomVm.draft.value = 'Hey';
        roomVm.onVoiceSend('do we need laptops?');
        await flushMicrotasks();
        assert.equal(sentMessages.length, 1);
        assert.equal(sentMessages[0].text, 'Hey do we need laptops?');
        assert.equal(roomVm.draft.value, 'Hey do we need laptops?');

        // Once send succeeds, draft clears cleanly
        shouldFailSend = false;
        roomVm.draft.value = '';
        roomVm.onVoiceSend('Can we submit in Python?');
        await flushMicrotasks();
        assert.equal(sentMessages.length, 2);
        assert.equal(sentMessages[1].text, 'Can we submit in Python?');
        assert.equal(roomVm.draft.value, '');
    } finally {
        roomVm.cleanup();
        scope.stop();
    }
});
