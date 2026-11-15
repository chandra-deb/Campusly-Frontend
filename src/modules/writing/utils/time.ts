export function readThresholdSeconds(bodyCharCount: number, charsPerMinute = 600): number {
    if (!Number.isFinite(bodyCharCount) || bodyCharCount < 0 || !Number.isFinite(charsPerMinute) || charsPerMinute <= 0) throw new Error('Invalid reading estimate');
    return Math.ceil(Math.min(30, Math.max(10, bodyCharCount / charsPerMinute * 60 * 0.30)));
}
export function formatWritingDate(value: string, locale?: string): string {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString(locale) : '';
}
/** Capture server_now at receipt; use monotonic elapsed time, not client wall time. */
export function publicationWaitMilliseconds(nextAvailableAt: string, serverNow: string, elapsedMilliseconds = 0): number {
    const remaining = Date.parse(nextAvailableAt) - Date.parse(serverNow) - Math.max(0, elapsedMilliseconds);
    return Number.isFinite(remaining) ? Math.max(0, remaining) : 0;
}
