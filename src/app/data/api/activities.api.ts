import { ACTIVITY_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import { appendQueryToPath, buildQueryString } from '@/app/core/utils/query-string';
import type {
    ActivityDetailWithStatus,
    ActivityParticipantsResponse,
    AttendanceCheckResponse,
    AttendanceMarkRequest,
    AttendanceMarkResponse,
    AttendanceProgressResponse,
    LeaveWaitlistResponse,
    ActivityListParams,
    ParticipationHistoryResponse,
    RegistrationResultResponse,
    ActivitySummary,
    WithdrawResponse,
} from '@/app/data/models/activity.models';
import {
    mapActivityDetailWithStatus,
    mapActivityParticipantsResponse,
    mapAttendanceCheckResponse,
    mapAttendanceMarkResponse,
    mapAttendanceProgressResponse,
    mapParticipationHistoryResponse,
    mapActivitySummary,
    mapLeaveWaitlistResponse,
    mapRegistrationResultResponse,
    mapWithdrawResponse,
    unwrapApiPayload,
} from '@/app/data/models/activity.models';

function toQuery(params?: ActivityListParams): string {
    if (!params) {
        return '';
    }

    const queryString = buildQueryString({
        skip: typeof params.skip === 'number' ? params.skip : undefined,
        limit: typeof params.limit === 'number' ? params.limit : undefined,
        status: params.status,
        org_id: typeof params.org_id === 'number' ? params.org_id : undefined,
    });

    return queryString ? `?${queryString}` : '';
}

export async function getActivities(params?: ActivityListParams): Promise<ActivitySummary[]> {
    const response = await request<unknown>({
        url: `${ACTIVITY_ENDPOINTS.LIST}${toQuery(params)}`,
        method: 'GET',
    });

    const rawItems = unwrapApiPayload<unknown[]>(response);
    return (Array.isArray(rawItems) ? rawItems : []).map(mapActivitySummary);
}

export async function getParticipationHistory(): Promise<ParticipationHistoryResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.PARTICIPATION_HISTORY,
        method: 'GET',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapParticipationHistoryResponse(payload);
}

export async function getActivityDetailForStudent(
    activityId: number,
): Promise<ActivityDetailWithStatus> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.DETAIL_FOR_STUDENT(activityId),
        method: 'GET',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapActivityDetailWithStatus(payload);
}

export async function getActivityParticipants(activityId: number): Promise<ActivityParticipantsResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.PARTICIPANTS(activityId),
        method: 'GET',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapActivityParticipantsResponse(payload);
}

export async function getActivityAttendanceProgress(activityId: number): Promise<AttendanceProgressResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ATTENDANCE_PROGRESS(activityId),
        method: 'GET',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapAttendanceProgressResponse(payload);
}

export async function checkAttendanceEligibility(
    token: string,
): Promise<AttendanceCheckResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ATTENDANCE_CHECK(token),
        method: 'GET',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapAttendanceCheckResponse(payload);
}

export async function markAttendance(
    payload: AttendanceMarkRequest,
): Promise<AttendanceMarkResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ATTENDANCE_MARK,
        method: 'POST',
        data: payload,
    });

    const responsePayload = unwrapApiPayload<unknown>(response);
    return mapAttendanceMarkResponse(responsePayload);
}

export async function registerForActivity(
    activityId: number,
    inviteToken?: string,
): Promise<RegistrationResultResponse> {
    const endpoint = ACTIVITY_ENDPOINTS.REGISTER(activityId);
    const response = await request<unknown>({
        url: appendQueryToPath(endpoint, {
            invite: inviteToken || undefined,
        }),
        method: 'POST',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapRegistrationResultResponse(payload);
}

export async function withdrawFromActivity(activityId: number): Promise<WithdrawResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.WITHDRAW(activityId),
        method: 'POST',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapWithdrawResponse(payload);
}

export async function leaveWaitlist(activityId: number): Promise<LeaveWaitlistResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.WAITLIST_LEAVE(activityId),
        method: 'POST',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapLeaveWaitlistResponse(payload);
}

export async function joinWaitlist(
    activityId: number,
    inviteToken?: string,
): Promise<RegistrationResultResponse> {
    return registerForActivity(activityId, inviteToken);
}
