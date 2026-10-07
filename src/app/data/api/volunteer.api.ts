import { VOLUNTEER_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    ShiftEndResponse,
    VolunteerHomeWindowResponse,
    VolunteerScansResponse,
    VolunteerShiftInfo,
} from '@/app/data/models/volunteer.models';
import {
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
