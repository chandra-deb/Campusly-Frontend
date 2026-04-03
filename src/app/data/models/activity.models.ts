import {
    asArray,
    asRecord,
    readBoolean,
    readEnum,
    readNumber,
    readNumberArray,
    readNullableNumber,
    readNullableString,
    readString,
    readStringArray,
    unwrapApiPayload,
} from '@/app/data/models/model.utils';

export type ActivityType = 'GENERAL' | 'COMPETITION' | 'WORKSHOP' | 'SEMINAR' | 'VOLUNTEER';
export type ActivityStatus =
    | 'DRAFT'
    | 'PUBLISHED'
    | 'ACTIVE'
    | 'COMPLETED'
    | 'ARCHIVED'
    | 'CANCELLED';
export type RegistrationStatus =
    | 'PENDING_APPROVAL'
    | 'REGISTERED'
    | 'REJECTED'
    | 'WITHDRAWN'
    | 'CANCELLED';
export type UserRegistrationState =
    | 'NOT_REGISTERED'
    | 'PENDING_APPROVAL'
    | 'REGISTERED'
    | 'WAITLISTED'
    | 'REJECTED'
    | 'PREVIOUSLY_WITHDRAWN'
    | 'PREVIOUSLY_LEFT_WAITLIST';
export type ActivityRegistrationState =
    | 'REGISTRATION_NOT_STARTED'
    | 'REGISTRATION_OPEN'
    | 'REGISTRATION_CLOSED'
    | 'CAPACITY_FULL'
    | 'WAITLIST_FULL'
    | 'ACTIVITY_ENDED'
    | 'NOT_AVAILABLE';
export type AttendanceMode = 'STATIC_QR' | 'VOLUNTEER';
export type StampRuleType = 'SESSION_RANGE' | 'ALL_SESSIONS' | 'PER_SESSION' | 'MANUAL';
export type WaitlistStatus = 'WAITING' | 'PROMOTED' | 'EXPIRED' | 'CANCELLED';
export type QuestionnaireQuestionType =
    | 'text'
    | 'long_text'
    | 'single_choice'
    | 'multi_choice'
    | 'number'
    | 'boolean';
export type TeamStatus =
    | 'FORMING'
    | 'PENDING_APPROVAL'
    | 'WAITLISTED'
    | 'APPROVED'
    | 'REJECTED'
    | 'CANCELLED';
export type TeamMemberStatus = 'COMPLETED' | 'LEFT';
export type AttendanceEligibilityStatus =
    | 'ready'
    | 'completed'
    | 'window_closed'
    | 'window_not_open'
    | 'not_enrolled'
    | 'invalid_token'
    | 'unknown';

const ACTIVITY_TYPES = ['GENERAL', 'COMPETITION', 'WORKSHOP', 'SEMINAR', 'VOLUNTEER'] as const;
const ACTIVITY_STATUSES = [
    'DRAFT',
    'PUBLISHED',
    'ACTIVE',
    'COMPLETED',
    'ARCHIVED',
    'CANCELLED',
] as const;
const REGISTRATION_STATUSES = [
    'PENDING_APPROVAL',
    'REGISTERED',
    'REJECTED',
    'WITHDRAWN',
    'CANCELLED',
] as const;
const USER_REGISTRATION_STATES = [
    'NOT_REGISTERED',
    'PENDING_APPROVAL',
    'REGISTERED',
    'WAITLISTED',
    'REJECTED',
    'PREVIOUSLY_WITHDRAWN',
    'PREVIOUSLY_LEFT_WAITLIST',
] as const;
const ACTIVITY_REGISTRATION_STATES = [
    'REGISTRATION_NOT_STARTED',
    'REGISTRATION_OPEN',
    'REGISTRATION_CLOSED',
    'CAPACITY_FULL',
    'WAITLIST_FULL',
    'ACTIVITY_ENDED',
    'NOT_AVAILABLE',
] as const;
const ATTENDANCE_MODES = ['STATIC_QR', 'VOLUNTEER'] as const;
const STAMP_RULE_TYPES = ['SESSION_RANGE', 'ALL_SESSIONS', 'PER_SESSION', 'MANUAL'] as const;
const WAITLIST_STATUSES = ['WAITING', 'PROMOTED', 'EXPIRED', 'CANCELLED'] as const;
const QUESTIONNAIRE_QUESTION_TYPES = [
    'text',
    'long_text',
    'single_choice',
    'multi_choice',
    'number',
    'boolean',
] as const;
const TEAM_STATUSES = [
    'FORMING',
    'PENDING_APPROVAL',
    'WAITLISTED',
    'APPROVED',
    'REJECTED',
    'CANCELLED',
] as const;
const TEAM_MEMBER_STATUSES = ['COMPLETED', 'LEFT'] as const;
const ATTENDANCE_ELIGIBILITY_STATUSES = [
    'ready',
    'completed',
    'window_closed',
    'window_not_open',
    'not_enrolled',
    'invalid_token',
    'unknown',
] as const;

export interface ActivitySummary {
    id: number;
    org_id: number;
    created_by: string;
    title: string;
    description: string | null;
    category: string | null;
    type: ActivityType;
    max_participants: number | null;
    has_waitlist: boolean;
    waitlist_max: number | null;
    registration_open: string | null;
    registration_close: string | null;
    start_date: string | null;
    end_date: string | null;
    status: ActivityStatus;
    created_at: string;
    updated_at: string;
    published_at: string | null;
    priority_departments: string[];
    is_priority_activity: boolean;
    current_participants: number;
}

export interface ActivityOrganizationInfo {
    id: number;
    name: string;
    description: string | null;
    logo_url: string | null;
    is_active: boolean;
}

export interface ActivitySession {
    id: number;
    activity_id: number;
    session_number: number;
    session_date: string;
    location: string | null;
    start_time: string;
    end_time: string;
    status: string;
    created_at: string;
}

export interface StampRule {
    id: number;
    activity_id: number;
    rule_type: StampRuleType;
    name: string;
    description: string | null;
    required_sessions: number | null;
    from_session_number: number | null;
    to_session_number: number | null;
    dependent_on_rule_id: number | null;
    display_order: number;
    created_at: string;
}

export interface RegistrationStatusActions {
    can_register: boolean;
    can_withdraw: boolean;
    can_join_waitlist: boolean;
    can_leave_waitlist: boolean;
}

export interface RegistrationStatusDeadlines {
    withdrawal_deadline: string | null;
}

export interface StudentRegistrationStatus {
    user_state: UserRegistrationState;
    activity_state: ActivityRegistrationState;
    waitlist_position: number | null;
    actions: RegistrationStatusActions;
    deadlines: RegistrationStatusDeadlines;
    is_pending: boolean;
    is_priority_activity: boolean;
    is_student_priority: boolean;
    final_position_at: string | null;
}

export interface ActivityDetail extends ActivitySummary {
    sessions: ActivitySession[];
    stamp_rules: StampRule[];
}

export interface ActivityDetailWithStatus extends ActivityDetail {
    registration_status: StudentRegistrationStatus | null;
}

export interface ActivityListParams {
    skip?: number;
    limit?: number;
    status?: ActivityStatus;
    org_id?: number;
}

export interface ActivityCreateRequest {
    org_id: number;
    title: string;
    description?: string | null;
    category?: string | null;
    type: ActivityType;
    max_participants?: number | null;
    has_waitlist?: boolean;
    waitlist_max?: number | null;
    registration_open?: string | null;
    registration_close?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    priority_departments?: string[];
}

export interface ActivitySessionCreateRequest {
    session_date: string;
    start_time: string;
    end_time: string;
    location?: string | null;
}

export interface ActivitySessionUpdateRequest extends ActivitySessionCreateRequest {}

export interface StampRuleCreateRequest {
    rule_type: StampRuleType;
    name: string;
    description?: string | null;
    required_sessions?: number | null;
    from_session_number?: number | null;
    to_session_number?: number | null;
    dependent_on_rule_id?: number | null;
}

export interface QuestionnaireQuestion {
    id: string;
    label: string;
    type: QuestionnaireQuestionType;
    required: boolean;
    help_text: string | null;
    options: string[] | null;
    min_length: number | null;
    max_length: number | null;
    min_value: number | null;
    max_value: number | null;
}

export interface TrackQuestionnaireSchema {
    title: string | null;
    description: string | null;
    questions: QuestionnaireQuestion[];
}

export interface RegistrationTrack {
    id: number;
    activity_id: number;
    name: string;
    description: string | null;
    display_order: number;
    is_active: boolean;
    requires_approval: boolean;
    max_participants: number | null;
    has_waitlist: boolean;
    waitlist_max: number | null;
    questionnaire_schema: TrackQuestionnaireSchema;
    team_mode_enabled: boolean;
    team_size_min: number | null;
    team_size_max: number | null;
    team_questions_schema: TrackQuestionnaireSchema;
    member_questions_schema: TrackQuestionnaireSchema;
    created_at: string;
    updated_at: string;
}

export interface RegistrationTrackCreateRequest {
    name: string;
    description?: string | null;
    display_order?: number;
    is_active?: boolean;
    requires_approval?: boolean;
    max_participants?: number | null;
    has_waitlist?: boolean;
    waitlist_max?: number | null;
    questionnaire_schema?: TrackQuestionnaireSchema | null;
    team_mode_enabled?: boolean;
    team_size_min?: number | null;
    team_size_max?: number | null;
    team_questions_schema?: TrackQuestionnaireSchema | null;
    member_questions_schema?: TrackQuestionnaireSchema | null;
}

export interface RegistrationTrackUpdateRequest {
    name?: string | null;
    description?: string | null;
    display_order?: number | null;
    is_active?: boolean | null;
    requires_approval?: boolean | null;
    max_participants?: number | null;
    has_waitlist?: boolean | null;
    waitlist_max?: number | null;
    questionnaire_schema?: TrackQuestionnaireSchema | null;
    team_mode_enabled?: boolean | null;
    team_size_min?: number | null;
    team_size_max?: number | null;
    team_questions_schema?: TrackQuestionnaireSchema | null;
    member_questions_schema?: TrackQuestionnaireSchema | null;
}

export interface RegisterForTrackRequest {
    track_id: number;
    answers?: Record<string, unknown>;
}

export interface UpdatePendingAnswersRequest {
    answers?: Record<string, unknown>;
}

export interface RegistrationResultResponse {
    status: 'REGISTERED' | 'WAITLIST' | 'PENDING_PRIORITY' | string;
    ticket_number: number;
    waitlist_position: number | null;
    registered_at: string;
    activity_id: number;
    student_id: number;
    message: string;
    is_priority_activity: boolean;
    is_student_priority: boolean;
    final_position_at: string | null;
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
    student_department: string | null;
    registered_at: string;
}

export interface PublicWaitlistEntry {
    position: number;
    student_name: string;
    student_department: string | null;
    joined_at: string;
}

export interface ActivityParticipantsResponse {
    activity_id: number;
    activity_title: string;
    max_participants: number | null;
    participants: PublicParticipant[];
    participant_count: number;
    waitlist_enabled: boolean;
    waitlist: PublicWaitlistEntry[];
    waitlist_count: number;
    available_spots: number | null;
    is_full: boolean;
}

export interface RegistrationItem {
    id: number;
    activity_id: number;
    student_id: number;
    track_id: number | null;
    track_name: string | null;
    status: RegistrationStatus;
    registered_at: string;
    withdrawn_at: string | null;
    cancelled_at: string | null;
    cancellation_reason: string | null;
    questionnaire_answers: Record<string, unknown> | null;
    used_member_invite: boolean;
    activity_title: string | null;
    activity_status: ActivityStatus | null;
    activity_start_date: string | null;
    activity_end_date: string | null;
}

export interface WaitlistItem {
    id: number;
    activity_id: number;
    student_id: number;
    position: number;
    status: WaitlistStatus;
    joined_at: string;
    promoted_at: string | null;
    activity_title: string | null;
    activity_status: ActivityStatus | null;
}

export interface MyRegistrationsResponse {
    registrations: RegistrationItem[];
    waitlist_entries: WaitlistItem[];
    total_registered: number;
    total_waitlisted: number;
}

export interface ParticipationHistoryActivitySummary {
    activity_id: number;
    activity_title: string;
    activity_status: ActivityStatus;
    registration_status: RegistrationStatus | string;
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

export interface AttendanceWindowDetail {
    window_id: number;
    window_number: number;
    attended: boolean;
    scanned_at: string | null;
}

export interface AttendanceSessionProgress {
    session_id: number;
    session_number: number;
    session_date: string | null;
    start_time: string | null;
    end_time: string | null;
    total_windows: number;
    attended_windows: number;
    is_complete: boolean;
    windows: AttendanceWindowDetail[];
}

export interface StudentRuleStatus {
    rule_id: number;
    rule_name: string;
    rule_type: string;
    is_eligible: boolean;
    reason: string;
    eligible_session_numbers: number[] | null;
}

export interface StudentStampStatus {
    has_rules: boolean;
    total_stamps_earned: number;
    total_stamps_pending: number;
    general_stamp_eligible: boolean;
    general_stamp_issued: boolean;
    general_stamp_id: number | null;
    general_stamp_rule_name: string | null;
    general_stamp_earned_on: string | null;
    per_session_stamps_eligible: number;
    per_session_stamps_issued: number;
    per_session_stamps_pending: number;
    rules: StudentRuleStatus[];
}

export interface AttendanceProgressResponse {
    activity_id: number;
    activity_title: string;
    total_sessions: number;
    completed_sessions: number;
    total_windows: number;
    attended_windows: number;
    sessions: AttendanceSessionProgress[];
    stamp_status: StudentStampStatus | null;
}

export interface AttendanceCheckResponse {
    status: AttendanceEligibilityStatus;
    marked_at: string | null;
    message: string | null;
}

export interface StandardAttendanceMarkRequest {
    token: string;
}

export interface VolunteerAttendanceMarkRequest {
    token: string;
    type: 'volunteer';
    window_id: number;
    volunteer_id: number;
}

export type AttendanceMarkRequest = StandardAttendanceMarkRequest | VolunteerAttendanceMarkRequest;

export interface AttendanceMarkResponse {
    success: boolean;
    marked_at: string | null;
    message: string;
    verified_by: string | null;
}

export interface AttendanceWindowSummary {
    id: number;
    session_id: number;
    window_number: number;
    qr_token: string;
    opens_at: string;
    closes_at: string;
    is_active: boolean;
    attendance_mode: AttendanceMode;
    created_at: string;
}

export interface AttendanceWindowCreateRequest {
    opens_at?: string | null;
    closes_at?: string | null;
    is_live?: boolean;
    duration_minutes?: number | null;
    attendance_mode?: AttendanceMode;
}

export interface WindowSummary {
    window_id: number;
    window_number: number;
    opens_at: string;
    closes_at: string;
    is_active: boolean;
    is_expired: boolean;
    total_scanned: number;
    scan_percentage: number;
}

export interface SessionCompletionStats {
    completed_all_windows: number;
    completed_some_windows: number;
    completed_no_windows: number;
}

export interface SessionAttendanceStatsResponse {
    session_id: number;
    session_number: number;
    session_date: string;
    location: string | null;
    start_time: string;
    end_time: string;
    activity_id: number;
    activity_name: string;
    total_registered: number;
    total_windows: number;
    completion_stats: SessionCompletionStats;
    windows: WindowSummary[];
}

export interface StudentScanStatus {
    student_id: number;
    student_number: string;
    name: string;
    scanned: boolean;
    scanned_at: string | null;
}

export interface WindowAttendanceStatsResponse {
    window_id: number;
    window_number: number;
    opens_at: string;
    closes_at: string;
    is_active: boolean;
    is_expired: boolean;
    activity_id: number;
    activity_name: string;
    session_number: number;
    total_registered: number;
    total_scanned: number;
    students: StudentScanStatus[];
}

export interface ActivityRegistrationInfo {
    id: number;
    student_id: number;
    student_name: string;
    student_university_id: string | null;
    student_department: string;
    track_id: number | null;
    track_name: string | null;
    status: RegistrationStatus;
    registered_at: string;
    withdrawn_at: string | null;
    cancelled_at: string | null;
    cancellation_reason: string | null;
    questionnaire_answers: Record<string, unknown> | null;
    used_member_invite: boolean;
}

export interface ActivityWaitlistInfo {
    id: number;
    student_id: number;
    student_name: string;
    student_university_id: string;
    student_department: string;
    position: number;
    status: WaitlistStatus;
    joined_at: string;
}

export interface ActivityRegistrationsResponse {
    activity_id: number;
    activity_title: string;
    max_participants: number | null;
    has_waitlist: boolean;
    waitlist_max: number | null;
    registrations: ActivityRegistrationInfo[];
    waitlist_entries: ActivityWaitlistInfo[];
    registered_count: number;
    withdrawn_count: number;
    cancelled_count: number;
    waitlist_count: number;
    available_spots: number | null;
}

export interface CancelRegistrationRequest {
    reason: string;
}

export interface CancelRegistrationResponse {
    success: boolean;
    message: string;
}

export interface PendingRegistrationInfo {
    registration_id: number;
    activity_id: number;
    track_id: number;
    track_name: string;
    student_id: number;
    student_name: string;
    student_university_id: string | null;
    student_department: string;
    submitted_at: string;
    answers: Record<string, unknown>;
}

export interface PendingRegistrationsResponse {
    activity_id: number;
    track_id: number | null;
    total_pending: number;
    items: PendingRegistrationInfo[];
}

export interface ApprovePendingRegistrationRequest {
    note?: string | null;
}

export interface RejectPendingRegistrationRequest {
    reason: string;
}

export interface MemberInviteInfoResponse {
    has_invite: boolean;
    invite_token: string | null;
    invite_url: string | null;
    created_at: string | null;
    usage_count: number;
}

export interface MemberInviteResponse {
    invite_token: string;
    invite_url: string;
    created_at: string;
    message: string | null;
}

export interface MemberInviteRevokeResponse {
    success: boolean;
    message: string;
}

export interface StampRuleEligibility {
    rule_id: number;
    rule_name: string;
    rule_type: string;
    rule_description: string | null;
    is_eligible: boolean;
    reason: string;
    eligible_session_numbers: number[] | null;
}

export interface StudentStampEligibility {
    student_id: number;
    student_name: string;
    registration_status: string;
    all_rules_evaluated: StampRuleEligibility[];
    general_stamp_status: string;
    general_stamp_id: number | null;
    general_stamp_rule_id: number | null;
    general_eligible_rules: number[];
    per_session_stamp_status: string;
    per_session_stamps_issued_count: number;
    per_session_stamps_pending_count: number;
    per_session_rule_id: number | null;
    per_session_eligible_sessions: number[];
}

export interface ActivityStampEligibilityResponse {
    activity_id: number;
    activity_name: string;
    total_registered: number;
    stamp_rules: StampRuleEligibility[];
    students: StudentStampEligibility[];
    general_stamps_issued: number;
    general_stamps_pending: number;
    per_session_stamps_issued: number;
    per_session_stamps_pending: number;
}

export interface StudentSearchResult {
    student_id: number;
    university_id: string;
    name: string;
    department: string;
    year: number;
}

export interface StudentSearchResponse {
    query: string;
    results: StudentSearchResult[];
    total: number;
}

export interface VolunteerInfo {
    volunteer_id: number;
    student_id: number;
    university_student_id: string;
    name: string;
    is_active: boolean;
    is_on_shift: boolean;
    shift_started_at: string | null;
    total_scans: number;
}

export interface VolunteerListResponse {
    session_id: number;
    session_number: number;
    activity_title: string;
    volunteers: VolunteerInfo[];
}

export interface AssignVolunteersRequest {
    student_ids: number[];
}

export interface ActiveWindowInfo {
    id: number;
    window_number: number;
    opens_at: string;
    closes_at: string;
}

export interface StartShiftResponse {
    assignment_id: number;
    student_id: number;
    secret_key: string;
    session_id: number;
    session_number: number;
    activity_title: string;
    active_windows: ActiveWindowInfo[];
    server_time: number;
    device_warning: string | null;
}

export interface ShiftStatsInfo {
    duration_minutes: number | null;
    total_scans: number;
}

export interface EndShiftResponse {
    message: string;
    stats: ShiftStatsInfo;
}

export interface VolunteerScanResponse {
    student_name: string;
    university_student_id: string;
    scanned_at: string;
    window_number: number;
}

export interface VolunteerScansListResponse {
    scans: VolunteerScanResponse[];
    total_count: number;
    has_more: boolean;
    server_time: string;
}

export interface VolunteerShiftStatusResponse {
    volunteer_id: number;
    session_id: number;
    session_number: number;
    activity_title: string;
    is_on_shift: boolean;
    shift_started_at: string | null;
    shift_duration_minutes: number | null;
    total_scans: number;
    scans_last_minute: number;
    active_window_count: number;
}

export interface TimeSyncCheckRequest {
    client_timestamp: number;
}

export interface TimeSyncInfo {
    server_time: number;
    drift_seconds: number;
    is_synced: boolean;
    warning: string | null;
    hint: string | null;
}

export interface VolunteerStatsResponse {
    student_id: number;
    name: string;
    scans_count: number;
    first_scan_at: string | null;
    last_scan_at: string | null;
    windows_worked: number[];
}

export interface SessionVolunteerStatsResponse {
    session_id: number;
    session_number: number;
    activity_title: string;
    total_volunteer_scans: number;
    volunteers: VolunteerStatsResponse[];
}

export interface SessionVolunteerSummary {
    session_id: number;
    session_number: number;
    volunteer_count: number;
    total_scans: number;
}

export interface ActivityVolunteerSummaryResponse {
    activity_id: number;
    activity_title: string;
    sessions: SessionVolunteerSummary[];
    total_volunteer_scans: number;
}

export interface VolunteerWindowInfo {
    id: number;
    starts_at: string;
    ends_at: string;
}

export interface VolunteerHomeWindowResponse {
    status: 'ready' | 'upcoming' | 'none';
    session_id: number | null;
    student_id: number | null;
    activity_title: string | null;
    org_name: string | null;
    session_number: number | null;
    window: VolunteerWindowInfo | null;
    message: string | null;
}

export interface TeamMember {
    id: number;
    team_id: number;
    student_id: number;
    student_name: string | null;
    student_university_id: string | null;
    student_department: string | null;
    status: TeamMemberStatus;
    answers: Record<string, unknown> | null;
    answers_submitted_at: string | null;
    joined_at: string;
}

export interface Team {
    id: number;
    activity_id: number;
    track_id: number;
    track_name: string | null;
    leader_student_id: number;
    leader_name: string | null;
    leader_university_id: string | null;
    leader_department: string | null;
    team_name: string;
    join_token: string | null;
    status: TeamStatus;
    team_answers: Record<string, unknown> | null;
    team_answers_submitted_at: string | null;
    submitted_at: string | null;
    reviewed_by: string | null;
    reviewed_at: string | null;
    review_note: string | null;
    created_at: string;
    updated_at: string;
    total_members_including_leader: number;
    members: TeamMember[];
}

export interface TeamListResponse {
    activity_id: number;
    total: number;
    items: Team[];
}

export interface TeamCreateRequest {
    track_id: number;
    team_name: string;
    team_answers?: Record<string, unknown>;
}

export interface TeamJoinRequest {
    join_token: string;
    answers?: Record<string, unknown>;
}

export interface TeamJoinResponse {
    success: boolean;
    message: string;
    team_id: number;
    member: TeamMember;
}

export interface TeamAnswersUpdateRequest {
    answers?: Record<string, unknown>;
}

export interface TeamMemberAnswersUpdateRequest {
    answers?: Record<string, unknown>;
}

export interface ApproveTeamRequest {
    note?: string | null;
}

export interface RejectTeamRequest {
    reason: string;
}

function mapRegistrationStatusActions(raw: unknown): RegistrationStatusActions {
    const source = asRecord(raw);
    return {
        can_register: readBoolean(source.can_register),
        can_withdraw: readBoolean(source.can_withdraw),
        can_join_waitlist: readBoolean(source.can_join_waitlist),
        can_leave_waitlist: readBoolean(source.can_leave_waitlist),
    };
}

function mapRegistrationStatusDeadlines(raw: unknown): RegistrationStatusDeadlines {
    const source = asRecord(raw);
    return {
        withdrawal_deadline: readNullableString(source.withdrawal_deadline),
    };
}

function mapStudentRegistrationStatus(raw: unknown): StudentRegistrationStatus | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }

    const source = asRecord(raw);
    return {
        user_state: readEnum(source.user_state, USER_REGISTRATION_STATES, 'NOT_REGISTERED'),
        activity_state: readEnum(source.activity_state, ACTIVITY_REGISTRATION_STATES, 'NOT_AVAILABLE'),
        waitlist_position: readNullableNumber(source.waitlist_position),
        actions: mapRegistrationStatusActions(source.actions),
        deadlines: mapRegistrationStatusDeadlines(source.deadlines),
        is_pending: readBoolean(source.is_pending),
        is_priority_activity: readBoolean(source.is_priority_activity),
        is_student_priority: readBoolean(source.is_student_priority),
        final_position_at: readNullableString(source.final_position_at),
    };
}

function mapLooseObject(raw: unknown): Record<string, unknown> | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }

    return asRecord(raw);
}

function mapQuestionnaireQuestion(raw: unknown): QuestionnaireQuestion {
    const source = asRecord(raw);
    return {
        id: readString(source.id),
        label: readString(source.label, 'Question'),
        type: readEnum(source.type, QUESTIONNAIRE_QUESTION_TYPES, 'text'),
        required: readBoolean(source.required),
        help_text: readNullableString(source.help_text),
        options: source.options ? readStringArray(source.options) : null,
        min_length: readNullableNumber(source.min_length),
        max_length: readNullableNumber(source.max_length),
        min_value: readNullableNumber(source.min_value),
        max_value: readNullableNumber(source.max_value),
    };
}

function mapTrackQuestionnaireSchema(raw: unknown): TrackQuestionnaireSchema {
    const source = mapLooseObject(raw) ?? {};
    return {
        title: readNullableString(source.title),
        description: readNullableString(source.description),
        questions: asArray(source.questions).map(mapQuestionnaireQuestion),
    };
}

export function mapActivitySession(raw: unknown): ActivitySession {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        activity_id: readNumber(source.activity_id),
        session_number: readNumber(source.session_number),
        session_date: readString(source.session_date),
        location: readNullableString(source.location),
        start_time: readString(source.start_time),
        end_time: readString(source.end_time),
        status: readString(source.status, 'SCHEDULED'),
        created_at: readString(source.created_at),
    };
}

export function mapStampRule(raw: unknown): StampRule {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        activity_id: readNumber(source.activity_id),
        rule_type: readEnum(source.rule_type, STAMP_RULE_TYPES, 'MANUAL'),
        name: readString(source.name, 'Stamp Rule'),
        description: readNullableString(source.description),
        required_sessions: readNullableNumber(source.required_sessions),
        from_session_number: readNullableNumber(source.from_session_number),
        to_session_number: readNullableNumber(source.to_session_number),
        dependent_on_rule_id: readNullableNumber(source.dependent_on_rule_id),
        display_order: readNumber(source.display_order),
        created_at: readString(source.created_at),
    };
}

export function mapActivitySummary(raw: unknown): ActivitySummary {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        org_id: readNumber(source.org_id),
        created_by: readString(source.created_by),
        title: readString(source.title, 'Untitled Activity'),
        description: readNullableString(source.description),
        category: readNullableString(source.category),
        type: readEnum(source.type, ACTIVITY_TYPES, 'GENERAL'),
        max_participants: readNullableNumber(source.max_participants),
        has_waitlist: readBoolean(source.has_waitlist),
        waitlist_max: readNullableNumber(source.waitlist_max),
        registration_open: readNullableString(source.registration_open),
        registration_close: readNullableString(source.registration_close),
        start_date: readNullableString(source.start_date),
        end_date: readNullableString(source.end_date),
        status: readEnum(source.status, ACTIVITY_STATUSES, 'DRAFT'),
        created_at: readString(source.created_at),
        updated_at: readString(source.updated_at),
        published_at: readNullableString(source.published_at),
        priority_departments: readStringArray(source.priority_departments),
        is_priority_activity: readBoolean(source.is_priority_activity),
        current_participants: readNumber(source.current_participants),
    };
}

export function mapActivityOrganizationInfo(raw: unknown): ActivityOrganizationInfo {
    const source = asRecord(unwrapApiPayload<unknown>(raw));

    return {
        id: readNumber(source.id),
        name: readString(source.name, 'Organization'),
        description: readNullableString(source.description),
        logo_url: readNullableString(source.logo_url),
        is_active: readBoolean(source.is_active, true),
    };
}

export function mapActivityDetail(raw: unknown): ActivityDetail {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        ...mapActivitySummary(source),
        sessions: asArray(source.sessions).map(mapActivitySession),
        stamp_rules: asArray(source.stamp_rules).map(mapStampRule),
    };
}

export function mapActivityDetailWithStatus(raw: unknown): ActivityDetailWithStatus {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        ...mapActivityDetail(source),
        registration_status: mapStudentRegistrationStatus(source.registration_status),
    };
}

function mapPublicParticipant(raw: unknown): PublicParticipant {
    const source = asRecord(raw);
    return {
        student_name: readString(source.student_name, 'Unknown Student'),
        student_department: readNullableString(source.student_department),
        registered_at: readString(source.registered_at),
    };
}

function mapPublicWaitlistEntry(raw: unknown): PublicWaitlistEntry {
    const source = asRecord(raw);
    return {
        position: readNumber(source.position),
        student_name: readString(source.student_name, 'Unknown Student'),
        student_department: readNullableString(source.student_department),
        joined_at: readString(source.joined_at),
    };
}

export function mapActivityParticipantsResponse(raw: unknown): ActivityParticipantsResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Participants'),
        max_participants: readNullableNumber(source.max_participants),
        participants: asArray(source.participants).map(mapPublicParticipant),
        participant_count: readNumber(source.participant_count),
        waitlist_enabled: readBoolean(source.waitlist_enabled),
        waitlist: asArray(source.waitlist).map(mapPublicWaitlistEntry),
        waitlist_count: readNumber(source.waitlist_count),
        available_spots: readNullableNumber(source.available_spots),
        is_full: readBoolean(source.is_full),
    };
}

function mapRegistrationItem(raw: unknown): RegistrationItem {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        activity_id: readNumber(source.activity_id),
        student_id: readNumber(source.student_id),
        track_id: readNullableNumber(source.track_id),
        track_name: readNullableString(source.track_name),
        status: readEnum(source.status, REGISTRATION_STATUSES, 'REGISTERED'),
        registered_at: readString(source.registered_at),
        withdrawn_at: readNullableString(source.withdrawn_at),
        cancelled_at: readNullableString(source.cancelled_at),
        cancellation_reason: readNullableString(source.cancellation_reason),
        questionnaire_answers: mapLooseObject(source.questionnaire_answers),
        used_member_invite: readBoolean(source.used_member_invite),
        activity_title: readNullableString(source.activity_title),
        activity_status: source.activity_status
            ? readEnum(source.activity_status, ACTIVITY_STATUSES, 'PUBLISHED')
            : null,
        activity_start_date: readNullableString(source.activity_start_date),
        activity_end_date: readNullableString(source.activity_end_date),
    };
}

function mapWaitlistItem(raw: unknown): WaitlistItem {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        activity_id: readNumber(source.activity_id),
        student_id: readNumber(source.student_id),
        position: readNumber(source.position),
        status: readEnum(source.status, WAITLIST_STATUSES, 'WAITING'),
        joined_at: readString(source.joined_at),
        promoted_at: readNullableString(source.promoted_at),
        activity_title: readNullableString(source.activity_title),
        activity_status: source.activity_status
            ? readEnum(source.activity_status, ACTIVITY_STATUSES, 'PUBLISHED')
            : null,
    };
}

export function mapMyRegistrationsResponse(raw: unknown): MyRegistrationsResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        registrations: asArray(source.registrations).map(mapRegistrationItem),
        waitlist_entries: asArray(source.waitlist_entries).map(mapWaitlistItem),
        total_registered: readNumber(source.total_registered),
        total_waitlisted: readNumber(source.total_waitlisted),
    };
}

function mapParticipationHistoryItem(raw: unknown): ParticipationHistoryActivitySummary {
    const source = asRecord(raw);
    return {
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Untitled Activity'),
        activity_status: readEnum(source.activity_status, ACTIVITY_STATUSES, 'PUBLISHED'),
        registration_status: readString(source.registration_status, 'REGISTERED'),
        start_date: readString(source.start_date),
        end_date: readString(source.end_date),
        total_sessions: readNumber(source.total_sessions),
        attended_sessions: readNumber(source.attended_sessions),
        completion_percentage: readNumber(source.completion_percentage),
        type: source.type ? readEnum(source.type, ACTIVITY_TYPES, 'GENERAL') : undefined,
        location: readNullableString(source.location),
    };
}

export function mapParticipationHistoryResponse(raw: unknown): ParticipationHistoryResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        total_activities: readNumber(source.total_activities),
        activities: asArray(source.activities).map(mapParticipationHistoryItem),
    };
}

function mapAttendanceWindowDetail(raw: unknown): AttendanceWindowDetail {
    const source = asRecord(raw);
    return {
        window_id: readNumber(source.window_id),
        window_number: readNumber(source.window_number),
        attended: readBoolean(source.attended),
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
        is_complete: readBoolean(source.is_complete),
        windows: asArray(source.windows).map(mapAttendanceWindowDetail),
    };
}

function mapStudentRuleStatus(raw: unknown): StudentRuleStatus {
    const source = asRecord(raw);
    return {
        rule_id: readNumber(source.rule_id),
        rule_name: readString(source.rule_name, 'Rule'),
        rule_type: readString(source.rule_type),
        is_eligible: readBoolean(source.is_eligible),
        reason: readString(source.reason),
        eligible_session_numbers: source.eligible_session_numbers
            ? readNumberArray(source.eligible_session_numbers)
            : null,
    };
}

function mapStudentStampStatus(raw: unknown): StudentStampStatus | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }

    const source = asRecord(raw);
    return {
        has_rules: readBoolean(source.has_rules),
        total_stamps_earned: readNumber(source.total_stamps_earned),
        total_stamps_pending: readNumber(source.total_stamps_pending),
        general_stamp_eligible: readBoolean(source.general_stamp_eligible),
        general_stamp_issued: readBoolean(source.general_stamp_issued),
        general_stamp_id: readNullableNumber(source.general_stamp_id),
        general_stamp_rule_name: readNullableString(source.general_stamp_rule_name),
        general_stamp_earned_on: readNullableString(source.general_stamp_earned_on),
        per_session_stamps_eligible: readNumber(source.per_session_stamps_eligible),
        per_session_stamps_issued: readNumber(source.per_session_stamps_issued),
        per_session_stamps_pending: readNumber(source.per_session_stamps_pending),
        rules: asArray(source.rules).map(mapStudentRuleStatus),
    };
}

export function mapAttendanceProgressResponse(raw: unknown): AttendanceProgressResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    const summary = asRecord(source.summary);
    return {
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Activity Progress'),
        total_sessions: readNumber(summary.total_sessions),
        completed_sessions: readNumber(summary.completed_sessions),
        total_windows: readNumber(summary.total_windows),
        attended_windows: readNumber(summary.attended_windows),
        sessions: asArray(source.sessions).map(mapAttendanceSessionProgress),
        stamp_status: mapStudentStampStatus(source.stamp_status),
    };
}

export function mapAttendanceCheckResponse(raw: unknown): AttendanceCheckResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        status: readEnum(source.status, ATTENDANCE_ELIGIBILITY_STATUSES, 'unknown'),
        marked_at: readNullableString(source.marked_at),
        message: readNullableString(source.message),
    };
}

export function mapAttendanceMarkResponse(raw: unknown): AttendanceMarkResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        success: readBoolean(source.success, true),
        marked_at: readNullableString(source.marked_at),
        message: readString(source.message, 'Attendance marked successfully!'),
        verified_by: readNullableString(source.verified_by),
    };
}

export function mapRegistrationResultResponse(raw: unknown): RegistrationResultResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        status: readString(source.status, 'WAITLIST'),
        ticket_number: readNumber(source.ticket_number),
        waitlist_position: readNullableNumber(source.waitlist_position),
        registered_at: readString(source.registered_at),
        activity_id: readNumber(source.activity_id),
        student_id: readNumber(source.student_id),
        message: readString(source.message, 'Registration updated'),
        is_priority_activity: readBoolean(source.is_priority_activity),
        is_student_priority: readBoolean(source.is_student_priority),
        final_position_at: readNullableString(source.final_position_at),
        used_member_invite: readBoolean(source.used_member_invite),
    };
}

export function mapWithdrawResponse(raw: unknown): WithdrawResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        success: readBoolean(source.success, true),
        message: readString(source.message, 'Successfully withdrawn from activity'),
        registration_id: readNumber(source.registration_id),
    };
}

export function mapLeaveWaitlistResponse(raw: unknown): LeaveWaitlistResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        success: readBoolean(source.success, true),
        message: readString(source.message, 'Successfully left the waitlist'),
        waitlist_entry_id: readNumber(source.waitlist_entry_id || source.id),
    };
}

export function mapAttendanceWindowSummary(raw: unknown): AttendanceWindowSummary {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        session_id: readNumber(source.session_id),
        window_number: readNumber(source.window_number),
        qr_token: readString(source.qr_token),
        opens_at: readString(source.opens_at),
        closes_at: readString(source.closes_at),
        is_active: readBoolean(source.is_active),
        attendance_mode: readEnum(source.attendance_mode, ATTENDANCE_MODES, 'STATIC_QR'),
        created_at: readString(source.created_at),
    };
}

function mapWindowSummary(raw: unknown): WindowSummary {
    const source = asRecord(raw);
    return {
        window_id: readNumber(source.window_id),
        window_number: readNumber(source.window_number),
        opens_at: readString(source.opens_at),
        closes_at: readString(source.closes_at),
        is_active: readBoolean(source.is_active),
        is_expired: readBoolean(source.is_expired),
        total_scanned: readNumber(source.total_scanned),
        scan_percentage: readNumber(source.scan_percentage),
    };
}

function mapSessionCompletionStats(raw: unknown): SessionCompletionStats {
    const source = asRecord(raw);
    return {
        completed_all_windows: readNumber(source.completed_all_windows),
        completed_some_windows: readNumber(source.completed_some_windows),
        completed_no_windows: readNumber(source.completed_no_windows),
    };
}

export function mapSessionAttendanceStatsResponse(raw: unknown): SessionAttendanceStatsResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        session_id: readNumber(source.session_id),
        session_number: readNumber(source.session_number),
        session_date: readString(source.session_date),
        location: readNullableString(source.location),
        start_time: readString(source.start_time),
        end_time: readString(source.end_time),
        activity_id: readNumber(source.activity_id),
        activity_name: readString(source.activity_name, 'Activity'),
        total_registered: readNumber(source.total_registered),
        total_windows: readNumber(source.total_windows),
        completion_stats: mapSessionCompletionStats(source.completion_stats),
        windows: asArray(source.windows).map(mapWindowSummary),
    };
}

function mapStudentScanStatus(raw: unknown): StudentScanStatus {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        student_number: readString(source.student_number),
        name: readString(source.name, 'Unknown Student'),
        scanned: readBoolean(source.scanned),
        scanned_at: readNullableString(source.scanned_at),
    };
}

export function mapWindowAttendanceStatsResponse(raw: unknown): WindowAttendanceStatsResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        window_id: readNumber(source.window_id),
        window_number: readNumber(source.window_number),
        opens_at: readString(source.opens_at),
        closes_at: readString(source.closes_at),
        is_active: readBoolean(source.is_active),
        is_expired: readBoolean(source.is_expired),
        activity_id: readNumber(source.activity_id),
        activity_name: readString(source.activity_name, 'Activity'),
        session_number: readNumber(source.session_number),
        total_registered: readNumber(source.total_registered),
        total_scanned: readNumber(source.total_scanned),
        students: asArray(source.students).map(mapStudentScanStatus),
    };
}

function mapActivityRegistrationInfo(raw: unknown): ActivityRegistrationInfo {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        student_id: readNumber(source.student_id),
        student_name: readString(source.student_name, 'Unknown Student'),
        student_university_id: readNullableString(source.student_university_id),
        student_department: readString(source.student_department),
        track_id: readNullableNumber(source.track_id),
        track_name: readNullableString(source.track_name),
        status: readEnum(source.status, REGISTRATION_STATUSES, 'REGISTERED'),
        registered_at: readString(source.registered_at),
        withdrawn_at: readNullableString(source.withdrawn_at),
        cancelled_at: readNullableString(source.cancelled_at),
        cancellation_reason: readNullableString(source.cancellation_reason),
        questionnaire_answers: mapLooseObject(source.questionnaire_answers),
        used_member_invite: readBoolean(source.used_member_invite),
    };
}

function mapActivityWaitlistInfo(raw: unknown): ActivityWaitlistInfo {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        student_id: readNumber(source.student_id),
        student_name: readString(source.student_name, 'Unknown Student'),
        student_university_id: readString(source.student_university_id),
        student_department: readString(source.student_department),
        position: readNumber(source.position),
        status: readEnum(source.status, WAITLIST_STATUSES, 'WAITING'),
        joined_at: readString(source.joined_at),
    };
}

export function mapActivityRegistrationsResponse(raw: unknown): ActivityRegistrationsResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Activity'),
        max_participants: readNullableNumber(source.max_participants),
        has_waitlist: readBoolean(source.has_waitlist),
        waitlist_max: readNullableNumber(source.waitlist_max),
        registrations: asArray(source.registrations).map(mapActivityRegistrationInfo),
        waitlist_entries: asArray(source.waitlist_entries).map(mapActivityWaitlistInfo),
        registered_count: readNumber(source.registered_count),
        withdrawn_count: readNumber(source.withdrawn_count),
        cancelled_count: readNumber(source.cancelled_count),
        waitlist_count: readNumber(source.waitlist_count),
        available_spots: readNullableNumber(source.available_spots),
    };
}

export function mapCancelRegistrationResponse(raw: unknown): CancelRegistrationResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        success: readBoolean(source.success, true),
        message: readString(source.message, 'Registration cancelled'),
    };
}

function mapPendingRegistrationInfo(raw: unknown): PendingRegistrationInfo {
    const source = asRecord(raw);
    return {
        registration_id: readNumber(source.registration_id),
        activity_id: readNumber(source.activity_id),
        track_id: readNumber(source.track_id),
        track_name: readString(source.track_name, 'Track'),
        student_id: readNumber(source.student_id),
        student_name: readString(source.student_name, 'Unknown Student'),
        student_university_id: readNullableString(source.student_university_id),
        student_department: readString(source.student_department),
        submitted_at: readString(source.submitted_at),
        answers: mapLooseObject(source.answers) ?? {},
    };
}

export function mapPendingRegistrationsResponse(raw: unknown): PendingRegistrationsResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        activity_id: readNumber(source.activity_id),
        track_id: readNullableNumber(source.track_id),
        total_pending: readNumber(source.total_pending),
        items: asArray(source.items).map(mapPendingRegistrationInfo),
    };
}

export function mapRegistrationTrack(raw: unknown): RegistrationTrack {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        activity_id: readNumber(source.activity_id),
        name: readString(source.name, 'Track'),
        description: readNullableString(source.description),
        display_order: readNumber(source.display_order, 1),
        is_active: readBoolean(source.is_active, true),
        requires_approval: readBoolean(source.requires_approval),
        max_participants: readNullableNumber(source.max_participants),
        has_waitlist: readBoolean(source.has_waitlist),
        waitlist_max: readNullableNumber(source.waitlist_max),
        questionnaire_schema: mapTrackQuestionnaireSchema(source.questionnaire_schema),
        team_mode_enabled: readBoolean(source.team_mode_enabled),
        team_size_min: readNullableNumber(source.team_size_min),
        team_size_max: readNullableNumber(source.team_size_max),
        team_questions_schema: mapTrackQuestionnaireSchema(source.team_questions_schema),
        member_questions_schema: mapTrackQuestionnaireSchema(source.member_questions_schema),
        created_at: readString(source.created_at),
        updated_at: readString(source.updated_at),
    };
}

function mapTeamMember(raw: unknown): TeamMember {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        team_id: readNumber(source.team_id),
        student_id: readNumber(source.student_id),
        student_name: readNullableString(source.student_name),
        student_university_id: readNullableString(source.student_university_id),
        student_department: readNullableString(source.student_department),
        status: readEnum(source.status, TEAM_MEMBER_STATUSES, 'COMPLETED'),
        answers: mapLooseObject(source.answers),
        answers_submitted_at: readNullableString(source.answers_submitted_at),
        joined_at: readString(source.joined_at),
    };
}

export function mapTeam(raw: unknown): Team {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        activity_id: readNumber(source.activity_id),
        track_id: readNumber(source.track_id),
        track_name: readNullableString(source.track_name),
        leader_student_id: readNumber(source.leader_student_id),
        leader_name: readNullableString(source.leader_name),
        leader_university_id: readNullableString(source.leader_university_id),
        leader_department: readNullableString(source.leader_department),
        team_name: readString(source.team_name, 'Team'),
        join_token: readNullableString(source.join_token),
        status: readEnum(source.status, TEAM_STATUSES, 'FORMING'),
        team_answers: mapLooseObject(source.team_answers),
        team_answers_submitted_at: readNullableString(source.team_answers_submitted_at),
        submitted_at: readNullableString(source.submitted_at),
        reviewed_by: readNullableString(source.reviewed_by),
        reviewed_at: readNullableString(source.reviewed_at),
        review_note: readNullableString(source.review_note),
        created_at: readString(source.created_at),
        updated_at: readString(source.updated_at),
        total_members_including_leader: readNumber(source.total_members_including_leader, 1),
        members: asArray(source.members).map(mapTeamMember),
    };
}

export function mapTeamListResponse(raw: unknown): TeamListResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        activity_id: readNumber(source.activity_id),
        total: readNumber(source.total),
        items: asArray(source.items).map(mapTeam),
    };
}

export function mapTeamJoinResponse(raw: unknown): TeamJoinResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        success: readBoolean(source.success, true),
        message: readString(source.message, 'Joined team'),
        team_id: readNumber(source.team_id),
        member: mapTeamMember(source.member),
    };
}

export function mapMemberInviteInfoResponse(raw: unknown): MemberInviteInfoResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        has_invite: readBoolean(source.has_invite),
        invite_token: readNullableString(source.invite_token),
        invite_url: readNullableString(source.invite_url),
        created_at: readNullableString(source.created_at),
        usage_count: readNumber(source.usage_count),
    };
}

export function mapMemberInviteResponse(raw: unknown): MemberInviteResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        invite_token: readString(source.invite_token),
        invite_url: readString(source.invite_url),
        created_at: readString(source.created_at),
        message: readNullableString(source.message),
    };
}

export function mapMemberInviteRevokeResponse(raw: unknown): MemberInviteRevokeResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        success: readBoolean(source.success, true),
        message: readString(source.message, 'Invite revoked'),
    };
}

function mapStampRuleEligibility(raw: unknown): StampRuleEligibility {
    const source = asRecord(raw);
    return {
        rule_id: readNumber(source.rule_id),
        rule_name: readString(source.rule_name, 'Rule'),
        rule_type: readString(source.rule_type),
        rule_description: readNullableString(source.rule_description),
        is_eligible: readBoolean(source.is_eligible),
        reason: readString(source.reason),
        eligible_session_numbers: source.eligible_session_numbers
            ? readNumberArray(source.eligible_session_numbers)
            : null,
    };
}

function mapStudentStampEligibility(raw: unknown): StudentStampEligibility {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        student_name: readString(source.student_name, 'Unknown Student'),
        registration_status: readString(source.registration_status),
        all_rules_evaluated: asArray(source.all_rules_evaluated).map(mapStampRuleEligibility),
        general_stamp_status: readString(source.general_stamp_status),
        general_stamp_id: readNullableNumber(source.general_stamp_id),
        general_stamp_rule_id: readNullableNumber(source.general_stamp_rule_id),
        general_eligible_rules: readNumberArray(source.general_eligible_rules),
        per_session_stamp_status: readString(source.per_session_stamp_status),
        per_session_stamps_issued_count: readNumber(source.per_session_stamps_issued_count),
        per_session_stamps_pending_count: readNumber(source.per_session_stamps_pending_count),
        per_session_rule_id: readNullableNumber(source.per_session_rule_id),
        per_session_eligible_sessions: readNumberArray(source.per_session_eligible_sessions),
    };
}

export function mapActivityStampEligibilityResponse(raw: unknown): ActivityStampEligibilityResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        activity_id: readNumber(source.activity_id),
        activity_name: readString(source.activity_name, 'Activity'),
        total_registered: readNumber(source.total_registered),
        stamp_rules: asArray(source.stamp_rules).map(mapStampRuleEligibility),
        students: asArray(source.students).map(mapStudentStampEligibility),
        general_stamps_issued: readNumber(source.general_stamps_issued),
        general_stamps_pending: readNumber(source.general_stamps_pending),
        per_session_stamps_issued: readNumber(source.per_session_stamps_issued),
        per_session_stamps_pending: readNumber(source.per_session_stamps_pending),
    };
}

function mapStudentSearchResult(raw: unknown): StudentSearchResult {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        university_id: readString(source.university_id),
        name: readString(source.name, 'Unknown Student'),
        department: readString(source.department),
        year: readNumber(source.year),
    };
}

export function mapStudentSearchResponse(raw: unknown): StudentSearchResponse {
    const root = asRecord(raw);
    const source = 'data' in root || 'result' in root || 'item' in root
        ? asRecord(unwrapApiPayload<unknown>(raw))
        : root;
    return {
        query: readString(source.query),
        results: asArray(source.results).map(mapStudentSearchResult),
        total: readNumber(source.total),
    };
}

function mapVolunteerInfo(raw: unknown): VolunteerInfo {
    const source = asRecord(raw);
    return {
        volunteer_id: readNumber(source.volunteer_id),
        student_id: readNumber(source.student_id),
        university_student_id: readString(source.university_student_id),
        name: readString(source.name, 'Volunteer'),
        is_active: readBoolean(source.is_active),
        is_on_shift: readBoolean(source.is_on_shift),
        shift_started_at: readNullableString(source.shift_started_at),
        total_scans: readNumber(source.total_scans),
    };
}

export function mapVolunteerListResponse(raw: unknown): VolunteerListResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        session_id: readNumber(source.session_id),
        session_number: readNumber(source.session_number),
        activity_title: readString(source.activity_title, 'Activity'),
        volunteers: asArray(source.volunteers).map(mapVolunteerInfo),
    };
}

function mapActiveWindowInfo(raw: unknown): ActiveWindowInfo {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        window_number: readNumber(source.window_number),
        opens_at: readString(source.opens_at),
        closes_at: readString(source.closes_at),
    };
}

export function mapStartShiftResponse(raw: unknown): StartShiftResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        assignment_id: readNumber(source.assignment_id),
        student_id: readNumber(source.student_id),
        secret_key: readString(source.secret_key),
        session_id: readNumber(source.session_id),
        session_number: readNumber(source.session_number),
        activity_title: readString(source.activity_title, 'Activity'),
        active_windows: asArray(source.active_windows).map(mapActiveWindowInfo),
        server_time: readNumber(source.server_time),
        device_warning: readNullableString(source.device_warning),
    };
}

export function mapEndShiftResponse(raw: unknown): EndShiftResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    const stats = asRecord(source.stats);
    return {
        message: readString(source.message, 'Shift ended'),
        stats: {
            duration_minutes: readNullableNumber(stats.duration_minutes),
            total_scans: readNumber(stats.total_scans),
        },
    };
}

function mapVolunteerScan(raw: unknown): VolunteerScanResponse {
    const source = asRecord(raw);
    return {
        student_name: readString(source.student_name, 'Student'),
        university_student_id: readString(source.university_student_id),
        scanned_at: readString(source.scanned_at),
        window_number: readNumber(source.window_number),
    };
}

export function mapVolunteerScansListResponse(raw: unknown): VolunteerScansListResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        scans: asArray(source.scans).map(mapVolunteerScan),
        total_count: readNumber(source.total_count),
        has_more: readBoolean(source.has_more),
        server_time: readString(source.server_time),
    };
}

export function mapVolunteerShiftStatusResponse(raw: unknown): VolunteerShiftStatusResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        volunteer_id: readNumber(source.volunteer_id),
        session_id: readNumber(source.session_id),
        session_number: readNumber(source.session_number),
        activity_title: readString(source.activity_title, 'Activity'),
        is_on_shift: readBoolean(source.is_on_shift),
        shift_started_at: readNullableString(source.shift_started_at),
        shift_duration_minutes: readNullableNumber(source.shift_duration_minutes),
        total_scans: readNumber(source.total_scans),
        scans_last_minute: readNumber(source.scans_last_minute),
        active_window_count: readNumber(source.active_window_count),
    };
}

export function mapTimeSyncInfo(raw: unknown): TimeSyncInfo {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        server_time: readNumber(source.server_time),
        drift_seconds: readNumber(source.drift_seconds),
        is_synced: readBoolean(source.is_synced),
        warning: readNullableString(source.warning),
        hint: readNullableString(source.hint),
    };
}

function mapVolunteerStats(raw: unknown): VolunteerStatsResponse {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        name: readString(source.name, 'Volunteer'),
        scans_count: readNumber(source.scans_count),
        first_scan_at: readNullableString(source.first_scan_at),
        last_scan_at: readNullableString(source.last_scan_at),
        windows_worked: readNumberArray(source.windows_worked),
    };
}

export function mapSessionVolunteerStatsResponse(raw: unknown): SessionVolunteerStatsResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        session_id: readNumber(source.session_id),
        session_number: readNumber(source.session_number),
        activity_title: readString(source.activity_title, 'Activity'),
        total_volunteer_scans: readNumber(source.total_volunteer_scans),
        volunteers: asArray(source.volunteers).map(mapVolunteerStats),
    };
}

function mapSessionVolunteerSummary(raw: unknown): SessionVolunteerSummary {
    const source = asRecord(raw);
    return {
        session_id: readNumber(source.session_id),
        session_number: readNumber(source.session_number),
        volunteer_count: readNumber(source.volunteer_count),
        total_scans: readNumber(source.total_scans),
    };
}

export function mapActivityVolunteerSummaryResponse(raw: unknown): ActivityVolunteerSummaryResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        activity_id: readNumber(source.activity_id),
        activity_title: readString(source.activity_title, 'Activity'),
        sessions: asArray(source.sessions).map(mapSessionVolunteerSummary),
        total_volunteer_scans: readNumber(source.total_volunteer_scans),
    };
}

function mapVolunteerWindowInfo(raw: unknown): VolunteerWindowInfo {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        starts_at: readString(source.starts_at),
        ends_at: readString(source.ends_at),
    };
}

export function mapVolunteerHomeWindowResponse(raw: unknown): VolunteerHomeWindowResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    const status = readString(source.status, 'none') as VolunteerHomeWindowResponse['status'];
    return {
        status: ['ready', 'upcoming', 'none'].includes(status) ? status : 'none',
        session_id: readNullableNumber(source.session_id),
        student_id: readNullableNumber(source.student_id),
        activity_title: readNullableString(source.activity_title),
        org_name: readNullableString(source.org_name),
        session_number: readNullableNumber(source.session_number),
        window: source.window ? mapVolunteerWindowInfo(source.window) : null,
        message: readNullableString(source.message),
    };
}
