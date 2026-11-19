/**
 * Thin H5 wrapper around the browser's MediaRecorder API. Kept separate from
 * the UI so the recording/transcription flow can be tested and later reused.
 */
export function isRecordingSupported(): boolean {
    return typeof navigator !== 'undefined'
        && typeof navigator.mediaDevices?.getUserMedia === 'function'
        && typeof MediaRecorder !== 'undefined';
}

export class AudioRecorder {
    private stream: MediaStream | null = null;
    private recorder: MediaRecorder | null = null;
    private chunks: Blob[] = [];

    get active(): boolean {
        return this.recorder?.state === 'recording';
    }

    async start(): Promise<void> {
        if (this.active) return;

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.stream = stream;
        this.chunks = [];

        const recorder = new MediaRecorder(stream);
        this.recorder = recorder;
        recorder.ondataavailable = (event: { data: Blob }) => {
            if (event.data && event.data.size > 0) this.chunks.push(event.data);
        };
        recorder.start();
    }

    stop(): Promise<Blob> {
        const recorder = this.recorder;
        if (!recorder) return Promise.reject(new Error('Not recording'));

        return new Promise<Blob>((resolve) => {
            recorder.onstop = () => {
                const blob = new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' });
                this.release();
                resolve(blob);
            };
            recorder.stop();
        });
    }

    cancel(): void {
        if (this.recorder && this.recorder.state !== 'inactive') {
            this.recorder.onstop = null;
            this.recorder.stop();
        }
        this.release();
    }

    private release(): void {
        this.stream?.getTracks().forEach((track) => track.stop());
        this.stream = null;
        this.recorder = null;
        this.chunks = [];
    }
}
