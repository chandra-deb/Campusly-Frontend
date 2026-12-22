import { request } from '@/app/data/api/http.client';
import { MESSAGING_ENDPOINTS } from '@/app/core/constants/api.constants';
import type {
    AssistantEscalationsResponse,
    AssistantKnowledgeItemResponse,
    AssistantKnowledgeListResponse,
    AssistantSettingsResponse,
    CreateAssistantKnowledgeRequest,
    CreateMessagingGroupInput,
    CreateMessagingGroupResponse,
    DismissEscalationResponse,
    MessagingGroupDetailResponse,
    MessagingInviteInfo,
    MessagingInvitePreviewResponse,
    MessagingTokenResponse,
    OpenDirectResponse,
    RedeemMessagingInviteResponse,
    ResolveConflictRequest,
    ResolveConflictResponse,
    ResolveMessagingGroupsResponse,
    ResolvePrincipalsResponse,
    SearchPrincipalsResponse,
    UpdateAssistantKnowledgeRequest,
    UpdateAssistantKnowledgeResponse,
    UpdateAssistantSettingsRequest,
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
};
