import { ApiError } from '@/app/data/api/http.client';

/** Backend discussion errors are `{"detail": ...}`; auth errors use `message`. */
export function extractDiscussionDetail(data: unknown, fallback = 'Request failed'): string {
    if (typeof data === 'string' && data.trim()) return data;
    if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
        const source = data as Record<string, unknown>;
        for (const key of ['message', 'detail', 'error'] as const) {
            const value = source[key];
            if (typeof value === 'string' && value.trim()) return value;
        }
    }
    return fallback;
}

/** Re-throw an ApiError with the server's explanatory text surfaced to the UI. */
export function asDiscussionError(error: unknown, fallback?: string): ApiError {
    if (!(error instanceof ApiError)) throw error;
    const statusFallback = fallback ?? defaultFallback(error.statusCode);
    return new ApiError(
        extractDiscussionDetail(error.data, statusFallback || error.message || statusFallback),
        error.statusCode,
        error.data,
    );
}

function defaultFallback(status: number): string {
    if (status === 404) return 'This discussion is not available.';
    if (status === 403) return 'You do not have permission to manage this discussion.';
    if (status === 409) return 'This message was already sent with different content.';
    if (status === 429) return 'Message limit reached. Please wait before sending again.';
    if (status === 503) return 'Discussion temporarily unavailable';
    if (status === 0) return 'Network unavailable. Please try again.';
    return 'Request failed';
}
