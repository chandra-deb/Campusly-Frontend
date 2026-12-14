import { useAuthStore } from '@/app/store/auth.store';
import {
    getChatLiveToken,
    getChatRoom,
    getEngineMessages,
    listChatRooms,
    openActivityChatRoom,
    sendEngineMessage,
} from '../../api/chat.api';
import type {
    ActivityGroupPreview,
    AssistantSettingsInput,
    ChatActivity,
    ChatConversation,
    ChatGroupDetail,
    ChatInvitePreview,
    ChatMessage,
    ChatRepository,
    ChatRepositoryListener,
    ChatRoom,
    ChatUser,
    ChatViewerRole,
    CreateGroupInput,
    DraftReply,
    LeaderNotification,
    SendMessageInput,
} from '../../models/chat.types';
import type { ChatEngineSession, ChatRoom as ApiChatRoom } from '../../models/chat.models';

function unavailable(feature: string): never {
    throw new Error(`${feature} is not connected to the messaging API yet.`);
}

function sessionFromToken(token: {
    token: string;
    api_base: string;
    ws_url: string;
    expires_at: string;
}): ChatEngineSession {
    const expiresAtMs = Date.parse(token.expires_at);
    return {
        apiBase: token.api_base,
        wsUrl: token.ws_url,
        token: token.token,
        expiresAtMs: Number.isFinite(expiresAtMs)
            ? expiresAtMs
            : Date.now() + 4 * 60_000,
    };
}

function toConversation(room: ApiChatRoom): ChatConversation {
    return {
        id: room.conversation_id,
        kind: room.kind,
        title: room.title,
        subtitle:
            room.kind === 'direct'
                ? 'Direct message'
                : `${room.member_count} members`,
        lastMessage: '',
        lastMessageAt: room.created_at,
        lastMessageSenderId: null,
        unreadCount: 0,
        assistantMode: 'off',
        assistantPaused: false,
        isLeader: false,
        isAdmin: false,
        memberCount: room.member_count,
        activityTitles: [],
        peerId: null,
        openQuestionCount: 0,
    };
}

function toMessage(
    conversationId: string,
    message: { id: string; seq: number; sender: string; text: string },
    names: Map<string, string>,
    index: number,
): ChatMessage {
    const kind = message.sender.startsWith('agent:') ? 'agent' : 'human';
    const subject = message.sender.includes(':')
        ? message.sender.slice(message.sender.indexOf(':') + 1)
        : message.sender;
    return {
        id: message.id,
        conversationId,
        senderId: subject,
        senderName:
            kind === 'agent'
                ? 'Assistant'
                : names.get(subject) ?? (subject === 'assistant' ? 'Assistant' : 'Member'),
        senderKind: kind,
        text: message.text,
        createdAt: new Date(Date.now() + index).toISOString(),
        mentions: [],
    };
}

/**
 * Live adapter for the existing messaging endpoints. The richer group-assistant
 * screens need the AI API, so those methods fail loudly instead of pretending.
 */
export class ApiChatRepository implements ChatRepository {
    readonly source = 'api' as const;

    getViewer(): ChatUser {
        const user = useAuthStore().user.value;
        return {
            id: user?.id ?? 'me',
            name: user?.name ?? 'You',
        };
    }

    getViewerRole(): ChatViewerRole {
        return 'student';
    }

    async listConversations(): Promise<ChatConversation[]> {
        const response = await listChatRooms();
        return response.rooms.map(toConversation);
    }

    async getRoom(conversationId: string): Promise<ChatRoom> {
        const [room, live] = await Promise.all([
            getChatRoom(conversationId),
            getChatLiveToken(conversationId),
        ]);
        const names = new Map(room.members.map((member) => [member.user_id, member.name]));
        const session = sessionFromToken(live);
        const history = await getEngineMessages(session, conversationId, 0, 100);
        const messages = history.messages.map((message, index) =>
            toMessage(conversationId, message, names, index),
        );
        const conversation = toConversation({
            conversation_id: room.conversation_id,
            kind: room.kind,
            activity_id: room.activity_id,
            title: room.title,
            member_count: room.member_count,
            created_at: room.created_at,
        });
        const last = messages[messages.length - 1];
        conversation.lastMessage = last?.text ?? '';
        conversation.lastMessageAt = last?.createdAt ?? conversation.lastMessageAt;
        return {
            conversation,
            group: null,
            messages,
            activities: [],
            knowledge: [],
            viewerStatuses: [],
            viewer: this.getViewer(),
        };
    }

    async sendMessage(input: SendMessageInput): Promise<ChatMessage> {
        const live = await getChatLiveToken(input.conversationId);
        const session = sessionFromToken(live);
        const clientKey = `cams-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const response = await sendEngineMessage(
            session,
            input.conversationId,
            input.text,
            clientKey,
        );
        return toMessage(input.conversationId, response, new Map(), 0);
    }

    async markRead(): Promise<void> {
        // Read receipts are owned by the messaging service, not this adapter.
    }

    getGroupDetail(): Promise<ChatGroupDetail> {
        return unavailable('The leader panel');
    }

    async listEditableActivities(): Promise<ChatActivity[]> {
        return [];
    }

    async getActivity(): Promise<ChatActivity | null> {
        return null;
    }

    async listLedGroups(): Promise<ChatConversation[]> {
        return [];
    }

    createGroup(): Promise<ChatConversation> {
        return unavailable('Creating groups');
    }

    getInvitePreview(): Promise<ChatInvitePreview | null> {
        return unavailable('Invite previews');
    }

    joinGroup(): Promise<ChatConversation> {
        return unavailable('Joining by invite link');
    }

    leaveGroup(): Promise<void> {
        return unavailable('Leaving groups');
    }

    deleteGroup(): Promise<void> {
        return unavailable('Deleting groups');
    }

    addLeader(): Promise<void> {
        return unavailable('Managing leaders');
    }

    removeLeader(): Promise<void> {
        return unavailable('Managing leaders');
    }

    updateAssistantSettings(): Promise<void> {
        return unavailable('Assistant settings');
    }

    linkActivity(): Promise<void> {
        return unavailable('Linking activities');
    }

    unlinkActivity(): Promise<void> {
        return unavailable('Linking activities');
    }

    addKnowledge(): Promise<void> {
        return unavailable('Knowledge management');
    }

    updateKnowledge(): Promise<void> {
        return unavailable('Knowledge management');
    }

    removeKnowledge(): Promise<void> {
        return unavailable('Knowledge management');
    }

    resolveConflict(): Promise<void> {
        return unavailable('Conflict resolution');
    }

    dismissOpenQuestion(): Promise<void> {
        return unavailable('Open questions');
    }

    async listLeaderNotifications(): Promise<LeaderNotification[]> {
        return [];
    }

    async dismissLeaderNotification(): Promise<void> {
        // No-op until the AI API is connected.
    }

    draftReply(): Promise<DraftReply> {
        return unavailable('Draft reply');
    }

    async openActivityGroup(activityId: number): Promise<ChatConversation | null> {
        try {
            return toConversation(await openActivityChatRoom(activityId));
        } catch {
            return null;
        }
    }

    async getActivityGroupPreview(): Promise<ActivityGroupPreview | null> {
        return null;
    }

    async createGroupForActivity(
        activityId: number,
        _title: string,
        _leaderIds: string[],
    ): Promise<ChatConversation> {
        return toConversation(await openActivityChatRoom(activityId));
    }

    async resetDemoData(): Promise<void> {
        // Live data has nothing to reset.
    }

    subscribe(_listener: ChatRepositoryListener): () => void {
        return () => undefined;
    }

    async setViewerRole(): Promise<void> {
        // The live adapter always uses the signed-in account.
    }
}
