import type {
    ProposalEditMetaResponse,
    ProposalEditSource,
    V2Action,
} from './v2-actions.models';

export * from './v2-actions.models';

export interface MessagingPrincipalProfile {
    id: string;
    display_name: string;
    avatar_url: string | null;
    kind: 'human' | 'agent';
    org: string | null;
}

export interface MessagingTokenResponse {
    token: string;
    token_type: string;
    expires_in: number;
    expires_at: string;
    app_id: string;
    issuer: string;
    principal: {
        kind: 'human';
        sub: string;
    };
    http_base_url: string;
    ws_url: string;
}

export interface OpenDirectResponse {
    conversation_id: string;
    kind: 'direct';
    peer: MessagingPrincipalProfile;
}

export interface MessagingInviteInfo {
    code: string;
    max_uses: number | null;
    use_count: number;
    created_at: string;
}

export interface MessagingGroupSummary {
    conversation_id: string;
    name: string;
    description: string;
    created_at: string;
}

export interface CreateMessagingGroupInput {
    name: string;
    description?: string;
    client_key?: string;
    org_id?: number;
    activity_ids?: number[];
    enable_assistant?: boolean;
    assistant_mode?: AssistantSettingsMode;
}

export interface CreateMessagingGroupResponse extends MessagingGroupSummary {
    active_invite?: MessagingInviteInfo | null;
    org_id?: number | null;
    assistant_enabled?: boolean;
    agent_sub?: string | null;
    assistant_synced?: boolean;
}

export interface ResolveMessagingGroupsResponse {
    groups: MessagingGroupSummary[];
}

export interface LinkedActivitySummaryResponse {
    id: number;
    org_id: number;
    title: string;
    status: string;
    start_date?: string | null;
    end_date?: string | null;
    registration_close?: string | null;
    venue?: string | null;
    registration_mode?: string;
}

export interface EligibleActivityResponse extends LinkedActivitySummaryResponse {
    org_name: string;
    description?: string | null;
}

export interface EligibleActivitiesResponse {
    activities: EligibleActivityResponse[];
}

export interface EnableAssistantRequest {
    org_id?: number;
    activity_ids?: number[];
    mode?: AssistantSettingsMode;
}

export interface EnableAssistantResponse {
    conversation_id: string;
    group_id: string;
    org_id: number;
    assistant_enabled: boolean;
    agent_sub: string;
    assistant_synced: boolean;
    linked_activities: LinkedActivitySummaryResponse[];
}

export interface LinkActivityRequest {
    activity_id: number;
}

export interface LinkedActivitiesResponse {
    conversation_id: string;
    org_id?: number | null;
    linked_activities: LinkedActivitySummaryResponse[];
}

export interface ViewerActivityStatusResponse {
    activity_id: number;
    title: string;
    kind: 'checked-in' | 'check-in-open' | 'registered' | 'waitlist' | 'not-registered';
    label: string;
    detail: string;
}

export interface ViewerStatusesResponse {
    conversation_id: string;
    statuses: ViewerActivityStatusResponse[];
}

export interface ActivityGroupItemResponse {
    conversation_id: string;
    name: string;
    description: string;
    member_count: number;
    assistant_enabled: boolean;
}

export interface ActivityGroupsResponse {
    activity_id: number;
    activity_title: string;
    groups: ActivityGroupItemResponse[];
}

export interface MessagingGroupDetailResponse extends MessagingGroupSummary {
    caller_role: 'member' | 'manager';
    member_count: number;
    active_invite: MessagingInviteInfo | null;
    org_id?: number | null;
    org_name?: string | null;
    assistant_enabled?: boolean;
    agent_sub?: string | null;
    linked_activities?: LinkedActivitySummaryResponse[];
    can_manage_assistant?: boolean;
}

export interface MessagingInvitePreviewResponse {
    code: string;
    conversation_id: string | null;
    group_name: string;
    description: string;
    member_count: number;
    manager_names: string[];
    already_member: boolean;
}

export interface RedeemMessagingInviteResponse {
    conversation_id: string;
    name: string;
    description: string;
    already_member: boolean;
}

export interface ResolvePrincipalsResponse {
    principals: MessagingPrincipalProfile[];
}

export interface SearchPrincipalsResponse {
    principals: MessagingPrincipalProfile[];
}

export type AssistantSettingsMode = 'auto' | 'mention_only' | 'off';
export type AssistantKnowledgeStatus = 'answer' | 'pending';
export type AssistantKnowledgeSourceKind = 'chat' | 'manual';

export interface AssistantSettingsResponse {
    group_id: string;
    mode: AssistantSettingsMode;
    paused_until: string | null;
    is_paused: boolean;
}

export interface UpdateAssistantSettingsRequest {
    mode?: AssistantSettingsMode;
    paused_until?: string | null;
}

export interface AssistantKnowledgeItemResponse {
    id: number;
    org_id: string;
    group_id: string;
    activity_id: number | null;
    topic: string;
    statement: string;
    status: AssistantKnowledgeStatus;
    source_kind: AssistantKnowledgeSourceKind;
    source_message_id: string | null;
    source_seq: number | null;
    author_sub: string;
    stated_at: string;
    created_at: string;
}

export interface AssistantKnowledgeListResponse {
    items: AssistantKnowledgeItemResponse[];
    next_cursor: number | null;
}

export interface CreateAssistantKnowledgeRequest {
    topic: string;
    statement: string;
    status?: AssistantKnowledgeStatus;
    activity_id?: number | null;
}

export interface UpdateAssistantKnowledgeRequest {
    topic?: string;
    statement?: string;
    status?: AssistantKnowledgeStatus;
    activity_id?: number | null;
}

export interface UpdateAssistantKnowledgeResponse {
    item: AssistantKnowledgeItemResponse;
    superseded_item_id: number;
    closed_conflict_ids: number[];
}

export interface AssistantQuestionEscalationResponse {
    id: number;
    group_id: string;
    kind: 'question';
    status: 'open' | 'closed';
    message_id: string;
    message_seq: number;
    asker_sub: string | null;
    activity_id: number | null;
    topic: string;
    closed_reason: string | null;
    closed_by: string | null;
    created_at: string;
    closed_at: string | null;
}

export interface AssistantConflictItemResponse {
    id: number;
    group_id: string;
    is_local: boolean;
    activity_id: number | null;
    topic: string;
    statement: string;
    status: AssistantKnowledgeStatus;
    is_active: boolean;
    source_kind: AssistantKnowledgeSourceKind;
    source_message_id: string | null;
    source_seq: number | null;
    author_sub: string;
    stated_at: string;
}

export interface AssistantConflictDetailsResponse {
    summary?: string | null;
    leader_quote?: string | null;
    leader_message_id?: string | null;
    leader_name?: string | null;
    core_field?: string | null;
    core_value?: string | null;
}

export interface AssistantConflictEscalationResponse {
    id: number;
    group_id: string;
    kind: 'conflict';
    conflict_type: 'leader_vs_leader' | 'leader_vs_core';
    status: 'open' | 'closed';
    message_id: string;
    message_seq: number;
    activity_id: number | null;
    topic: string;
    knowledge_item_ids: number[];
    items: AssistantConflictItemResponse[];
    conflict_details: AssistantConflictDetailsResponse | null;
    resolution: Record<string, unknown> | null;
    closed_reason: string | null;
    closed_by: string | null;
    created_at: string;
    closed_at: string | null;
}

export interface AssistantEscalationsResponse {
    questions: AssistantQuestionEscalationResponse[];
    conflicts: AssistantConflictEscalationResponse[];
}

export interface DismissEscalationResponse {
    id: number;
    group_id: string;
    kind: 'question' | 'conflict';
    status: 'closed';
    closed_reason: 'dismissed';
    closed_at: string;
    closed_by: string | null;
}

export interface ResolveConflictChooseItemRequest {
    action: 'choose_item';
    winning_item_id: number;
}

export interface ResolveConflictConfirmCoreRequest {
    action: 'confirm_core';
}

export type ResolveConflictRequest =
    | ResolveConflictChooseItemRequest
    | ResolveConflictConfirmCoreRequest;

export interface ResolveConflictResolutionResponse {
    action: 'choose_item' | 'confirm_core';
    winning_item_id?: number | null;
    superseded_item_ids?: number[];
    removed_item_ids?: number[];
    unchanged_foreign_item_ids?: number[];
}

export interface ResolveConflictResponse {
    conflict_id: number;
    group_id: string;
    status: 'closed';
    closed_reason: 'resolved';
    closed_at: string;
    closed_by: string | null;
    resolution: ResolveConflictResolutionResponse;
    clarification_suggestion: string;
    closed_related_conflict_ids: number[];
}

export interface LedGroupItemResponse {
    group_id: string;
    conversation_id: string;
    name: string;
    org_id: number;
    org_name: string;
    activity_ids: number[];
}

export interface LedGroupsResponse {
    groups: LedGroupItemResponse[];
}

export interface DraftRecentMessageRequest {
    sender_role: 'student' | 'leader';
    text: string;
}

export interface DraftReplyRequest {
    message_text: string;
    recent_messages?: DraftRecentMessageRequest[];
    activity_id?: number | null;
}

export type DraftReplyOutcome =
    | 'answer'
    | 'undecided'
    | 'confirming'
    | 'public-only'
    | 'ambiguous'
    | 'unanswered'
    | 'decline';

export interface DraftReplySourceResponse {
    kind: 'activity' | 'knowledge';
    label: string;
    activity_id?: number | null;
    group_id?: string | null;
}

export interface DraftReplyResponse {
    outcome: DraftReplyOutcome;
    draft_text?: string | null;
    note?: string | null;
    source_label: string;
    sources: DraftReplySourceResponse[];
    topic: string;
    activity_id?: number | null;
    can_save_to_knowledge: boolean;
    save_targets: LedGroupItemResponse[];
}

export interface PersonalDmOrgResponse {
    org_id: number;
    name: string;
    role: 'PRESIDENT' | 'MEMBER' | 'ADMIN';
    is_acting: boolean;
    display_title?: string | null;
    powers?: string[];
    can_manage_members?: boolean;
    can_manage_acting_presidents?: boolean;
}

export interface PersonalDmResponse {
    eligible: boolean;
    conversation_id: string | null;
    agent_sub: string | null;
    assistant_name: string | null;
    default_timezone: string;
    organizations: PersonalDmOrgResponse[];
}

export type ProposalStatus =
    | 'pending_approval'
    | 'superseded'
    | 'executing'
    | 'executed'
    | 'cancelled'
    | 'failed'
    | 'expired';

export type ProposalVariant = 'publish' | 'draft' | 'execute';

export type ScheduledActionStatus =
    | 'waiting_parent'
    | 'pending'
    | 'running'
    | 'paused_stale'
    | 'succeeded'
    | 'failed'
    | 'cancelled';

export type ScheduleTriggerWire =
    | { type: 'at_time'; run_at: string }
    | {
          type: 'relative_to_event';
          activity_id: number;
          session_id?: number | null;
          anchor:
              | 'activity_start'
              | 'activity_end'
              | 'session_start'
              | 'session_end'
              | 'registration_open'
              | 'registration_close';
          offset_minutes: number;
          expected_resolved_run_at: string;
      }
    | {
          type: 'after_schedule';
          depends_on_ref: string;
          delay_minutes?: number;
      };

export interface HydratedScheduledActionResponse {
    id: string;
    title: string;
    edit_rev: number;
    action_type: string;
    status: ScheduledActionStatus;
    trigger_type: 'at_time' | 'relative_to_event' | 'after_schedule';
    run_at: string | null;
    run_at_local_label: string | null;
    linked_activity_id?: number | null;
    pause_reason?: string | null;
}

export interface ScheduledActionEventResponse {
    id: string;
    event_type:
        | 'created'
        | 'rescheduled'
        | 'edited'
        | 'paused_stale'
        | 'resumed'
        | 'attempted'
        | 'succeeded'
        | 'failed'
        | 'cancelled';
    edit_rev: number;
    from_status?: ScheduledActionStatus | null;
    to_status: ScheduledActionStatus;
    detail: Record<string, unknown>;
    created_at: string;
}

export interface ScheduledActionResponse {
    id: string;
    org_id: number;
    org_name: string;
    title: string;
    edit_rev: number;
    action_type: string;
    action_payload: Record<string, unknown>;
    trigger_type: 'at_time' | 'relative_to_event' | 'after_schedule';
    run_at: string | null;
    run_at_local_label: string | null;
    display_timezone: string;
    linked_activity_id?: number | null;
    linked_activity_title?: string | null;
    linked_session_id?: number | null;
    relative_anchor?: string | null;
    offset_minutes?: number | null;
    depends_on_schedule_id?: string | null;
    depends_on_title?: string | null;
    delay_minutes: number;
    stale_policy: 'pause_on_change' | 'auto_shift_only';
    status: ScheduledActionStatus;
    pause_reason?: string | null;
    attempts: number;
    max_attempts: number;
    execution_result?: ProposalExecutionResultResponse | null;
    error_code?: string | null;
    error_message?: string | null;
    executed_at?: string | null;
    cancelled_at?: string | null;
    created_at: string;
    events?: ScheduledActionEventResponse[];
}

export interface ScheduledActionsListResponse {
    items: ScheduledActionResponse[];
    total: number;
}

export interface ScheduledActionsListQuery {
    org_id?: number;
    status?: ScheduledActionStatus;
    activity_id?: number;
    limit?: number;
}

export interface PatchScheduledActionRequest {
    expected_edit_rev: number;
    trigger?: Extract<ScheduleTriggerWire, { type: 'at_time' | 'relative_to_event' }>;
    delay_minutes?: number;
    updated_notice_title?: string | null;
    updated_notice_text?: string;
}

export interface ResumeScheduledActionRequest {
    expected_edit_rev: number;
    trigger?: Extract<ScheduleTriggerWire, { type: 'at_time' | 'relative_to_event' }>;
    updated_notice_title?: string | null;
    updated_notice_text?: string;
}

export interface ScheduledActionEditRevRequest {
    expected_edit_rev: number;
}

export type ActivityRegistrationMode = 'INDIVIDUAL' | 'TEAM';

export interface CreateActivityBundleRelatedRole {
    role_label: string;
    title?: string | null;
    description?: string | null;
    entry_mode?: 'REGISTERED' | 'WALK_IN';
    registration_mode?: ActivityRegistrationMode;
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
    priority_academic_levels?: string[];
    requires_approval?: boolean;
    questionnaire_schema?: Record<string, unknown>;
    eligible_session_numbers?: number[] | null;
}

export interface PostPublishNoticeAction {
    conversation_ids: string[];
    title?: string | null;
    text: string;
    save_as_knowledge?: boolean;
    knowledge_topic?: string | null;
    knowledge_statement?: string | null;
    include_created_group?: boolean;
}

export interface ProposalDecisionOverrides {
    send_notice?: boolean;
    selected_notice_conversation_ids?: string[];
    save_as_knowledge?: boolean;
    create_group?: boolean;
    publish_children?: boolean;
}

export interface ProposalDecisionRequest {
    revision: number;
    decision: 'approve' | 'cancel';
    variant?: ProposalVariant | null;
    /** Interactive narrowing overrides; only sent when `decision === 'approve'`. */
    overrides?: ProposalDecisionOverrides | null;
}

export interface GroupDeliveryItemResponse {
    group_id: string;
    conversation_id: string;
    name: string;
    message_id?: string | null;
    seq?: number | null;
    knowledge_saved?: boolean | null;
    knowledge_item_id?: number | null;
    knowledge_error?: string | null;
}

export interface GroupDeliveryErrorResponse {
    group_id: string;
    conversation_id: string;
    name: string;
    error_code: string;
    error: string;
}

export interface CreatedRoleActivityResponse {
    activity_id: number;
    role_label: string;
    status: string;
}

export interface ProposalExecutionResultResponse {
    summary: string;
    activity_id?: number | null;
    activity_status?: string | null;
    created_session_ids: number[];
    created_window_ids: number[];
    assigned_volunteer_student_ids: number[];
    group_conversation_id?: string | null;
    created_role_activity_ids?: CreatedRoleActivityResponse[];
    applied_overrides?: ProposalDecisionOverrides | null;
    delivered_groups?: GroupDeliveryItemResponse[];
    failed_groups?: GroupDeliveryErrorResponse[];
    affected_student_ids?: number[];
    closed_escalation_ids?: number[];
    closed_conflict_ids?: number[];
    knowledge_item_ids?: number[];
    handed_off_proposal_id?: string | null;
    follow_up_suggestions?: string[];
    scheduled_action_ids?: string[];
    cancelled_scheduled_action_ids?: string[];
    resumed_scheduled_action_ids?: string[];
}

export interface ProposalErrorResponse {
    code: string;
    message: string;
}

export interface ProposalHydratedActivityResponse {
    id: number;
    title: string;
    status: string;
}

export interface ProposalHydratedSessionResponse {
    id: number;
    activity_id: number;
    session_number: number;
    session_date: string;
    start_time: string;
    end_time: string;
    location?: string | null;
}

export interface ProposalHydratedStudentResponse {
    student_id: number;
    university_id: string;
    name: string;
    department: string;
    year?: number | null;
}

export interface ProposalHydratedGroupResponse {
    group_id: string;
    conversation_id: string;
    name: string;
    activity_id?: number | null;
    group_kind?: 'org' | 'activity';
    activity_title?: string | null;
    is_recent_activity_group?: boolean;
    can_post_notice?: boolean;
    ineligible_reason?: string | null;
    assistant_enabled: boolean;
    member_count: number | null;
    created_at?: string | null;
}

export interface ProposalHydratedEscalationResponse {
    id: number;
    group_id: string;
    conversation_id: string;
    kind: 'question' | 'conflict';
    topic: string;
    summary: string;
    message_seq?: number | null;
}

export interface ProposalHydratedKnowledgeResponse {
    id: number;
    group_id: string;
    conversation_id: string;
    topic: string;
    statement: string;
}

export interface ProposalHydratedOrgMemberResponse {
    student_id: number;
    display_title?: string | null;
    is_acting_president: boolean;
    direct_powers: string[];
    effective_powers: string[];
}

export interface ProposalHydratedPowerPresetResponse {
    id: string;
    label: string;
    direct_powers: string[];
    effective_powers: string[];
}

export interface ProposalHydratedEntitiesResponse {
    activities?: ProposalHydratedActivityResponse[];
    sessions?: ProposalHydratedSessionResponse[];
    students?: ProposalHydratedStudentResponse[];
    groups?: ProposalHydratedGroupResponse[];
    escalations?: ProposalHydratedEscalationResponse[];
    knowledge_items?: ProposalHydratedKnowledgeResponse[];
    org_members?: ProposalHydratedOrgMemberResponse[];
    presets?: ProposalHydratedPowerPresetResponse[];
    scheduled_actions?: HydratedScheduledActionResponse[];
}

export interface ProposalDetailResponse {
    proposal_id: string;
    conversation_id: string;
    org_id: number;
    org_name: string;
    revision: number;
    status: ProposalStatus;
    kind: string;
    title: string;
    summary: string;
    cloned_from?: { activity_id: number; title: string } | null;
    changes_from_previous: string[];
    allowed_variants: ProposalVariant[];
    preferred_variant: ProposalVariant;
    publish_blockers: string[];
    warnings: string[];
    expires_at: string;
    created_at: string;
    updated_at: string;
    actions: V2Action[];
    hydrated_entities?: ProposalHydratedEntitiesResponse | null;
    decision?: {
        decision: 'approve' | 'cancel';
        variant?: ProposalVariant | null;
        decided_at: string;
        overrides?: ProposalDecisionOverrides | null;
    } | null;
    execution_result?: ProposalExecutionResultResponse | null;
    error?: ProposalErrorResponse | null;
    missing_powers?: string[];
    origin?: 'self' | 'member_request';
    requested_by_user_id?: string | null;
    requested_by_name?: string | null;
    request_reason?: string | null;
    edit_meta?: ProposalEditMetaResponse | null;
}

export type ProposalDetailWithPermissions = ProposalDetailResponse & { missingPowers: string[] };

function normalizeProposalEditMeta(raw: ProposalDetailResponse): ProposalEditMetaResponse {
    const revision =
        typeof raw.revision === 'number' && Number.isSafeInteger(raw.revision) && raw.revision >= 1
            ? raw.revision
            : 1;
    const rawMeta: unknown = raw.edit_meta;
    if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
        return {
            edit_source: 'ai',
            ai_baseline_revision: revision,
            user_edited_paths: [],
        };
    }
    const record = rawMeta as Record<string, unknown>;
    const editSource: ProposalEditSource =
        record.edit_source === 'user_patch' ? 'user_patch' : 'ai';
    const baselineRaw = record.ai_baseline_revision;
    const baselineRevision =
        typeof baselineRaw === 'number' &&
        Number.isSafeInteger(baselineRaw) &&
        baselineRaw >= 1
            ? baselineRaw
            : revision;
    const editedPaths: string[] = [];
    if (Array.isArray(record.user_edited_paths)) {
        for (const item of record.user_edited_paths) {
            if (typeof item !== 'string') continue;
            const trimmed = item.trim();
            if (trimmed && !editedPaths.includes(trimmed)) editedPaths.push(trimmed);
        }
    }
    return {
        edit_source: editSource,
        ai_baseline_revision: baselineRevision,
        user_edited_paths: editedPaths,
    };
}

export function normalizeProposalDetail(raw: ProposalDetailResponse): ProposalDetailWithPermissions {
    const record = raw as ProposalDetailResponse & { missingPowers?: unknown };
    const rawList = Array.isArray(raw.missing_powers)
        ? raw.missing_powers
        : Array.isArray(record.missingPowers)
          ? record.missingPowers
          : [];
    const missingPowers: string[] = [];
    for (const item of rawList) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed && !missingPowers.includes(trimmed)) missingPowers.push(trimmed);
    }
    return {
        ...raw,
        missing_powers: missingPowers,
        missingPowers,
        edit_meta: normalizeProposalEditMeta(raw),
    };
}

export type ChatSocketState = 'connecting' | 'live' | 'offline' | 'denied';
