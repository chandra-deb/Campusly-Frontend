import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadService(navigatorStub, MediaRecorderStub) {
    let source = '';
    try { source = readFileSync(new URL('./speech-recorder.service.ts', import.meta.url), 'utf8'); } catch { /* missing on RED */ }
    const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'navigator', 'MediaRecorder', compiled)(
        () => { throw new Error('Unexpected dependency in speech-recorder.service'); },
        module,
        module.exports,
        navigatorStub,
        MediaRecorderStub,
    );
    return module.exports;
}

function makeStream() {
    const stops = [];
    return {
        stops,
        stream: { getTracks: () => [{ stop: () => stops.push(true) }] },
    };
}

function makeRecorderClass() {
    class FakeMediaRecorder {
        static instances = [];
        constructor(stream) {
            this.stream = stream;
            this.state = 'inactive';
            this.mimeType = 'audio/webm';
            this.ondataavailable = null;
            this.onstop = null;
            FakeMediaRecorder.instances.push(this);
        }
        start() { this.state = 'recording'; }
        stop() {
            this.state = 'inactive';
            this.ondataavailable?.({ data: new Blob(['chunk'], { type: 'audio/webm' }) });
            this.onstop?.();
        }
    }
    return FakeMediaRecorder;
}

let media;
let MediaRecorderStub;

test.beforeEach(() => {
    media = makeStream();
    MediaRecorderStub = makeRecorderClass();
});

test('isRecordingSupported is false without getUserMedia or MediaRecorder', () => {
    const service = loadService({}, undefined);
    assert.equal(service.isRecordingSupported?.(), false);

    const noDevices = loadService({ mediaDevices: {} }, MediaRecorderStub);
    assert.equal(noDevices.isRecordingSupported(), false);
});

test('isRecordingSupported is true when both browser APIs exist', () => {
    const service = loadService(
        { mediaDevices: { getUserMedia: async () => media.stream } },
        MediaRecorderStub,
    );
    assert.equal(service.isRecordingSupported(), true);
});

test('start requests microphone audio and begins recording', async () => {
    let requested;
    const nav = { mediaDevices: { getUserMedia: async (constraints) => { requested = constraints; return media.stream; } } };
    const service = loadService(nav, MediaRecorderStub);
    const recorder = new service.AudioRecorder();

    await recorder.start();

    assert.deepEqual(requested, { audio: true });
    assert.equal(MediaRecorderStub.instances.length, 1);
    assert.equal(MediaRecorderStub.instances[0].state, 'recording');
    assert.equal(recorder.active, true);
});

test('stop resolves to a Blob of recorded chunks and releases the microphone', async () => {
    const nav = { mediaDevices: { getUserMedia: async () => media.stream } };
    const service = loadService(nav, MediaRecorderStub);
    const recorder = new service.AudioRecorder();
    await recorder.start();

    const blob = await recorder.stop();

    assert.ok(blob instanceof Blob);
    assert.equal(blob.size, 5);
    assert.equal(blob.type, 'audio/webm');
    assert.deepEqual(media.stops, [true]);
    assert.equal(recorder.active, false);
});

test('cancel releases the microphone without producing audio', async () => {
    const nav = { mediaDevices: { getUserMedia: async () => media.stream } };
    const service = loadService(nav, MediaRecorderStub);
    const recorder = new service.AudioRecorder();
    await recorder.start();

    recorder.cancel();

    assert.deepEqual(media.stops, [true]);
    assert.equal(recorder.active, false);
});
