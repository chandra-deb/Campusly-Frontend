import type {
    ActivityEntryMode,
    ActivityRegistrationMode,
    ActivityStatus,
    RelatedRoleSummary,
} from './activity.models';

const ROLE_STATUSES: ActivityStatus[] = ['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'ARCHIVED', 'CANCELLED'];

export interface ClusterRoleSource {
    id: number;
    parent_activity_id?: number | null;
    role_label?: string | null;
    status?: string | null;
    entry_mode?: string | null;
    registration_mode?: string | null;
    max_participants?: number | null;
    max_teams?: number | null;
    current_participants?: number | null;
    confirmed_team_count?: number | null;
    has_waitlist?: boolean;
    requires_approval?: boolean;
    registration_open?: string | null;
    registration_close?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    related_roles?: RelatedRoleSummary[] | null;
}

export function effectiveRoleLabel(roleLabel?: string | null, fallback = 'Participant'): string {
    const trimmed = typeof roleLabel === 'string' ? roleLabel.trim() : '';
    return trimmed || fallback;
}

function readEntryMode(value?: string | null): ActivityEntryMode {
    return value === 'WALK_IN' ? 'WALK_IN' : 'REGISTERED';
}

function readRegistrationMode(value?: string | null): ActivityRegistrationMode {
    return value === 'TEAM' ? 'TEAM' : 'INDIVIDUAL';
}

function readStatus(value?: string | null): ActivityStatus {
    return typeof value === 'string' && (ROLE_STATUSES as string[]).includes(value)
        ? (value as ActivityStatus)
        : 'PUBLISHED';
}

function synthesizeRole(activity: ClusterRoleSource, id: number): RelatedRoleSummary {
    return {
        id,
        role_label: effectiveRoleLabel(activity.role_label),
        status: readStatus(activity.status),
        entry_mode: readEntryMode(activity.entry_mode),
        registration_mode: readRegistrationMode(activity.registration_mode),
        max_participants: activity.max_participants ?? null,
        max_teams: activity.max_teams ?? null,
        current_participants: activity.current_participants ?? 0,
        confirmed_team_count: activity.confirmed_team_count ?? 0,
        has_waitlist: activity.has_waitlist === true,
        requires_approval: activity.requires_approval === true,
        registration_open: activity.registration_open ?? null,
        registration_close: activity.registration_close ?? null,
        start_date: activity.start_date ?? null,
        end_date: activity.end_date ?? null,
        eligible_session_ids: [],
    };
}

/** Resolve all roles in an event cluster, always with the Host role first. */
export function resolveClusterRoles(activity: ClusterRoleSource): RelatedRoleSummary[] {
    const related = Array.isArray(activity.related_roles)
        ? activity.related_roles.filter((role): role is RelatedRoleSummary => Boolean(role && typeof role === 'object'))
        : [];
    if (!related.length) return [];
    const hostId = activity.parent_activity_id ?? activity.id;
    const roles = [...related];
    if (!roles.some((role) => role.id === hostId)) {
        roles.unshift(synthesizeRole({ ...activity, parent_activity_id: null }, hostId));
    }
    if (activity.parent_activity_id != null && !roles.some((role) => role.id === activity.id)) {
        roles.push(synthesizeRole(activity, activity.id));
    }
    return roles;
}

export function organizerHostRoles(activity: ClusterRoleSource): RelatedRoleSummary[] {
    const roles = resolveClusterRoles(activity);
    if (roles.length) return roles;
    return [synthesizeRole(activity, activity.id)];
}

export function resolveSelectedRoleId(
    roles: RelatedRoleSummary[],
    requestedId: number | null | undefined,
    fallbackId?: number | null,
): number | null {
    if (typeof requestedId === 'number' && roles.some((role) => role.id === requestedId)) return requestedId;
    if (typeof fallbackId === 'number' && roles.some((role) => role.id === fallbackId)) return fallbackId;
    return roles[0]?.id ?? null;
}

export function roleModeLabel(role: Pick<RelatedRoleSummary, 'entry_mode' | 'registration_mode'>): string {
    if (role.entry_mode === 'WALK_IN') return 'Walk-in';
    if (role.registration_mode === 'TEAM') return 'Team';
    return 'Individual';
}

export function rolePillLabel(role: Pick<RelatedRoleSummary, 'role_label' | 'entry_mode' | 'registration_mode'>): string {
    const label = effectiveRoleLabel(role.role_label);
    const mode = roleModeLabel(role);
    return mode === 'Individual' ? label : `${label} (${mode})`;
}

export function roleSeatsLabel(role: Pick<RelatedRoleSummary, 'registration_mode' | 'max_teams' | 'confirmed_team_count' | 'current_participants' | 'max_participants'>): string {
    if (role.registration_mode === 'TEAM') {
        return role.max_teams ? `${role.confirmed_team_count}/${role.max_teams} teams` : `${role.confirmed_team_count} teams`;
    }
    if (role.max_participants) {
        return `${role.current_participants}/${role.max_participants} joined`;
    }
    return `${role.current_participants} joined`;
}

export function roleEligibleSessionsLabel(
    role: Pick<RelatedRoleSummary, 'eligible_session_ids'>,
    totalSessions?: number,
): string {
    const count = role.eligible_session_ids.length;
    if (count > 0) return `${count} session${count === 1 ? '' : 's'}`;
    if (totalSessions === 0) return 'No sessions';
    return 'All sessions';
}

export function rolePillsForActivity(activity: ClusterRoleSource): string[] {
    const roles = resolveClusterRoles(activity);
    if (roles.length <= 1) return [];
    return roles.map(rolePillLabel);
}
