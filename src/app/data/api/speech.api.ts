import { SPEECH_STT_CONFIG } from '@/app/core/constants/api.constants';
import { getAccessToken } from '@/app/core/services/token.service';

export interface TranscribeOptions {
    language?: string;
    prompt?: string;
}

export class TranscriptionError extends Error {
    statusCode: number;
    detail: string;

    constructor(message: string, statusCode: number, detail = '') {
        super(message);
        this.name = 'TranscriptionError';
        this.statusCode = statusCode;
        this.detail = detail;
    }
}

/**
 * Upload recorded audio to our backend, which forwards it to Groq. The Groq
 * key never reaches the browser, and neither side keeps the audio: a retry
 * simply re-uploads the Blob still held by the chat component.
 */
export async function transcribeAudio(audio: Blob | File, options: TranscribeOptions = {}): Promise<string> {
    const form = new FormData();
    form.append('file', audio, 'recording.webm');
    if (options.language) form.append('language', options.language);
    if (options.prompt) form.append('prompt', options.prompt);

    const token = getAccessToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    try {
        response = await fetch(SPEECH_STT_CONFIG.ENDPOINT, {
            method: 'POST',
            headers,
            body: form,
        });
    } catch (error) {
        throw new TranscriptionError(
            'Network request to the transcription service failed',
            0,
            error instanceof Error ? error.message : String(error),
        );
    }

    const body = await response.json().catch(() => ({})) as {
        transcript?: unknown;
        message?: unknown;
        detail?: unknown;
    };

    if (!response.ok) {
        const detail = String(body.message ?? body.detail ?? '').trim();
        throw new TranscriptionError(
            `Transcription failed (HTTP ${response.status})`,
            response.status,
            detail.slice(0, 200),
        );
    }

    return String(body.transcript ?? '').trim();
}
