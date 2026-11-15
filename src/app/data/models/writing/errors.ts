export const WRITING_ERROR_CODES = [
    'TEXT_TOO_SHORT', 'TEXT_TOO_LONG', 'INVALID_TEXT', 'INVALID_ACTIVITY_LINKS',
    'ANONYMOUS_ACTIVITY_CONFLICT', 'ANONYMOUS_AUTHOR_REPLY_ONLY', 'REPLY_DEPTH_EXCEEDED',
    'COLLECTION_POST_NOT_ALLOWED', 'INVALID_CURSOR', 'INVALID_FILTER', 'WRITING_ROLE_REQUIRED',
    'ADMIN_REQUIRED', 'RESOURCE_NOT_FOUND', 'DAILY_POST_LIMIT_REACHED', 'STALE_WRITE',
    'PUBLISHED_METADATA_IMMUTABLE', 'ACTIVITY_NOT_ELIGIBLE', 'POST_NOT_EDITABLE',
    'COMMENT_UNAVAILABLE', 'COLLECTION_NAME_EXISTS', 'REPORT_ALREADY_RESOLVED',
    'WRITING_INTERNAL_ERROR', 'WRITING_DISABLED',
] as const;
export type WritingErrorCode = typeof WRITING_ERROR_CODES[number];
export interface WritingErrorDetails {
    code?: WritingErrorCode;
    field?: string;
    normalized_length?: number;
    min?: number;
    max?: number;
    server_now?: string;
    next_post_available_at?: string;
    activity_ids?: number[];
}
export interface WritingErrorResponse { error: string; message: string; details: WritingErrorDetails }

/** Only stable codes and allowed scalars survive the client error boundary. */
export function mapWritingError(value: unknown): WritingErrorResponse {
    const payload = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const raw = payload.details && typeof payload.details === 'object' ? payload.details as Record<string, unknown> : {};
    const details: WritingErrorDetails = {};
    if (typeof raw.code === 'string' && (WRITING_ERROR_CODES as readonly string[]).includes(raw.code)) details.code = raw.code as WritingErrorCode;
    for (const key of ['server_now', 'next_post_available_at'] as const) {
        if (typeof raw[key] === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(raw[key]) && Number.isFinite(Date.parse(raw[key]))) details[key] = raw[key];
    }
    if (typeof raw.field === 'string' && ['title', 'body', 'comment', 'name', 'description', 'details', 'reason'].includes(raw.field)) details.field = raw.field;
    for (const key of ['normalized_length', 'min', 'max'] as const) {
        const value = raw[key];
        if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) details[key] = value;
    }
    if (details.code === 'ACTIVITY_NOT_ELIGIBLE' && Array.isArray(raw.activity_ids) && raw.activity_ids.length <= 3 &&
        raw.activity_ids.every(value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0)) details.activity_ids = [...raw.activity_ids];
    return { error: 'Writing request failed', message: 'Writing request failed', details };
}
