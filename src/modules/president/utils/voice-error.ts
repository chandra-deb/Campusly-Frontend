export interface VoiceAudioInfo {
    size: number;
    type: string;
}

/** Turn a voice-input failure into a multi-line, user-visible diagnostic. */
export function formatVoiceError(error: unknown, audio: VoiceAudioInfo | null): string {
    const lines: string[] = [];

    lines.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));

    const statusCode = error instanceof Error && 'statusCode' in error
        ? Number((error as { statusCode: unknown }).statusCode)
        : 0;
    if (statusCode) lines.push(`HTTP ${statusCode}`);

    const detail = error instanceof Error && 'detail' in error
        ? String((error as { detail: unknown }).detail ?? '').trim()
        : '';
    if (detail) lines.push(`Server: ${detail}`);

    lines.push(`audio: ${audio?.size ?? 0} bytes, ${audio?.type || 'unknown type'}`);

    if (statusCode === 401 || statusCode === 403) {
        lines.push('Hint: please sign in again.');
    } else if (statusCode === 0) {
        lines.push('Hint: the request never reached our server (network or CSP).');
    } else if (statusCode === 400) {
        lines.push('Hint: please record for at least a second.');
    } else if (statusCode === 413) {
        lines.push('Hint: recording is too long.');
    } else if (statusCode === 429) {
        lines.push('Hint: rate limited — please try again shortly.');
    } else if (statusCode >= 500) {
        lines.push('Hint: temporarily unavailable — use Retry.');
    }

    return lines.join('\n');
}
