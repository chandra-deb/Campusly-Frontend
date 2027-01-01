import { request } from '@/app/data/api/http.client';
import { MESSAGING_ENDPOINTS } from '@/app/core/constants/api.constants';
import type {
    ActionSchemaCatalogResponse,
    ActivityGroupsResponse,
    AssistantEscalationsResponse,
    AssistantKnowledgeItemResponse,
    AssistantKnowledgeListResponse,
    AssistantSettingsResponse,
    CreateAssistantKnowledgeRequest,
    CreateMessagingGroupInput,
    CreateMessagingGroupResponse,
    DismissEscalationResponse,
    DraftReplyRequest,
    DraftReplyResponse,
    EligibleActivitiesResponse,
    EnableAssistantRequest,
    EnableAssistantResponse,
    LedGroupsResponse,
    LinkedActivitiesResponse,
    LinkActivityRequest,
    MessagingGroupDetailResponse,
    MessagingInviteInfo,
    MessagingInvitePreviewResponse,
    MessagingTokenResponse,
    OpenDirectResponse,
    PatchScheduledActionRequest,
    PersonalDmResponse,
    ProposalDecisionRequest,
    ProposalDetailResponse,
    ProposalDraftPatchRequest,
    RedeemMessagingInviteResponse,
    ResolveConflictRequest,
    ResolveConflictResponse,
    ResolveMessagingGroupsResponse,
    ResolvePrincipalsResponse,
    ResumeScheduledActionRequest,
    ScheduledActionEditRevRequest,
    ScheduledActionResponse,
    ScheduledActionsListQuery,
    ScheduledActionsListResponse,
    SearchPrincipalsResponse,
    UpdateAssistantKnowledgeRequest,
    UpdateAssistantKnowledgeResponse,
    UpdateAssistantSettingsRequest,
    ViewerStatusesResponse,
} from '../models/chat.models';

export interface AssistantKnowledgeListQuery {
    source_message_id?: string;
    activity_id?: number;
    status?: 'answer' | 'pending';
    limit?: number;
    cursor?: number;
}

export interface AssistantEscalationsQuery {
    status?: 'open' | 'closed' | 'all';
    limit?: number;
}

// Best-effort assistant reads must never stall opening a chat room when Core
// is slow or unreachable. They do not retry on transport errors and use a
// short timeout instead of the global 30s default.
const ASSISTANT_READ_TIMEOUT_MS = 3000;

const ASSISTANT_READ_REQUEST_OPTIONS = {
    retryOnNetworkError: false,
    timeoutMs: ASSISTANT_READ_TIMEOUT_MS,
} as const;

function buildQueryString(params: Record<string, string | number | undefined>): string {
    const parts: string[] = [];
    const keys = Object.keys(params);
    for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (!key) continue;
        const value = params[key];
        if (value === undefined) continue;
        parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
    return parts.length > 0 ? `?${parts.join('&')}` : '';
}

export interface CoreMessagingApi {
    fetchMessagingToken(options?: { retryOnUnauthorized?: boolean }): Promise<MessagingTokenResponse>;
    openDirectMessage(peerUserId: string): Promise<OpenDirectResponse>;
    createMessagingGroup(input: CreateMessagingGroupInput): Promise<CreateMessagingGroupResponse>;
    resolveMessagingGroups(conversationIds: string[]): Promise<ResolveMessagingGroupsResponse>;
    getMessagingGroupDetail(conversationId: string): Promise<MessagingGroupDetailResponse>;
    deleteMessagingGroup(conversationId: string): Promise<void>;
    setMessagingGroupMemberRole(
        conversationId: string,
        userId: string,
        role: 'member' | 'manager',
    ): Promise<void>;
    createMessagingGroupInvite(
        conversationId: string,
        maxUses?: number | null,
    ): Promise<MessagingInviteInfo>;
    revokeMessagingGroupInvite(conversationId: string): Promise<void>;
    getMessagingInvitePreview(code: string): Promise<MessagingInvitePreviewResponse>;
    redeemMessagingInvite(code: string): Promise<RedeemMessagingInviteResponse>;
    resolveMessagingPrincipals(ids: string[]): Promise<ResolvePrincipalsResponse>;
    searchMessagingPrincipals(
        query: string,
        limit?: number,
        excludeSelf?: boolean,
    ): Promise<SearchPrincipalsResponse>;
    getAssistantSettings(conversationId: string): Promise<AssistantSettingsResponse>;
    updateAssistantSettings(
        conversationId: string,
        input: UpdateAssistantSettingsRequest,
    ): Promise<AssistantSettingsResponse>;
    listAssistantKnowledge(
        conversationId: string,
        query?: AssistantKnowledgeListQuery,
    ): Promise<AssistantKnowledgeListResponse>;
    createAssistantKnowledge(
        conversationId: string,
        input: CreateAssistantKnowledgeRequest,
    ): Promise<AssistantKnowledgeItemResponse>;
    updateAssistantKnowledge(
        conversationId: string,
        itemId: number | string,
        input: UpdateAssistantKnowledgeRequest,
    ): Promise<UpdateAssistantKnowledgeResponse>;
    deleteAssistantKnowledge(conversationId: string, itemId: number | string): Promise<void>;
    listAssistantEscalations(
        conversationId: string,
        query?: AssistantEscalationsQuery,
    ): Promise<AssistantEscalationsResponse>;
    dismissAssistantEscalation(
        conversationId: string,
        escalationId: number | string,
    ): Promise<DismissEscalationResponse>;
    resolveAssistantConflict(
        conversationId: string,
        conflictId: number | string,
        input: ResolveConflictRequest,
    ): Promise<ResolveConflictResponse>;
    listAssistantEligibleActivities(): Promise<EligibleActivitiesResponse>;
    enableGroupAssistant(
        conversationId: string,
        input: EnableAssistantRequest,
    ): Promise<EnableAssistantResponse>;
    linkGroupActivity(
        conversationId: string,
        input: LinkActivityRequest,
    ): Promise<LinkedActivitiesResponse>;
    unlinkGroupActivity(conversationId: string, activityId: number): Promise<void>;
    getGroupViewerStatuses(conversationId: string): Promise<ViewerStatusesResponse>;
    getActivityGroups(activityId: number): Promise<ActivityGroupsResponse>;
    listAssistantLedGroups(): Promise<LedGroupsResponse>;
    draftAssistantReply(input: DraftReplyRequest): Promise<DraftReplyResponse>;
    openPersonalAssistantDm(): Promise<PersonalDmResponse>;
    getActionSchema(): Promise<ActionSchemaCatalogResponse>;
    getProposal(proposalId: string): Promise<ProposalDetailResponse>;
    patchProposalDraft(
        proposalId: string,
        input: ProposalDraftPatchRequest,
    ): Promise<ProposalDetailResponse>;
    decideProposal(
        proposalId: string,
        input: ProposalDecisionRequest,
    ): Promise<ProposalDetailResponse>;
    listScheduledActions(
        query?: ScheduledActionsListQuery,
    ): Promise<ScheduledActionsListResponse>;
    getScheduledAction(scheduledActionId: string): Promise<ScheduledActionResponse>;
    patchScheduledAction(
        scheduledActionId: string,
        input: PatchScheduledActionRequest,
    ): Promise<ScheduledActionResponse>;
    resumeScheduledAction(
        scheduledActionId: string,
        input: ResumeScheduledActionRequest,
    ): Promise<ScheduledActionResponse>;
    cancelScheduledAction(
        scheduledActionId: string,
        input: ScheduledActionEditRevRequest,
    ): Promise<ScheduledActionResponse>;
    runScheduledActionNow(
        scheduledActionId: string,
        input: ScheduledActionEditRevRequest,
    ): Promise<ScheduledActionResponse>;
}

export function fetchMessagingToken(options?: {
    retryOnUnauthorized?: boolean;
}): Promise<MessagingTokenResponse> {
    return request<MessagingTokenResponse>({
        url: MESSAGING_ENDPOINTS.TOKEN,
        method: 'POST',
        retryOnUnauthorized: options?.retryOnUnauthorized ?? false,
        retryOnNetworkError: false,
    });
}

export function openDirectMessage(peerUserId: string): Promise<OpenDirectResponse> {
    return request<OpenDirectResponse>({
        url: MESSAGING_ENDPOINTS.DMS,
        method: 'POST',
        data: { peer_user_id: peerUserId },
    });
}

export function createMessagingGroup(
    input: CreateMessagingGroupInput,
): Promise<CreateMessagingGroupResponse> {
    const payload: Record<string, unknown> = {
        name: input.name,
        description: input.description ?? '',
    };
    if (input.client_key !== undefined) {
        payload.client_key = input.client_key;
    }
    if (input.org_id !== undefined) {
        payload.org_id = input.org_id;
    }
    if (input.activity_ids !== undefined) {
        payload.activity_ids = input.activity_ids;
    }
    if (input.enable_assistant !== undefined) {
        payload.enable_assistant = input.enable_assistant;
    }
    if (input.assistant_mode !== undefined) {
        payload.assistant_mode = input.assistant_mode;
    }
    return request<CreateMessagingGroupResponse>({
        url: MESSAGING_ENDPOINTS.GROUPS,
        method: 'POST',
        data: payload,
    });
}

export function resolveMessagingGroups(
    conversationIds: string[],
): Promise<ResolveMessagingGroupsResponse> {
    return request<ResolveMessagingGroupsResponse>({
        url: MESSAGING_ENDPOINTS.GROUPS_RESOLVE,
        method: 'POST',
        data: { conversation_ids: conversationIds },
        retryOnNetworkError: false,
    });
}

export function getMessagingGroupDetail(
    conversationId: string,
): Promise<MessagingGroupDetailResponse> {
    return request<MessagingGroupDetailResponse>({
        url: MESSAGING_ENDPOINTS.GROUP(conversationId),
        method: 'GET',
    });
}

export function deleteMessagingGroup(conversationId: string): Promise<void> {
    return request<void>({
        url: MESSAGING_ENDPOINTS.GROUP(conversationId),
        method: 'DELETE',
    });
}

export function setMessagingGroupMemberRole(
    conversationId: string,
    userId: string,
    role: 'member' | 'manager',
): Promise<void> {
    return request<void>({
        url: MESSAGING_ENDPOINTS.GROUP_ROLE(conversationId),
        method: 'POST',
        data: { user_id: userId, role },
    });
}

export function createMessagingGroupInvite(
    conversationId: string,
    maxUses: number | null = null,
): Promise<MessagingInviteInfo> {
    return request<MessagingInviteInfo>({
        url: MESSAGING_ENDPOINTS.GROUP_INVITES(conversationId),
        method: 'POST',
        data: { max_uses: maxUses },
    });
}

export function revokeMessagingGroupInvite(conversationId: string): Promise<void> {
    return request<void>({
        url: MESSAGING_ENDPOINTS.GROUP_INVITES_REVOKE(conversationId),
        method: 'POST',
    });
}

export function getAssistantSettings(
    conversationId: string,
): Promise<AssistantSettingsResponse> {
    return request<AssistantSettingsResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_SETTINGS(conversationId),
        method: 'GET',
        ...ASSISTANT_READ_REQUEST_OPTIONS,
    });
}

export function updateAssistantSettings(
    conversationId: string,
    input: UpdateAssistantSettingsRequest,
): Promise<AssistantSettingsResponse> {
    return request<AssistantSettingsResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_SETTINGS(conversationId),
        method: 'PATCH',
        data: input,
    });
}

export function listAssistantKnowledge(
    conversationId: string,
    query: AssistantKnowledgeListQuery = {},
): Promise<AssistantKnowledgeListResponse> {
    const qs = buildQueryString({
        source_message_id: query.source_message_id,
        activity_id: query.activity_id,
        status: query.status,
        limit: query.limit,
        cursor: query.cursor,
    });
    return request<AssistantKnowledgeListResponse>({
        url: `${MESSAGING_ENDPOINTS.GROUP_ASSISTANT_KNOWLEDGE(conversationId)}${qs}`,
        method: 'GET',
        ...ASSISTANT_READ_REQUEST_OPTIONS,
    });
}

export function createAssistantKnowledge(
    conversationId: string,
    input: CreateAssistantKnowledgeRequest,
): Promise<AssistantKnowledgeItemResponse> {
    return request<AssistantKnowledgeItemResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_KNOWLEDGE(conversationId),
        method: 'POST',
        data: input,
    });
}

export function updateAssistantKnowledge(
    conversationId: string,
    itemId: number | string,
    input: UpdateAssistantKnowledgeRequest,
): Promise<UpdateAssistantKnowledgeResponse> {
    return request<UpdateAssistantKnowledgeResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_KNOWLEDGE_ITEM(conversationId, itemId),
        method: 'PATCH',
        data: input,
    });
}

export function deleteAssistantKnowledge(
    conversationId: string,
    itemId: number | string,
): Promise<void> {
    return request<void>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_KNOWLEDGE_ITEM(conversationId, itemId),
        method: 'DELETE',
    });
}

export function listAssistantEscalations(
    conversationId: string,
    query: AssistantEscalationsQuery = {},
): Promise<AssistantEscalationsResponse> {
    const qs = buildQueryString({
        status: query.status,
        limit: query.limit,
    });
    return request<AssistantEscalationsResponse>({
        url: `${MESSAGING_ENDPOINTS.GROUP_ASSISTANT_ESCALATIONS(conversationId)}${qs}`,
        method: 'GET',
        ...ASSISTANT_READ_REQUEST_OPTIONS,
    });
}

export function dismissAssistantEscalation(
    conversationId: string,
    escalationId: number | string,
): Promise<DismissEscalationResponse> {
    return request<DismissEscalationResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_ESCALATION_DISMISS(
            conversationId,
            escalationId,
        ),
        method: 'POST',
    });
}

export function resolveAssistantConflict(
    conversationId: string,
    conflictId: number | string,
    input: ResolveConflictRequest,
): Promise<ResolveConflictResponse> {
    return request<ResolveConflictResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_CONFLICT_RESOLVE(conversationId, conflictId),
        method: 'POST',
        data: input,
    });
}

export function listAssistantEligibleActivities(): Promise<EligibleActivitiesResponse> {
    return request<EligibleActivitiesResponse>({
        url: MESSAGING_ENDPOINTS.ASSISTANT_ELIGIBLE_ACTIVITIES,
        method: 'GET',
        ...ASSISTANT_READ_REQUEST_OPTIONS,
    });
}

export function enableGroupAssistant(
    conversationId: string,
    input: EnableAssistantRequest,
): Promise<EnableAssistantResponse> {
    const payload: Record<string, unknown> = {};
    if (input.org_id !== undefined) {
        payload.org_id = input.org_id;
    }
    if (input.activity_ids !== undefined) {
        payload.activity_ids = input.activity_ids;
    }
    if (input.mode !== undefined) {
        payload.mode = input.mode;
    }
    return request<EnableAssistantResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ASSISTANT_ENABLE(conversationId),
        method: 'POST',
        data: payload,
    });
}

export function linkGroupActivity(
    conversationId: string,
    input: LinkActivityRequest,
): Promise<LinkedActivitiesResponse> {
    return request<LinkedActivitiesResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_ACTIVITIES(conversationId),
        method: 'POST',
        data: { activity_id: input.activity_id },
    });
}

export function unlinkGroupActivity(
    conversationId: string,
    activityId: number,
): Promise<void> {
    return request<void>({
        url: MESSAGING_ENDPOINTS.GROUP_ACTIVITY_ITEM(conversationId, activityId),
        method: 'DELETE',
    });
}

export function getGroupViewerStatuses(
    conversationId: string,
): Promise<ViewerStatusesResponse> {
    return request<ViewerStatusesResponse>({
        url: MESSAGING_ENDPOINTS.GROUP_VIEWER_STATUSES(conversationId),
        method: 'GET',
        ...ASSISTANT_READ_REQUEST_OPTIONS,
    });
}

export function getActivityGroups(activityId: number): Promise<ActivityGroupsResponse> {
    return request<ActivityGroupsResponse>({
        url: MESSAGING_ENDPOINTS.ACTIVITY_GROUPS(activityId),
        method: 'GET',
    });
}

export function listAssistantLedGroups(): Promise<LedGroupsResponse> {
    return request<LedGroupsResponse>({
        url: MESSAGING_ENDPOINTS.ASSISTANT_LED_GROUPS,
        method: 'GET',
        ...ASSISTANT_READ_REQUEST_OPTIONS,
    });
}

export function draftAssistantReply(
    input: DraftReplyRequest,
): Promise<DraftReplyResponse> {
    return request<DraftReplyResponse>({
        url: MESSAGING_ENDPOINTS.ASSISTANT_DRAFT_REPLY,
        method: 'POST',
        data: input,
        timeoutMs: 30_000,
        retryOnNetworkError: false,
    });
}

export function openPersonalAssistantDm(): Promise<PersonalDmResponse> {
    return request<PersonalDmResponse>({
        url: MESSAGING_ENDPOINTS.PERSONAL_DM,
        method: 'POST',
        data: {},
        retryOnNetworkError: false,
    });
}

export function getActionSchema(): Promise<ActionSchemaCatalogResponse> {
    return request<ActionSchemaCatalogResponse>({
        url: MESSAGING_ENDPOINTS.ASSISTANT_ACTION_SCHEMA,
        method: 'GET',
        retryOnNetworkError: false,
    });
}

export function getProposal(proposalId: string): Promise<ProposalDetailResponse> {
    return request<ProposalDetailResponse>({
        url: MESSAGING_ENDPOINTS.PROPOSAL_DETAIL(proposalId),
        method: 'GET',
        retryOnNetworkError: false,
    });
}

export function patchProposalDraft(
    proposalId: string,
    input: ProposalDraftPatchRequest,
): Promise<ProposalDetailResponse> {
    const payload: ProposalDraftPatchRequest = input.reset_to_ai_baseline
        ? {
              expected_revision: input.expected_revision,
              reset_to_ai_baseline: true,
          }
        : {
              expected_revision: input.expected_revision,
              actions: input.actions ?? [],
              ...(input.preferred_variant !== undefined && input.preferred_variant !== null
                  ? { preferred_variant: input.preferred_variant }
                  : {}),
          };
    return request<ProposalDetailResponse>({
        url: MESSAGING_ENDPOINTS.PROPOSAL_DRAFT(proposalId),
        method: 'PATCH',
        data: payload,
        timeoutMs: 20_000,
        retryOnNetworkError: false,
    });
}

export function decideProposal(
    proposalId: string,
    input: ProposalDecisionRequest,
): Promise<ProposalDetailResponse> {
    const payload: ProposalDecisionRequest = {
        revision: input.revision,
        decision: input.decision,
    };
    if (input.decision === 'approve' && input.variant !== undefined && input.variant !== null) {
        payload.variant = input.variant;
    }
    if (input.decision === 'approve' && input.overrides && typeof input.overrides === 'object') {
        const overrides: NonNullable<ProposalDecisionRequest['overrides']> = {};
        if (typeof input.overrides.send_notice === 'boolean') {
            overrides.send_notice = input.overrides.send_notice;
        }
        if (Array.isArray(input.overrides.selected_notice_conversation_ids)) {
            overrides.selected_notice_conversation_ids =
                input.overrides.selected_notice_conversation_ids.filter(
                    (item): item is string => typeof item === 'string' && item.trim().length > 0,
                );
        }
        if (typeof input.overrides.save_as_knowledge === 'boolean') {
            overrides.save_as_knowledge = input.overrides.save_as_knowledge;
        }
        if (typeof input.overrides.create_group === 'boolean') {
            overrides.create_group = input.overrides.create_group;
        }
        if (typeof input.overrides.publish_children === 'boolean') {
            overrides.publish_children = input.overrides.publish_children;
        }
        if (Object.keys(overrides).length > 0) {
            payload.overrides = overrides;
        }
    }
    return request<ProposalDetailResponse>({
        url: MESSAGING_ENDPOINTS.PROPOSAL_DECISIONS(proposalId),
        method: 'POST',
        data: payload,
        timeoutMs: 20_000,
        retryOnNetworkError: false,
    });
}

// Every scheduled-action mutation uses a bounded timeout and never retries on
// transport errors so optimistic `expected_edit_rev` conflicts stay explicit.
const SCHEDULED_ACTION_MUTATION_OPTIONS = {
    timeoutMs: 20_000,
    retryOnNetworkError: false,
} as const;

export function listScheduledActions(
    query: ScheduledActionsListQuery = {},
): Promise<ScheduledActionsListResponse> {
    const qs = buildQueryString({
        org_id: query.org_id,
        status: query.status,
        activity_id: query.activity_id,
        limit: query.limit ?? 50,
    });
    return request<ScheduledActionsListResponse>({
        url: `${MESSAGING_ENDPOINTS.SCHEDULED_ACTIONS}${qs}`,
        method: 'GET',
        retryOnNetworkError: false,
    });
}

export function getScheduledAction(
    scheduledActionId: string,
): Promise<ScheduledActionResponse> {
    return request<ScheduledActionResponse>({
        url: MESSAGING_ENDPOINTS.SCHEDULED_ACTION_DETAIL(scheduledActionId),
        method: 'GET',
        retryOnNetworkError: false,
    });
}

export function patchScheduledAction(
    scheduledActionId: string,
    input: PatchScheduledActionRequest,
): Promise<ScheduledActionResponse> {
    return request<ScheduledActionResponse>({
        url: MESSAGING_ENDPOINTS.SCHEDULED_ACTION_DETAIL(scheduledActionId),
        method: 'PATCH',
        data: input,
        ...SCHEDULED_ACTION_MUTATION_OPTIONS,
    });
}

export function resumeScheduledAction(
    scheduledActionId: string,
    input: ResumeScheduledActionRequest,
): Promise<ScheduledActionResponse> {
    return request<ScheduledActionResponse>({
        url: MESSAGING_ENDPOINTS.SCHEDULED_ACTION_RESUME(scheduledActionId),
        method: 'POST',
        data: input,
        ...SCHEDULED_ACTION_MUTATION_OPTIONS,
    });
}

export function cancelScheduledAction(
    scheduledActionId: string,
    input: ScheduledActionEditRevRequest,
): Promise<ScheduledActionResponse> {
    const payload: ScheduledActionEditRevRequest = {
        expected_edit_rev: input.expected_edit_rev,
    };
    return request<ScheduledActionResponse>({
        url: MESSAGING_ENDPOINTS.SCHEDULED_ACTION_CANCEL(scheduledActionId),
        method: 'POST',
        data: payload,
        ...SCHEDULED_ACTION_MUTATION_OPTIONS,
    });
}

export function runScheduledActionNow(
    scheduledActionId: string,
    input: ScheduledActionEditRevRequest,
): Promise<ScheduledActionResponse> {
    const payload: ScheduledActionEditRevRequest = {
        expected_edit_rev: input.expected_edit_rev,
    };
    return request<ScheduledActionResponse>({
        url: MESSAGING_ENDPOINTS.SCHEDULED_ACTION_RUN_NOW(scheduledActionId),
        method: 'POST',
        data: payload,
        ...SCHEDULED_ACTION_MUTATION_OPTIONS,
    });
}

export function getMessagingInvitePreview(
    code: string,
): Promise<MessagingInvitePreviewResponse> {
    return request<MessagingInvitePreviewResponse>({
        url: MESSAGING_ENDPOINTS.INVITE_PREVIEW(code),
        method: 'GET',
    });
}

export function redeemMessagingInvite(code: string): Promise<RedeemMessagingInviteResponse> {
    return request<RedeemMessagingInviteResponse>({
        url: MESSAGING_ENDPOINTS.INVITE_REDEEM(code),
        method: 'POST',
    });
}

export function resolveMessagingPrincipals(ids: string[]): Promise<ResolvePrincipalsResponse> {
    return request<ResolvePrincipalsResponse>({
        url: MESSAGING_ENDPOINTS.PRINCIPALS_RESOLVE,
        method: 'POST',
        data: { ids },
        retryOnNetworkError: false,
    });
}

export function searchMessagingPrincipals(
    query: string,
    limit = 20,
    excludeSelf = true,
): Promise<SearchPrincipalsResponse> {
    const trimmed = query.trim();
    const qs =
        `q=${encodeURIComponent(trimmed)}` +
        `&limit=${encodeURIComponent(String(limit))}` +
        `&exclude_self=${excludeSelf ? 'true' : 'false'}`;
    return request<SearchPrincipalsResponse>({
        url: `${MESSAGING_ENDPOINTS.PRINCIPALS_SEARCH}?${qs}`,
        method: 'GET',
    });
}

export const defaultCoreMessagingApi: CoreMessagingApi = {
    fetchMessagingToken,
    openDirectMessage,
    createMessagingGroup,
    resolveMessagingGroups,
    getMessagingGroupDetail,
    deleteMessagingGroup,
    setMessagingGroupMemberRole,
    createMessagingGroupInvite,
    revokeMessagingGroupInvite,
    getMessagingInvitePreview,
    redeemMessagingInvite,
    resolveMessagingPrincipals,
    searchMessagingPrincipals,
    getAssistantSettings,
    updateAssistantSettings,
    listAssistantKnowledge,
    createAssistantKnowledge,
    updateAssistantKnowledge,
    deleteAssistantKnowledge,
    listAssistantEscalations,
    dismissAssistantEscalation,
    resolveAssistantConflict,
    listAssistantEligibleActivities,
    enableGroupAssistant,
    linkGroupActivity,
    unlinkGroupActivity,
    getGroupViewerStatuses,
    getActivityGroups,
    listAssistantLedGroups,
    draftAssistantReply,
    openPersonalAssistantDm,
    getActionSchema,
    getProposal,
    patchProposalDraft,
    decideProposal,
    listScheduledActions,
    getScheduledAction,
    patchScheduledAction,
    resumeScheduledAction,
    cancelScheduledAction,
    runScheduledActionNow,
};
