import { ACTIVITY_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    ActivityDetailWithStatus,
    ActivityParticipantsResponse,
    ActivityRegistrationsResponse,
    ActivityRolesResponse,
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
    CompetitionResult,
    RegistrationApplicationResponse,
    ReviewRegistrationRequest,
    ReviewRegistrationResponse,
} from '@/app/data/models/activity.models';
import {
    mapActivityDetailWithStatus,
    mapActivityParticipantsResponse,
    mapActivityRegistrationsResponse,
    mapAttendanceCheckResponse,
    mapAttendanceMarkResponse,
    mapAttendanceProgressResponse,
    mapParticipationHistoryResponse,
    mapActivitySummary,
    mapDiscoveryActivitySummary,
    mapLeaveWaitlistResponse,
    mapRegistrationResultResponse,
    mapWithdrawResponse,
    mapReviewRegistrationResponse,
    unwrapApiPayload,
    type CompetitionLeaderboardResponse,
    mapCompetitionLeaderboardResponse,
    mapCompetitionResult,
    mapRegistrationApplicationResponse,
    mapMyRegistrationsResponse,
    mapActivityRolesResponse,
    type MyRegistrationsResponse,
} from '@/app/data/models/activity.models';

export async function getMyRegistrations(): Promise<MyRegistrationsResponse> {
    const response = await request<unknown>({ url: ACTIVITY_ENDPOINTS.MY_REGISTRATIONS, method: 'GET' });
    return mapMyRegistrationsResponse(unwrapApiPayload(response));
}

function toQuery(params?: ActivityListParams): string {
    if (!params) {
        return '';
    }

    const query = new URLSearchParams();

    if (typeof params.skip === 'number') {
        query.set('skip', String(params.skip));
    }

    if (typeof params.limit === 'number') {
        query.set('limit', String(params.limit));
    }

    if (params.status) {
        query.set('status', params.status);
    }

    if (typeof params.org_id === 'number') {
        query.set('org_id', String(params.org_id));
    }

    if (typeof params.include_children === 'boolean') {
        query.set('include_children', String(params.include_children));
    }

    const queryString = query.toString();
    return queryString ? `?${queryString}` : '';
}

export async function getActivities(params?: ActivityListParams, strict = false): Promise<ActivitySummary[]> {
    const response = await request<unknown>({
        url: `${ACTIVITY_ENDPOINTS.LIST}${toQuery(params)}`,
        method: 'GET',
    });

    const rawItems = unwrapApiPayload<unknown[]>(response);
    if (strict && !Array.isArray(rawItems)) throw new Error('Invalid activity discovery response.');
    return (Array.isArray(rawItems) ? rawItems : []).map(strict ? mapDiscoveryActivitySummary : mapActivitySummary);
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

export async function getActivityRoles(activityId: number): Promise<ActivityRolesResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ROLES(activityId),
        method: 'GET',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapActivityRolesResponse(payload);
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
        url: inviteToken ? `${endpoint}?invite=${encodeURIComponent(inviteToken)}` : endpoint,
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

export async function registerApplication(
    activityId: number,
    answers: Record<string, unknown>,
): Promise<RegistrationApplicationResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.REGISTER_APPLICATION(activityId),
        method: 'POST',
        data: { questionnaire_answers: answers },
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapRegistrationApplicationResponse(payload);
}

export async function getRegistrationQuestionnaire(
    activityId: number,
): Promise<Record<string, unknown>> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.REGISTRATION_QUESTIONNAIRE(activityId),
        method: 'GET',
    });

    const payload = unwrapApiPayload<any>(response);
    return payload?.questionnaire_answers || {};
}

export async function updateRegistrationQuestionnaire(
    activityId: number,
    answers: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.REGISTRATION_QUESTIONNAIRE(activityId),
        method: 'PUT',
        data: { questionnaire_answers: answers },
    });

    const payload = unwrapApiPayload<any>(response);
    return payload?.questionnaire_answers || {};
}

export async function getCompetitionLeaderboard(activityId: number): Promise<CompetitionLeaderboardResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.LEADERBOARD(activityId),
        method: 'GET',
    });

    const source = response as Record<string, unknown>;
    const payload =
        'data' in source
            ? source.data
            : 'result' in source
                ? source.result
                : 'item' in source
                    ? source.item
                    : response;

    return mapCompetitionLeaderboardResponse(payload);
}

export async function getMyCompetitionResult(activityId: number): Promise<CompetitionResult | null> {
    try {
        const response = await request<unknown>({
            url: ACTIVITY_ENDPOINTS.MY_COMPETITION_RESULT(activityId),
            method: 'GET',
        });

        const source = response as Record<string, unknown>;
        const payload =
            'data' in source
                ? source.data
                : 'result' in source
                    ? source.result
                    : 'item' in source
                        ? source.item
                        : response;

        if (!payload || Object.keys(payload as object).length === 0) {
            return null;
        }

        return mapCompetitionResult(payload);
    } catch (e: any) {
        if (e?.statusCode === 404) {
            return null;
        }
        throw e;
    }
}

export async function getActivityRegistrations(
    activityId: number,
    status?: string,
): Promise<ActivityRegistrationsResponse> {
    let url = ACTIVITY_ENDPOINTS.REGISTRATIONS(activityId);
    if (status) {
        url += `?status=${encodeURIComponent(status)}`;
    }
    const response = await request<unknown>({ url, method: 'GET' });
    const payload = unwrapApiPayload<unknown>(response);
    return mapActivityRegistrationsResponse(payload);
}

export async function reviewRegistration(
    activityId: number,
    registrationId: number,
    payload: ReviewRegistrationRequest,
): Promise<ReviewRegistrationResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.REVIEW_REGISTRATION(activityId, registrationId),
        method: 'POST',
        data: payload,
    });
    const result = unwrapApiPayload<unknown>(response);
    return mapReviewRegistrationResponse(result);
}
