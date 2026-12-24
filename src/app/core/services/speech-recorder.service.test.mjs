import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadService(env = {}) {
    const source = readFileSync(new URL('./speech-recorder.service.ts', import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function(
        'require',
        'module',
        'exports',
        'navigator',
        'window',
        'MediaRecorder',
        'uni',
        'plus',
        compiled,
    )(
        () => {
            throw new Error('Unexpected dependency in speech-recorder.service');
        },
        module,
        module.exports,
        env.navigator,
        env.window,
        env.MediaRecorder,
        env.uni,
        env.plus,
    );
    return module.exports;
}

function createFakeBrowserEnv({ supportedTypes = ['audio/webm;codecs=opus'], getUserMedia } = {}) {
    const stoppedTracks = [];
    const createdRecorders = [];
    const stream = {
        getTracks: () => [
            {
                stop: () => stoppedTracks.push('track-1'),
            },
        ],
    };

    class FakeMediaRecorder {
        static isTypeSupported(type) {
            return supportedTypes.includes(type);
        }

        constructor(s, options = {}) {
            this.stream = s;
            this.mimeType = options.mimeType || 'audio/webm';
            this.state = 'inactive';
            this.ondataavailable = null;
            this.onstop = null;
            this.onerror = null;
            this.startArgs = [];
            createdRecorders.push(this);
        }

        start(...args) {
            this.startArgs = args;
            this.state = 'recording';
            this.ondataavailable?.({ data: new Blob(['chunk-a'], { type: this.mimeType }) });
        }

        stop() {
            this.state = 'inactive';
            this.ondataavailable?.({ data: new Blob(['chunk-b'], { type: this.mimeType }) });
            this.onstop?.();
        }
    }

    const mediaCalls = [];
    const navigator = {
        mediaDevices: {
            getUserMedia: async (constraints) => {
                mediaCalls.push(constraints);
                if (getUserMedia) return getUserMedia(constraints, stream);
                return stream;
            },
        },
    };

    return {
        navigator,
        window: { isSecureContext: true },
        MediaRecorder: FakeMediaRecorder,
        stoppedTracks,
        createdRecorders,
        mediaCalls,
        stream,
    };
}

test('reports insecure-context when browser is non-HTTPS and lacks mediaDevices', () => {
    const svc = loadService({
        navigator: {},
        window: { isSecureContext: false },
    });
    assert.deepEqual(svc.getRecordingSupport(), {
        supported: false,
        platform: 'none',
        reason: 'insecure-context',
    });
    assert.equal(svc.isRecordingSupported(), false);
});

test('H5 recorder picks preferred MIME type, records chunks, returns blob, and releases tracks', async () => {
    const env = createFakeBrowserEnv({ supportedTypes: ['audio/mp4'] });
    const svc = loadService(env);
    assert.deepEqual(svc.getRecordingSupport(), { supported: true, platform: 'h5' });

    const rec = new svc.SpeechRecorder();
    await rec.start();
    assert.equal(rec.active, true);
    assert.equal(env.createdRecorders[0].mimeType, 'audio/mp4');
    assert.deepEqual(env.createdRecorders[0].startArgs, [250]);

    const audio = await rec.stop();
    assert.equal(rec.active, false);
    assert.equal(audio.kind, 'blob');
    assert.equal(audio.mimeType, 'audio/mp4');
    assert.equal(audio.size, 'chunk-achunk-b'.length);
    assert.deepEqual(env.stoppedTracks, ['track-1']);
});

test('H5 recorder cancels cleanly even while getUserMedia is pending', async () => {
    let resolveStream;
    const env = createFakeBrowserEnv({
        getUserMedia: (_constraints, stream) =>
            new Promise((resolve) => {
                resolveStream = () => resolve(stream);
            }),
    });
    const svc = loadService(env);
    const rec = new svc.SpeechRecorder();

    const startPromise = rec.start();
    rec.cancel();
    resolveStream();
    await startPromise;

    assert.equal(rec.active, false);
    assert.equal(env.createdRecorders.length, 0);
    assert.deepEqual(env.stoppedTracks, ['track-1']);
});

test('H5 recorder maps NotAllowedError to SpeechRecorderError(permission-denied)', async () => {
    const env = createFakeBrowserEnv({
        getUserMedia: async () => {
            const err = new Error('Permission denied');
            err.name = 'NotAllowedError';
            throw err;
        },
    });
    const svc = loadService(env);
    const rec = new svc.SpeechRecorder();

    await assert.rejects(() => rec.start(), (err) => {
        assert.equal(err.name, 'SpeechRecorderError');
        assert.equal(err.code, 'permission-denied');
        return true;
    });
});

test('Android app-plus recorder requests RECORD_AUDIO permission and records mp3 file path', async () => {
    let onStopCb = null;
    const startedOptions = [];
    const manager = {
        onStop(cb) {
            onStopCb = cb;
        },
        onError() {},
        start(opts) {
            startedOptions.push(opts);
        },
        stop() {
            onStopCb?.({ tempFilePath: '_doc/voice-123.mp3' });
        },
    };
    const requestedPermissions = [];
    const svc = loadService({
        uni: { getRecorderManager: () => manager },
        plus: {
            android: {
                requestPermissions(perms, ok) {
                    requestedPermissions.push(perms);
                    ok({ granted: perms });
                },
            },
        },
    });

    assert.deepEqual(svc.getRecordingSupport(), { supported: true, platform: 'app-plus' });
    const rec = new svc.SpeechRecorder();
    await rec.start();
    assert.deepEqual(requestedPermissions, [['android.permission.RECORD_AUDIO']]);
    assert.equal(startedOptions[0].format, 'mp3');

    const audio = await rec.stop();
    assert.equal(audio.kind, 'file-path');
    assert.equal(audio.filePath, '_doc/voice-123.mp3');
    assert.equal(audio.mimeType, 'audio/mpeg');
});

test('Android app-plus recorder maps deniedAlways to permission-blocked', async () => {
    const svc = loadService({
        uni: { getRecorderManager: () => ({ onStop() {}, onError() {}, start() {}, stop() {} }) },
        plus: {
            android: {
                requestPermissions(perms, ok) {
                    ok({ deniedAlways: perms });
                },
            },
        },
    });

    const rec = new svc.SpeechRecorder();
    await assert.rejects(() => rec.start(), (err) => {
        assert.equal(err.code, 'permission-blocked');
        return true;
    });
});

test('Android app-plus auto-stop notifies onAutoStop without dropping recorded audio', async () => {
    let onStopCb = null;
    const svc = loadService({
        uni: {
            getRecorderManager: () => ({
                onStop(cb) {
                    onStopCb = cb;
                },
                onError() {},
                start() {},
                stop() {},
            }),
        },
        plus: {
            android: {
                requestPermissions(perms, ok) {
                    ok({ granted: perms });
                },
            },
        },
    });

    const autoStopped = [];
    const rec = new svc.SpeechRecorder();
    await rec.start({ onAutoStop: (audio) => autoStopped.push(audio) });
    onStopCb({ tempFilePath: '_doc/auto-stop-60s.mp3' });

    assert.equal(autoStopped.length, 1);
    assert.equal(autoStopped[0].filePath, '_doc/auto-stop-60s.mp3');
    assert.equal(rec.active, false);
});
