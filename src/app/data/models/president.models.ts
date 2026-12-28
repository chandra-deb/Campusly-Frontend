import { type AcademicLevel, type ActivityEntryMode, type ActivityRegistrationMode, type ParentActivitySummary, type RelatedRoleSummary, type RoleAttendanceBreakdown, mapParentActivitySummary, mapRelatedRoleSummary, mapRoleAttendanceBreakdown, unwrapApiPayload } from '@/app/data/models/activity.models';
import { mapTeamSettings, type TeamSettings } from '@/app/data/models/team.models';
import type { MeOrganizationRole } from '@/app/data/models/auth.models';

export type OrganizerRoleKind = 'PRESIDENT' | 'MEMBER' | 'ADMIN';

export interface ManageableOrgSummary {
    orgId: number;
    orgName: string;
    role: 'PRESIDENT' | 'MEMBER';
    isActing: boolean;
    isRealPresident: boolean;
    displayTitle: string | null;
    powers: string[];
    canManageMembers: boolean;
}

/**
 * @deprecated Pre-V3 alias kept for any callers that still type legacy org
 * roles. New code should use `ManageableOrgSummary`.
 */
export type OrgRoleSummary = {
    org_id: number;
    org_name: string;
    role: string;
    is_active: boolean;
    is_acting: boolean;
};
export interface StudentSearchResult {
    student_id: number;
    university_id: string;
    name: string;
    department?: string;
    year?: number;
}
export interface ActingPresident {
    student_id: number;
    university_id: string;
    name: string;
    assigned_by_user_id: string | null;
    assigned_at: string | null;
}
export interface ActingPresidentResponse {
    org_id: number;
    acting_presidents: ActingPresident[];
}
export function mapActingPresidentResponse(raw: unknown): ActingPresidentResponse {
    const source = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const rawList = Array.isArray(source.acting_presidents) ? source.acting_presidents : [];
    const actingPresidents = rawList
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((acting) => ({
            student_id: Number(acting.student_id ?? 0),
            university_id: String(acting.university_id ?? ''),
            name: String(acting.name ?? ''),
            assigned_by_user_id: acting.assigned_by_user_id == null ? null : String(acting.assigned_by_user_id),
            assigned_at: acting.assigned_at == null ? null : String(acting.assigned_at),
        }));
    return { org_id: Number(source.org_id ?? 0), acting_presidents: actingPresidents };
}
export interface StudentRegisteredActivity {
    activity_id: number;
    parent_activity_id: number | null;
    role_label: string | null;
    title: string;
    start_date: string;
    total_sessions: number;
    completed_sessions: number;
}
export interface StudentOrganizationActivities {
    student: StudentSearchResult;
    activities: StudentRegisteredActivity[];
    total: number;
}
export function mapStudentOrganizationActivities(raw: unknown): StudentOrganizationActivities {
    const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const studentRaw = (source.student && typeof source.student === 'object' ? source.student : {}) as Record<string, unknown>;
    const items = Array.isArray(source.activities) ? source.activities : [];
    return {
        student: {
            student_id: Number(studentRaw.student_id ?? 0),
            university_id: String(studentRaw.university_id ?? ''),
            name: String(studentRaw.name ?? ''),
            department: studentRaw.department == null ? undefined : String(studentRaw.department),
            year: studentRaw.year == null ? undefined : Number(studentRaw.year),
        },
        activities: items.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')).map((item) => ({
            activity_id: Number(item.activity_id ?? 0),
            parent_activity_id: item.parent_activity_id == null ? null : Number(item.parent_activity_id),
            role_label: typeof item.role_label === 'string' && item.role_label.trim() ? item.role_label.trim() : null,
            title: String(item.title ?? ''),
            start_date: String(item.start_date ?? ''),
            total_sessions: Number(item.total_sessions ?? 0),
            completed_sessions: Number(item.completed_sessions ?? 0),
        })),
        total: Number(source.total ?? items.length),
    };
}
function normalizePowerList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    for (const item of value) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed) seen.add(trimmed);
    }
    return [...seen].sort();
}

/**
 * Derive the organizations a student can manage from `GET /api/auth/me`.
 *
 * Core V3 filters inactive organizations and always populates `powers[]` for
 * student roles. Legacy pre-V3 servers omit `powers` and `can_manage_members`
 * on PRESIDENT rows; those remain manageable so upgrades never lock out a
 * sitting president.
 */
export function getManageableOrgRoles(rawRoles: unknown): ManageableOrgSummary[] {
    if (!Array.isArray(rawRoles)) return [];
    const summaries: ManageableOrgSummary[] = [];
    for (const item of rawRoles) {
        if (!item || typeof item !== 'object') continue;
        const raw = item as Record<string, unknown> & Partial<MeOrganizationRole>;
        const orgId = Number(raw.org_id);
        if (!Number.isFinite(orgId)) continue;
        if (raw.is_active !== true) continue;
        if (raw.role !== 'PRESIDENT' && raw.role !== 'MEMBER') continue;
        const role = raw.role;
        const hasExplicitPowers = Array.isArray(raw.powers);
        const powers = normalizePowerList(raw.powers);
        const legacyPresident = role === 'PRESIDENT' && !hasExplicitPowers;
        if (!legacyPresident && powers.length === 0) continue;
        const isActing = raw.is_acting === true;
        const isRealPresident = role === 'PRESIDENT' && !isActing;
        const rawTitle = typeof raw.display_title === 'string' ? raw.display_title.trim() : '';
        const canManageMembers =
            typeof raw.can_manage_members === 'boolean'
                ? raw.can_manage_members === true
                : isRealPresident;
        summaries.push({
            orgId,
            orgName: String(raw.org_name ?? ''),
            role,
            isActing,
            isRealPresident,
            displayTitle: rawTitle || null,
            powers,
            canManageMembers,
        });
    }
    const rank = (org: ManageableOrgSummary): number => {
        if (org.isRealPresident) return 0;
        if (org.role === 'PRESIDENT') return 1;
        return 2;
    };
    return summaries.sort((first, second) => {
        const rankDelta = rank(first) - rank(second);
        return rankDelta !== 0 ? rankDelta : first.orgId - second.orgId;
    });
}

export function hasPower(org: ManageableOrgSummary | null | undefined, power: string): boolean {
    if (!org) return false;
    if (Array.isArray(org.powers) && org.powers.includes(power)) return true;
    // Legacy pre-V3 PRESIDENT rows have no powers[] and implicitly hold every power.
    return org.role === 'PRESIDENT' && (!Array.isArray(org.powers) || org.powers.length === 0);
}

export function canManageTeam(org: ManageableOrgSummary | null | undefined): boolean {
    return org?.canManageMembers === true;
}

export function canViewTeam(org: ManageableOrgSummary | null | undefined): boolean {
    return org?.role === 'PRESIDENT';
}

/**
 * CAMS `teams.py` administrative commands (team admin actions, activity
 * cancellation, schedule corrections) use `verify_modification_permission`,
 * which requires an active organization president (or platform admin). This
 * mirrors `canViewTeam`; `PATCH /registration-settings` separately requires
 * the V3 `activity.edit` power.
 */
export function canAdministerTeams(org: ManageableOrgSummary | null | undefined): boolean {
    const role = (org as { role?: string } | null | undefined)?.role;
    return role === 'PRESIDENT' || role === 'ADMIN';
}
export type ActivityStatusFilter = 'DRAFT' | 'PUBLISHED' | 'COMPLETED';
export interface PresidentActivitySession {
    id: number;
    activity_id: number;
    session_number: number;
    session_date: string;
    start_time: string;
    end_time: string;
    location?: string;
    status: string;
    applies_to_all_roles: boolean;
    eligible_activity_ids: number[];
}
export interface ActivityDetailWithSessions extends TeamSettings {
    id: number;
    org_id: number;
    org_name: string | null;
    title: string;
    description: string | null;
    category: string | null;
    status: string;
    entry_mode: ActivityEntryMode;
    registration_mode: ActivityRegistrationMode;
    parent_activity_id: number | null;
    role_label: string | null;
    parent_summary: ParentActivitySummary | null;
    related_roles: RelatedRoleSummary[];
    max_participants: number | null;
    max_teams: number | null;
    team_size_min: number | null;
    team_size_max: number | null;
    max_waitlisted_teams: number | null;
    team_grace_seconds: number | null;
    team_boundary_effective_at: string | null;
    team_boundary_resolved_at: string | null;
    capacity_unit: 'PERSON' | 'TEAM';
    confirmed_team_count: number;
    waitlisted_team_count: number;
    registered_member_count: number;
    has_waitlist: boolean;
    waitlist_max: number | null;
    requires_approval: boolean;
    registration_open?: string | null;
    registration_close?: string | null;
    sessions: PresidentActivitySession[];
}
export function mapPresidentActivitySession(raw: unknown): PresidentActivitySession | null {
    if (!raw || typeof raw !== 'object') return null;
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const eligibleIds = Array.isArray(p.eligible_activity_ids)
        ? p.eligible_activity_ids.map((item) => Number(item)).filter((item) => Number.isFinite(item))
        : [];
    return {
        id: Number(p.id ?? 0),
        activity_id: Number(p.activity_id ?? 0),
        session_number: Number(p.session_number ?? 0),
        session_date: String(p.session_date ?? ''),
        start_time: String(p.start_time ?? ''),
        end_time: String(p.end_time ?? ''),
        location: p.location == null ? undefined : String(p.location),
        status: String(p.status ?? 'SCHEDULED'),
        applies_to_all_roles: p.applies_to_all_roles !== false,
        eligible_activity_ids: eligibleIds,
    };
}
export function mapActivityDetailWithSessions(raw: unknown): ActivityDetailWithSessions {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const sessions = Array.isArray(p.sessions) ? p.sessions.map(mapPresidentActivitySession).filter(Boolean) as PresidentActivitySession[] : [];
    const relatedRolesRaw = p.related_roles;
    return {
        ...mapTeamSettings(p),
        id: Number(p.id ?? 0),
        org_id: Number(p.org_id ?? 0),
        org_name: p.org_name == null ? null : String(p.org_name),
        title: String(p.title ?? ''),
        description: p.description == null ? null : String(p.description),
        category: p.category == null ? null : String(p.category),
        status: String(p.status ?? ''),
        entry_mode: p.entry_mode === 'WALK_IN' ? 'WALK_IN' : 'REGISTERED',
        registration_mode: p.registration_mode === 'TEAM' ? 'TEAM' : 'INDIVIDUAL',
        parent_activity_id: p.parent_activity_id == null ? null : Number(p.parent_activity_id),
        role_label: typeof p.role_label === 'string' && p.role_label.trim() ? p.role_label.trim() : null,
        parent_summary: mapParentActivitySummary(p.parent_summary),
        related_roles: Array.isArray(relatedRolesRaw) ? relatedRolesRaw.map(mapRelatedRoleSummary) : [],
        max_participants: p.max_participants == null ? null : Number(p.max_participants),
        max_teams: p.max_teams == null ? null : Number(p.max_teams),
        team_size_min: p.team_size_min == null ? null : Number(p.team_size_min),
        team_size_max: p.team_size_max == null ? null : Number(p.team_size_max),
        max_waitlisted_teams: p.max_waitlisted_teams == null ? null : Number(p.max_waitlisted_teams),
        team_grace_seconds: p.team_grace_seconds == null ? null : Number(p.team_grace_seconds),
        team_boundary_effective_at: p.team_boundary_effective_at == null ? null : String(p.team_boundary_effective_at),
        team_boundary_resolved_at: p.team_boundary_resolved_at == null ? null : String(p.team_boundary_resolved_at),
        capacity_unit: p.capacity_unit === 'TEAM' || p.registration_mode === 'TEAM' ? 'TEAM' : 'PERSON',
        confirmed_team_count: Number(p.confirmed_team_count ?? 0),
        waitlisted_team_count: Number(p.waitlisted_team_count ?? 0),
        registered_member_count: Number(p.registered_member_count ?? 0),
        has_waitlist: p.has_waitlist === true,
        waitlist_max: p.waitlist_max == null ? null : Number(p.waitlist_max),
        requires_approval: p.requires_approval === true,
        registration_open: p.registration_open == null ? null : String(p.registration_open),
        registration_close: p.registration_close == null ? null : String(p.registration_close),
        sessions,
    };
}
export type QuestionType = 'text' | 'single_choice' | 'multiple_choice' | 'boolean' | 'url' | 'number';
export interface CreateQuestionPayload { id: string; type: QuestionType; label: string; required: boolean; max_length?: number; options?: string[]; min?: number; max?: number }
export interface CreateActivityPayload {
    org_id: number;
    title: string;
    description?: string;
    category?: string;
    type: string;
    entry_mode?: ActivityEntryMode;
    registration_mode?: ActivityRegistrationMode;
    team_size_min?: number;
    team_size_max?: number;
    max_teams?: number;
    max_waitlisted_teams?: number;
    required_platform_for_competition?: string;
    max_participants?: number;
    has_waitlist?: boolean;
    waitlist_max?: number;
    registration_open?: string;
    registration_close?: string;
    priority_departments?: string[];
    priority_academic_levels?: AcademicLevel[];
    requires_approval?: boolean;
    questionnaire_schema?: { questions: CreateQuestionPayload[] };
    reviewer_emails?: string[];
}

export interface ActivityRegistrationSettingsPayload {
    registration_mode: ActivityRegistrationMode;
    team_size_min: number | null;
    team_size_max: number | null;
    max_teams: number | null;
    max_waitlisted_teams: number | null;
    max_participants: number | null;
    waitlist_max: number | null;
    has_waitlist: boolean;
    requires_approval?: boolean;
    questionnaire_schema?: Record<string, unknown>;
    priority_departments?: string[];
    priority_academic_levels?: AcademicLevel[];
}
export interface CreateSessionPayload { session_date: string; start_time: string; end_time: string; location?: string }
export interface SessionMutationResponse { session_id: number; activity_id: number; status?: string; message?: string }
export interface AttendanceRosterSummary { activity_id: number; activity_title: string; total_sessions: number; total_registered: number; sessions: Array<{ session_number: number; date: string; completed_count: number }> }
export function mapAttendanceRosterSummary(raw: unknown): AttendanceRosterSummary {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const sessions = Array.isArray(p.sessions) ? p.sessions.map((s) => { const x = s as Record<string, unknown>; return { session_number: Number(x.session_number ?? 0), date: String(x.date ?? x.session_date ?? ''), completed_count: Number(x.completed_count ?? 0) }; }) : [];
    return { activity_id: Number(p.activity_id ?? 0), activity_title: String(p.activity_title ?? ''), total_sessions: Number(p.total_sessions ?? sessions.length), total_registered: Number(p.total_registered ?? 0), sessions };
}
export interface RosterStudent { student_number: string; name: string; completed_sessions: number }
export function mapRosterStudents(raw: unknown): RosterStudent[] {
    const p = unwrapApiPayload<unknown>(raw); const a = Array.isArray(p) ? p : [];
    return a.map((v) => { const x = v as Record<string, unknown>; return { student_number: String(x.student_number ?? x.university_id ?? ''), name: String(x.name ?? x.student_name ?? ''), completed_sessions: Number(x.completed_sessions ?? 0) }; });
}
export interface SessionAttendanceStats {
    session_id: number;
    session_number: number;
    session_date: string;
    location?: string;
    activity_id: number;
    activity_name: string;
    total_registered: number;
    total_windows: number;
    completion_stats: { completed_all: number; completed_partial: number; completed_none: number };
    windows: Array<{ window_id: number; window_number: number; opens_at: string; closes_at?: string; is_active: boolean; is_expired: boolean; total_scanned: number; scan_percentage: number }>;
    role_breakdown: RoleAttendanceBreakdown[];
}
export function mapSessionAttendanceStats(raw: unknown): SessionAttendanceStats {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {}; const c = (p.completion_stats ?? {}) as Record<string, unknown>;
    const windows = Array.isArray(p.windows) ? p.windows.map((v) => { const x = v as Record<string, unknown>; return { window_id: Number(x.window_id ?? x.id ?? 0), window_number: Number(x.window_number ?? 0), opens_at: String(x.opens_at ?? ''), closes_at: x.closes_at == null ? undefined : String(x.closes_at), is_active: Boolean(x.is_active), is_expired: Boolean(x.is_expired), total_scanned: Number(x.total_scanned ?? 0), scan_percentage: Number(x.scan_percentage ?? 0) }; }) : [];
    const roleBreakdown = Array.isArray(p.role_breakdown) ? p.role_breakdown.map(mapRoleAttendanceBreakdown) : [];
    return { session_id: Number(p.session_id ?? 0), session_number: Number(p.session_number ?? 0), session_date: String(p.session_date ?? ''), location: p.location == null ? undefined : String(p.location), activity_id: Number(p.activity_id ?? 0), activity_name: String(p.activity_name ?? ''), total_registered: Number(p.total_registered ?? 0), total_windows: Number(p.total_windows ?? windows.length), completion_stats: { completed_all: Number(c.completed_all ?? 0), completed_partial: Number(c.completed_partial ?? 0), completed_none: Number(c.completed_none ?? 0) }, windows, role_breakdown: roleBreakdown };
}
export interface WindowAttendanceStats {
    window_id: number;
    window_number: number;
    opens_at: string;
    closes_at?: string;
    is_active: boolean;
    is_expired: boolean;
    activity_id: number;
    activity_name: string;
    session_number: number;
    total_registered: number;
    total_scanned: number;
    role_breakdown: RoleAttendanceBreakdown[];
    students: Array<{ student_id: number; student_number: string; name: string; activity_id: number; role_label: string | null; scanned: boolean; scanned_at?: string }>;
}
export function mapWindowAttendanceStats(raw: unknown): WindowAttendanceStats {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const students = Array.isArray(p.students) ? p.students.map((v) => { const x = v as Record<string, unknown>; return { student_id: Number(x.student_id ?? 0), student_number: String(x.student_number ?? ''), name: String(x.name ?? x.student_name ?? ''), activity_id: Number(x.activity_id ?? 0), role_label: typeof x.role_label === 'string' && x.role_label.trim() ? x.role_label.trim() : null, scanned: Boolean(x.scanned), scanned_at: x.scanned_at == null ? undefined : String(x.scanned_at) }; }) : [];
    const roleBreakdown = Array.isArray(p.role_breakdown) ? p.role_breakdown.map(mapRoleAttendanceBreakdown) : [];
    return { window_id: Number(p.window_id ?? 0), window_number: Number(p.window_number ?? 0), opens_at: String(p.opens_at ?? ''), closes_at: p.closes_at == null ? undefined : String(p.closes_at), is_active: Boolean(p.is_active), is_expired: Boolean(p.is_expired), activity_id: Number(p.activity_id ?? 0), activity_name: String(p.activity_name ?? ''), session_number: Number(p.session_number ?? 0), total_registered: Number(p.total_registered ?? students.length), total_scanned: Number(p.total_scanned ?? 0), role_breakdown: roleBreakdown, students };
}
export interface AttendanceWindow { id: number; session_id: number; window_number: number; qr_token: string; opens_at: string; closes_at?: string; is_active: boolean; attendance_mode?: string }
export interface CreateAttendanceWindowPayload { is_live: boolean; duration_minutes?: number; opens_at?: string; closes_at?: string; attendance_mode: 'VOLUNTEER' }
export function mapAttendanceWindows(raw: unknown): AttendanceWindow[] {
    const p = unwrapApiPayload<unknown>(raw); return (Array.isArray(p) ? p : []).map((v) => { const x = v as Record<string, unknown>; return { id: Number(x.id ?? 0), session_id: Number(x.session_id ?? 0), window_number: Number(x.window_number ?? 0), qr_token: String(x.qr_token ?? ''), opens_at: String(x.opens_at ?? ''), closes_at: x.closes_at == null ? undefined : String(x.closes_at), is_active: Boolean(x.is_active), attendance_mode: x.attendance_mode == null ? undefined : String(x.attendance_mode) }; });
}
