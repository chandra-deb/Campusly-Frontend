/**
 * Special Check QR helper (30-second HMAC rotation).
 *
 * Protocol (byte-exact with the backend verifier):
 * - interval = floor(server_time / 30)
 * - message  = "{studentId}:{activityId}:{interval}" (UTF-8)
 * - token    = hex(HMAC-SHA256(secret, message))[0:16]
 * - QR text  = "{studentId}:{activityId}:{token}"
 *
 * Uses only the shared `hmacSha256Hex` primitive; the volunteer module's
 * 5-second `currentInterval` / `volunteerToken` are deliberately not reused.
 */

import { hmacSha256Hex } from './hmac';

export const SPECIAL_QR_INTERVAL_SECONDS = 30;

/** Current 30-second slot from authoritative server time (seconds). */
export function specialQrInterval(serverSec: number): number {
    return Math.floor(serverSec / SPECIAL_QR_INTERVAL_SECONDS);
}

/**
 * Whole seconds left in the current slot, in `1..intervalSec`.
 * `localSyncMs` is the local clock reading when `serverTimeSec` was received,
 * so `(nowMs - localSyncMs)` compensates for elapsed local time.
 */
export function specialQrRemainingSeconds(
    serverTimeSec: number,
    localSyncMs: number,
    nowMs: number,
    intervalSec = SPECIAL_QR_INTERVAL_SECONDS,
): number {
    const effectiveSec = serverTimeSec + (nowMs - localSyncMs) / 1000;
    const elapsed = effectiveSec % intervalSec;
    if (elapsed <= 0) return intervalSec;
    return intervalSec - Math.floor(elapsed);
}

/** First 16 lowercase hex chars of HMAC-SHA256 over `{student}:{activity}:{interval}`. */
export async function specialQrToken(
    secret: string,
    studentId: number,
    activityId: number,
    interval: number,
): Promise<string> {
    const digest = await hmacSha256Hex(secret, `${studentId}:${activityId}:${interval}`);
    return digest.slice(0, 16);
}

/** Raw QR text consumed by the volunteer scanner. */
export function specialQrPayload(studentId: number, activityId: number, token: string): string {
    return `${studentId}:${activityId}:${token}`;
}
