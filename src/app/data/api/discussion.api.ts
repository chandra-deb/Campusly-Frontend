import { API_CONFIG, DISCUSSION_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request, ApiError } from '@/app/data/api/http.client';
import { asDiscussionError } from '@/app/data/models/discussion-error';
import {
    mapAnnouncementLink,
    mapChatMessage,
    mapHistory,
    mapJoinResult,
    mapPinAction,
    mapReadState,
    mapSubscriptionTicket,
    type AnnouncementLink,
    type ChatPinAction,
    type DiscussionHistory,
    type DiscussionMessage,
    type JoinResult,
    type MessageVisibility,
    type SubscriptionTicket,
} from '@/app/data/models/discussion.models';

export interface SendMessagePayload {
    clientMessageId: string;
    body: string;
    kind: 'text' | 'notice';
    visibility?: MessageVisibility;
    replyToMessageId?: string | null;
}

async function call<T>(
    url: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    data: UniApp.RequestOptions['data'] | undefined,
    map: (v: unknown) => T,
): Promise<T> {
    try {
        const response = await request<unknown>({ url, method, ...(data === undefined ? {} : { data }) });
        return map(response);
    } catch (error) {
        throw asDiscussionError(error);
    }
}

export const getAnnouncementLink = (activityId: number): Promise<AnnouncementLink> =>
    call(DISCUSSION_ENDPOINTS.ANNOUNCEMENT_LINK(activityId), 'GET', undefined, mapAnnouncementLink);

export const recoverDiscussion = (activityId: number): Promise<{ roomId: string }> =>
    call(DISCUSSION_ENDPOINTS.RECOVER(activityId), 'POST', undefined, (value) => {
        const source = value as Record<string, unknown>;
        return { roomId: String(source.room_id ?? '') };
    });

export const joinDiscussion = (token: string): Promise<JoinResult> =>
    call(DISCUSSION_ENDPOINTS.JOIN, 'POST', { token }, mapJoinResult);

/** First commit returns 201, matching retry 200. Both resolve to the same canonical message. */
export const sendMessage = (activityId: number, payload: SendMessagePayload): Promise<DiscussionMessage> =>
    call(DISCUSSION_ENDPOINTS.MESSAGES(activityId), 'POST', {
        client_message_id: payload.clientMessageId,
        body: payload.body,
        kind: payload.kind,
        ...(payload.visibility && { visibility: payload.visibility }),
        ...(payload.replyToMessageId && { reply_to_message_id: payload.replyToMessageId }),
    }, mapChatMessage);

export const getHistory = (
    activityId: number,
    afterSequence = 0,
    limit = 50,
): Promise<DiscussionHistory> =>
    call(
        `${DISCUSSION_ENDPOINTS.MESSAGES(activityId)}?after_sequence=${afterSequence}&limit=${limit}`,
        'GET',
        undefined,
        mapHistory,
    );

export const acknowledgeRead = (activityId: number, sequence: number): Promise<number> =>
    call(DISCUSSION_ENDPOINTS.READ_STATE(activityId), 'PUT', { sequence }, mapReadState);

export const pinNotice = (activityId: number, sequence: number | null): Promise<ChatPinAction> =>
    call(DISCUSSION_ENDPOINTS.PIN(activityId), 'PUT', { sequence }, mapPinAction);

export const deleteGroup = (activityId: number, confirmation: string): Promise<void> =>
    call(DISCUSSION_ENDPOINTS.DELETE(activityId), 'DELETE', { confirmation }, () => undefined);

export const getSubscriptionTicket = (activityId: number): Promise<SubscriptionTicket> =>
    call(DISCUSSION_ENDPOINTS.SUBSCRIPTION_TOKEN(activityId), 'POST', undefined, mapSubscriptionTicket);

/** The WebSocket starts on the API origin (B0); a gateway origin can be injected later. */
export function discussionWebSocketUrl(activityId: number): string {
    const configured = import.meta.env.VITE_CHAT_WS_URL?.trim();
    const base = (configured || API_CONFIG.BASE_URL).replace(/\/+$/, '');
    const wsBase = base.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
    return `${wsBase}${DISCUSSION_ENDPOINTS.WEBSOCKET(activityId)}`;
}

export { ApiError };
