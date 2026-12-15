import { request } from '@/app/data/api/http.client';
import { MESSAGING_ENDPOINTS } from '@/app/core/constants/api.constants';
import type {
    CreateMessagingGroupInput,
    CreateMessagingGroupResponse,
    MessagingGroupDetailResponse,
    MessagingInviteInfo,
    MessagingInvitePreviewResponse,
    MessagingTokenResponse,
    OpenDirectResponse,
    RedeemMessagingInviteResponse,
    ResolveMessagingGroupsResponse,
    ResolvePrincipalsResponse,
    SearchPrincipalsResponse,
} from '../models/chat.models';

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
};
