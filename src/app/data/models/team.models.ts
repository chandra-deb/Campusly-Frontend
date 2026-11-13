export type RegistrationMode = 'INDIVIDUAL' | 'TEAM';
export type TeamStatus = 'CONFIRMED' | 'GRACE' | 'WAITLISTED' | 'WITHDRAWN' | 'CANCELLED' | 'EXPIRED';
export interface TeamMember { student_id: number; membership_id: number; name: string; university_id: string; department: string; joined_at: string }
export interface TeamActions { can_add_members: boolean; can_leave: boolean; can_remove_members: boolean; can_withdraw_team: boolean; can_administer: boolean }
export interface Team {
  team_id: number; activity_id: number; activity_title: string; activity_status: string;
  activity_start_date: string | null; activity_end_date: string | null;
  name: string; status: TeamStatus; version: number; leader_student_id: number | null;
  members: TeamMember[]; member_count: number; team_size_min: number; team_size_max: number;
  complete: boolean; queue_position: number | null; promotion_eligible: boolean;
  grace_started_at: string | null; grace_expires_at: string | null;
  withdrawal_deadline: string; membership_locked: boolean; server_time: string;
  minimum_size_waiver_event_id: string | null; ended_at: string | null; end_reason: string | null;
  historical_view: boolean; actions: TeamActions;
}
export interface MyTeam { student_id: number; team: Team | null; latest_ended: Team | null; can_create_team: boolean; withdrawal_deadline: string; membership_locked: boolean; server_time: string }
export interface TeamCandidate { student_id: number; name: string; university_id: string; department: string; selectable: boolean; unavailability_code: string | null }
export interface TeamPage { teams: Team[]; next_cursor: number | null }
export interface TeamEvent { id: string; event_sequence: number; team_id: number | null; event_type: string; reason: string | null; effective_at: string; recorded_at: string; actor_snapshot: { name?: string; origin?: string }; affected_student_ids: number[]; is_administrative_override: boolean }
export interface TeamEventPage { events: TeamEvent[]; next_cursor: number | null }
export type TeamAdminAction =
  | { action: 'remove_member'; student_id: number; retain_confirmed_under_minimum?: boolean; cancel_if_under_minimum?: boolean }
  | { action: 'add_member'; student_ids: number[] }
  | { action: 'replace_leader'; leader_student_id: number; remove_old_leader?: boolean; retain_confirmed_under_minimum?: boolean; cancel_if_under_minimum?: boolean }
  | { action: 'cancel_team' | 'confirm_team' }
  | { action: 'reinstate_team'; member_student_ids: number[]; leader_student_id: number };
export interface TeamSettings {
  registration_mode?: RegistrationMode;
  team_size_min?: number | null; team_size_max?: number | null;
  max_teams?: number | null; max_waitlisted_teams?: number | null;
  team_grace_seconds?: number | null; capacity_unit?: 'PERSON' | 'TEAM';
  confirmed_team_count?: number; waitlisted_team_count?: number; registered_member_count?: number;
}
export function mapTeamSettings(source: Record<string, unknown>): TeamSettings {
  const numberOrNull = (key: string) => source[key] == null ? null : Number(source[key]);
  return {
    registration_mode: source.registration_mode === 'TEAM' ? 'TEAM' : 'INDIVIDUAL',
    team_size_min: numberOrNull('team_size_min'), team_size_max: numberOrNull('team_size_max'),
    max_teams: numberOrNull('max_teams'), max_waitlisted_teams: numberOrNull('max_waitlisted_teams'),
    team_grace_seconds: numberOrNull('team_grace_seconds'),
    capacity_unit: source.registration_mode === 'TEAM' ? 'TEAM' : 'PERSON',
    confirmed_team_count: Number(source.confirmed_team_count ?? 0),
    waitlisted_team_count: Number(source.waitlisted_team_count ?? 0),
    registered_member_count: Number(source.registered_member_count ?? 0),
  };
}
