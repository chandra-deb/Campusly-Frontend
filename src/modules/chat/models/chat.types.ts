/**
 * Domain types for the chat + group-assistant product.
 *
 * These are deliberately independent of the messaging engine wire format in
 * `chat.models.ts`: pages talk to the repository, and the repository decides
 * whether it is backed by the scripted demo or the live API.
 */

export type ChatDataSource = 'mock' | 'api';

/** The identity the demo is currently browsing as. */
export type ChatViewerRole = 'student' | 'leader' | 'president';

export type ConversationKind = 'group' | 'direct';
export type SenderKind = 'human' | 'agent';
export type MemberRole = 'leader' | 'member';
export type KnowledgeStatus = 'answer' | 'pending' | 'conflict';
export type OpenQuestionKind = 'question' | 'conflict';
export type OpenQuestionStatus = 'open' | 'dismissed' | 'answered';

export type AssistantOutcome =
    | 'answer'
    | 'undecided'
    | 'passed-on'
    | 'already-escalated'
    | 'confirming'
    | 'public-only'
    | 'choose-activity'
    | 'decline'
    | 'closed-loop';

export interface ChatUser {
    id: string;
    name: string;
    /** Viewer-facing role label, e.g. "President" or "CESS member". */
    headline?: string;
    isAgent?: boolean;
}

export interface ChatMember extends ChatUser {
    role: MemberRole;
    joinedAt: string;
}

export interface ChatActivity {
    id: number;
    title: string;
    status: 'DRAFT' | 'PUBLISHED' | 'ACTIVE' | 'COMPLETED';
    description: string;
    dateLabel: string;
    venue: string;
    registrationCloseLabel?: string;
    publicFacts: string[];
    /** User ids that may link this activity to a group. */
    editableBy: string[];
}

export interface AssistantConfig {
    enabled: boolean;
    pausedUntil: string | null;
}

export interface ChatGroup {
    id: string;
    name: string;
    description: string;
    memberCount: number;
    members: ChatMember[];
    leaderIds: string[];
    adminIds: string[];
    activityIds: number[];
    assistant: AssistantConfig;
    inviteToken: string;
    createdAt: string;
}

export interface AssistantSource {
    label: string;
    /** Present when the source is a message the room can jump to. */
    messageId?: string;
}

export interface AssistantSuggestion {
    label: string;
    message: string;
}

export interface AssistantReply {
    outcome: AssistantOutcome;
    headline: string;
    body: string;
    sources: AssistantSource[];
    suggestions: AssistantSuggestion[];
    topic?: string;
    activityId?: number;
    /** For closed-loop replies: the leader message that answered the question. */
    answeringMessageId?: string;
    answeringName?: string;
}

export interface ChatMessage {
    id: string;
    conversationId: string;
    senderId: string;
    senderName: string;
    senderKind: SenderKind;
    text: string;
    createdAt: string;
    replyToId?: string;
    mentions: string[];
    assistant?: AssistantReply;
    /** Set while the mocked engine is composing this message. */
    pending?: boolean;
}

export interface MessagePreview {
    messageId: string;
    senderName: string;
    text: string;
}

export interface ChatConversation {
    id: string;
    kind: ConversationKind;
    title: string;
    subtitle: string;
    lastMessage: string;
    lastMessageAt: string | null;
    lastMessageSenderId: string | null;
    unreadCount: number;
    assistantEnabled: boolean;
    assistantPaused: boolean;
    isLeader: boolean;
    isAdmin: boolean;
    memberCount: number;
    activityTitles: string[];
}

export interface ChatRoom {
    conversation: ChatConversation;
    group: ChatGroup | null;
    messages: ChatMessage[];
    assistantTyping: boolean;
    viewer: ChatUser;
}

export interface ChatGroupDetail {
    conversation: ChatConversation;
    group: ChatGroup;
    assistantActivityTitles: string[];
    coveredActivities: ChatActivity[];
    knowledge: KnowledgeItem[];
    openQuestions: OpenQuestion[];
    linkableActivities: ChatActivity[];
    viewer: ChatUser;
}

export interface KnowledgeItem {
    id: string;
    conversationId: string;
    topic: string;
    statement: string;
    authorId: string;
    authorName: string;
    createdAt: string;
    status: KnowledgeStatus;
    sourceMessageId: string;
    activityId?: number;
}

export interface OpenQuestion {
    id: string;
    conversationId: string;
    questionMessageId: string;
    questionText: string;
    askerName: string;
    kind: OpenQuestionKind;
    status: OpenQuestionStatus;
    createdAt: string;
    note?: string;
}

export interface LeaderNotification {
    id: string;
    conversationId: string;
    conversationTitle: string;
    questionMessageId: string;
    text: string;
    askerName: string;
    kind: OpenQuestionKind;
    createdAt: string;
}

export interface ChatInvitePreview {
    token: string;
    conversationId: string;
    groupName: string;
    description: string;
    memberCount: number;
    activityTitles: string[];
    leaderNames: string[];
    alreadyMember: boolean;
}

export interface ActivityGroupPreview {
    conversationId: string;
    title: string;
    memberCount: number;
    activityTitle: string;
    assistantEnabled: boolean;
}

export interface CreateGroupInput {
    name: string;
    description: string;
    activityIds: number[];
}

export interface SendMessageInput {
    conversationId: string;
    text: string;
    replyToId?: string;
}

export interface AssistantSettingsInput {
    enabled?: boolean;
    pauseMinutes?: number | null;
    pausedUntil?: string | null;
}

export type ChatRepositoryEvent =
    | { type: 'message'; conversationId: string; message: ChatMessage }
    | { type: 'typing'; conversationId: string; typing: boolean }
    | { type: 'conversation-changed'; conversationId: string }
    | { type: 'notification'; notification: LeaderNotification };

export type ChatRepositoryListener = (event: ChatRepositoryEvent) => void;

export interface ChatRepository {
    readonly source: ChatDataSource;
    getViewer(): ChatUser;
    listConversations(): Promise<ChatConversation[]>;
    getRoom(conversationId: string): Promise<ChatRoom>;
    sendMessage(input: SendMessageInput): Promise<ChatMessage>;
    markRead(conversationId: string): Promise<void>;
    getGroupDetail(conversationId: string): Promise<ChatGroupDetail>;
    listEditableActivities(): Promise<ChatActivity[]>;
    createGroup(input: CreateGroupInput): Promise<ChatConversation>;
    getInvitePreview(token: string): Promise<ChatInvitePreview | null>;
    joinGroup(token: string): Promise<ChatConversation>;
    leaveGroup(conversationId: string): Promise<void>;
    deleteGroup(conversationId: string): Promise<void>;
    addLeader(conversationId: string, userId: string): Promise<void>;
    removeLeader(conversationId: string, userId: string): Promise<void>;
    updateAssistantSettings(
        conversationId: string,
        input: AssistantSettingsInput,
    ): Promise<void>;
    linkActivity(conversationId: string, activityId: number): Promise<void>;
    unlinkActivity(conversationId: string, activityId: number): Promise<void>;
    removeKnowledge(conversationId: string, knowledgeId: string): Promise<void>;
    dismissOpenQuestion(conversationId: string, questionId: string): Promise<void>;
    listLeaderNotifications(): Promise<LeaderNotification[]>;
    dismissLeaderNotification(notificationId: string): Promise<void>;
    draftReply(conversationId: string, messageId: string): Promise<string>;
    openActivityGroup(activityId: number): Promise<ChatConversation | null>;
    getActivityGroupPreview(activityId: number): Promise<ActivityGroupPreview | null>;
    createGroupForActivity(
        activityId: number,
        title: string,
        leaderIds: string[],
    ): Promise<ChatConversation>;
    resetDemoData(): Promise<void>;
    subscribe(listener: ChatRepositoryListener): () => void;
    setViewerRole(role: ChatViewerRole): Promise<void>;
    getViewerRole(): ChatViewerRole;
}
