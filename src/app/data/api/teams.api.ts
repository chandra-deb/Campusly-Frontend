import { TEAM_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from './http.client';
import {
    mapActivitySummary,
    unwrapApiPayload,
    type ActivitySummary,
} from '../models/activity.models';
import {
    mapMyTeam,
    mapTeam,
    mapTeamCandidatesResponse,
    mapTeamEventsPage,
    mapTeamPage,
    type MyTeam,
    type Team,
    type TeamAdminAction,
    type TeamCandidate,
    type TeamEventPage,
    type TeamPage,
    type TeamScheduleCorrection,
} from '../models/team.models';
import {
    ambiguousTeamFailure,
    createIdempotencyKey,
    makeTeamMutation,
    parseTeamError,
    teamErrorCode,
    teamErrorMessage,
    type TeamMutation,
} from '../models/team-client';

export type { TeamMutation } from '../models/team-client';
export { ambiguousTeamFailure, teamErrorCode, teamErrorMessage, parseTeamError };

const unwrap = <T>(raw: unknown): T => unwrapApiPayload<T>(raw);

export interface GetTeamsOptions {
    cursor?: number;
    status?: string;
    limit?: number;
}

export async function getMyTeam(activityId: number): Promise<MyTeam> {
    const raw = await request<unknown>({ url: TEAM_ENDPOINTS.MY_TEAM(activityId), method: 'GET' });
    return mapMyTeam(unwrap(raw));
}

export async function getTeam(activityId: number, teamId: number): Promise<Team> {
    const raw = await request<unknown>({ url: TEAM_ENDPOINTS.TEAM_DETAIL(activityId, teamId), method: 'GET' });
    return mapTeam(unwrap(raw));
}

export async function getTeams(activityId: number, options: GetTeamsOptions = {}): Promise<TeamPage> {
    const cursor = options.cursor ?? 0;
    const limit = options.limit ?? 50;
    const status = options.status ? `&status=${encodeURIComponent(options.status)}` : '';
    const raw = await request<unknown>({
        url: `${TEAM_ENDPOINTS.TEAMS(activityId)}?cursor=${encodeURIComponent(cursor)}&limit=${encodeURIComponent(limit)}${status}`,
        method: 'GET',
    });
    return mapTeamPage(unwrap(raw));
}

export async function searchTeamCandidates(
    activityId: number,
    query: string,
    limit = 20,
): Promise<TeamCandidate[]> {
    const raw = await request<unknown>({
        url: TEAM_ENDPOINTS.TEAM_CANDIDATES(activityId, query, limit),
        method: 'GET',
    });
    return mapTeamCandidatesResponse(unwrap(raw));
}

export async function getTeamEvents(
    activityId: number,
    teamId: number,
    cursor?: number,
    limit = 20,
): Promise<TeamEventPage> {
    const raw = await request<unknown>({
        url: TEAM_ENDPOINTS.TEAM_EVENTS(activityId, teamId, cursor, limit),
        method: 'GET',
    });
    return mapTeamEventsPage(unwrap(raw));
}

export async function getActivityTeamEvents(
    activityId: number,
    cursor?: number,
    limit = 20,
): Promise<TeamEventPage> {
    const raw = await request<unknown>({
        url: TEAM_ENDPOINTS.ACTIVITY_TEAM_EVENTS(activityId, cursor, limit),
        method: 'GET',
    });
    return mapTeamEventsPage(unwrap(raw));
}

/** The caller keeps this request object unchanged after an ambiguous network failure. */
export function prepareTeamMutation(
    activityId: number,
    teamId: number | null,
    action: string,
    body: Record<string, unknown>,
): TeamMutation {
    if (teamId === null) {
        return makeTeamMutation(TEAM_ENDPOINTS.TEAMS(activityId), body);
    }
    if (action === 'members' || action === 'add') {
        return makeTeamMutation(TEAM_ENDPOINTS.TEAM_MEMBERS(activityId, teamId), body);
    }
    if (action === 'leave') {
        return makeTeamMutation(TEAM_ENDPOINTS.TEAM_LEAVE(activityId, teamId), body);
    }
    if (action === 'withdraw') {
        return makeTeamMutation(TEAM_ENDPOINTS.TEAM_WITHDRAW(activityId, teamId), body);
    }
    if (action === 'admin-actions') {
        return makeTeamMutation(TEAM_ENDPOINTS.TEAM_ADMIN_ACTIONS(activityId, teamId), body);
    }
    const removeMatch = /^members\/(\d+)\/remove$/.exec(action);
    if (removeMatch) {
        return makeTeamMutation(
            TEAM_ENDPOINTS.TEAM_MEMBER_REMOVE(activityId, teamId, Number(removeMatch[1])),
            body,
        );
    }
    return makeTeamMutation(TEAM_ENDPOINTS.TEAMS(activityId), body);
}

export function prepareCreateTeamMutation(
    activityId: number,
    name: string,
    memberStudentIds: number[],
): TeamMutation {
    return makeTeamMutation(TEAM_ENDPOINTS.TEAMS(activityId), {
        name: name.trim(),
        member_student_ids: [...memberStudentIds],
    });
}

export function prepareAddTeamMembersMutation(
    activityId: number,
    teamId: number,
    expectedVersion: number,
    studentIds: number[],
): TeamMutation {
    return makeTeamMutation(TEAM_ENDPOINTS.TEAM_MEMBERS(activityId, teamId), {
        expected_version: expectedVersion,
        student_ids: [...studentIds],
    });
}

export function prepareRemoveTeamMemberMutation(
    activityId: number,
    teamId: number,
    expectedVersion: number,
    studentId: number,
): TeamMutation {
    return makeTeamMutation(TEAM_ENDPOINTS.TEAM_MEMBER_REMOVE(activityId, teamId, studentId), {
        expected_version: expectedVersion,
    });
}

export function prepareLeaveTeamMutation(
    activityId: number,
    teamId: number,
    expectedVersion: number,
): TeamMutation {
    return makeTeamMutation(TEAM_ENDPOINTS.TEAM_LEAVE(activityId, teamId), {
        expected_version: expectedVersion,
    });
}

export function prepareWithdrawTeamMutation(
    activityId: number,
    teamId: number,
    expectedVersion: number,
): TeamMutation {
    return makeTeamMutation(TEAM_ENDPOINTS.TEAM_WITHDRAW(activityId, teamId), {
        expected_version: expectedVersion,
    });
}

export function prepareTeamAdminMutation(
    activityId: number,
    team: Team,
    reason: string,
    action: TeamAdminAction,
): TeamMutation {
    return makeTeamMutation(TEAM_ENDPOINTS.TEAM_ADMIN_ACTIONS(activityId, team.team_id), {
        ...action,
        reason: reason.trim(),
        expected_version: team.version,
    });
}

export function prepareCancelActivityMutation(activityId: number, reason: string): TeamMutation {
    return makeTeamMutation(TEAM_ENDPOINTS.CANCEL_ACTIVITY(activityId), {
        reason: reason.trim(),
    });
}

export function prepareScheduleCorrectionMutation(
    activityId: number,
    correction: TeamScheduleCorrection,
): TeamMutation {
    return makeTeamMutation(
        TEAM_ENDPOINTS.CORRECT_TEAM_SCHEDULE(activityId),
        correction as unknown as Record<string, unknown>,
    );
}

export async function submitTeamMutation(mutation: TeamMutation): Promise<Team> {
    const raw = await request<unknown>({
        url: mutation.url,
        method: 'POST',
        data: mutation.body,
        header: { 'Idempotency-Key': mutation.key },
    });
    return mapTeam(unwrap(raw));
}

export async function submitTeamActivityMutation(mutation: TeamMutation): Promise<ActivitySummary> {
    const raw = await request<unknown>({
        url: mutation.url,
        method: 'POST',
        data: mutation.body,
        header: { 'Idempotency-Key': mutation.key },
    });
    return mapActivitySummary(unwrap(raw));
}

export { createIdempotencyKey };
