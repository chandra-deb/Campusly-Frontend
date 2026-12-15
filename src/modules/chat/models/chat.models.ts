export interface MessagingPrincipalProfile {
    id: string;
    display_name: string;
    avatar_url: string | null;
    kind: 'human';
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
}

export interface CreateMessagingGroupResponse extends MessagingGroupSummary {
    active_invite?: MessagingInviteInfo | null;
}

export interface ResolveMessagingGroupsResponse {
    groups: MessagingGroupSummary[];
}

export interface MessagingGroupDetailResponse extends MessagingGroupSummary {
    caller_role: 'member' | 'manager';
    member_count: number;
    active_invite: MessagingInviteInfo | null;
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

export type ChatSocketState = 'connecting' | 'live' | 'offline' | 'denied';
