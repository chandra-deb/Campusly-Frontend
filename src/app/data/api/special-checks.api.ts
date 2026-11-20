/**
 * Special Check API client — one wrapper per documented endpoint.
 *
 * Mirrors `volunteer.api.ts`: each wrapper issues a single `request<unknown>`,
 * applies the matching defensive mapper from `special-check.models`, and lets
 * `ApiError` propagate untouched so pages can branch on `statusCode` and show
 * the server `message` verbatim.
 *
 * Notes:
 * - All URLs are activity-scoped (the one exception is the student history
 *   route, which lives under `/me`).
 * - Only `scanSpecialQr` and `markSpecialManually` send a JSON body; GETs and
 *   the bodyless POSTs (window open/close/my-qr) omit `data`.
 * - `scanSpecialQr` posts the decoded QR text verbatim as `qr_payload` — no
 *   parsing or re-encoding — and `markSpecialManually` sends the university
 *   ID string as `student_number`, never the internal numeric id.
 * - `searchSpecialCheckStudents` passes the raw response to
 *   `mapSpecialCheckStudentSearch` (NO `unwrapApiPayload`): the endpoint's own
 *   top-level `results` key would otherwise be stripped, losing `query`/`total`.
 */

import { SPECIAL_CHECK_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    ActivateSpecialQr,
    BulkMarkSummary,
    MySpecialChecksList,
    ScanResult,
    SpecialCheckStudentSearch,
    SpecialCheckWindow,
    SpecialChecksList,
    VolunteerSpecialStatus,
} from '@/app/data/models/special-check.models';
import {
    mapActivateSpecialQr,
    mapBulkMarkSummary,
    mapMySpecialChecks,
    mapScanResult,
    mapSpecialCheckStudentSearch,
    mapSpecialCheckWindow,
    mapSpecialChecksList,
    mapVolunteerSpecialStatus,
} from '@/app/data/models/special-check.models';

/** POST /activities/{id}/special-checks/window/open — open the activity-wide window (201). */
export async function openSpecialCheckWindow(activityId: number): Promise<SpecialCheckWindow> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.WINDOW_OPEN(activityId),
        method: 'POST',
    });
    // The backend wraps the window in `{ message, window }`. Map the window
    // sub-object (a flat body is tolerated defensively); `unwrapApiPayload`
    // would not help here as it only knows data/result/results/item.
    const raw = response as { window?: unknown } | null | undefined;
    return mapSpecialCheckWindow(raw?.window ?? response);
}

/** POST /activities/{id}/special-checks/window/close — close the window and invalidate all QRs. */
export async function closeSpecialCheckWindow(activityId: number): Promise<SpecialCheckWindow> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.WINDOW_CLOSE(activityId),
        method: 'POST',
    });
    // Close wraps the window as `{ message, window, total_marked }` — same
    // unwrapping rule as open, with a flat body tolerated defensively.
    const raw = response as { window?: unknown } | null | undefined;
    return mapSpecialCheckWindow(raw?.window ?? response);
}

/** GET /activities/{id}/special-checks/window — current (or most recent) window. */
export async function getSpecialCheckWindow(activityId: number): Promise<SpecialCheckWindow> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.WINDOW(activityId),
        method: 'GET',
    });
    return mapSpecialCheckWindow(response);
}

/** GET /activities/{id}/special-checks — all marks, newest first. */
export async function getSpecialChecks(activityId: number): Promise<SpecialChecksList> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.LIST(activityId),
        method: 'GET',
    });
    return mapSpecialChecksList(response);
}

/** POST /activities/{id}/special-checks/my-qr — activate/refresh the student's rotating QR. */
export async function activateMySpecialQr(activityId: number): Promise<ActivateSpecialQr> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.MY_QR(activityId),
        method: 'POST',
    });
    return mapActivateSpecialQr(response);
}

/** GET /me/special-checks — the student's "Marked Special" history. */
export async function getMySpecialCheckHistory(): Promise<MySpecialChecksList> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.MY_HISTORY,
        method: 'GET',
    });
    return mapMySpecialChecks(response);
}

/** GET /activities/{id}/special-checks/volunteer/status — poll window/shift state. */
export async function getVolunteerSpecialStatus(activityId: number): Promise<VolunteerSpecialStatus> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.VOLUNTEER_STATUS(activityId),
        method: 'GET',
    });
    return mapVolunteerSpecialStatus(response);
}

/**
 * POST /activities/{id}/special-checks/scan — submit the raw text decoded from
 * the student's QR. The string is sent verbatim (no parsing or re-encoding).
 */
export async function scanSpecialQr(activityId: number, qrPayload: string): Promise<ScanResult> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.SCAN(activityId),
        method: 'POST',
        data: { qr_payload: qrPayload },
    });
    return mapScanResult(response);
}

/**
 * POST /activities/{id}/special-checks/preview — resolve a scanned QR into the
 * student's identifying detail WITHOUT creating a mark.
 *
 * The backend runs exactly the same validation as `scanSpecialQr` (window open,
 * payload format, active secret, HMAC token, registration) but only reads. The
 * volunteer confirms these details before `scanSpecialQr` performs the real mark
 * with the same raw payload. `status` is `ELIGIBLE` or `ALREADY_MARKED`; the
 * mapped shape matches `ScanResult`, so no separate mapper is needed.
 */
export async function previewSpecialQr(activityId: number, qrPayload: string): Promise<ScanResult> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.PREVIEW(activityId),
        method: 'POST',
        data: { qr_payload: qrPayload },
    });
    return mapScanResult(response);
}

/**
 * POST /activities/{id}/special-checks/mark-manual — manual fallback using the
 * university ID string (`student_number`), never the internal numeric id.
 */
export async function markSpecialManually(activityId: number, studentNumber: string): Promise<ScanResult> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.MARK_MANUAL(activityId),
        method: 'POST',
        data: { student_number: studentNumber },
    });
    return mapScanResult(response);
}

/**
 * POST /activities/{id}/special-checks/bulk-mark — president-only batch marking.
 *
 * Sends university ID strings (never internal numeric ids). Works with no
 * window open/created; duplicates and already-marked students are reported
 * per ID instead of failing the request.
 */
export async function bulkMarkSpecial(
    activityId: number,
    studentNumbers: string[],
): Promise<BulkMarkSummary> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.BULK_MARK(activityId),
        method: 'POST',
        data: { student_numbers: studentNumbers },
    });
    return mapBulkMarkSummary(response);
}

/**
 * GET /activities/{id}/special-checks/volunteer/registered-students?q=&limit=
 * The raw response is passed straight to the mapper — NOT through
 * `unwrapApiPayload` — because this body's own top-level `results` key must be
 * preserved along with `query`/`total`.
 */
export async function searchSpecialCheckStudents(
    activityId: number,
    query: string,
    limit?: number,
): Promise<SpecialCheckStudentSearch> {
    const response = await request<unknown>({
        url: SPECIAL_CHECK_ENDPOINTS.REGISTERED_STUDENTS(activityId, query, limit),
        method: 'GET',
    });
    return mapSpecialCheckStudentSearch(response);
}
