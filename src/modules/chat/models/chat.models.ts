export interface ChatStatus {
    enabled: boolean;
    engine_ready: boolean;
    app: string;
    base_url: string;
    ws_url: string;
    token_ttl_seconds: number;
}

export interface ChatRoom {
    conversation_id: string;
    kind: 'group' | 'direct';
    activity_id: number | null;
    title: string;
    member_count: number;
    created_at: string | null;
}

export interface ChatRoomMember {
    user_id: string;
    name: string;
    role: string;
}

export interface ChatRoomDetail extends ChatRoom {
    members: ChatRoomMember[];
}

export interface ChatMessage {
    id: string;
    seq: number;
    sender: string;
    text: string;
}

export interface ChatHistory {
    messages: ChatMessage[];
}

export interface ChatLiveToken {
    token: string;
    expires_at: string;
    conversation_id: string;
    api_base: string;
    ws_url: string;
}

export interface ChatEngineSession {
    apiBase: string;
    wsUrl: string;
    token: string;
    expiresAtMs: number;
}

export type ChatSocketState = 'connecting' | 'live' | 'offline' | 'denied';
