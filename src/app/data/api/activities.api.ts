import {
    ACTIVITY_ENDPOINTS,
    ATTENDANCE_ENDPOINTS,
    VOLUNTEER_ENDPOINTS,
} from '@/app/core/constants/api.constants';
import { appendQueryToPath, buildQueryString } from '@/app/core/utils/query-string';
import { request } from '@/app/data/api/http.client';
import type {
    ActivityCreateRequest,
    ActivityDetail,
    ActivityDetailWithStatus,
    ActivityOrganizationInfo,
    ActivityListParams,
    ActivityStatus,
    ActivityParticipantsResponse,
    ActivityRegistrationsResponse,
    ActivitySession,
    ActivitySessionCreateRequest,
    ActivitySessionUpdateRequest,
    ActivityStampEligibilityResponse,
    ActivitySummary,
    ActivityVolunteerSummaryResponse,
    ApprovePendingRegistrationRequest,
    ApproveTeamRequest,
    AssignVolunteersRequest,
    AttendanceCheckResponse,
    AttendanceMarkRequest,
    AttendanceMarkResponse,
    AttendanceProgressResponse,
    AttendanceWindowCreateRequest,
    AttendanceWindowSummary,
    CancelRegistrationRequest,
    CancelRegistrationResponse,
    EndShiftResponse,
    LeaveWaitlistResponse,
    MemberInviteInfoResponse,
    MemberInviteResponse,
    MemberInviteRevokeResponse,
    MyRegistrationsResponse,
    PendingRegistrationsResponse,
    ParticipationHistoryResponse,
    RegisterForTrackRequest,
    RegistrationTrack,
    RegistrationTrackCreateRequest,
    RegistrationTrackUpdateRequest,
    RegistrationResultResponse,
    RejectPendingRegistrationRequest,
    RejectTeamRequest,
    SessionAttendanceStatsResponse,
    SessionVolunteerStatsResponse,
    StampRule,
    StampRuleCreateRequest,
    StudentSearchResponse,
    Team,
    TeamAnswersUpdateRequest,
    TeamCreateRequest,
    TeamJoinRequest,
    TeamJoinResponse,
    TeamListResponse,
    TeamMemberAnswersUpdateRequest,
    TimeSyncCheckRequest,
    TimeSyncInfo,
    UpdatePendingAnswersRequest,
    VolunteerHomeWindowResponse,
    VolunteerListResponse,
    VolunteerScansListResponse,
    VolunteerShiftStatusResponse,
    WindowAttendanceStatsResponse,
    WithdrawResponse,
} from '@/app/data/models/activity.models';
import {
    mapActivityDetail,
    mapActivityDetailWithStatus,
    mapActivityOrganizationInfo,
    mapActivityParticipantsResponse,
    mapActivityRegistrationsResponse,
    mapActivitySession,
    mapActivityStampEligibilityResponse,
    mapActivitySummary,
    mapActivityVolunteerSummaryResponse,
    mapAttendanceCheckResponse,
    mapAttendanceMarkResponse,
    mapAttendanceProgressResponse,
    mapAttendanceWindowSummary,
    mapCancelRegistrationResponse,
    mapEndShiftResponse,
    mapLeaveWaitlistResponse,
    mapMemberInviteInfoResponse,
    mapMemberInviteResponse,
    mapMemberInviteRevokeResponse,
    mapMyRegistrationsResponse,
    mapPendingRegistrationsResponse,
    mapParticipationHistoryResponse,
    mapRegistrationTrack,
    mapRegistrationResultResponse,
    mapSessionAttendanceStatsResponse,
    mapSessionVolunteerStatsResponse,
    mapStampRule,
    mapStartShiftResponse,
    mapStudentSearchResponse,
    mapTeam,
    mapTeamJoinResponse,
    mapTeamListResponse,
    mapTimeSyncInfo,
    mapVolunteerHomeWindowResponse,
    mapVolunteerListResponse,
    mapVolunteerScansListResponse,
    mapVolunteerShiftStatusResponse,
    mapWindowAttendanceStatsResponse,
    mapWithdrawResponse,
} from '@/app/data/models/activity.models';
import { asArray, unwrapApiPayload } from '@/app/data/models/model.utils';
import type { StartShiftResponse } from '@/app/data/models/activity.models';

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

const WORKSPACE_ACTIVITY_STATUSES: ActivityStatus[] = [
    'DRAFT',
    'PUBLISHED',
    'ACTIVE',
    'COMPLETED',
    'ARCHIVED',
    'CANCELLED',
];

export async function getActivities(params?: ActivityListParams): Promise<ActivitySummary[]> {
    const response = await request<unknown>({
        url: `${ACTIVITY_ENDPOINTS.LIST}${toQuery(params)}`,
        method: 'GET',
    });

    return asArray(unwrapApiPayload<unknown[]>(response)).map(mapActivitySummary);
}

export async function getActivityOrganizationInfo(orgId: number): Promise<ActivityOrganizationInfo> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ORGANIZATION_INFO(orgId),
        method: 'GET',
    });

    return mapActivityOrganizationInfo(response);
}

export async function getOrganizationWorkspaceActivities(orgId: number): Promise<ActivitySummary[]> {
    const grouped = await Promise.all(
        WORKSPACE_ACTIVITY_STATUSES.map((status) => getActivities({
            org_id: orgId,
            status,
            limit: 100,
            skip: 0,
        })),
    );

    const byId = new Map<number, ActivitySummary>();
    grouped.flat().forEach((activity) => {
        byId.set(activity.id, activity);
    });

    return Array.from(byId.values());
}

export async function getActivityDetail(activityId: number): Promise<ActivityDetail> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.DETAIL(activityId),
        method: 'GET',
    });

    return mapActivityDetail(response);
}

export async function getActivityDetailForStudent(activityId: number): Promise<ActivityDetailWithStatus> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.DETAIL_FOR_STUDENT(activityId),
        method: 'GET',
    });

    return mapActivityDetailWithStatus(response);
}

export async function getParticipationHistory(): Promise<ParticipationHistoryResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.PARTICIPATION_HISTORY,
        method: 'GET',
    });

    return mapParticipationHistoryResponse(response);
}

export async function getMyRegistrations(includeWithdrawn = false): Promise<MyRegistrationsResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(ACTIVITY_ENDPOINTS.MY_REGISTRATIONS, {
            include_withdrawn: includeWithdrawn ? 'true' : undefined,
        }),
        method: 'GET',
    });

    return mapMyRegistrationsResponse(response);
}

export async function getVolunteerHomeWindow(): Promise<VolunteerHomeWindowResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.MY_VOLUNTEER_WINDOW,
        method: 'GET',
    });

    return mapVolunteerHomeWindowResponse(response);
}

export async function getActivityParticipants(activityId: number): Promise<ActivityParticipantsResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.PARTICIPANTS(activityId),
        method: 'GET',
    });

    return mapActivityParticipantsResponse(response);
}

export async function getActivityAttendanceProgress(activityId: number): Promise<AttendanceProgressResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ATTENDANCE_PROGRESS(activityId),
        method: 'GET',
    });

    return mapAttendanceProgressResponse(response);
}

export async function checkAttendanceEligibility(token: string): Promise<AttendanceCheckResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ATTENDANCE_CHECK(token),
        method: 'GET',
    });

    return mapAttendanceCheckResponse(response);
}

export async function markAttendance(payload: AttendanceMarkRequest): Promise<AttendanceMarkResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.ATTENDANCE_MARK,
        method: 'POST',
        data: payload,
    });

    return mapAttendanceMarkResponse(response);
}

export async function registerForActivity(
    activityId: number,
    options?: string | {
        inviteToken?: string;
        registration?: RegisterForTrackRequest | null;
    },
): Promise<RegistrationResultResponse> {
    const resolved = typeof options === 'string'
        ? { inviteToken: options, registration: undefined }
        : options;

    const response = await request<unknown>({
        url: appendQueryToPath(ACTIVITY_ENDPOINTS.REGISTER(activityId), {
            invite: resolved?.inviteToken || undefined,
        }),
        method: 'POST',
        data: resolved?.registration ?? undefined,
    });

    return mapRegistrationResultResponse(response);
}

export async function withdrawFromActivity(activityId: number): Promise<WithdrawResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.WITHDRAW(activityId),
        method: 'POST',
    });

    return mapWithdrawResponse(response);
}

export async function leaveWaitlist(activityId: number): Promise<LeaveWaitlistResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.WAITLIST_LEAVE(activityId),
        method: 'POST',
    });

    return mapLeaveWaitlistResponse(response);
}

export async function joinWaitlist(
    activityId: number,
    options?: string | {
        inviteToken?: string;
        registration?: RegisterForTrackRequest | null;
    },
): Promise<RegistrationResultResponse> {
    return registerForActivity(activityId, options);
}

export async function createActivity(payload: ActivityCreateRequest): Promise<ActivitySummary> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.CREATE,
        method: 'POST',
        data: payload,
    });

    return mapActivitySummary(response);
}

export async function addActivitySession(
    activityId: number,
    payload: ActivitySessionCreateRequest,
): Promise<ActivitySession> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.SESSIONS(activityId),
        method: 'POST',
        data: payload,
    });

    return mapActivitySession(response);
}

export async function updateActivitySession(
    activityId: number,
    sessionId: number,
    payload: ActivitySessionUpdateRequest,
): Promise<ActivitySession> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.SESSION(activityId, sessionId),
        method: 'PATCH' as UniApp.RequestOptions['method'],
        data: payload,
    });

    return mapActivitySession(response);
}

export async function deleteActivitySession(activityId: number, sessionId: number): Promise<void> {
    await request<unknown>({
        url: ACTIVITY_ENDPOINTS.SESSION(activityId, sessionId),
        method: 'DELETE',
    });
}

export async function createStampRule(activityId: number, payload: StampRuleCreateRequest): Promise<StampRule> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.STAMP_RULES(activityId),
        method: 'POST',
        data: payload,
    });

    return mapStampRule(response);
}

export async function publishActivity(activityId: number): Promise<ActivitySummary> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.PUBLISH(activityId),
        method: 'PATCH' as UniApp.RequestOptions['method'],
    });

    return mapActivitySummary(response);
}

export async function listRegistrationTracks(
    activityId: number,
    includeInactive = false,
): Promise<RegistrationTrack[]> {
    const response = await request<unknown>({
        url: appendQueryToPath(ACTIVITY_ENDPOINTS.TRACKS(activityId), {
            include_inactive: includeInactive ? 'true' : undefined,
        }),
        method: 'GET',
    });

    return asArray(unwrapApiPayload<unknown[]>(response)).map(mapRegistrationTrack);
}

export async function createRegistrationTrack(
    activityId: number,
    payload: RegistrationTrackCreateRequest,
): Promise<RegistrationTrack> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TRACKS(activityId),
        method: 'POST',
        data: payload,
    });

    return mapRegistrationTrack(response);
}

export async function updateRegistrationTrack(
    activityId: number,
    trackId: number,
    payload: RegistrationTrackUpdateRequest,
): Promise<RegistrationTrack> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TRACK(activityId, trackId),
        method: 'PATCH' as UniApp.RequestOptions['method'],
        data: payload,
    });

    return mapRegistrationTrack(response);
}

export async function getActivityRegistrations(
    activityId: number,
    status?: string,
): Promise<ActivityRegistrationsResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(ACTIVITY_ENDPOINTS.REGISTRATIONS(activityId), {
            status: status || undefined,
        }),
        method: 'GET',
    });

    return mapActivityRegistrationsResponse(response);
}

export async function listPendingRegistrations(
    activityId: number,
    trackId?: number | null,
): Promise<PendingRegistrationsResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(ACTIVITY_ENDPOINTS.REGISTRATIONS_PENDING(activityId), {
            track_id: typeof trackId === 'number' ? trackId : undefined,
        }),
        method: 'GET',
    });

    return mapPendingRegistrationsResponse(response);
}

export async function approvePendingRegistration(
    activityId: number,
    registrationId: number,
    payload: ApprovePendingRegistrationRequest = {},
): Promise<void> {
    await request<unknown>({
        url: ACTIVITY_ENDPOINTS.APPROVE_PENDING_REGISTRATION(activityId, registrationId),
        method: 'POST',
        data: payload,
    });
}

export async function rejectPendingRegistration(
    activityId: number,
    registrationId: number,
    payload: RejectPendingRegistrationRequest,
): Promise<void> {
    await request<unknown>({
        url: ACTIVITY_ENDPOINTS.REJECT_PENDING_REGISTRATION(activityId, registrationId),
        method: 'POST',
        data: payload,
    });
}

export async function updateMyPendingAnswers(
    activityId: number,
    payload: UpdatePendingAnswersRequest,
): Promise<void> {
    await request<unknown>({
        url: ACTIVITY_ENDPOINTS.PENDING_ANSWERS(activityId),
        method: 'PATCH' as UniApp.RequestOptions['method'],
        data: payload,
    });
}

export async function cancelActivityRegistration(
    activityId: number,
    studentId: number,
    payload: CancelRegistrationRequest,
): Promise<CancelRegistrationResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.CANCEL_REGISTRATION(activityId, studentId),
        method: 'POST',
        data: payload,
    });

    return mapCancelRegistrationResponse(response);
}

export async function getMemberInviteInfo(activityId: number): Promise<MemberInviteInfoResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.MEMBER_INVITE(activityId),
        method: 'GET',
    });

    return mapMemberInviteInfoResponse(response);
}

export async function generateMemberInvite(activityId: number): Promise<MemberInviteResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.MEMBER_INVITE(activityId),
        method: 'POST',
    });

    return mapMemberInviteResponse(response);
}

export async function revokeMemberInvite(activityId: number): Promise<MemberInviteRevokeResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.MEMBER_INVITE(activityId),
        method: 'DELETE',
    });

    return mapMemberInviteRevokeResponse(response);
}

export async function createTeam(
    activityId: number,
    payload: TeamCreateRequest,
): Promise<Team> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TEAMS(activityId),
        method: 'POST',
        data: payload,
    });

    return mapTeam(response);
}

export async function listTeams(
    activityId: number,
    options?: {
        trackId?: number | null;
        status?: string | null;
    },
): Promise<TeamListResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(ACTIVITY_ENDPOINTS.TEAMS(activityId), {
            track_id: typeof options?.trackId === 'number' ? options.trackId : undefined,
            status: options?.status || undefined,
        }),
        method: 'GET',
    });

    return mapTeamListResponse(response);
}

export async function joinTeam(
    activityId: number,
    payload: TeamJoinRequest,
): Promise<TeamJoinResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TEAM_JOIN(activityId),
        method: 'POST',
        data: payload,
    });

    return mapTeamJoinResponse(response);
}

export async function getMyTeam(
    activityId: number,
    teamId: number,
): Promise<Team> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TEAM_ME(activityId, teamId),
        method: 'GET',
    });

    return mapTeam(response);
}

export async function updateLeaderTeamAnswers(
    activityId: number,
    teamId: number,
    payload: TeamAnswersUpdateRequest,
): Promise<Team> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TEAM_LEADER_ANSWERS(activityId, teamId),
        method: 'PATCH' as UniApp.RequestOptions['method'],
        data: payload,
    });

    return mapTeam(response);
}

export async function updateMyTeamMemberAnswers(
    activityId: number,
    teamId: number,
    payload: TeamMemberAnswersUpdateRequest,
): Promise<void> {
    await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TEAM_MEMBER_ANSWERS(activityId, teamId),
        method: 'PATCH' as UniApp.RequestOptions['method'],
        data: payload,
    });
}

export async function submitTeam(
    activityId: number,
    teamId: number,
): Promise<Team> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.TEAM_SUBMIT(activityId, teamId),
        method: 'POST',
    });

    return mapTeam(response);
}

export async function listPendingTeams(
    activityId: number,
    trackId?: number | null,
): Promise<TeamListResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(ACTIVITY_ENDPOINTS.TEAMS_PENDING(activityId), {
            track_id: typeof trackId === 'number' ? trackId : undefined,
        }),
        method: 'GET',
    });

    return mapTeamListResponse(response);
}

export async function approveTeam(
    activityId: number,
    teamId: number,
    payload: ApproveTeamRequest = {},
): Promise<Team> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.APPROVE_TEAM(activityId, teamId),
        method: 'POST',
        data: payload,
    });

    return mapTeam(response);
}

export async function rejectTeam(
    activityId: number,
    teamId: number,
    payload: RejectTeamRequest,
): Promise<Team> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.REJECT_TEAM(activityId, teamId),
        method: 'POST',
        data: payload,
    });

    return mapTeam(response);
}

export async function getStampEligibility(activityId: number): Promise<ActivityStampEligibilityResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.STAMP_ELIGIBILITY(activityId),
        method: 'GET',
    });

    return mapActivityStampEligibilityResponse(response);
}

export async function getActivityVolunteerSummary(
    activityId: number,
): Promise<ActivityVolunteerSummaryResponse> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.VOLUNTEER_SUMMARY(activityId),
        method: 'GET',
    });

    return mapActivityVolunteerSummaryResponse(response);
}

export async function getSessionWindows(sessionId: number): Promise<AttendanceWindowSummary[]> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.SESSION_WINDOWS(sessionId),
        method: 'GET',
    });

    return asArray(unwrapApiPayload<unknown[]>(response)).map(mapAttendanceWindowSummary);
}

export async function createAttendanceWindow(
    sessionId: number,
    payload: AttendanceWindowCreateRequest,
): Promise<AttendanceWindowSummary> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.SESSION_WINDOWS(sessionId),
        method: 'POST',
        data: payload,
    });

    return mapAttendanceWindowSummary(response);
}

export async function getAttendanceWindow(windowId: number): Promise<AttendanceWindowSummary> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.WINDOW(windowId),
        method: 'GET',
    });

    return mapAttendanceWindowSummary(response);
}

export async function activateAttendanceWindow(windowId: number): Promise<AttendanceWindowSummary> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.WINDOW_ACTIVATE(windowId),
        method: 'POST',
    });

    return mapAttendanceWindowSummary(response);
}

export async function deactivateAttendanceWindow(windowId: number): Promise<AttendanceWindowSummary> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.WINDOW_DEACTIVATE(windowId),
        method: 'POST',
    });

    return mapAttendanceWindowSummary(response);
}

export async function extendAttendanceWindow(
    windowId: number,
    minutes: number,
): Promise<AttendanceWindowSummary> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.WINDOW_EXTEND(windowId),
        method: 'POST',
        data: {
            minutes,
        },
    });

    return mapAttendanceWindowSummary(response);
}

export async function deleteAttendanceWindow(windowId: number): Promise<void> {
    await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.WINDOW(windowId),
        method: 'DELETE',
    });
}

export async function getSessionAttendanceStats(
    activityId: number,
    sessionId: number,
): Promise<SessionAttendanceStatsResponse> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.SESSION_STATS(activityId, sessionId),
        method: 'GET',
    });

    return mapSessionAttendanceStatsResponse(response);
}

export async function getWindowAttendanceStats(
    activityId: number,
    windowId: number,
): Promise<WindowAttendanceStatsResponse> {
    const response = await request<unknown>({
        url: ATTENDANCE_ENDPOINTS.WINDOW_STATS(activityId, windowId),
        method: 'GET',
    });

    return mapWindowAttendanceStatsResponse(response);
}

export async function searchStudents(query: string): Promise<StudentSearchResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(VOLUNTEER_ENDPOINTS.STUDENT_SEARCH, {
            q: query,
            limit: 20,
        }),
        method: 'GET',
    });

    return mapStudentSearchResponse(response);
}

export async function assignVolunteers(
    sessionId: number,
    payload: AssignVolunteersRequest,
): Promise<VolunteerListResponse> {
    await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SESSION_VOLUNTEERS(sessionId),
        method: 'POST',
        data: payload,
    });

    return listSessionVolunteers(sessionId);
}

export async function listSessionVolunteers(sessionId: number): Promise<VolunteerListResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SESSION_VOLUNTEERS(sessionId),
        method: 'GET',
    });

    return mapVolunteerListResponse(response);
}

export async function removeSessionVolunteer(sessionId: number, studentId: number): Promise<void> {
    await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SESSION_VOLUNTEER(sessionId, studentId),
        method: 'DELETE',
    });
}

export async function getSessionVolunteerStats(
    sessionId: number,
): Promise<SessionVolunteerStatsResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SESSION_VOLUNTEER_STATS(sessionId),
        method: 'GET',
    });

    return mapSessionVolunteerStatsResponse(response);
}

export async function startVolunteerShift(sessionId: number): Promise<StartShiftResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.START_SHIFT(sessionId),
        method: 'GET',
    });

    return mapStartShiftResponse(response);
}

export async function endVolunteerShift(sessionId: number): Promise<EndShiftResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.END_SHIFT(sessionId),
        method: 'POST',
    });

    return mapEndShiftResponse(response);
}

export async function getVolunteerShiftStatus(
    sessionId: number,
): Promise<VolunteerShiftStatusResponse> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.SHIFT_STATUS(sessionId),
        method: 'GET',
    });

    return mapVolunteerShiftStatusResponse(response);
}

export async function getVolunteerScans(
    sessionId: number,
    windowId: number,
    since?: string | null,
): Promise<VolunteerScansListResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(VOLUNTEER_ENDPOINTS.SHIFT_SCANS(sessionId), {
            window_id: windowId,
            since: since || undefined,
            limit: 50,
        }),
        method: 'GET',
    });

    return mapVolunteerScansListResponse(response);
}

export async function checkVolunteerTimeSync(
    sessionId: number,
    payload: TimeSyncCheckRequest,
): Promise<TimeSyncInfo> {
    const response = await request<unknown>({
        url: VOLUNTEER_ENDPOINTS.TIME_CHECK(sessionId),
        method: 'POST',
        data: payload,
    });

    return mapTimeSyncInfo(response);
}
