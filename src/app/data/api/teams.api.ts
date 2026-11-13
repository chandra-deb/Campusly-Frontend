import { TEAM_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request, ApiError } from './http.client';
import type { Team, MyTeam, TeamCandidate, TeamPage, TeamEventPage, TeamAdminAction } from '../models/team.models';

import { makeTeamMutation } from '../models/team-client';
import type { TeamMutation } from '../models/team-client';
export type { TeamMutation } from '../models/team-client';

export const getMyTeam = (activityId: number) => request<MyTeam>({ url: TEAM_ENDPOINTS.ME(activityId) });
export const getTeam = (activityId: number, teamId: number) => request<Team>({ url: TEAM_ENDPOINTS.DETAIL(activityId, teamId) });
export const getTeams = (activityId: number, cursor = 0, status = '') => request<TeamPage>({ url: `${TEAM_ENDPOINTS.ROOT(activityId)}?cursor=${cursor}&limit=50${status ? `&status=${encodeURIComponent(status)}` : ''}` });
export const searchTeamCandidates = async (activityId: number, query: string): Promise<TeamCandidate[]> => (await request<{ candidates: TeamCandidate[] }>({ url: TEAM_ENDPOINTS.CANDIDATES(activityId, query) })).candidates;
export const getTeamEvents = (activityId: number, teamId: number, cursor?: number) => request<TeamEventPage>({ url: `${TEAM_ENDPOINTS.COMMAND(activityId, teamId, 'events')}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}` });

export const getActivityTeamEvents = (activityId: number, cursor?: number) => request<TeamEventPage>({ url: `${TEAM_ENDPOINTS.EVENTS(activityId)}${cursor ? `?cursor=${cursor}` : ''}` });

/** The caller keeps this request object unchanged after an ambiguous network failure. */
export function prepareTeamMutation(activityId: number, teamId: number | null, action: string, body: Record<string, unknown>): TeamMutation {
  return makeTeamMutation(teamId === null ? TEAM_ENDPOINTS.ROOT(activityId) : TEAM_ENDPOINTS.COMMAND(activityId, teamId, action), body);
}
export function submitTeamMutation(mutation: TeamMutation): Promise<Team> {
  return request<Team>({ url: mutation.url, method: 'POST', data: mutation.body, header: { 'Idempotency-Key': mutation.key } });
}
export function prepareTeamAdminMutation(activityId: number, team: Team, reason: string, action: TeamAdminAction): TeamMutation {
  return prepareTeamMutation(activityId, team.team_id, 'admin-actions', { ...action, reason: reason.trim(), expected_version: team.version });
}
export function teamErrorCode(error: unknown): string | null {
  if (!(error instanceof ApiError) || typeof error.data !== 'object' || !error.data) return null;
  return (error.data as { details?: { code?: string } }).details?.code ?? null;
}
export function ambiguousTeamFailure(error: unknown): boolean {
  return error instanceof ApiError && (error.statusCode === 0 || error.statusCode >= 500 || teamErrorCode(error) === 'TEAM_RETRY_REQUIRED');
}
