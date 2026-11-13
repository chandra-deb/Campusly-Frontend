import type { Team } from './team.models';
import type { MyRegistrationsResponse } from './activity.models';

export interface TeamMutation { url: string; body: Record<string, unknown>; key: string }
export function newTeamRequestKey(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `team-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
/** Freeze the submitted payload against subsequent form edits, including arrays. */
export function makeTeamMutation(url: string, body: Record<string, unknown>): TeamMutation {
  return { url, body: JSON.parse(JSON.stringify(body)), key: newTeamRequestKey() };
}
export function teamClockOffset(serverTime: string, deviceTime = Date.now()): number {
  const parsed = Date.parse(serverTime);
  return Number.isFinite(parsed) ? parsed - deviceTime : 0;
}
export function teamRemainingSeconds(deadline: string, serverNow: number): number {
  return Math.max(0, Math.ceil((Date.parse(deadline) - serverNow) / 1000));
}
export function mergeTeamRegistrations(response: MyRegistrationsResponse) {
  const teams = new Map(response.team_registrations.map(team => [`${team.activity_id}:${team.student_id}`, team]));
  return {
    ...response,
    registrations: response.registrations.filter(reg => !teams.has(`${reg.activity_id}:${reg.student_id}`)),
    team_registrations: [...teams.values()] as (Team & { student_id: number })[],
  };
}

export function teamOutcomeText(reason: string | null): string {
  const messages: Record<string, string> = {
    SELF_WITHDRAWAL: 'You left the team.',
    LEADER_REMOVAL: 'The leader removed you from the team.',
    TEAM_WITHDRAWAL: 'The leader withdrew the whole team.',
    ADMINISTRATIVE_REMOVAL: 'An organizer ended this membership.',
    GRACE_CANCELLATION: 'The team remained incomplete when its grace period ended.',
    BOUNDARY_CANCELLATION: 'The team was incomplete at the membership deadline.',
    WAITLIST_EXPIRATION: 'The waiting team did not receive a place before the deadline.',
    ACTIVITY_CANCELLED: 'The activity was cancelled.',
  };
  return (reason && messages[reason]) || 'This membership has ended.';
}
