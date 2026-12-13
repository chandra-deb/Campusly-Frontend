import { request } from '@/app/data/api/http.client';
import { MESSAGING_ENDPOINTS } from '@/app/core/constants/api.constants';
import type {
    ChatEngineSession,
    ChatHistory,
    ChatLiveToken,
    ChatRoom,
    ChatRoomDetail,
    ChatStatus,
} from '../models/chat.models';

export function getChatStatus(): Promise<ChatStatus> {
    return request<ChatStatus>({ url: MESSAGING_ENDPOINTS.STATUS });
}

export function listChatRooms(): Promise<{ rooms: ChatRoom[] }> {
    return request<{ rooms: ChatRoom[] }>({ url: MESSAGING_ENDPOINTS.ROOMS });
}

export function getChatRoom(conversationId: string): Promise<ChatRoomDetail> {
    return request<ChatRoomDetail>({ url: MESSAGING_ENDPOINTS.ROOM(conversationId) });
}

export function openActivityChatRoom(activityId: number | string): Promise<ChatRoom> {
    return request<ChatRoom>({
        url: MESSAGING_ENDPOINTS.OPEN_ACTIVITY_ROOM(activityId),
        method: 'POST',
    });
}

export function openDirectChat(peerUserId: string): Promise<ChatRoom> {
    return request<ChatRoom>({
        url: MESSAGING_ENDPOINTS.OPEN_DIRECT,
        method: 'POST',
        data: { peer_user_id: peerUserId },
    });
}

export function getChatLiveToken(conversationId: string): Promise<ChatLiveToken> {
    return request<ChatLiveToken>({ url: MESSAGING_ENDPOINTS.LIVE_TOKEN(conversationId) });
}

export class ChatEngineError extends Error {
    statusCode: number;
    body: unknown;

    constructor(message: string, statusCode: number, body: unknown) {
        super(message);
        this.name = 'ChatEngineError';
        this.statusCode = statusCode;
        this.body = body;
    }
}

function engineError(response: { statusCode: number; data: unknown }): ChatEngineError {
    const body = response.data;
    const message =
        typeof body === 'object' && body !== null && 'error' in body
            ? String((body as { error?: unknown }).error ?? 'Request failed')
            : `Messaging engine returned HTTP ${response.statusCode}`;
    return new ChatEngineError(message, response.statusCode, body);
}

function engineRequest<T>(
    session: ChatEngineSession,
    path: string,
    method: 'GET' | 'POST',
    data?: UniApp.RequestOptions['data'],
): Promise<T> {
    return new Promise((resolve, reject) => {
        uni.request({
            url: `${session.apiBase.replace(/\/+$/, '')}${path}`,
            method,
            data,
            timeout: 15000,
            header: {
                Authorization: `Bearer ${session.token}`,
                ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
            },
            success: (response) => {
                if (response.statusCode >= 200 && response.statusCode < 300) {
                    resolve(response.data as T);
                    return;
                }
                reject(engineError(response));
            },
            fail: (error) => {
                reject(
                    new ChatEngineError(
                        error.errMsg ?? 'Network request failed',
                        0,
                        error,
                    ),
                );
            },
        });
    });
}

export function getEngineMessages(
    session: ChatEngineSession,
    conversationId: string,
    after = 0,
    limit = 100,
): Promise<ChatHistory> {
    return engineRequest<ChatHistory>(
        session,
        `/v1/conversations/${conversationId}/messages?after=${after}&limit=${limit}`,
        'GET',
    );
}

export function sendEngineMessage(
    session: ChatEngineSession,
    conversationId: string,
    text: string,
    clientKey: string,
): Promise<{ id: string; seq: number; sender: string; text: string }> {
    return engineRequest(
        session,
        `/v1/conversations/${conversationId}/messages`,
        'POST',
        { text, client_key: clientKey },
    );
}

export function acceptChatInvitation(inviteId: string): Promise<{
    conversation_id: string;
    title: string;
    activity_id: number | null;
}> {
    return request({
        url: MESSAGING_ENDPOINTS.ACCEPT_INVITATION(inviteId),
        method: 'POST',
    });
}
