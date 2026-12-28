export type RegistrationMode = 'INDIVIDUAL' | 'TEAM';
export type TeamCapacityUnit = 'PERSON' | 'TEAM';
export type TeamStatus = 'CONFIRMED' | 'GRACE' | 'WAITLISTED' | 'WITHDRAWN' | 'CANCELLED' | 'EXPIRED';
export type TeamUnavailabilityCode = 'MEMBER_INELIGIBLE' | 'STUDENT_ALREADY_IN_TEAM';
export type TeamScheduleOperation = 'create' | 'update' | 'delete';

export const TEAM_STATUSES: readonly TeamStatus[] = [
    'CONFIRMED',
    'GRACE',
    'WAITLISTED',
    'WITHDRAWN',
    'CANCELLED',
    'EXPIRED',
];

export const TEAM_STATUS_LABELS: Record<TeamStatus, string> = {
    CONFIRMED: 'Confirmed',
    GRACE: 'Needs members',
    WAITLISTED: 'Waitlisted',
    WITHDRAWN: 'Withdrawn',
    CANCELLED: 'Cancelled',
    EXPIRED: 'Expired',
};

export const TEAM_UNAVAILABILITY_LABELS: Record<TeamUnavailabilityCode, string> = {
    MEMBER_INELIGIBLE: 'Not eligible',
    STUDENT_ALREADY_IN_TEAM: 'Already in a team',
};

export interface TeamMember {
    student_id: number;
    name: string;
    university_id: string;
    department: string;
    membership_id: number;
    joined_at: string;
}

export interface TeamActions {
    can_add_members: boolean;
    can_leave: boolean;
    can_remove_members: boolean;
    can_withdraw_team: boolean;
    can_administer: boolean;
}

export interface Team {
    team_id: number;
    activity_id: number;
    activity_title: string;
    activity_status: string;
    activity_start_date: string | null;
    activity_end_date: string | null;
    name: string;
    status: TeamStatus;
    version: number;
    leader_student_id: number | null;
    members: TeamMember[];
    member_count: number;
    team_size_min: number;
    team_size_max: number;
    complete: boolean;
    queue_position: number | null;
    promotion_eligible: boolean;
    grace_started_at: string | null;
    grace_expires_at: string | null;
    withdrawal_deadline: string;
    membership_locked: boolean;
    server_time: string;
    minimum_size_waiver_event_id: string | null;
    ended_at: string | null;
    end_reason: string | null;
    historical_view: boolean;
    actions: TeamActions;
}

export interface StudentTeam extends Team {
    student_id: number;
}

export interface MyTeam {
    student_id: number;
    team: Team | null;
    latest_ended: Team | null;
    can_create_team: boolean;
    withdrawal_deadline: string;
    membership_locked: boolean;
    server_time: string;
}

export interface TeamCandidate {
    student_id: number;
    name: string;
    university_id: string;
    department: string;
    selectable: boolean;
    unavailability_code: TeamUnavailabilityCode | null;
}

export interface TeamPage {
    teams: Team[];
    next_cursor: number | null;
}

export interface TeamEvent {
    event_sequence: number;
    id: string;
    team_id: number | null;
    activity_id: number;
    event_type: string;
    actor_user_id: string | null;
    actor_snapshot: Record<string, unknown>;
    affected_student_ids: number[];
    before_state: Record<string, unknown>;
    after_state: Record<string, unknown>;
    reason: string | null;
    effective_at: string;
    recorded_at: string;
    request_id: string | null;
    is_administrative_override: boolean;
}

export interface TeamEventPage {
    events: TeamEvent[];
    next_cursor: number | null;
}

export interface TeamRemovePolicy {
    retain_confirmed_under_minimum?: boolean;
    cancel_if_under_minimum?: boolean;
}

export type TeamAdminAction =
    | ({ action: 'remove_member'; student_id: number } & TeamRemovePolicy)
    | { action: 'add_member'; student_ids: number[] }
    | ({
        action: 'replace_leader';
        leader_student_id: number;
        remove_old_leader?: boolean;
    } & TeamRemovePolicy)
    | { action: 'cancel_team' }
    | { action: 'confirm_team' }
    | { action: 'reinstate_team'; member_student_ids: number[]; leader_student_id: number };

export type TeamAdminActionKind = TeamAdminAction['action'];

export interface TeamScheduleCorrection {
    reason: string;
    operation: TeamScheduleOperation;
    session_id?: number;
    session_date?: string;
    start_time?: string;
    end_time?: string;
    location?: string | null;
    registration_open?: string | null;
    registration_close?: string | null;
}

export interface TeamSettings {
    registration_mode?: RegistrationMode;
    team_size_min?: number | null;
    team_size_max?: number | null;
    max_teams?: number | null;
    max_waitlisted_teams?: number | null;
    team_grace_seconds?: number | null;
    team_boundary_effective_at?: string | null;
    team_boundary_resolved_at?: string | null;
    capacity_unit?: TeamCapacityUnit;
    confirmed_team_count?: number;
    waitlisted_team_count?: number;
    registered_member_count?: number;
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as UnknownRecord
        : {};
}

function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

function readString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function readNullableString(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
}

function readNumber(value: unknown, fallback = 0): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === 'string') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    return fallback;
}

function readNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined) {
        return null;
    }

    const parsed = readNumber(value, Number.NaN);
    return Number.isFinite(parsed) ? parsed : null;
}

function readBoolean(value: unknown, fallback = false): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

function readNumberArray(value: unknown): number[] {
    return asArray(value)
        .map((item) => Number(item))
        .filter((item) => Number.isFinite(item));
}

function readEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
    return typeof value === 'string' && (allowed as readonly string[]).includes(value)
        ? value as T
        : fallback;
}

/**
 * Map CAMS team/capacity fields from any activity, role, participant or
 * registration response. Older payloads without `registration_mode` keep
 * individual defaults so cached responses remain renderable.
 */
export function mapTeamSettings(source: Record<string, unknown>): TeamSettings {
    const mode = source.registration_mode === 'TEAM' ? 'TEAM' : 'INDIVIDUAL';
    const capacityUnit = source.capacity_unit === 'TEAM' || mode === 'TEAM' ? 'TEAM' : 'PERSON';
    return {
        registration_mode: mode,
        team_size_min: readNullableNumber(source.team_size_min),
        team_size_max: readNullableNumber(source.team_size_max),
        max_teams: readNullableNumber(source.max_teams),
        max_waitlisted_teams: readNullableNumber(source.max_waitlisted_teams),
        team_grace_seconds: readNullableNumber(source.team_grace_seconds),
        team_boundary_effective_at: readNullableString(source.team_boundary_effective_at),
        team_boundary_resolved_at: readNullableString(source.team_boundary_resolved_at),
        capacity_unit: capacityUnit,
        confirmed_team_count: readNumber(source.confirmed_team_count),
        waitlisted_team_count: readNumber(source.waitlisted_team_count),
        registered_member_count: readNumber(source.registered_member_count),
    };
}

export function mapTeamMember(raw: unknown): TeamMember {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        name: readString(source.name, 'Student'),
        university_id: readString(source.university_id),
        department: readString(source.department),
        membership_id: readNumber(source.membership_id),
        joined_at: readString(source.joined_at),
    };
}

export function mapTeamActions(raw: unknown): TeamActions {
    const source = asRecord(raw);
    return {
        can_add_members: readBoolean(source.can_add_members, false),
        can_leave: readBoolean(source.can_leave, false),
        can_remove_members: readBoolean(source.can_remove_members, false),
        can_withdraw_team: readBoolean(source.can_withdraw_team, false),
        can_administer: readBoolean(source.can_administer, false),
    };
}

export function mapTeam(raw: unknown): Team {
    const source = asRecord(raw);
    const members = asArray(source.members).map(mapTeamMember);
    return {
        team_id: readNumber(source.team_id ?? source.id),
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Activity'),
        activity_status: readString(source.activity_status, 'PUBLISHED'),
        activity_start_date: readNullableString(source.activity_start_date),
        activity_end_date: readNullableString(source.activity_end_date),
        name: readString(source.name, 'Team'),
        status: readEnum(source.status, TEAM_STATUSES, 'CANCELLED'),
        version: readNumber(source.version),
        leader_student_id: readNullableNumber(source.leader_student_id),
        members,
        member_count: readNumber(source.member_count, members.length),
        team_size_min: readNumber(source.team_size_min),
        team_size_max: readNumber(source.team_size_max),
        complete: readBoolean(source.complete, false),
        queue_position: readNullableNumber(source.queue_position),
        promotion_eligible: readBoolean(source.promotion_eligible, false),
        grace_started_at: readNullableString(source.grace_started_at),
        grace_expires_at: readNullableString(source.grace_expires_at),
        withdrawal_deadline: readString(source.withdrawal_deadline),
        membership_locked: readBoolean(source.membership_locked, false),
        server_time: readString(source.server_time),
        minimum_size_waiver_event_id: readNullableString(source.minimum_size_waiver_event_id),
        ended_at: readNullableString(source.ended_at),
        end_reason: readNullableString(source.end_reason),
        historical_view: readBoolean(source.historical_view, false),
        actions: mapTeamActions(source.actions),
    };
}

export function mapStudentTeam(raw: unknown): StudentTeam {
    const source = asRecord(raw);
    return {
        ...mapTeam(source),
        student_id: readNumber(source.student_id),
    };
}

export function mapMyTeam(raw: unknown): MyTeam {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        team: source.team && typeof source.team === 'object' ? mapTeam(source.team) : null,
        latest_ended: source.latest_ended && typeof source.latest_ended === 'object'
            ? mapTeam(source.latest_ended)
            : null,
        can_create_team: readBoolean(source.can_create_team, false),
        withdrawal_deadline: readString(source.withdrawal_deadline),
        membership_locked: readBoolean(source.membership_locked, false),
        server_time: readString(source.server_time),
    };
}

export function mapTeamCandidate(raw: unknown): TeamCandidate {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        name: readString(source.name, 'Student'),
        university_id: readString(source.university_id),
        department: readString(source.department),
        selectable: readBoolean(source.selectable, false),
        unavailability_code: source.unavailability_code === 'MEMBER_INELIGIBLE'
            || source.unavailability_code === 'STUDENT_ALREADY_IN_TEAM'
            ? source.unavailability_code
            : null,
    };
}

export function mapTeamCandidatesResponse(raw: unknown): TeamCandidate[] {
    const source = asRecord(raw);
    return asArray(source.candidates).map(mapTeamCandidate);
}

export function mapTeamPage(raw: unknown): TeamPage {
    const source = asRecord(raw);
    return {
        teams: asArray(source.teams).map(mapTeam),
        next_cursor: readNullableNumber(source.next_cursor),
    };
}

export function mapTeamEvent(raw: unknown): TeamEvent {
    const source = asRecord(raw);
    return {
        event_sequence: readNumber(source.event_sequence),
        id: readString(source.id),
        team_id: readNullableNumber(source.team_id),
        activity_id: readNumber(source.activity_id),
        event_type: readString(source.event_type, 'EVENT'),
        actor_user_id: readNullableString(source.actor_user_id),
        actor_snapshot: asRecord(source.actor_snapshot),
        affected_student_ids: readNumberArray(source.affected_student_ids),
        before_state: asRecord(source.before_state),
        after_state: asRecord(source.after_state),
        reason: readNullableString(source.reason),
        effective_at: readString(source.effective_at),
        recorded_at: readString(source.recorded_at),
        request_id: readNullableString(source.request_id),
        is_administrative_override: readBoolean(source.is_administrative_override, false),
    };
}

export function mapTeamEventsPage(raw: unknown): TeamEventPage {
    const source = asRecord(raw);
    return {
        events: asArray(source.events).map(mapTeamEvent),
        next_cursor: readNullableNumber(source.next_cursor),
    };
}

export function readTeamActorLabel(event: TeamEvent): string {
    const snapshot = event.actor_snapshot;
    if (typeof snapshot.name === 'string' && snapshot.name.trim()) return snapshot.name.trim();
    if (typeof snapshot.origin === 'string' && snapshot.origin.trim()) return snapshot.origin.trim();
    return 'System';
}

export function formatTeamEventType(eventType: string): string {
    return eventType.toLowerCase().replace(/_/g, ' ');
}

