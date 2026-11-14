import { ApiError, request, type HttpMethod } from '../http.client';
import { mapWritingError } from '@/app/data/models/writing';

export function writingQuery(params?: object): string {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params ?? {})) {
        if (value !== undefined && value !== null) query.set(key, String(value));
    }
    const text = query.toString();
    return text ? `?${text}` : '';
}
export function writingId(value: number): number {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error('Invalid writing resource ID');
    return value;
}
/** Preserve status and stable business codes without retaining untrusted error payloads. */
export function sanitizeWritingError(error: unknown): never {
    if (!(error instanceof ApiError)) throw error;
    throw new ApiError('Writing request failed', error.statusCode, mapWritingError(error.data));
}
export async function writingCall<T>(url: string, method: HttpMethod, map: (value: unknown) => T, data?: object): Promise<T> {
    try {
        return map(await request<unknown>({ url, method, data: data as Record<string, unknown> | undefined }));
    } catch (error) { return sanitizeWritingError(error); }
}
export const writingVoid = (url: string, method: HttpMethod): Promise<void> => writingCall(url, method, () => undefined);
