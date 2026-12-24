/**
 * Cross-platform speech transcription upload adapter.
 *
 * - Uploads `Blob` recordings via `fetch` + `FormData` with `AbortController`
 *   on H5, and `file-path` recordings via `uni.uploadFile` on Android `app-plus`.
 * - Automatically refreshes expired access tokens once on HTTP 401 (matching
 *   `http.client.ts`), preserving the user session on transient errors.
 * - Parses `Retry-After` on HTTP 429 and supports mid-flight cancellation.
 */

import { API_CONFIG, MESSAGING_ENDPOINTS } from '@/app/core/constants/api.constants';
import { getAccessToken } from '@/app/core/services/token.service';
import { refreshAccessToken } from '@/app/core/services/token-refresh.service';
import { isSessionInvalidError } from '@/app/core/utils/session-errors';
import { useAuthStore } from '@/app/store/auth.store';
import type { RecordedAudio } from '@/app/core/services/speech-recorder.service';

export interface TranscribeRequestOptions {
    language?: string;
    prompt?: string;
    timeoutMs?: number;
}

export interface TranscribeHandle {
    promise: Promise<string>;
    abort: () => void;
}

export class TranscriptionError extends Error {
    statusCode: number;
    detail: string;
    retryAfterSeconds: number | null;
    aborted: boolean;

    constructor(
        message: string,
        statusCode: number,
        detail = '',
        options: { retryAfterSeconds?: number | null; aborted?: boolean } = {},
    ) {
        super(message);
        this.name = 'TranscriptionError';
        this.statusCode = statusCode;
        this.detail = detail;
        this.retryAfterSeconds = options.retryAfterSeconds ?? null;
        this.aborted = options.aborted === true;
    }
}

interface RawUploadResult {
    statusCode: number;
    body: {
        transcript?: unknown;
        message?: unknown;
        detail?: unknown;
        error?: unknown;
        retry_after?: unknown;
        details?: unknown;
    };
    retryAfterSeconds: number | null;
}

function readRetryAfterFromBody(body: RawUploadResult['body']): number | null {
    const candidates: unknown[] = [body.retry_after];
    if (body.details && typeof body.details === 'object' && !Array.isArray(body.details)) {
        candidates.push((body.details as Record<string, unknown>).retry_after);
    }
    for (let i = 0; i < candidates.length; i += 1) {
        const val = candidates[i];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
            return Math.max(1, Math.min(Math.ceil(val), 300));
        }
        if (typeof val === 'string') {
            const parsed = parseRetryAfterHeader(val);
            if (parsed !== null) return parsed;
        }
    }
    return null;
}

const DEFAULT_TIMEOUT_MS = 35_000;

export function audioFilenameForMime(mimeType: string): string {
    const lower = (mimeType || '').toLowerCase();
    if (lower.includes('mp4') || lower.includes('m4a')) return 'recording.m4a';
    if (lower.includes('mpeg') || lower.includes('mp3')) return 'recording.mp3';
    if (lower.includes('ogg')) return 'recording.ogg';
    if (lower.includes('wav')) return 'recording.wav';
    if (lower.includes('flac')) return 'recording.flac';
    return 'recording.webm';
}

export function parseRetryAfterHeader(value: string | null | undefined): number | null {
    if (!value) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    const asInt = Number.parseInt(trimmed, 10);
    if (Number.isFinite(asInt) && String(asInt) === trimmed) {
        return Math.max(1, Math.min(asInt, 300));
    }
    const asDate = Date.parse(trimmed);
    if (Number.isFinite(asDate)) {
        const delta = Math.ceil((asDate - Date.now()) / 1000);
        return Math.max(1, Math.min(delta, 300));
    }
    return null;
}

function readHeaderCaseInsensitive(
    headers: Record<string, unknown> | undefined,
    target: string,
): string | null {
    if (!headers || typeof headers !== 'object') return null;
    const lowerTarget = target.toLowerCase();
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (key && key.toLowerCase() === lowerTarget) {
            const val = headers[key];
            return val === undefined || val === null ? null : String(val);
        }
    }
    return null;
}

function parseJsonBody(raw: unknown): RawUploadResult['body'] {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        return raw as RawUploadResult['body'];
    }
    if (typeof raw === 'string' && raw.trim()) {
        try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                return parsed as RawUploadResult['body'];
            }
        } catch {
            return {};
        }
    }
    return {};
}

function buildTranscribeUrl(): string {
    return `${API_CONFIG.BASE_URL}${MESSAGING_ENDPOINTS.TRANSCRIBE}`;
}

export function uploadSpeechForTranscription(
    audio: RecordedAudio,
    options: TranscribeRequestOptions = {},
): TranscribeHandle {
    let aborted = false;
    let cancelCurrent: (() => void) | null = null;

    const abort = () => {
        if (aborted) return;
        aborted = true;
        cancelCurrent?.();
        cancelCurrent = null;
    };

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const uploadOnce = (token: string | null): Promise<RawUploadResult> => {
        if (aborted) {
            return Promise.reject(
                new TranscriptionError('Transcription cancelled', 0, '', { aborted: true }),
            );
        }
        if (audio.kind === 'file-path') {
            return uploadViaUni(audio.filePath, token, options, timeoutMs, (fn) => {
                cancelCurrent = fn;
            });
        }
        return uploadViaFetch(audio.blob, audio.mimeType, token, options, timeoutMs, (fn) => {
            cancelCurrent = fn;
        });
    };

    const run = async (): Promise<string> => {
        const initialToken = getAccessToken();
        let result = await uploadOnce(initialToken);

        if (result.statusCode === 401 && !aborted) {
            let refreshedToken: string;
            try {
                refreshedToken = await refreshAccessToken();
            } catch (refreshError) {
                if (isSessionInvalidError(refreshError)) {
                    useAuthStore().logout();
                }
                throw new TranscriptionError('Session expired', 401, 'Please sign in again.');
            }
            if (aborted) {
                throw new TranscriptionError('Transcription cancelled', 0, '', { aborted: true });
            }
            result = await uploadOnce(refreshedToken);
            if (result.statusCode === 401) {
                useAuthStore().logout();
                throw new TranscriptionError('Session expired', 401, 'Please sign in again.');
            }
        }

        if (aborted) {
            throw new TranscriptionError('Transcription cancelled', 0, '', { aborted: true });
        }

        if (result.statusCode < 200 || result.statusCode >= 300) {
            const detail = String(result.body.message ?? result.body.detail ?? '').trim();
            const retryAfterSeconds =
                result.retryAfterSeconds ?? readRetryAfterFromBody(result.body);
            throw new TranscriptionError(
                `Transcription failed (HTTP ${result.statusCode})`,
                result.statusCode,
                detail.slice(0, 200),
                { retryAfterSeconds },
            );
        }

        return String(result.body.transcript ?? '').trim();
    };

    return { promise: run(), abort };
}

async function uploadViaFetch(
    blob: Blob,
    mimeType: string,
    token: string | null,
    options: TranscribeRequestOptions,
    timeoutMs: number,
    setCancel: (fn: (() => void) | null) => void,
): Promise<RawUploadResult> {
    const form = new FormData();
    form.append('file', blob, audioFilenameForMime(mimeType || blob.type));
    if (options.language && options.language !== 'auto') {
        form.append('language', options.language);
    }
    if (options.prompt) {
        form.append('prompt', options.prompt.slice(0, 224));
    }

    const headers: Record<string, string> = {};
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let userCancelled = false;
    let timedOut = false;

    const timeoutHandle =
        controller && timeoutMs > 0
            ? setTimeout(() => {
                  timedOut = true;
                  controller.abort();
              }, timeoutMs)
            : null;

    setCancel(() => {
        userCancelled = true;
        controller?.abort();
    });

    try {
        const response = await fetch(buildTranscribeUrl(), {
            method: 'POST',
            headers,
            body: form,
            ...(controller ? { signal: controller.signal } : {}),
        });
        const rawBody = await response.json().catch(() => ({}));
        const retryAfter =
            typeof response.headers?.get === 'function'
                ? parseRetryAfterHeader(response.headers.get('retry-after'))
                : null;
        return {
            statusCode: response.status,
            body: parseJsonBody(rawBody),
            retryAfterSeconds: retryAfter,
        };
    } catch (error) {
        if (userCancelled) {
            throw new TranscriptionError('Transcription cancelled', 0, '', { aborted: true });
        }
        if (timedOut) {
            throw new TranscriptionError(
                'Transcription request timed out',
                0,
                'Request timed out',
            );
        }
        throw new TranscriptionError(
            'Network request to the transcription service failed',
            0,
            error instanceof Error ? error.message : String(error),
        );
    } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        setCancel(null);
    }
}

function uploadViaUni(
    filePath: string,
    token: string | null,
    options: TranscribeRequestOptions,
    timeoutMs: number,
    setCancel: (fn: (() => void) | null) => void,
): Promise<RawUploadResult> {
    if (typeof uni === 'undefined' || typeof uni.uploadFile !== 'function') {
        return Promise.reject(
            new TranscriptionError('File upload is not available on this platform', 0),
        );
    }

    const formData: Record<string, string> = {};
    if (options.language && options.language !== 'auto') {
        formData.language = options.language;
    }
    if (options.prompt) {
        formData.prompt = options.prompt.slice(0, 224);
    }

    const header: Record<string, string> = {};
    if (token) {
        header.Authorization = `Bearer ${token}`;
    }

    return new Promise<RawUploadResult>((resolve, reject) => {
        let userCancelled = false;
        const task = uni.uploadFile({
            url: buildTranscribeUrl(),
            filePath,
            name: 'file',
            formData,
            header,
            timeout: timeoutMs,
            success: (res) => {
                setCancel(null);
                const rawRes = res as unknown as {
                    statusCode?: number;
                    data?: unknown;
                    header?: Record<string, unknown>;
                };
                resolve({
                    statusCode: Number(rawRes.statusCode ?? 0),
                    body: parseJsonBody(rawRes.data),
                    retryAfterSeconds: parseRetryAfterHeader(
                        readHeaderCaseInsensitive(rawRes.header, 'retry-after'),
                    ),
                });
            },
            fail: (err) => {
                setCancel(null);
                if (userCancelled) {
                    reject(
                        new TranscriptionError('Transcription cancelled', 0, '', { aborted: true }),
                    );
                    return;
                }
                const detail =
                    err && typeof err === 'object' && 'errMsg' in err
                        ? String((err as { errMsg?: unknown }).errMsg ?? '')
                        : String(err ?? '');
                reject(
                    new TranscriptionError(
                        'Network request to the transcription service failed',
                        0,
                        detail.slice(0, 200),
                    ),
                );
            },
        });

        setCancel(() => {
            userCancelled = true;
            try {
                task?.abort?.();
            } catch {
                // Ignore abort failures on finished tasks.
            }
        });
    });
}
