import { VOLUNTEER_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    ManualMarkResponse,
    RegisteredStudentsResponse,
    ShiftEndResponse,
    VolunteerAssignment,
    VolunteerHomeWindowResponse,
    VolunteerScansResponse,
    VolunteerShiftInfo,
} from '@/app/data/models/volunteer.models';
import {
    mapManualMarkResponse,
    mapRegisteredStudentsResponse,
    mapSessionVolunteers,
    mapShiftEndResponse,
    mapVolunteerHomeWindowResponse,
    mapVolunteerScansResponse,
    mapVolunteerShiftInfo,
    unwrapApiPayload,
} from '@/app/data/models/volunteer.models';

/** GET /sessions/{id}/volunteer/start — returns shift info incl. secret key. */
export async function startVolunteerShift(sessionId: number): Promise<VolunteerShiftInfo> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.START_SHIFT(sessionId),
        method: 'GET',
    });
    return mapVolunteerShiftInfo(unwrapApiPayload<unknown>(response));
}

/** POST /sessions/{id}/volunteer/end — returns shift summary. */
export async function endVolunteerShift(sessionId: number): Promise<ShiftEndResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.END_SHIFT(sessionId),
        method: 'POST',
        data: {},
    });
    return mapShiftEndResponse(unwrapApiPayload<unknown>(response));
}

/** GET /sessions/{id}/volunteer/scans?window_id=&since= — incremental feed. */
export async function getVolunteerRecentScans(
    sessionId: number,
    windowId: number,
    since?: string,
): Promise<VolunteerScansResponse> {
    const query = new URLSearchParams();
    query.set('window_id', String(windowId));
    if (since) {
        query.set('since', since);
    }
    const response = await request<unknown>({
        url: `${VOLUNTEER_ENDPOINTS.SCANS(sessionId)}?${query.toString()}`,
        method: 'GET',
    });
    return mapVolunteerScansResponse(unwrapApiPayload<unknown>(response));
}

/**
 * GET /me/volunteer-window — current volunteer's window status.
 * Callers treat ANY error as "no window" (background entry check).
 */
export async function getMyVolunteerWindow(): Promise<VolunteerHomeWindowResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.MY_WINDOW,
        method: 'GET',
    });
    return mapVolunteerHomeWindowResponse(unwrapApiPayload<unknown>(response));
}

/**
 * GET /sessions/{id}/volunteer/registered-students?q=&limit=
 * Students registered for the session's activity, matched by university
 * student number or name (min 2 chars).
 */
export async function searchRegisteredStudents(
    sessionId: number,
    query: string,
    limit?: number,
): Promise<RegisteredStudentsResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.REGISTERED_STUDENTS(sessionId, query, limit),
        method: 'GET',
    });
    // Deliberately NOT unwrapApiPayload: this body has its own top-level
    // `results` key, which that helper would strip to a bare array.
    return mapRegisteredStudentsResponse(response);
}

/** GET /sessions/{id}/volunteers — volunteers assigned to the session. */
export async function getSessionVolunteers(sessionId: number): Promise<VolunteerAssignment[]> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SESSION_VOLUNTEERS(sessionId),
        method: 'GET',
    });
    // Same envelope caveat as searchRegisteredStudents: the body has its own
    // top-level `volunteers` key, so the mapper handles unwrapping itself.
    return mapSessionVolunteers(response);
}

/**
 * POST /sessions/{id}/volunteers — assign students to the session (expects 201).
 * Not idempotent: re-assigning an existing volunteer returns 409.
 */
export async function assignVolunteers(sessionId: number, studentIds: number[]): Promise<void> {
    await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SESSION_VOLUNTEERS(sessionId),
        method: 'POST',
        data: { student_ids: studentIds },
    });
}

/** DELETE /sessions/{id}/volunteers/{studentId} — remove an assignment. */
export async function removeSessionVolunteer(sessionId: number, studentId: number): Promise<void> {
    await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SESSION_VOLUNTEER(sessionId, studentId),
        method: 'DELETE',
    });
}

/**
 * POST /sessions/{id}/volunteer/windows/{windowId}/mark-manual
 * Marks a registered student's attendance on their behalf. Not idempotent:
 * re-marking the same student returns 409 ALREADY_MARKED.
 */
export async function markManualAttendance(
    sessionId: number,
    windowId: number,
    studentNumber: string,
): Promise<ManualMarkResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.MARK_MANUAL(sessionId, windowId),
        method: 'POST',
        data: { student_number: studentNumber },
    });
    return mapManualMarkResponse(unwrapApiPayload<unknown>(response));
}
