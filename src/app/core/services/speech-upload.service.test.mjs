import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadUploadService({
    fetchImpl,
    uniImpl,
    getAccessToken = () => 'tok-1',
    refreshAccessToken = async () => 'tok-2',
    isSessionInvalidError = () => false,
    logout = () => {},
} = {}) {
    const source = readFileSync(new URL('./speech-upload.service.ts', import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'fetch', 'uni', compiled)(
        (specifier) => {
            if (specifier === '@/app/core/constants/api.constants') {
                return {
                    API_CONFIG: { BASE_URL: 'https://api.example.test/api' },
                    MESSAGING_ENDPOINTS: { TRANSCRIBE: '/messaging/transcribe' },
                };
            }
            if (specifier === '@/app/core/services/token.service') {
                return { getAccessToken };
            }
            if (specifier === '@/app/core/services/token-refresh.service') {
                return { refreshAccessToken };
            }
            if (specifier === '@/app/core/utils/session-errors') {
                return { isSessionInvalidError };
            }
            if (specifier === '@/app/store/auth.store') {
                return { useAuthStore: () => ({ logout }) };
            }
            throw new Error(`Unexpected dependency: ${specifier}`);
        },
        module,
        module.exports,
        fetchImpl,
        uniImpl,
    );
    return module.exports;
}

test('uploads H5 blob with MIME-matched filename, auth header, language, and prompt', async () => {
    const calls = [];
    const svc = loadUploadService({
        fetchImpl: async (url, init) => {
            calls.push({ url, init });
            return {
                status: 200,
                headers: new Headers(),
                json: async () => ({ transcript: '  Meet at 7pm  ' }),
            };
        },
    });

    const handle = svc.uploadSpeechForTranscription(
        {
            kind: 'blob',
            blob: new Blob(['audio-bytes'], { type: 'audio/mp4' }),
            mimeType: 'audio/mp4',
            size: 11,
            durationMs: 1200,
        },
        { language: 'zh', prompt: 'Campusly. Code Sprint.' },
    );
    const text = await handle.promise;
    assert.equal(text, 'Meet at 7pm');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.example.test/api/messaging/transcribe');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-1');
    const filePart = calls[0].init.body.get('file');
    assert.equal(filePart.name, 'recording.m4a');
    assert.equal(calls[0].init.body.get('language'), 'zh');
    assert.equal(calls[0].init.body.get('prompt'), 'Campusly. Code Sprint.');
});

test('refreshes access token once on 401 and retries upload transparently', async () => {
    const authHeaders = [];
    let refreshCalls = 0;
    const svc = loadUploadService({
        refreshAccessToken: async () => {
            refreshCalls += 1;
            return 'fresh-token-99';
        },
        fetchImpl: async (_url, init) => {
            authHeaders.push(init.headers.Authorization);
            if (authHeaders.length === 1) {
                return {
                    status: 401,
                    headers: new Headers(),
                    json: async () => ({ message: 'Token expired' }),
                };
            }
            return {
                status: 200,
                headers: new Headers(),
                json: async () => ({ transcript: 'Recovered after refresh' }),
            };
        },
    });

    const text = await svc.uploadSpeechForTranscription({
        kind: 'blob',
        blob: new Blob(['a'], { type: 'audio/webm' }),
        mimeType: 'audio/webm',
        size: 1,
        durationMs: 1000,
    }).promise;

    assert.equal(text, 'Recovered after refresh');
    assert.equal(refreshCalls, 1);
    assert.deepEqual(authHeaders, ['Bearer tok-1', 'Bearer fresh-token-99']);
});

test('logs out only when refresh fails with an invalid session error', async () => {
    let loggedOut = 0;
    const svc = loadUploadService({
        refreshAccessToken: async () => {
            throw new Error('Refresh token revoked');
        },
        isSessionInvalidError: () => true,
        logout: () => {
            loggedOut += 1;
        },
        fetchImpl: async () => ({
            status: 401,
            headers: new Headers(),
            json: async () => ({ message: 'Unauthorized' }),
        }),
    });

    await assert.rejects(
        () =>
            svc.uploadSpeechForTranscription({
                kind: 'blob',
                blob: new Blob(['a'], { type: 'audio/webm' }),
                mimeType: 'audio/webm',
                size: 1,
                durationMs: 1000,
            }).promise,
        (err) => err.name === 'TranscriptionError' && err.statusCode === 401,
    );
    assert.equal(loggedOut, 1);
});

test('parses Retry-After header on 429 and supports mid-flight abort', async () => {
    const svc429 = loadUploadService({
        fetchImpl: async () => ({
            status: 429,
            headers: new Headers({ 'Retry-After': '14' }),
            json: async () => ({ message: 'Rate limited' }),
        }),
    });

    await assert.rejects(
        () =>
            svc429.uploadSpeechForTranscription({
                kind: 'blob',
                blob: new Blob(['a'], { type: 'audio/webm' }),
                mimeType: 'audio/webm',
                size: 1,
                durationMs: 1000,
            }).promise,
        (err) => err.statusCode === 429 && err.retryAfterSeconds === 14,
    );

    const svc429Body = loadUploadService({
        fetchImpl: async () => ({
            status: 429,
            headers: new Headers(),
            json: async () => ({ message: 'Rate limited', details: { retry_after: 19 } }),
        }),
    });
    await assert.rejects(
        () =>
            svc429Body.uploadSpeechForTranscription({
                kind: 'blob',
                blob: new Blob(['a'], { type: 'audio/webm' }),
                mimeType: 'audio/webm',
                size: 1,
                durationMs: 1000,
            }).promise,
        (err) => err.statusCode === 429 && err.retryAfterSeconds === 19,
    );

    const svcAbort = loadUploadService({
        fetchImpl: async (_url, init) =>
            new Promise((_resolve, reject) => {
                init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
            }),
    });
    const handle = svcAbort.uploadSpeechForTranscription({
        kind: 'blob',
        blob: new Blob(['a'], { type: 'audio/webm' }),
        mimeType: 'audio/webm',
        size: 1,
        durationMs: 1000,
    });
    handle.abort();
    await assert.rejects(() => handle.promise, (err) => err.aborted === true);
});

test('uploads Android app-plus file paths via uni.uploadFile and supports abort', async () => {
    const uploadCalls = [];
    let abortedCount = 0;
    const svc = loadUploadService({
        uniImpl: {
            uploadFile(opts) {
                uploadCalls.push(opts);
                setTimeout(() => {
                    opts.success({
                        statusCode: 200,
                        data: JSON.stringify({ transcript: 'Hello from Android' }),
                        header: {},
                    });
                }, 0);
                return {
                    abort() {
                        abortedCount += 1;
                    },
                };
            },
        },
    });

    const text = await svc.uploadSpeechForTranscription(
        {
            kind: 'file-path',
            filePath: '_doc/voice.mp3',
            mimeType: 'audio/mpeg',
            size: 0,
            durationMs: 1500,
        },
        { language: 'en', prompt: 'Campusly.' },
    ).promise;

    assert.equal(text, 'Hello from Android');
    assert.equal(uploadCalls.length, 1);
    assert.equal(uploadCalls[0].filePath, '_doc/voice.mp3');
    assert.equal(uploadCalls[0].name, 'file');
    assert.equal(uploadCalls[0].header.Authorization, 'Bearer tok-1');
    assert.deepEqual(uploadCalls[0].formData, { language: 'en', prompt: 'Campusly.' });
    assert.equal(abortedCount, 0);
});
