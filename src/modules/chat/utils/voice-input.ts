/**
 * Platform-neutral voice-input helpers for messaging rooms and the chat composer.
 */

import { CHAT_VOICE_LANGUAGE_STORAGE_KEY } from '../data/chat.config';

export type VoiceLanguageCode = 'auto' | 'en' | 'zh';

export interface VoiceLanguageOption {
    code: VoiceLanguageCode;
    label: string;
    shortLabel: string;
}

export const VOICE_LANGUAGE_OPTIONS: readonly VoiceLanguageOption[] = [
    { code: 'auto', label: 'Auto-detect', shortLabel: 'Auto' },
    { code: 'en', label: 'English', shortLabel: 'EN' },
    { code: 'zh', label: 'Chinese', shortLabel: '中文' },
] as const;

export interface VoiceFeedback {
    title: string;
    hint: string;
    canRetry: boolean;
    retryAfterSeconds: number | null;
}

export interface VoicePromptContext {
    isPersonalAssistant?: boolean;
    isDirect?: boolean;
    activityTitles?: string[];
    assistantEnabled?: boolean;
}

const MAX_PROMPT_LENGTH = 200;

export function nextVoiceLanguage(current: VoiceLanguageCode): VoiceLanguageCode {
    if (current === 'auto') return 'en';
    if (current === 'en') return 'zh';
    return 'auto';
}

export function voiceLanguageOption(code: VoiceLanguageCode): VoiceLanguageOption {
    return (
        VOICE_LANGUAGE_OPTIONS.find((item) => item.code === code) ?? VOICE_LANGUAGE_OPTIONS[0]
    );
}

export function readSavedVoiceLanguage(): VoiceLanguageCode {
    if (typeof uni === 'undefined') return 'auto';
    try {
        const raw = uni.getStorageSync(CHAT_VOICE_LANGUAGE_STORAGE_KEY);
        if (raw === 'en' || raw === 'zh' || raw === 'auto') return raw;
    } catch {
        // Storage failures should never break voice input.
    }
    return 'auto';
}

export function saveVoiceLanguage(code: VoiceLanguageCode): void {
    if (typeof uni === 'undefined') return;
    try {
        uni.setStorageSync(CHAT_VOICE_LANGUAGE_STORAGE_KEY, code);
    } catch {
        // Best-effort preference persistence.
    }
}

/**
 * Build a short, public-only Whisper context hint from the room's domain metadata.
 * Never includes private chat history or other students' personal data.
 */
export function buildVoicePromptHint(ctx: VoicePromptContext): string {
    if (ctx.isPersonalAssistant) {
        return 'Campusly Personal Assistant. Activities, sessions, attendance, volunteers, publish, draft.';
    }
    const parts: string[] = ['Campusly'];
    if (!ctx.isDirect) {
        const seen = new Set<string>();
        const titles: string[] = [];
        for (const rawTitle of ctx.activityTitles ?? []) {
            const clean = rawTitle.replace(/\s+/g, ' ').trim();
            if (!clean || seen.has(clean.toLowerCase())) continue;
            seen.add(clean.toLowerCase());
            titles.push(clean);
            if (titles.length >= 4) break;
        }
        if (titles.length > 0) {
            parts.push(`Activities: ${titles.join(', ')}`);
        }
        if (ctx.assistantEnabled) {
            parts.push('@assistant');
        }
    }
    const joined = `${parts.join('. ')}.`;
    return joined.length > MAX_PROMPT_LENGTH
        ? joined.slice(0, MAX_PROMPT_LENGTH).trim()
        : joined;
}

/**
 * Compute 5 waveform bar heights (in rpx) for the live recording indicator.
 * When `hasSignal` is true, responds dynamically to normalized mic energy [0, 1].
 */
export function computeWaveBarHeights(level: number, tick: number, hasSignal = true): number[] {
    const weights = [0.58, 0.86, 1.0, 0.82, 0.54];
    const clamped = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
    const bars: number[] = [];
    for (let i = 0; i < weights.length; i += 1) {
        const weight = weights[i] ?? 0.7;
        const ripple = 0.5 + 0.5 * Math.sin(tick * 0.65 + i * 1.15);
        const energy = hasSignal ? Math.max(0.08, clamped) * (0.72 + 0.28 * ripple) : 0.28 + 0.44 * ripple;
        const height = Math.round(8 + energy * weight * 20);
        bars.push(Math.min(28, Math.max(8, height)));
    }
    return bars;
}

export function mergeTranscriptWithDraft(existingDraft: string, transcript: string): string {
    const cleanTranscript = transcript.trim();
    if (!cleanTranscript) return existingDraft;
    const trimmedDraft = existingDraft.trim();
    if (!trimmedDraft) return cleanTranscript;
    return `${trimmedDraft} ${cleanTranscript}`;
}

export function formatVoiceFeedback(error: unknown): VoiceFeedback {
    const record =
        error && typeof error === 'object' ? (error as Record<string, unknown>) : null;
    const code = typeof record?.code === 'string' ? record.code : '';

    if (code === 'permission-denied') {
        return {
            title: 'Microphone access was denied',
            hint: 'Allow microphone permission and tap mic again.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (code === 'permission-blocked') {
        return {
            title: 'Microphone permission is off',
            hint: 'Enable Microphone for Campusly in device Settings.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (code === 'insecure-context') {
        return {
            title: 'Voice input requires HTTPS',
            hint: 'Open Campusly over HTTPS or localhost to use the microphone.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (code === 'unsupported') {
        return {
            title: 'Voice input isn’t supported here',
            hint: 'This browser or device does not provide microphone capture.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (code === 'device-not-found') {
        return {
            title: 'No microphone found',
            hint: 'Connect a microphone and try again.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (code === 'device-busy') {
        return {
            title: 'Microphone is busy',
            hint: 'Close other apps using the mic and try again.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (code === 'too-short' || code === 'empty-audio') {
        return {
            title: 'Recording was too short',
            hint: 'Tap mic and speak for at least a second.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }

    const statusCode =
        typeof record?.statusCode === 'number' && Number.isFinite(record.statusCode)
            ? record.statusCode
            : -1;
    const retryAfterRaw =
        typeof record?.retryAfterSeconds === 'number' &&
        Number.isFinite(record.retryAfterSeconds) &&
        record.retryAfterSeconds > 0
            ? Math.ceil(record.retryAfterSeconds)
            : null;
    const detail = typeof record?.detail === 'string' ? record.detail.trim() : '';

    if (statusCode === 401 || statusCode === 403) {
        return {
            title: 'Session expired',
            hint: 'Please sign in again to use voice input.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (statusCode === 413) {
        return {
            title: 'Recording is too long',
            hint: 'Keep voice notes under 1 minute and try again.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (statusCode === 429) {
        return {
            title: 'Too many voice requests',
            hint: retryAfterRaw
                ? `Your recording is kept — retry in ${retryAfterRaw}s.`
                : 'Your recording is kept — wait a moment and tap Retry.',
            canRetry: true,
            retryAfterSeconds: retryAfterRaw ?? 5,
        };
    }
    if (statusCode === 503) {
        return {
            title: 'Voice transcription is unavailable',
            hint: detail || 'Speech-to-text is not configured on this server yet.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (statusCode >= 500) {
        return {
            title: 'Transcription service unavailable',
            hint: 'Your recording is kept — tap Retry.',
            canRetry: true,
            retryAfterSeconds: null,
        };
    }
    if (statusCode === 400) {
        return {
            title: 'Couldn’t transcribe that recording',
            hint: detail || 'Try speaking clearly for at least a second.',
            canRetry: false,
            retryAfterSeconds: null,
        };
    }
    if (statusCode === 0) {
        return {
            title: 'Couldn’t reach the transcription server',
            hint: 'Check your connection and tap Retry — your recording is kept.',
            canRetry: true,
            retryAfterSeconds: null,
        };
    }

    return {
        title: 'Voice input failed',
        hint: 'Please try recording again.',
        canRetry: false,
        retryAfterSeconds: null,
    };
}
