import {
    mapMyTeam,
    mapStudentTeam,
    mapTeamSettings,
    type MyTeam,
    type StudentTeam,
    type TeamSettings,
} from './team.models.ts';

export type AcademicLevel = 'BACHELOR' | 'MASTER' | 'PHD';
export type PriorityMode = 'NONE' | 'MAJOR' | 'ACADEMIC_LEVEL' | 'COMBINED';

export type ActivityType = 'GENERAL' | 'WORKSHOP' | 'COMPETITION' | 'SEMINAR' | 'VOLUNTEER';
export type ActivityEntryMode = 'REGISTERED' | 'WALK_IN';
export type ActivityRegistrationMode = 'INDIVIDUAL' | 'TEAM';
export type ActivityStatus = 'DRAFT' | 'PUBLISHED' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED' | 'CANCELLED';

export interface ParentActivitySummary {
    id: number;
    title: string;
    description: string | null;
    category: string | null;
    org_id: number;
    org_name: string | null;
    status: ActivityStatus;
}

export interface RelatedRoleSummary {
    id: number;
    role_label: string;
    status: ActivityStatus;
    entry_mode: ActivityEntryMode;
    registration_mode: ActivityRegistrationMode;
    max_participants: number | null;
    max_teams: number | null;
    current_participants: number;
    confirmed_team_count: number;
    has_waitlist: boolean;
    requires_approval: boolean;
    registration_open: string | null;
    registration_close: string | null;
    start_date: string | null;
    end_date: string | null;
    eligible_session_ids: number[];
}

export interface OtherActiveRoleInfo {
    activity_id: number;
    role_label: string;
    user_state: UserRegistrationState;
}

export interface RoleAttendanceBreakdown {
    activity_id: number;
    role_label: string | null;
    total_registered: number;
    total_attended: number;
}

export interface ActivityRolesResponse {
    host_activity_id: number;
    roles: RelatedRoleSummary[];
}

export interface CreateActivityRoleRequest {
    role_label: string;
    host_role_label?: string | null;
    title?: string;
    description?: string | null;
    entry_mode: ActivityEntryMode;
    registration_mode: ActivityRegistrationMode;
    team_size_min: number | null;
    team_size_max: number | null;
    max_teams: number | null;
    max_waitlisted_teams: number | null;
    max_participants: number | null;
    has_waitlist: boolean;
    waitlist_max: number | null;
    requires_approval: boolean;
    questionnaire_schema: Record<string, unknown>;
    reviewer_emails: string[];
    registration_open: string | null;
    registration_close: string | null;
    priority_departments: string[];
    priority_academic_levels: string[];
    required_platform_for_competition: string | null;
    eligible_session_ids: number[] | null;
}

export interface LinkActivityRoleRequest {
    child_activity_id: number;
    role_label: string;
    host_role_label?: string | null;
    eligible_session_ids?: number[] | null;
}

export interface UnlinkActivityRoleResponse {
    unlinked: boolean;
    host_activity_id: number;
    child_activity_id: number;
}

export interface SetSessionRolesRequest {
    applies_to_all_roles: boolean;
    activity_ids: number[];
}

export type UserRegistrationState =
    | 'NOT_REGISTERED'
    | 'REGISTERED'
    | 'WAITLISTED'
    | 'PREVIOUSLY_WITHDRAWN'
    | 'PREVIOUSLY_LEFT_WAITLIST'
    | 'PENDING_APPROVAL'
    | 'PENDING_PRIORITY'
    | 'NOT_SELECTED'
    | 'REJECTED';

export type ActivityRegistrationState =
    | 'REGISTRATION_NOT_STARTED'
    | 'REGISTRATION_OPEN'
    | 'PENDING_APPROVAL'
    | 'CAPACITY_FULL'
    | 'WAITLIST_FULL'
    | 'REGISTRATION_CLOSED'
    | 'ACTIVITY_ENDED'
    | 'NOT_AVAILABLE';

export type QuestionType = 'text' | 'single_choice' | 'multiple_choice' | 'boolean' | 'url' | 'number';

export interface QuestionnaireQuestion {
    id: string;
    type: QuestionType;
    label: string;
    required: boolean;
    max_length?: number;
    options?: string[];
    min?: number;
    max?: number;
}

export interface QuestionnaireSchema {
    questions: QuestionnaireQuestion[];
}

export interface RegistrationApplicationResponse {
    success: boolean;
    message: string;
    registration_id: number;
}

export interface ActivitySummary extends TeamSettings {
    id: number;
    org_id: number;
    org_name: string | null;
    title: string;
    description?: string | null;
    location?: string | null;
    category?: string | null;
    type: ActivityType;
    entry_mode: ActivityEntryMode;
    registration_mode: ActivityRegistrationMode;
    status: ActivityStatus;
    parent_activity_id: number | null;
    role_label: string | null;
    parent_summary: ParentActivitySummary | null;
    related_roles: RelatedRoleSummary[];
    max_participants?: number | null;
    current_participants: number;
    has_waitlist: boolean;
    waitlist_max?: number | null;
    requires_approval?: boolean;
    questionnaire_schema?: QuestionnaireSchema;
    questionnaire_answers?: Record<string, unknown>;
    registration_open?: string | null;
    registration_close?: string | null;
    priority_departments?: string[];
    priority_academic_levels?: AcademicLevel[];
    priority_mode?: PriorityMode;
    allocation_finalized?: boolean;
    priority_finalized_at?: string | null;
    is_priority_activity?: boolean;
    start_date?: string | null;
    end_date?: string | null;
    required_platform_for_competition?: string | null;
    reviewer_emails?: string[];
}

export interface ActivitySession {
    id: number;
    start_time: string;
    end_time: string;
    location?: string | null;
    status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
    applies_to_all_roles: boolean;
    eligible_activity_ids: number[];
}

export interface StampRule {
    id: number;
    name: string;
    description?: string | null;
}

export interface RegistrationStatusActions {
    can_register: boolean;
    can_apply: boolean;
    can_withdraw: boolean;
    can_join_waitlist: boolean;
    can_leave_waitlist: boolean;
}

export interface RegistrationStatusDeadlines {
    withdrawal_deadline?: string | null;
}

export interface StudentRegistrationStatus {
    user_state: UserRegistrationState;
    activity_state: ActivityRegistrationState;
    waitlist_position?: number | null;
    actions: RegistrationStatusActions;
    deadlines: RegistrationStatusDeadlines;
    is_pending?: boolean;
    is_priority_activity?: boolean;
    is_student_priority?: boolean;
    final_position_at?: string | null;
    allocation_finalized?: boolean;
    priority_finalized_at?: string | null;
    is_student_level_priority?: boolean;
    used_member_invite?: boolean;
    /** Team-mode registration state from `GET /activities/{id}/for-student`. */
    team_registration?: MyTeam | null;
    /** Set only while the student is blocked by the organization and NOT_REGISTERED. Free text typed by the president. */
    block_reason?: string | null;
    other_active_role?: OtherActiveRoleInfo | null;
    /** True when an organizer removed this student from the event cluster. */
    cancelled_from_event?: boolean;
}

export interface RegisterForActivityRequest {
    invite?: string;
}

export interface RegistrationResultResponse {
    status: 'REGISTERED' | 'WAITLIST' | 'PENDING_PRIORITY' | string;
    ticket_number: number;
    waitlist_position?: number | null;
    registered_at: string;
    activity_id: number;
    student_id: number;
    message: string;
    is_priority_activity: boolean;
    is_student_priority: boolean;
    final_position_at?: string | null;
    allocation_finalized?: boolean;
    priority_finalized_at?: string | null;
    is_student_level_priority?: boolean;
    used_member_invite: boolean;
}

export interface WithdrawResponse {
    success: boolean;
    message: string;
    registration_id: number;
}

export interface LeaveWaitlistResponse {
    success: boolean;
    message: string;
    waitlist_entry_id: number;
}

export interface PublicParticipant {
    student_name: string;
    student_department?: string | null;
    student_academic_level?: AcademicLevel | null;
    registered_at: string;
}

export interface PublicWaitlistEntry {
    position: number;
    student_name: string;
    student_department?: string | null;
    student_academic_level?: AcademicLevel | null;
    joined_at: string;
    status: 'WAITING' | 'EXPIRED';
}

export interface ActivityParticipantsResponse extends TeamSettings {
    activity_id: number;
    activity_title: string;
    max_participants?: number | null;
    participants: PublicParticipant[];
    participant_count: number;
    is_priority_activity: boolean;
    pending_priority: PublicParticipant[];
    pending_priority_count: number;
    waitlist_enabled: boolean;
    waitlist: PublicWaitlistEntry[];
    waitlist_count: number;
    available_spots?: number | null;
    is_full: boolean;
}

export interface ActivityDetailWithStatus extends ActivitySummary {
    created_at: string;
    updated_at: string;
    sessions: ActivitySession[];
    /** All sessions in a clustered event (including child-only sessions), for the unselected Host overview. */
    cluster_sessions?: ActivitySession[];
    stamp_rules: StampRule[];
    registration_status: StudentRegistrationStatus;
}

export interface ActivityRegistrationInfo {
    id: number;
    student_id: number;
    student_name: string;
    student_university_id: string | null;
    student_department: string;
    student_academic_level?: AcademicLevel | null;
    status: string;
    registered_at: string;
    questionnaire_answers?: Record<string, unknown>;
    used_member_invite: boolean;
}

export interface ActivityWaitlistInfo {
    id: number;
    student_id: number;
    student_name: string;
    student_university_id: string;
    student_department: string;
    student_academic_level?: AcademicLevel | null;
    position: number;
    status: string;
    joined_at: string;
    questionnaire_answers?: Record<string, unknown>;
}

export interface ActivityRegistrationsResponse extends TeamSettings {
    activity_id: number;
    activity_title: string;
    max_participants?: number | null;
    has_waitlist: boolean;
    waitlist_max?: number | null;
    questionnaire_schema?: QuestionnaireSchema;
    registrations: ActivityRegistrationInfo[];
    waitlist_entries: ActivityWaitlistInfo[];
    pending_priority_count: number;
    allocation_finalized: boolean;
    priority_finalized_at: string | null;
    final_position_at: string | null;
    registered_count: number;
    withdrawn_count: number;
    cancelled_count: number;
    waitlist_count: number;
    available_spots?: number | null;
}

export interface ReviewRegistrationRequest {
    is_approved: boolean;
    review_note?: string;
}

export interface ReviewRegistrationResponse {
    success: boolean;
    message: string;
    status: string;
}

export interface ActivityListParams {
    skip?: number;
    limit?: number;
    status?: ActivityStatus;
    org_id?: number;
    include_children?: boolean;
}

export interface ParticipationHistoryActivitySummary {
    activity_id: number;
    parent_activity_id: number | null;
    role_label: string | null;
    activity_title: string;
    activity_status: ActivityStatus;
    registration_status: UserRegistrationState | string;
    start_date: string;
    end_date: string;
    total_sessions: number;
    attended_sessions: number;
    completion_percentage: number;
    type?: ActivityType;
    location?: string | null;
}

export interface ParticipationHistoryResponse {
    total_activities: number;
    activities: ParticipationHistoryActivitySummary[];
}

export interface StudentRegistrationInfo {
    student_id: number;
    id: number;
    activity_id: number;
    activity_title: string;
    status: string;
    final_position_at: string | null;
    allocation_finalized: boolean;
    priority_finalized_at: string | null;
}

export interface MyRegistrationsResponse {
    team_registrations: StudentTeam[];
    registrations: StudentRegistrationInfo[];
    total_registered: number;
    total_waitlisted: number;
    total_pending_priority: number;
}

export function mapMyRegistrationsResponse(raw: unknown): MyRegistrationsResponse {
    const source = asRecord(raw);
    return {
        team_registrations: asArray(source.team_registrations).map(mapStudentTeam),
        registrations: asArray(source.registrations).map((raw) => {
            const item = asRecord(raw);
            return {
                student_id: readNumber(item.student_id),
                id: readNumber(item.id),
                activity_id: readNumber(item.activity_id),
                activity_title: readString(item.activity_title, 'Untitled activity'),
                status: readString(item.status),
                final_position_at: readNullableString(item.final_position_at),
                allocation_finalized: readBoolean(item.allocation_finalized),
                priority_finalized_at: readNullableString(item.priority_finalized_at),
            };
        }),
        total_registered: readNumber(source.total_registered),
        total_waitlisted: readNumber(source.total_waitlisted),
        total_pending_priority: readNumber(source.total_pending_priority),
    };
}

export interface AttendanceWindowDetail {
    window_id: number;
    window_number: number;
    attended: boolean;
    scanned_at?: string | null;
}

export interface AttendanceSessionProgress {
    session_id: number;
    session_number: number;
    session_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    total_windows: number;
    attended_windows: number;
    is_complete: boolean;
    windows: AttendanceWindowDetail[];
}

export interface AttendanceProgressResponse {
    activity_id: number;
    activity_title: string;
    is_competition: boolean;
    required_platform: string | null;
    total_sessions: number;
    completed_sessions: number;
    total_windows: number;
    attended_windows: number;
    sessions: AttendanceSessionProgress[];
    stamp_status?: unknown;
}

export type AttendanceEligibilityStatus =
    | 'ready'
    | 'completed'
    | 'window_closed'
    | 'window_not_open'
    | 'not_enrolled'
    | 'invalid_token'
    | 'unknown';

export interface AttendanceCheckResponse {
    status: AttendanceEligibilityStatus;
    marked_at?: string | null;
    message?: string | null;
}

export interface StandardAttendanceMarkRequest {
    token: string;
}

export interface VolunteerAttendanceMarkRequest {
    type: 'volunteer';
    window_id: number;
    volunteer_id: number;
    token: string;
}

export type AttendanceMarkRequest = StandardAttendanceMarkRequest | VolunteerAttendanceMarkRequest;

export interface AttendanceMarkResponse {
    success: boolean;
    marked_at?: string | null;
    message: string;
    attendance_check_id?: number | null;
    verified_by?: string | null;
    session_number?: number | null;
    window_number?: number | null;
    matched_activity_id: number | null;
    role_label: string | null;
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
    if (typeof value === 'object' && value !== null) {
        return value as UnknownRecord;
    }

    return {};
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

    return readNumber(value);
}

function readBoolean(value: unknown, fallback = false): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

function readStringArray(value: unknown): string[] {
    return asArray(value).filter((item): item is string => typeof item === 'string');
}

function readNumberArray(value: unknown): number[] {
    return asArray(value)
        .map((item) => Number(item))
        .filter((item) => Number.isFinite(item));
}

function readEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
        return value as T;
    }

    return fallback;
}

const ACTIVITY_TYPES = ['GENERAL', 'WORKSHOP', 'COMPETITION', 'SEMINAR', 'VOLUNTEER'] as const;
const ACTIVITY_STATUSES = ['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'ARCHIVED', 'CANCELLED'] as const;
const ACTIVITY_REGISTRATION_MODES = ['INDIVIDUAL', 'TEAM'] as const;
const USER_REGISTRATION_STATES = [
    'NOT_REGISTERED',
    'REGISTERED',
    'WAITLISTED',
    'PREVIOUSLY_WITHDRAWN',
    'PREVIOUSLY_LEFT_WAITLIST',
    'PENDING_APPROVAL',
    'PENDING_PRIORITY',
    'NOT_SELECTED',
    'REJECTED',
] as const;
const ACTIVITY_REGISTRATION_STATES = [
    'REGISTRATION_NOT_STARTED',
    'REGISTRATION_OPEN',
    'PENDING_APPROVAL',
    'CAPACITY_FULL',
    'WAITLIST_FULL',
    'REGISTRATION_CLOSED',
    'ACTIVITY_ENDED',
    'NOT_AVAILABLE',
] as const;
const SESSION_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
const ATTENDANCE_ELIGIBILITY_STATUSES = [
    'ready',
    'completed',
    'window_closed',
    'window_not_open',
    'not_enrolled',
    'invalid_token',
    'unknown',
] as const;

function mapRegistrationStatusActions(raw: unknown): RegistrationStatusActions {
    const source = asRecord(raw);

    return {
        can_register: readBoolean(source.can_register, false),
        can_apply: readBoolean(source.can_apply, false),
        can_withdraw: readBoolean(source.can_withdraw, false),
        can_join_waitlist: readBoolean(source.can_join_waitlist, false),
        can_leave_waitlist: readBoolean(source.can_leave_waitlist, false),
    };
}

function mapRegistrationStatusDeadlines(raw: unknown): RegistrationStatusDeadlines {
    const source = asRecord(raw);

    return {
        withdrawal_deadline: readNullableString(source.withdrawal_deadline),
    };
}

export function mapRegistrationResultResponse(raw: unknown): RegistrationResultResponse {
    const source = asRecord(raw);

    return {
        status: readString(source.status, 'WAITLIST'),
        ticket_number: readNumber(source.ticket_number),
        waitlist_position: readNullableNumber(source.waitlist_position),
        registered_at: readString(source.registered_at),
        activity_id: readNumber(source.activity_id),
        student_id: readNumber(source.student_id),
        message: readString(source.message, 'Registration updated'),
        is_priority_activity: readBoolean(source.is_priority_activity, false),
        is_student_priority: readBoolean(source.is_student_priority, false),
        final_position_at: readNullableString(source.final_position_at),
        allocation_finalized: readBoolean(source.allocation_finalized),
        priority_finalized_at: readNullableString(source.priority_finalized_at),
        is_student_level_priority: readBoolean(source.is_student_level_priority),
        used_member_invite: readBoolean(source.used_member_invite, false),
    };
}

export function mapRegistrationApplicationResponse(raw: unknown): RegistrationApplicationResponse {
    const source = asRecord(raw);
    return {
        success: readBoolean(source.success, false),
        message: readString(source.message, 'Application submitted'),
        registration_id: readNumber(source.registration_id),
    };
}

export function mapWithdrawResponse(raw: unknown): WithdrawResponse {
    const source = asRecord(raw);

    return {
        success: readBoolean(source.success, false),
        message: readString(source.message, 'Withdrawal completed'),
        registration_id: readNumber(source.registration_id),
    };
}

export function mapLeaveWaitlistResponse(raw: unknown): LeaveWaitlistResponse {
    const source = asRecord(raw);

    return {
        success: readBoolean(source.success, false),
        message: readString(source.message, 'Waitlist updated'),
        waitlist_entry_id: readNumber(source.waitlist_entry_id),
    };
}

export function mapParentActivitySummary(raw: unknown): ParentActivitySummary | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return null;
    }

    const source = asRecord(raw);
    if (!source.id) {
        return null;
    }

    return {
        id: readNumber(source.id),
        title: readString(source.title, 'Untitled Activity'),
        description: readNullableString(source.description),
        category: readNullableString(source.category),
        org_id: readNumber(source.org_id),
        org_name: readNullableString(source.org_name),
        status: readEnum(source.status, ACTIVITY_STATUSES, 'PUBLISHED'),
    };
}

export function mapRelatedRoleSummary(raw: unknown): RelatedRoleSummary {
    const source = asRecord(raw);

    return {
        id: readNumber(source.id),
        role_label: readString(source.role_label, 'Participant'),
        status: readEnum(source.status, ACTIVITY_STATUSES, 'DRAFT'),
        entry_mode: readEnum(source.entry_mode, ['REGISTERED', 'WALK_IN'] as const, 'REGISTERED'),
        registration_mode: readEnum(source.registration_mode, ACTIVITY_REGISTRATION_MODES, 'INDIVIDUAL'),
        max_participants: readNullableNumber(source.max_participants),
        max_teams: readNullableNumber(source.max_teams),
        current_participants: readNumber(source.current_participants),
        confirmed_team_count: readNumber(source.confirmed_team_count),
        has_waitlist: readBoolean(source.has_waitlist, false),
        requires_approval: readBoolean(source.requires_approval, false),
        registration_open: readNullableString(source.registration_open),
        registration_close: readNullableString(source.registration_close),
        start_date: readNullableString(source.start_date),
        end_date: readNullableString(source.end_date),
        eligible_session_ids: readNumberArray(source.eligible_session_ids),
    };
}

export function mapOtherActiveRoleInfo(raw: unknown): OtherActiveRoleInfo | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return null;
    }

    const source = asRecord(raw);
    const activityId = readNumber(source.activity_id);
    if (activityId <= 0) {
        return null;
    }

    return {
        activity_id: activityId,
        role_label: readString(source.role_label, 'Participant'),
        user_state: readEnum(source.user_state, USER_REGISTRATION_STATES, 'NOT_REGISTERED'),
    };
}

export function mapRoleAttendanceBreakdown(raw: unknown): RoleAttendanceBreakdown {
    const source = asRecord(raw);

    return {
        activity_id: readNumber(source.activity_id),
        role_label: readNullableString(source.role_label),
        total_registered: readNumber(source.total_registered),
        total_attended: readNumber(source.total_attended),
    };
}

export function mapActivityRolesResponse(raw: unknown): ActivityRolesResponse {
    const source = asRecord(raw);

    return {
        host_activity_id: readNumber(source.host_activity_id),
        roles: asArray(source.roles).map(mapRelatedRoleSummary),
    };
}

export function mapUnlinkActivityRoleResponse(raw: unknown): UnlinkActivityRoleResponse {
    const source = asRecord(raw);

    return {
        unlinked: readBoolean(source.unlinked, false),
        host_activity_id: readNumber(source.host_activity_id),
        child_activity_id: readNumber(source.child_activity_id),
    };
}

export function mapStudentRegistrationStatus(raw: unknown): StudentRegistrationStatus {
    const source = asRecord(raw);

    return {
        user_state: readEnum(source.user_state, USER_REGISTRATION_STATES, 'NOT_REGISTERED'),
        activity_state: readEnum(source.activity_state, ACTIVITY_REGISTRATION_STATES, 'NOT_AVAILABLE'),
        waitlist_position: readNullableNumber(source.waitlist_position),
        actions: mapRegistrationStatusActions(source.actions),
        deadlines: mapRegistrationStatusDeadlines(source.deadlines),
        is_pending: readBoolean(source.is_pending, false),
        is_priority_activity: readBoolean(source.is_priority_activity, false),
        is_student_priority: readBoolean(source.is_student_priority, false),
        final_position_at: readNullableString(source.final_position_at),
        allocation_finalized: readBoolean(source.allocation_finalized),
        priority_finalized_at: readNullableString(source.priority_finalized_at),
        is_student_level_priority: readBoolean(source.is_student_level_priority),
        used_member_invite: readBoolean(source.used_member_invite, false),
        team_registration: source.team_registration && typeof source.team_registration === 'object'
            ? mapMyTeam(source.team_registration)
            : null,
        block_reason: readNullableString(source.block_reason)?.trim() || null,
        other_active_role: mapOtherActiveRoleInfo(source.other_active_role),
        cancelled_from_event: readBoolean(source.cancelled_from_event, false),
    };
}

function mapActivitySession(raw: unknown): ActivitySession {
    const source = asRecord(raw);

    return {
        id: readNumber(source.id),
        start_time: readString(source.start_time),
        end_time: readString(source.end_time),
        location: readNullableString(source.location),
        status: readEnum(source.status, SESSION_STATUSES, 'SCHEDULED'),
        applies_to_all_roles: readBoolean(source.applies_to_all_roles, true),
        eligible_activity_ids: readNumberArray(source.eligible_activity_ids),
    };
}

function mapStampRule(raw: unknown): StampRule {
    const source = asRecord(raw);

    return {
        id: readNumber(source.id),
        name: readString(source.name, 'Stamp Rule'),
        description: readNullableString(source.description),
    };
}

function mapPublicParticipant(raw: unknown): PublicParticipant {
    const source = asRecord(raw);

    return {
        student_name: readString(source.student_name, 'Unknown Student'),
        student_department: readNullableString(source.student_department),
        student_academic_level: readAcademicLevel(source.student_academic_level),
        registered_at: readString(source.registered_at),
    };
}

function mapPublicWaitlistEntry(raw: unknown): PublicWaitlistEntry {
    const source = asRecord(raw);
    const status = readEnum(source.status, ['WAITING', 'EXPIRED'] as const, 'WAITING');

    return {
        position: readNumber(source.position),
        student_name: readString(source.student_name, 'Unknown Student'),
        student_department: readNullableString(source.student_department),
        student_academic_level: readAcademicLevel(source.student_academic_level),
        joined_at: readString(source.joined_at),
        status,
    };
}

function mapAttendanceWindowDetail(raw: unknown): AttendanceWindowDetail {
    const source = asRecord(raw);

    return {
        window_id: readNumber(source.window_id),
        window_number: readNumber(source.window_number),
        attended: readBoolean(source.attended, false),
        scanned_at: readNullableString(source.scanned_at),
    };
}

function mapAttendanceSessionProgress(raw: unknown): AttendanceSessionProgress {
    const source = asRecord(raw);

    return {
        session_id: readNumber(source.session_id),
        session_number: readNumber(source.session_number),
        session_date: readNullableString(source.session_date),
        start_time: readNullableString(source.start_time),
        end_time: readNullableString(source.end_time),
        total_windows: readNumber(source.total_windows),
        attended_windows: readNumber(source.attended_windows),
        is_complete: readBoolean(source.is_complete, false),
        windows: asArray(source.windows).map(mapAttendanceWindowDetail),
    };
}

export function mapParticipationHistoryActivitySummary(raw: unknown): ParticipationHistoryActivitySummary {
    const source = asRecord(raw);

    return {
        activity_id: readNumber(source.activity_id),
        parent_activity_id: readNullableNumber(source.parent_activity_id),
        role_label: readNullableString(source.role_label)?.trim() || null,
        activity_title: readString(source.activity_title, 'Untitled Activity'),
        activity_status: readEnum(source.activity_status, ACTIVITY_STATUSES, 'PUBLISHED'),
        registration_status: readString(source.registration_status, 'REGISTERED'),
        start_date: readString(source.start_date),
        end_date: readString(source.end_date),
        total_sessions: readNumber(source.total_sessions),
        attended_sessions: readNumber(source.attended_sessions),
        completion_percentage: readNumber(source.completion_percentage),
        type: readEnum(source.type, ACTIVITY_TYPES, 'GENERAL'),
        location: readNullableString(source.location),
    };
}

export function mapParticipationHistoryResponse(raw: unknown): ParticipationHistoryResponse {
    const source = asRecord(raw);

    return {
        total_activities: readNumber(source.total_activities),
        activities: asArray(source.activities).map(mapParticipationHistoryActivitySummary),
    };
}

export function mapAttendanceProgressResponse(raw: unknown): AttendanceProgressResponse {
    const source = asRecord(raw);
    const summary = asRecord(source.summary);

    return {
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Activity Progress'),
        is_competition: readBoolean(source.is_competition, false),
        required_platform: readNullableString(source.required_platform),
        total_sessions: readNumber(summary.total_sessions, readNumber(source.total_sessions)),
        completed_sessions: readNumber(summary.completed_sessions, readNumber(source.completed_sessions)),
        total_windows: readNumber(summary.total_windows, readNumber(source.total_windows)),
        attended_windows: readNumber(summary.attended_windows, readNumber(source.attended_windows)),
        sessions: asArray(source.sessions).map(mapAttendanceSessionProgress),
        stamp_status: source.stamp_status,
    };
}

export function mapAttendanceCheckResponse(raw: unknown): AttendanceCheckResponse {
    const source = asRecord(raw);

    return {
        status: readEnum(source.status, ATTENDANCE_ELIGIBILITY_STATUSES, 'unknown'),
        marked_at: readNullableString(source.marked_at),
        message: readNullableString(source.message) ?? readNullableString(source.detail),
    };
}

export function mapAttendanceMarkResponse(raw: unknown): AttendanceMarkResponse {
    const source = asRecord(raw);

    return {
        success: readBoolean(source.success, true),
        marked_at: readNullableString(source.marked_at),
        message:
            readNullableString(source.message) ??
            readNullableString(source.detail) ??
            'Attendance marked successfully',
        attendance_check_id: readNullableNumber(source.attendance_check_id),
        verified_by: readNullableString(source.verified_by),
        session_number: readNullableNumber(source.session_number),
        window_number: readNullableNumber(source.window_number),
        matched_activity_id: readNullableNumber(source.matched_activity_id),
        role_label: readNullableString(source.role_label)?.trim() || null,
    };
}

export function mapActivitySummary(raw: unknown): ActivitySummary {
    const source = asRecord(raw);

    return {
        ...mapTeamSettings(source),
        id: readNumber(source.id),
        org_id: readNumber(source.org_id),
        org_name: readNullableString(source.org_name),
        title: readString(source.title, 'Untitled Activity'),
        description: readNullableString(source.description),
        location: readNullableString(source.location),
        category: readNullableString(source.category),
        type: readEnum(source.type, ACTIVITY_TYPES, 'GENERAL'),
        entry_mode: readEnum(source.entry_mode, ['REGISTERED', 'WALK_IN'] as const, 'REGISTERED'),
        registration_mode: readEnum(source.registration_mode, ACTIVITY_REGISTRATION_MODES, 'INDIVIDUAL'),
        status: readEnum(source.status, ACTIVITY_STATUSES, 'DRAFT'),
        parent_activity_id: readNullableNumber(source.parent_activity_id),
        role_label: readNullableString(source.role_label)?.trim() || null,
        parent_summary: mapParentActivitySummary(source.parent_summary),
        related_roles: asArray(source.related_roles).map(mapRelatedRoleSummary),
        max_participants: readNullableNumber(source.max_participants),
        current_participants: readNumber(source.current_participants),
        has_waitlist: readBoolean(source.has_waitlist, false),
        waitlist_max: readNullableNumber(source.waitlist_max),
        requires_approval: readBoolean(source.requires_approval, false),
        questionnaire_schema: source.questionnaire_schema as QuestionnaireSchema | undefined,
        questionnaire_answers: source.questionnaire_answers as Record<string, unknown> | undefined,
        registration_open: readNullableString(source.registration_open),
        registration_close: readNullableString(source.registration_close),
        priority_departments: readStringArray(source.priority_departments),
        priority_academic_levels: readStringArray(source.priority_academic_levels).filter(
            (level): level is AcademicLevel => ['BACHELOR', 'MASTER', 'PHD'].includes(level),
        ),
        priority_mode: readEnum(source.priority_mode, ['NONE', 'MAJOR', 'ACADEMIC_LEVEL', 'COMBINED'] as const, 'NONE'),
        allocation_finalized: readBoolean(source.allocation_finalized),
        priority_finalized_at: readNullableString(source.priority_finalized_at),
        is_priority_activity: readBoolean(source.is_priority_activity, false),
        start_date: readNullableString(source.start_date),
        end_date: readNullableString(source.end_date),
        required_platform_for_competition: readNullableString(source.required_platform_for_competition),
        reviewer_emails: readStringArray(source.reviewer_emails),
    };
}

/**
 * Canonical error code from an activity API error body. Accepts the nested
 * `{ details: { error_code | code } }` envelope and flat `{ error_code | code }`
 * bodies used across activity and attendance endpoints.
 */
export function extractActivityErrorCode(data: unknown): string {
    const body = asRecord(data);
    const nested = asRecord(body.details);
    const detailObject = typeof body.detail === 'object' && body.detail !== null
        ? asRecord(body.detail)
        : {};
    const candidates = [
        nested.error_code,
        nested.code,
        detailObject.error_code,
        detailObject.code,
        body.error_code,
        body.code,
    ];
    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate) {
            return candidate;
        }
    }
    return '';
}

/** Merge top-level error fields (e.g. overlap counts) with nested `details`. */
export function extractActivityErrorDetails(data: unknown): Record<string, unknown> {
    const body = asRecord(data);
    const nested = typeof body.details === 'object' && body.details !== null
        ? asRecord(body.details)
        : {};
    const detailObject = typeof body.detail === 'object' && body.detail !== null
        ? asRecord(body.detail)
        : {};
    return { ...body, ...detailObject, ...nested };
}

export function extractActivityErrorMessage(error: unknown, fallback = 'Request failed'): string {
    const failure = asRecord(error);
    const body = asRecord(failure.data);
    const detail = body.detail;
    if (typeof detail === 'string' && detail.trim()) {
        return detail.trim();
    }
    if (Array.isArray(detail)) {
        const parts = detail
            .map((item) => {
                const entry = asRecord(item);
                const messageText = readString(entry.msg).trim() || readString(entry.message).trim();
                if (!messageText) return '';
                const location = Array.isArray(entry.loc)
                    ? entry.loc
                        .filter((part) => typeof part === 'string' || typeof part === 'number')
                        .map((part) => String(part))
                        .filter((part) => part && part !== 'body' && part !== 'query' && part !== 'path')
                    : [];
                return location.length ? `${location.join('.')}: ${messageText}` : messageText;
            })
            .filter(Boolean);
        if (parts.length) {
            return parts.join('; ');
        }
    }
    if (detail && typeof detail === 'object') {
        const detailRecord = asRecord(detail);
        const detailMessage = readString(detailRecord.msg).trim() || readString(detailRecord.message).trim();
        if (detailMessage) {
            return detailMessage;
        }
    }
    const message = body.message;
    if (typeof message === 'string' && message.trim()) {
        return message.trim();
    }
    if (typeof failure.message === 'string' && failure.message.trim()) {
        return failure.message;
    }
    return fallback;
}

/** Discovery must not convert corrupted records to harmless-looking empty history. */
export function mapDiscoveryActivitySummary(raw: unknown): ActivitySummary {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid activity discovery response.');
    const s = raw as Record<string, unknown>;
    // Keep this list limited to fields the backend list endpoint always guarantees.
    // `current_participants` is not part of ActivityResponse and must not be required.
    if (!Number.isSafeInteger(s.id) || Number(s.id) <= 0 || !Number.isSafeInteger(s.org_id) || Number(s.org_id) <= 0 ||
        typeof s.org_name !== 'string' ||
        typeof s.title !== 'string' || !ACTIVITY_STATUSES.includes(s.status as ActivityStatus) || !ACTIVITY_TYPES.includes(s.type as ActivityType) ||
        typeof s.has_waitlist !== 'boolean') {
        throw new Error('Invalid activity discovery response.');
    }
    return mapActivitySummary(raw);
}

export function mapActivityDetailWithStatus(raw: unknown): ActivityDetailWithStatus {
    const source = asRecord(raw);
    const summary = mapActivitySummary(source);

    return {
        ...summary,
        created_at: readString(source.created_at),
        updated_at: readString(source.updated_at),
        sessions: asArray(source.sessions).map(mapActivitySession),
        cluster_sessions: asArray(source.cluster_sessions).map(mapActivitySession),
        stamp_rules: asArray(source.stamp_rules).map(mapStampRule),
        registration_status: mapStudentRegistrationStatus(source.registration_status),
    };
}

export function mapActivityParticipantsResponse(raw: unknown): ActivityParticipantsResponse {
    const source = asRecord(raw);

    return {
        ...mapTeamSettings(source),
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Participants'),
        max_participants: readNullableNumber(source.max_participants),
        participants: asArray(source.participants).map(mapPublicParticipant),
        participant_count: readNumber(source.participant_count),
        is_priority_activity: readBoolean(source.is_priority_activity, false),
        pending_priority: asArray(source.pending_priority).map(mapPublicParticipant),
        pending_priority_count: readNumber(source.pending_priority_count),
        waitlist_enabled: readBoolean(source.waitlist_enabled, false),
        waitlist: asArray(source.waitlist).map(mapPublicWaitlistEntry),
        waitlist_count: readNumber(source.waitlist_count),
        available_spots: readNullableNumber(source.available_spots),
        is_full: readBoolean(source.is_full, false),
    };
}

function readAcademicLevel(value: unknown): AcademicLevel | null {
    return typeof value === 'string' && ['BACHELOR', 'MASTER', 'PHD'].includes(value)
        ? value as AcademicLevel : null;
}

export function mapRegistrationInfo(raw: unknown): ActivityRegistrationInfo {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        student_id: readNumber(source.student_id),
        student_name: readString(source.student_name),
        student_university_id: readNullableString(source.student_university_id),
        student_department: readString(source.student_department),
        student_academic_level: readAcademicLevel(source.student_academic_level),
        status: readString(source.status),
        registered_at: readString(source.registered_at),
        questionnaire_answers: source.questionnaire_answers as Record<string, unknown> | undefined,
        used_member_invite: readBoolean(source.used_member_invite, false),
    };
}

export function mapWaitlistInfo(raw: unknown): ActivityWaitlistInfo {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        student_id: readNumber(source.student_id),
        student_name: readString(source.student_name),
        student_university_id: readString(source.student_university_id),
        student_department: readString(source.student_department),
        student_academic_level: readAcademicLevel(source.student_academic_level),
        position: readNumber(source.position),
        status: readString(source.status),
        joined_at: readString(source.joined_at),
        questionnaire_answers: source.questionnaire_answers as Record<string, unknown> | undefined,
    };
}

export function mapActivityRegistrationsResponse(raw: unknown): ActivityRegistrationsResponse {
    const source = asRecord(raw);
    return {
        ...mapTeamSettings(source),
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, ''),
        max_participants: readNullableNumber(source.max_participants),
        has_waitlist: readBoolean(source.has_waitlist, false),
        waitlist_max: readNullableNumber(source.waitlist_max),
        questionnaire_schema: source.questionnaire_schema as QuestionnaireSchema | undefined,
        registrations: asArray(source.registrations).map(mapRegistrationInfo),
        waitlist_entries: asArray(source.waitlist_entries).map(mapWaitlistInfo),
        pending_priority_count: readNumber(source.pending_priority_count),
        allocation_finalized: readBoolean(source.allocation_finalized),
        priority_finalized_at: readNullableString(source.priority_finalized_at),
        final_position_at: readNullableString(source.final_position_at),
        registered_count: readNumber(source.registered_count),
        withdrawn_count: readNumber(source.withdrawn_count),
        cancelled_count: readNumber(source.cancelled_count),
        waitlist_count: readNumber(source.waitlist_count),
        available_spots: readNullableNumber(source.available_spots),
    };
}

export function mapReviewRegistrationResponse(raw: unknown): ReviewRegistrationResponse {
    const source = asRecord(raw);
    return {
        success: readBoolean(source.success, false),
        message: readString(source.message, ''),
        status: readString(source.status, ''),
    };
}

export function unwrapApiPayload<T>(raw: unknown): T {
    if (Array.isArray(raw)) {
        return raw as T;
    }

    const source = asRecord(raw);

    if ('data' in source) {
        return source.data as T;
    }

    if ('result' in source) {
        return source.result as T;
    }

    if ('results' in source) {
        return source.results as T;
    }

    if ('item' in source) {
        return source.item as T;
    }

    return raw as T;
}

export interface CompetitionResult {
    rank: number;
    score: number;
    time_taken: number;
    handle: string;
    avatar_url: string | null;
    student_id: number;
    student_name: string;
    student_department: string;
}

export interface CompetitionLeaderboardResponse {
    activity_id: number;
    activity_title: string;
    platform: string;
    total_participants: number;
    results: CompetitionResult[];
}

export function mapCompetitionResult(raw: any): CompetitionResult {
    return {
        rank: Number(raw?.rank) || 0,
        score: Number(raw?.score) || 0,
        time_taken: Number(raw?.time_taken) || 0,
        handle: String(raw?.handle || ''),
        avatar_url: raw?.avatar_url ? String(raw.avatar_url) : null,
        student_id: Number(raw?.student_id) || 0,
        student_name: String(raw?.student_name || ''),
        student_department: String(raw?.student_department || '')
    };
}

export function mapCompetitionLeaderboardResponse(raw: any): CompetitionLeaderboardResponse {
    return {
        activity_id: Number(raw?.activity_id) || 0,
        activity_title: String(raw?.activity_title || ''),
        platform: String(raw?.platform || ''),
        total_participants: Number(raw?.total_participants) || 0,
        results: Array.isArray(raw?.results) ? raw.results.map(mapCompetitionResult) : []
    };
}
