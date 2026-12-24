/**
 * Cross-platform microphone recorder adapter for H5 (MediaRecorder + optional
 * Web Audio level metering) and Android `app-plus` (`uni.getRecorderManager` +
 * explicit `RECORD_AUDIO` runtime permission).
 *
 * Isolates all raw browser and native recording APIs inside `src/app/core/` so
 * shared Vue components remain platform-neutral.
 */

export type RecordedAudio =
    | {
          kind: 'blob';
          blob: Blob;
          mimeType: string;
          size: number;
          durationMs: number;
      }
    | {
          kind: 'file-path';
          filePath: string;
          mimeType: string;
          size: number;
          durationMs: number;
      };

export type SpeechRecorderErrorCode =
    | 'unsupported'
    | 'insecure-context'
    | 'permission-denied'
    | 'permission-blocked'
    | 'device-not-found'
    | 'device-busy'
    | 'too-short'
    | 'empty-audio'
    | 'recorder-failed';

export class SpeechRecorderError extends Error {
    code: SpeechRecorderErrorCode;

    constructor(code: SpeechRecorderErrorCode, message: string) {
        super(message);
        this.name = 'SpeechRecorderError';
        this.code = code;
    }
}

export interface RecorderCallbacks {
    /** Instantaneous normalized microphone level in [0, 1] (~14Hz on H5 when supported). */
    onLevel?: (level: number) => void;
    /** Invoked when a native recorder finishes automatically (e.g. hitting max duration). */
    onAutoStop?: (audio: RecordedAudio) => void;
    /** Invoked if recording ends unexpectedly due to OS or hardware failure. */
    onError?: (error: SpeechRecorderError) => void;
}

export interface RecordingSupportInfo {
    supported: boolean;
    platform: 'h5' | 'app-plus' | 'none';
    reason?: 'insecure-context' | 'unsupported';
}

interface AndroidPermissionResult {
    granted?: string[];
    deniedPresent?: string[];
    deniedAlways?: string[];
}

interface AndroidPermissionApi {
    requestPermissions(
        permissions: string[],
        successCb: (result: AndroidPermissionResult) => void,
        errorCb?: (error: unknown) => void,
    ): void;
}

interface AudioContextLike {
    createMediaStreamSource(stream: MediaStream): { connect(node: unknown): void };
    createAnalyser(): {
        fftSize: number;
        smoothingTimeConstant: number;
        frequencyBinCount: number;
        getByteTimeDomainData(array: Uint8Array): void;
    };
    close(): Promise<void> | void;
}

const RECORD_AUDIO_PERMISSION = 'android.permission.RECORD_AUDIO';
const H5_MIME_CANDIDATES = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
] as const;

export const MIN_RECORDING_DURATION_MS = 400;
export const MAX_RECORDING_DURATION_MS = 60_000;

function hasUniRecorder(): boolean {
    return typeof uni !== 'undefined' && typeof uni.getRecorderManager === 'function';
}

function hasBrowserRecorder(): boolean {
    return (
        typeof navigator !== 'undefined' &&
        typeof navigator.mediaDevices?.getUserMedia === 'function' &&
        typeof MediaRecorder !== 'undefined'
    );
}

function isBrowserInsecureContext(): boolean {
    return typeof window !== 'undefined' && window.isSecureContext === false;
}

function isAppPlusRuntime(): boolean {
    let appPlus = false;
    // #ifdef APP-PLUS
    appPlus = true;
    // #endif
    if (appPlus) return true;
    return !hasBrowserRecorder() && hasUniRecorder();
}

export function getRecordingSupport(): RecordingSupportInfo {
    if (isAppPlusRuntime() && hasUniRecorder()) {
        return { supported: true, platform: 'app-plus' };
    }
    if (hasBrowserRecorder()) {
        return { supported: true, platform: 'h5' };
    }
    if (isBrowserInsecureContext()) {
        return { supported: false, platform: 'none', reason: 'insecure-context' };
    }
    return { supported: false, platform: 'none', reason: 'unsupported' };
}

export function isRecordingSupported(): boolean {
    return getRecordingSupport().supported;
}

export function pickPreferredMimeType(): string {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
        return '';
    }
    for (let i = 0; i < H5_MIME_CANDIDATES.length; i += 1) {
        const candidate = H5_MIME_CANDIDATES[i];
        if (candidate && MediaRecorder.isTypeSupported(candidate)) {
            return candidate;
        }
    }
    return '';
}

function mapMediaError(error: unknown): SpeechRecorderError {
    if (error instanceof SpeechRecorderError) return error;
    const name =
        error && typeof error === 'object' && 'name' in error
            ? String((error as { name?: unknown }).name ?? '')
            : '';
    const message = error instanceof Error ? error.message : String(error ?? 'Microphone error');

    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        return new SpeechRecorderError('permission-denied', message || 'Microphone permission denied');
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return new SpeechRecorderError('device-not-found', message || 'No microphone found');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
        return new SpeechRecorderError('device-busy', message || 'Microphone is already in use');
    }
    return new SpeechRecorderError('recorder-failed', message || 'Could not start recording');
}

function getAndroidPermissionApi(): AndroidPermissionApi | null {
    if (typeof plus === 'undefined') return null;
    const android = (plus as unknown as { android?: AndroidPermissionApi }).android;
    return android && typeof android.requestPermissions === 'function' ? android : null;
}

function ensureAndroidRecordPermission(
    permissionApi: AndroidPermissionApi | null = getAndroidPermissionApi(),
): Promise<SpeechRecorderError | null> {
    if (!permissionApi) return Promise.resolve(null);
    return new Promise((resolve) => {
        try {
            permissionApi.requestPermissions(
                [RECORD_AUDIO_PERMISSION],
                (result) => {
                    if (result?.granted?.includes(RECORD_AUDIO_PERMISSION)) {
                        resolve(null);
                        return;
                    }
                    if (result?.deniedAlways?.length) {
                        resolve(
                            new SpeechRecorderError(
                                'permission-blocked',
                                'Microphone permission is disabled. Enable Microphone in Android App Settings.',
                            ),
                        );
                        return;
                    }
                    if (result?.deniedPresent?.length) {
                        resolve(
                            new SpeechRecorderError(
                                'permission-denied',
                                'Microphone permission denied.',
                            ),
                        );
                        return;
                    }
                    resolve(null);
                },
                (err) => {
                    resolve(mapMediaError(err));
                },
            );
        } catch (err) {
            resolve(mapMediaError(err));
        }
    });
}

function createAudioContext(): AudioContextLike | null {
    if (typeof globalThis === 'undefined') return null;
    const g = globalThis as unknown as {
        AudioContext?: new () => AudioContextLike;
        webkitAudioContext?: new () => AudioContextLike;
    };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    if (typeof Ctor !== 'function') return null;
    try {
        return new Ctor();
    } catch {
        return null;
    }
}

export class SpeechRecorder {
    private mode: 'idle' | 'h5' | 'app-plus' = 'idle';
    private sessionId = 0;
    private startedAt = 0;

    // H5 MediaRecorder state
    private stream: MediaStream | null = null;
    private mediaRecorder: MediaRecorder | null = null;
    private chunks: Blob[] = [];
    private audioContext: AudioContextLike | null = null;
    private meterTimer: ReturnType<typeof setInterval> | null = null;

    // app-plus RecorderManager state
    private nativeManager: UniNamespace.RecorderManager | null = null;
    private nativeStopResolver: ((audio: RecordedAudio) => void) | null = null;
    private nativeStopRejecter: ((err: Error) => void) | null = null;
    private completedNativeAudio: RecordedAudio | null = null;
    private nativeCancelled = false;

    get active(): boolean {
        if (this.mode === 'h5') {
            return this.mediaRecorder?.state === 'recording';
        }
        return this.mode === 'app-plus';
    }

    async start(callbacks: RecorderCallbacks = {}): Promise<void> {
        if (this.active) return;

        const support = getRecordingSupport();
        if (!support.supported) {
            if (support.reason === 'insecure-context') {
                throw new SpeechRecorderError(
                    'insecure-context',
                    'Voice input requires HTTPS or localhost.',
                );
            }
            throw new SpeechRecorderError(
                'unsupported',
                'Voice recording is not supported on this device.',
            );
        }

        const mySession = ++this.sessionId;
        if (support.platform === 'app-plus') {
            await this.startNative(mySession, callbacks);
            return;
        }
        await this.startBrowser(mySession, callbacks);
    }

    private async startBrowser(mySession: number, callbacks: RecorderCallbacks): Promise<void> {
        let stream: MediaStream;
        try {
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                    },
                });
            } catch (constraintError) {
                const name =
                    constraintError && typeof constraintError === 'object' && 'name' in constraintError
                        ? String((constraintError as { name?: unknown }).name ?? '')
                        : '';
                if (name === 'OverconstrainedError' || name === 'TypeError') {
                    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                } else {
                    throw constraintError;
                }
            }
        } catch (err) {
            throw mapMediaError(err);
        }

        // Handle cancel() racing while getUserMedia() was awaiting user consent.
        if (mySession !== this.sessionId) {
            stream.getTracks().forEach((track) => track.stop());
            return;
        }

        this.stream = stream;
        this.chunks = [];
        this.mode = 'h5';
        this.startedAt = Date.now();

        const preferredMime = pickPreferredMimeType();
        let recorder: MediaRecorder;
        try {
            recorder = preferredMime
                ? new MediaRecorder(stream, { mimeType: preferredMime })
                : new MediaRecorder(stream);
        } catch {
            try {
                recorder = new MediaRecorder(stream);
            } catch (err) {
                this.releaseBrowser();
                throw mapMediaError(err);
            }
        }

        this.mediaRecorder = recorder;
        recorder.ondataavailable = (event: { data: Blob }) => {
            if (event.data && event.data.size > 0) {
                this.chunks.push(event.data);
            }
        };
        recorder.onerror = (event: unknown) => {
            if (mySession !== this.sessionId) return;
            const errObj =
                event && typeof event === 'object' && 'error' in event
                    ? (event as { error?: unknown }).error
                    : event;
            this.releaseBrowser();
            callbacks.onError?.(mapMediaError(errObj));
        };

        try {
            recorder.start(250);
        } catch {
            try {
                recorder.start();
            } catch (err) {
                this.releaseBrowser();
                throw mapMediaError(err);
            }
        }

        if (callbacks.onLevel) {
            this.startLevelMeter(stream, mySession, callbacks.onLevel);
        }
    }

    private startLevelMeter(
        stream: MediaStream,
        mySession: number,
        onLevel: (level: number) => void,
    ): void {
        const ctx = createAudioContext();
        if (!ctx) return;
        try {
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.65;
            source.connect(analyser);
            const samples = new Uint8Array(analyser.frequencyBinCount || 128);
            this.audioContext = ctx;
            this.meterTimer = setInterval(() => {
                if (mySession !== this.sessionId) return;
                try {
                    analyser.getByteTimeDomainData(samples);
                    let sumSquares = 0;
                    for (let i = 0; i < samples.length; i += 1) {
                        const normalized = ((samples[i] ?? 128) - 128) / 128;
                        sumSquares += normalized * normalized;
                    }
                    const rms = Math.sqrt(sumSquares / samples.length);
                    // Boost typical speech RMS (~0.02..0.25) into a responsive 0..1 visual range.
                    const scaled = Math.min(1, Math.max(0, rms * 4.5));
                    onLevel(scaled);
                } catch {
                    // Metering is purely visual; ignore transient analyser errors.
                }
            }, 70);
        } catch {
            try {
                void ctx.close();
            } catch {
                // Ignore cleanup failure.
            }
        }
    }

    private async startNative(mySession: number, callbacks: RecorderCallbacks): Promise<void> {
        const permissionErr = await ensureAndroidRecordPermission();
        if (permissionErr) {
            throw permissionErr;
        }
        if (mySession !== this.sessionId) return;

        const manager = uni.getRecorderManager();
        this.nativeManager = manager;
        this.completedNativeAudio = null;
        this.nativeCancelled = false;
        this.mode = 'app-plus';
        this.startedAt = Date.now();

        manager.onStop((res) => {
            const resolver = this.nativeStopResolver;
            const rejecter = this.nativeStopRejecter;
            const cancelled = this.nativeCancelled;
            const durationMs = Math.max(0, Date.now() - this.startedAt);
            this.releaseNative();
            if (cancelled || mySession !== this.sessionId) return;

            const filePath = typeof res?.tempFilePath === 'string' ? res.tempFilePath : '';
            if (!filePath) {
                const err = new SpeechRecorderError('empty-audio', 'No audio was recorded.');
                if (rejecter) rejecter(err);
                else callbacks.onError?.(err);
                return;
            }
            const audio: RecordedAudio = {
                kind: 'file-path',
                filePath,
                mimeType: 'audio/mpeg',
                size: 0,
                durationMs,
            };
            if (resolver) {
                resolver(audio);
            } else if (callbacks.onAutoStop) {
                callbacks.onAutoStop(audio);
            } else {
                this.completedNativeAudio = audio;
            }
        });

        manager.onError((err) => {
            const rejecter = this.nativeStopRejecter;
            const cancelled = this.nativeCancelled;
            this.releaseNative();
            if (cancelled || mySession !== this.sessionId) return;
            const rawMsg =
                err && typeof err === 'object' && 'errMsg' in err
                    ? String((err as { errMsg?: unknown }).errMsg ?? 'Recording failed')
                    : 'Recording failed';
            const mapped = /permission|auth|denied/i.test(rawMsg)
                ? new SpeechRecorderError('permission-denied', rawMsg)
                : new SpeechRecorderError('recorder-failed', rawMsg);
            if (rejecter) rejecter(mapped);
            else callbacks.onError?.(mapped);
        });

        try {
            manager.start({
                format: 'mp3',
                duration: MAX_RECORDING_DURATION_MS,
                sampleRate: 16000,
                numberOfChannels: 1,
                encodeBitRate: 48000,
            });
        } catch (err) {
            this.releaseNative();
            throw mapMediaError(err);
        }
    }

    stop(): Promise<RecordedAudio> {
        if (this.completedNativeAudio) {
            const cached = this.completedNativeAudio;
            this.completedNativeAudio = null;
            return Promise.resolve(cached);
        }
        if (this.mode === 'h5') {
            return this.stopBrowser();
        }
        if (this.mode === 'app-plus') {
            return this.stopNative();
        }
        return Promise.reject(new SpeechRecorderError('recorder-failed', 'Not recording'));
    }

    private stopBrowser(): Promise<RecordedAudio> {
        const recorder = this.mediaRecorder;
        if (!recorder) {
            this.releaseBrowser();
            return Promise.reject(new SpeechRecorderError('recorder-failed', 'Not recording'));
        }
        const durationMs = Math.max(0, Date.now() - this.startedAt);

        return new Promise<RecordedAudio>((resolve, reject) => {
            recorder.onstop = () => {
                const mimeType = recorder.mimeType || 'audio/webm';
                const blob = new Blob(this.chunks, { type: mimeType });
                this.releaseBrowser();
                if (blob.size <= 0) {
                    reject(new SpeechRecorderError('empty-audio', 'No audio was captured.'));
                    return;
                }
                resolve({
                    kind: 'blob',
                    blob,
                    mimeType: blob.type || mimeType,
                    size: blob.size,
                    durationMs,
                });
            };
            recorder.onerror = (event: unknown) => {
                this.releaseBrowser();
                reject(mapMediaError(event));
            };
            try {
                recorder.stop();
            } catch (err) {
                this.releaseBrowser();
                reject(mapMediaError(err));
            }
        });
    }

    private stopNative(): Promise<RecordedAudio> {
        const manager = this.nativeManager;
        if (!manager) {
            this.releaseNative();
            return Promise.reject(new SpeechRecorderError('recorder-failed', 'Not recording'));
        }
        return new Promise<RecordedAudio>((resolve, reject) => {
            this.nativeStopResolver = resolve;
            this.nativeStopRejecter = reject;
            try {
                manager.stop();
            } catch (err) {
                this.releaseNative();
                reject(mapMediaError(err));
            }
        });
    }

    cancel(): void {
        this.sessionId += 1;
        this.completedNativeAudio = null;
        if (this.mode === 'h5') {
            const recorder = this.mediaRecorder;
            if (recorder && recorder.state !== 'inactive') {
                recorder.onstop = null;
                recorder.onerror = null;
                try {
                    recorder.stop();
                } catch {
                    // Ignore stop failure during cancellation.
                }
            }
            this.releaseBrowser();
            return;
        }
        if (this.mode === 'app-plus') {
            this.nativeCancelled = true;
            const manager = this.nativeManager;
            this.releaseNative();
            if (manager) {
                try {
                    manager.stop();
                } catch {
                    // Ignore stop failure during cancellation.
                }
            }
        }
    }

    private releaseBrowser(): void {
        if (this.meterTimer) {
            clearInterval(this.meterTimer);
            this.meterTimer = null;
        }
        if (this.audioContext) {
            try {
                void this.audioContext.close();
            } catch {
                // Ignore AudioContext close error.
            }
            this.audioContext = null;
        }
        this.stream?.getTracks().forEach((track) => track.stop());
        this.stream = null;
        this.mediaRecorder = null;
        this.chunks = [];
        this.mode = 'idle';
        this.startedAt = 0;
    }

    private releaseNative(): void {
        this.nativeManager = null;
        this.nativeStopResolver = null;
        this.nativeStopRejecter = null;
        this.mode = 'idle';
        this.startedAt = 0;
    }
}
