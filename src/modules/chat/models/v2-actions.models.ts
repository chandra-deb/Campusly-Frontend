/**
 * Strict wire models mirroring `CAMS/app/schemas/ai_tools_v2.py` (`extra="forbid"`).
 *
 * Every member is a `type` alias (not an `interface`) so legacy callers that
 * treat proposal actions as `Record<string, unknown>` keep compiling while new
 * Living Prose code can narrow on `action.type` with full type safety.
 */
import type { ProposalVariant } from './chat.models';

export type ActivityType = 'GENERAL' | 'COMPETITION' | 'WORKSHOP' | 'SEMINAR' | 'VOLUNTEER';
export type ActivityEntryMode = 'REGISTERED' | 'WALK_IN';
export type RegistrationMode = 'INDIVIDUAL' | 'TEAM';
export type AcademicLevel = 'BACHELOR' | 'MASTER' | 'PHD';
export type PlatformType = 'HACKERRANK' | 'LEETCODE' | 'CODEFORCES' | 'CODECHEF' | 'CUSTOM';
export type AttendanceMode = 'STATIC_QR' | 'VOLUNTEER';
export type RelativeAnchor =
    | 'activity_start'
    | 'activity_end'
    | 'session_start'
    | 'session_end'
    | 'registration_open'
    | 'registration_close';
export type StalePolicy = 'pause_on_change' | 'auto_shift_only';
export type QuestionnaireQuestionType =
    | 'text'
    | 'single_choice'
    | 'multiple_choice'
    | 'boolean'
    | 'url'
    | 'number';

export type ProposalEditSource = 'ai' | 'user_patch';

export type QuestionnaireQuestion = {
    id: string;
    type: QuestionnaireQuestionType;
    label: string;
    required?: boolean;
    max_length?: number | null;
    options?: string[] | null;
    min?: number | null;
    max?: number | null;
};

export type SessionSpec = {
    session_date: string;
    start_time: string;
    end_time: string;
    location?: string | null;
};

export type LaunchNoticeSpec = {
    conversation_ids: string[];
    title?: string | null;
    text: string;
    save_as_knowledge?: boolean;
    knowledge_topic?: string | null;
    knowledge_statement?: string | null;
    include_created_group?: boolean;
};

export type RelatedRoleSpec = {
    role_label: string;
    title?: string | null;
    description?: string | null;
    entry_mode?: ActivityEntryMode;
    registration_mode?: RegistrationMode;
    max_participants?: number | null;
    has_waitlist?: boolean;
    waitlist_max?: number | null;
    team_size_min?: number | null;
    team_size_max?: number | null;
    max_teams?: number | null;
    max_waitlisted_teams?: number | null;
    team_grace_seconds?: number | null;
    registration_open?: string | null;
    registration_close?: string | null;
    priority_departments?: string[];
    priority_academic_levels?: AcademicLevel[];
    required_platform_for_competition?: PlatformType | null;
    requires_approval?: boolean;
    questionnaire_schema?: Record<string, unknown>;
    questionnaire_questions?: QuestionnaireQuestion[] | null;
    reviewer_emails?: string[];
    eligible_session_numbers?: number[] | null;
};

/** Mirrors CAMS `ActivityUpdateRequest` (`update_activity.patch`). */
export type UpdateActivityPatch = {
    title?: string | null;
    role_label?: string | null;
    description?: string | null;
    category?: string | null;
    type?: ActivityType | null;
    entry_mode?: ActivityEntryMode | null;
    max_participants?: number | null;
    has_waitlist?: boolean | null;
    waitlist_max?: number | null;
    registration_open?: string | null;
    registration_close?: string | null;
    priority_departments?: string[] | null;
    priority_academic_levels?: AcademicLevel[] | null;
    required_platform_for_competition?: PlatformType | null;
    requires_approval?: boolean | null;
    questionnaire_schema?: Record<string, unknown> | null;
    reviewer_emails?: string[] | null;
};

export type AtTimeTrigger = {
    type: 'at_time';
    run_at: string;
};

export type RelativeToEventTrigger = {
    type: 'relative_to_event';
    activity_id: number;
    session_id?: number | null;
    anchor: RelativeAnchor;
    offset_minutes: number;
    expected_resolved_run_at: string;
};

export type AfterScheduleTrigger = {
    type: 'after_schedule';
    depends_on_ref: string;
    delay_minutes?: number;
};

export type ScheduleTrigger = AtTimeTrigger | RelativeToEventTrigger | AfterScheduleTrigger;
export type EditableScheduleTrigger = AtTimeTrigger | RelativeToEventTrigger;

// ------------------------------------------------------------------
// Activity & session actions
// ------------------------------------------------------------------

export type CreateActivityBundleAction = {
    type: 'create_activity_bundle';
    title: string;
    activity_type: ActivityType;
    description?: string | null;
    category?: string | null;
    entry_mode?: ActivityEntryMode;
    registration_mode?: RegistrationMode;
    max_participants?: number | null;
    has_waitlist?: boolean;
    waitlist_max?: number | null;
    team_size_min?: number | null;
    team_size_max?: number | null;
    max_teams?: number | null;
    max_waitlisted_teams?: number | null;
    team_grace_seconds?: number | null;
    registration_open?: string | null;
    registration_close?: string | null;
    priority_departments?: string[];
    priority_academic_levels?: AcademicLevel[];
    required_platform_for_competition?: PlatformType | null;
    requires_approval?: boolean;
    questionnaire_schema?: Record<string, unknown>;
    questionnaire_questions?: QuestionnaireQuestion[] | null;
    reviewer_emails?: string[];
    sessions?: SessionSpec[];
    create_group?: boolean;
    cloned_from_activity_id?: number | null;
    role_label?: string | null;
    publish_children?: boolean;
    related_roles?: RelatedRoleSpec[];
    post_publish_notice?: LaunchNoticeSpec | null;
};

export type UpdateActivityAction = {
    type: 'update_activity';
    activity_id: number;
    expected_version: string;
    patch: UpdateActivityPatch;
};

export type PublishActivityAction = {
    type: 'publish_activity';
    activity_id: number;
    expected_version: string;
    create_group?: boolean;
    publish_children?: boolean;
    post_publish_notice?: LaunchNoticeSpec | null;
};

export type AddSessionAction = {
    type: 'add_session';
    activity_id: number;
    expected_version: string;
    session: SessionSpec;
};

export type UpdateSessionAction = {
    type: 'update_session';
    activity_id: number;
    session_id: number;
    expected_version: string;
    session: SessionSpec;
};

export type DeleteSessionAction = {
    type: 'delete_session';
    activity_id: number;
    session_id: number;
    expected_version: string;
};

// ------------------------------------------------------------------
// Attendance actions
// ------------------------------------------------------------------

export type CreateAttendanceWindowAction = {
    type: 'create_attendance_window';
    activity_id: number;
    session_id: number;
    attendance_mode: AttendanceMode;
    is_live: boolean;
    duration_minutes?: number | null;
    opens_at?: string | null;
    closes_at?: string | null;
};

export type ExtendAttendanceWindowAction = {
    type: 'extend_attendance_window';
    activity_id: number;
    window_id: number;
    additional_minutes: number;
};

export type ActivateAttendanceWindowAction = {
    type: 'activate_attendance_window';
    activity_id: number;
    window_id: number;
};

export type DeactivateAttendanceWindowAction = {
    type: 'deactivate_attendance_window';
    activity_id: number;
    window_id: number;
};

export type AssignSessionVolunteersAction = {
    type: 'assign_session_volunteers';
    activity_id: number;
    session_id: number;
    student_ids: number[];
};

export type RemoveSessionVolunteerAction = {
    type: 'remove_session_volunteer';
    activity_id: number;
    session_id: number;
    student_id: number;
};

// ------------------------------------------------------------------
// Group operations actions
// ------------------------------------------------------------------

export type PostGroupNoticeAction = {
    type: 'post_group_notice';
    conversation_ids: string[];
    title?: string | null;
    text: string;
    save_as_knowledge?: boolean;
    knowledge_topic?: string | null;
    knowledge_statement?: string | null;
    knowledge_activity_id?: number | null;
};

export type AnswerGroupEscalationAction = {
    type: 'answer_group_escalation';
    group_id: string;
    escalation_id: number;
    reply_text: string;
    post_reply_to_group?: boolean;
    save_to_knowledge?: boolean;
    knowledge_topic?: string | null;
    knowledge_statement?: string | null;
    knowledge_activity_id?: number | null;
};

export type ResolveGroupConflictAction = {
    type: 'resolve_group_conflict';
    group_id: string;
    conflict_id: number;
    resolution_action: 'choose_item' | 'confirm_core';
    winning_item_id?: number | null;
    post_clarification_to_group?: boolean;
    clarification_text?: string | null;
};

export type DismissGroupEscalationAction = {
    type: 'dismiss_group_escalation';
    group_id: string;
    escalation_id: number;
};

export type AddGroupKnowledgeAction = {
    type: 'add_group_knowledge';
    group_ids: string[];
    topic: string;
    statement: string;
    status?: 'answer' | 'pending';
    activity_id?: number | null;
};

export type UpdateGroupKnowledgeAction = {
    type: 'update_group_knowledge';
    group_id: string;
    item_id: number;
    topic?: string | null;
    statement?: string | null;
    status?: 'answer' | 'pending' | null;
    activity_id?: number | null;
};

export type RemoveGroupKnowledgeAction = {
    type: 'remove_group_knowledge';
    group_id: string;
    item_id: number;
};

// ------------------------------------------------------------------
// Organization governance actions
// ------------------------------------------------------------------

export type AddOrgMemberAction = {
    type: 'add_org_member';
    student_id: number;
    display_title?: string | null;
    preset_id?: string | null;
    powers?: string[] | null;
    expires_at?: string | null;
};

export type UpdateOrgMemberPowersAction = {
    type: 'update_org_member_powers';
    student_id: number;
    mode?: 'replace' | 'add' | 'revoke';
    preset_id?: string | null;
    powers?: string[] | null;
    expires_at?: string | null;
};

export type UpdateOrgMemberTitleAction = {
    type: 'update_org_member_title';
    student_id: number;
    display_title: string | null;
};

export type RemoveOrgMemberAction = {
    type: 'remove_org_member';
    student_id: number;
};

export type AssignActingPresidentAction = {
    type: 'assign_acting_president';
    student_id: number;
};

export type RevokeActingPresidentAction = {
    type: 'revoke_acting_president';
    student_id: number;
};

export type AddOrgGroupLeaderAction = {
    type: 'add_org_group_leader';
    student_id: number;
    conversation_ids: string[];
};

// ------------------------------------------------------------------
// Member request action (`submit_president_request`)
// ------------------------------------------------------------------

export type PublishActivityRequestPayload = {
    type: 'publish_activity';
    activity_id: number;
    expected_version: string;
    create_group?: boolean;
};

export type GrantPowerRequestPayload = {
    type: 'grant_org_member_powers';
    preset_id?: string | null;
    powers?: string[] | null;
    expires_at?: string | null;
};

export type GroupLeaderRequestPayload = {
    type: 'add_org_group_leader';
    conversation_ids: string[];
};

export type PostNoticeRequestPayload = {
    type: 'post_group_notice';
    conversation_ids: string[];
    title?: string | null;
    text: string;
    save_as_knowledge?: boolean;
    knowledge_topic?: string | null;
    knowledge_statement?: string | null;
    knowledge_activity_id?: number | null;
};

export type SchedulablePostNoticeRequestPayload = {
    type: 'post_group_notice';
    conversation_ids: string[];
    title?: string | null;
    text: string;
    save_as_knowledge?: boolean;
    knowledge_topic?: string | null;
    knowledge_statement?: string | null;
    knowledge_activity_id?: number | null;
    linked_activity_id?: number | null;
    expected_facts_version?: string | null;
};

export type ScheduleActionRequestPayload = {
    type: 'schedule_action';
    title: string;
    trigger: EditableScheduleTrigger;
    action: PublishActivityRequestPayload | SchedulablePostNoticeRequestPayload;
};

export type MemberRequestInnerAction =
    | PublishActivityRequestPayload
    | GrantPowerRequestPayload
    | GroupLeaderRequestPayload
    | PostNoticeRequestPayload
    | ScheduleActionRequestPayload;

export type SubmitPresidentRequestAction = {
    type: 'submit_president_request';
    reason: string;
    requested_action: MemberRequestInnerAction;
};

// ------------------------------------------------------------------
// Scheduler actions
// ------------------------------------------------------------------

export type SchedulablePostGroupNoticeAction = {
    type: 'post_group_notice';
    conversation_ids?: string[];
    title?: string | null;
    text: string;
    save_as_knowledge?: boolean;
    knowledge_topic?: string | null;
    knowledge_statement?: string | null;
    knowledge_activity_id?: number | null;
    linked_activity_id?: number | null;
    expected_facts_version?: string | null;
    include_parent_created_group?: boolean;
};

export type SchedulableAction =
    | SchedulablePostGroupNoticeAction
    | PublishActivityAction
    | UpdateActivityAction
    | AddSessionAction
    | UpdateSessionAction
    | CreateAttendanceWindowAction
    | ExtendAttendanceWindowAction
    | ActivateAttendanceWindowAction
    | DeactivateAttendanceWindowAction
    | AssignSessionVolunteersAction
    | RemoveSessionVolunteerAction
    | AddGroupKnowledgeAction
    | UpdateGroupKnowledgeAction
    | RemoveGroupKnowledgeAction;

export type ScheduleActionAction = {
    type: 'schedule_action';
    step_ref?: string | null;
    title: string;
    trigger: ScheduleTrigger;
    action: SchedulableAction;
    stale_policy?: StalePolicy | null;
};

export type RescheduleScheduledActionAction = {
    type: 'reschedule_scheduled_action';
    scheduled_action_id: string;
    expected_edit_rev: number;
    trigger?: EditableScheduleTrigger | null;
    delay_minutes?: number | null;
    updated_notice_title?: string | null;
    updated_notice_text?: string | null;
};

export type CancelScheduledActionAction = {
    type: 'cancel_scheduled_action';
    scheduled_action_id: string;
    expected_edit_rev: number;
};

export type ResumeScheduledActionAction = {
    type: 'resume_scheduled_action';
    scheduled_action_id: string;
    expected_edit_rev: number;
    trigger?: EditableScheduleTrigger | null;
    updated_notice_title?: string | null;
    updated_notice_text?: string | null;
};

// ------------------------------------------------------------------
// Canonical discriminated union of all 31 V2Action wire models
// ------------------------------------------------------------------

export type V2Action =
    | CreateActivityBundleAction
    | UpdateActivityAction
    | PublishActivityAction
    | AddSessionAction
    | UpdateSessionAction
    | DeleteSessionAction
    | CreateAttendanceWindowAction
    | ExtendAttendanceWindowAction
    | ActivateAttendanceWindowAction
    | DeactivateAttendanceWindowAction
    | AssignSessionVolunteersAction
    | RemoveSessionVolunteerAction
    | PostGroupNoticeAction
    | AnswerGroupEscalationAction
    | ResolveGroupConflictAction
    | DismissGroupEscalationAction
    | AddGroupKnowledgeAction
    | UpdateGroupKnowledgeAction
    | RemoveGroupKnowledgeAction
    | AddOrgMemberAction
    | UpdateOrgMemberPowersAction
    | UpdateOrgMemberTitleAction
    | RemoveOrgMemberAction
    | AssignActingPresidentAction
    | RevokeActingPresidentAction
    | AddOrgGroupLeaderAction
    | SubmitPresidentRequestAction
    | ScheduleActionAction
    | RescheduleScheduledActionAction
    | CancelScheduledActionAction
    | ResumeScheduledActionAction;

export type V2ActionType = V2Action['type'];

// ------------------------------------------------------------------
// Proposal draft-patch & edit metadata DTOs
// ------------------------------------------------------------------

export interface ProposalEditMetaResponse {
    edit_source: ProposalEditSource;
    ai_baseline_revision: number;
    user_edited_paths: string[];
}

export interface ProposalDraftPatchRequest {
    expected_revision: number;
    actions?: V2Action[];
    preferred_variant?: ProposalVariant | null;
    reset_to_ai_baseline?: boolean;
}

export interface ProposalValidationErrorItem {
    action_index: number;
    field: string | null;
    field_path: string;
    code: string;
    message: string;
    activity_id?: number | null;
    current_version?: string;
    current_facts_version?: string;
}

// ------------------------------------------------------------------
// Versioned action schema catalog (`GET /api/messaging/assistant/action-schema`)
// ------------------------------------------------------------------

export type FieldEditorKind =
    | 'text'
    | 'longtext'
    | 'capacity'
    | 'datetime'
    | 'offset'
    | 'choice'
    | 'toggle'
    | 'entities';

export type ActionFamily =
    | 'activity-bundle'
    | 'schedule'
    | 'group-ops'
    | 'attendance'
    | 'org-governance';

export interface ActionSchemaVisibleWhen {
    path: string;
    equals: unknown;
}

export interface ActionSchemaFieldHint {
    path: string;
    label: string;
    tab: string;
    order: number;
    editor: FieldEditorKind;
    presets: unknown[] | null;
    visible_when: ActionSchemaVisibleWhen | null;
    paired_waitlist_toggle_path: string | null;
    paired_waitlist_max_path: string | null;
    lock_when_missing_powers: string[] | null;
    help_text: string | null;
}

export interface ActionSchemaTabHint {
    id: string;
    label: string;
}

export interface ActionSchemaUiHints {
    family: ActionFamily;
    title: string;
    tabs: ActionSchemaTabHint[];
    fields: ActionSchemaFieldHint[];
}

export interface ActionSchemaEntry {
    type: V2ActionType;
    schema: Record<string, unknown>;
    ui_hints: ActionSchemaUiHints;
}

export interface ActionSchemaCatalogResponse {
    schema_version: string;
    actions: Record<V2ActionType, ActionSchemaEntry>;
    defs: Record<string, unknown>;
}
