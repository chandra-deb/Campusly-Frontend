/**
 * Domain types for the chat + group-assistant product.
 *
 * These are deliberately independent of the messaging engine wire format in
 * `chat.models.ts`: pages talk to the repository, and the repository decides
 * whether it is backed by the scripted demo or the live API.
 */

import type {
    ActionSchemaCatalogResponse,
    PatchScheduledActionRequest,
    ProposalDecisionRequest,
    ProposalDetailResponse,
    ProposalDraftPatchRequest,
    ResumeScheduledActionRequest,
    ScheduledActionEditRevRequest,
    ScheduledActionResponse,
    ScheduledActionsListQuery,
    ScheduledActionsListResponse,
} from './chat.models';

export interface ProposalDetail extends ProposalDetailResponse {
    missingPowers: string[];
}

export type ChatDataSource = 'mock' | 'api';

/** The identity the demo is currently browsing as. */
export type ChatViewerRole =
    | 'student'
    | 'leader'
    | 'president'
    | 'member_drafter'
    | 'member_ops'
    | 'group_assistant';

export type ConversationKind = 'group' | 'direct';
export type SenderKind = 'human' | 'agent';
export type MemberRole = 'leader' | 'member';
/** `What the assistant knows` only ever holds clean items. */
export type KnowledgeStatus = 'answer' | 'pending';
export type OpenQuestionKind = 'question' | 'conflict';
export type OpenQuestionStatus = 'open' | 'dismissed' | 'answered';

/** An explicit group-assistant mode; temporary pause is separate. */
export type AssistantMode = 'auto' | 'mention_only' | 'off';

export type AssistantOutcome =
    | 'answer'
    | 'undecided'
    | 'passed-on'
    | 'already-escalated'
    | 'confirming'
    | 'public-only'
    | 'choose-activity'
    | 'personal-status'
    | 'decline';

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
    /** Organization that owns the activity. Knowledge never crosses orgs. */
    orgId: string;
    title: string;
    status: 'DRAFT' | 'PUBLISHED' | 'ACTIVE' | 'COMPLETED';
    description: string;
    dateLabel: string;
    venue: string;
    registrationCloseLabel?: string;
    publicFacts: string[];
    /** Key requirements shown in the activity sheet. */
    requirements?: string[];
    /** User ids that may link this activity to a group. */
    editableBy: string[];
}

export interface AssistantConfig {
    mode: AssistantMode;
    pausedUntil: string | null;
}

export interface ChatGroup {
    id: string;
    /** Owning organization; same-org activity knowledge may be shared. */
    orgId: string;
    name: string;
    description: string;
    memberCount: number;
    members: ChatMember[];
    leaderIds: string[];
    adminIds: string[];
    activityIds: number[];
    assistant: AssistantConfig;
    /** Optional so older mock fixtures remain valid; live groups always populate it. */
    assistantEnabled?: boolean;
    orgNumericId?: number | null;
    orgName?: string | null;
    inviteToken: string;
    inviteMaxUses?: number | null;
    inviteUseCount?: number;
    createdAt: string;
}

export interface AssistantSource {
    label: string;
    /** Present when the source is a message the room can jump to. */
    messageId?: string;
    /** Present when the source is a covered activity page. */
    activityId?: number;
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
}

/** Official organization notice metadata on a human group message. */
export interface OrgNoticeMeta {
    orgId: number;
    orgName: string;
    title?: string;
    proposalId?: string;
    scheduledActionId?: string;
}

export interface ChatMessage {
    id: string;
    conversationId: string;
    senderId: string;
    senderName: string;
    senderKind: SenderKind;
    text: string;
    createdAt: string;
    seq?: number;
    redactedAt?: string;
    recalled?: boolean;
    replyToId?: string;
    mentions: string[];
    assistant?: AssistantReply;
    personalAssistant?: PersonalAssistantMessage;
    orgNotice?: OrgNoticeMeta;
    /** Set while the mocked engine is composing this message. */
    pending?: boolean;
}

export interface PersonalReportMetric {
    label: string;
    value: string;
}

export type PersonalAssistantMessage =
    | {
          kind: 'proposal';
          headline: string;
          body: string;
          proposalId: string;
          revision: number;
          proposalKind: string;
          summary: string;
          suggestions: AssistantSuggestion[];
          origin?: 'self' | 'member_request';
          requestedByName?: string;
      }
    | {
          kind: 'report';
          headline: string;
          body: string;
          reportType: string;
          metrics: PersonalReportMetric[];
          activityId?: number;
          suggestions: AssistantSuggestion[];
      }
    | {
          kind: 'reply';
          headline: string;
          body: string;
          activityId?: number;
          proposalId?: string;
          scheduledActionId?: string;
          suggestions: AssistantSuggestion[];
      };

export interface PersonalDmOrg {
    orgId: number;
    name: string;
    role: 'PRESIDENT' | 'MEMBER' | 'ADMIN';
    isActing: boolean;
    displayTitle: string | null;
    powers: string[];
    can_manage_members?: boolean;
    can_manage_acting_presidents?: boolean;
    canManageMembers?: boolean;
    canManageActingPresidents?: boolean;
}

export interface PersonalAssistantDmInfo {
    eligible: boolean;
    conversationId: string | null;
    agentSub: string | null;
    assistantName: string | null;
    defaultTimezone: string;
    organizations: PersonalDmOrg[];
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
    assistantMode: AssistantMode;
    assistantPaused: boolean;
    isLeader: boolean;
    isAdmin: boolean;
    memberCount: number;
    activityTitles: string[];
    /** Linked activity ids when the source provides them (e.g. led-group discovery). */
    activityIds?: number[];
    /** The other participant's user id for direct conversations (avatar seed). */
    peerId: string | null;
    /** Open escalations waiting on this viewer, leaders only. */
    openQuestionCount: number;
    /** The organizer's private V2 Personal Assistant DM. */
    isPersonalAssistant?: boolean;
    /** Core-authoritative ability to manage this group's assistant (manager or group_assistant.manage). */
    canManageAssistant?: boolean;
}

/** A viewer's own, private status for a covered activity. */
export type PersonalStatusKind =
    | 'registered'
    | 'waitlist'
    | 'checked-in'
    | 'check-in-open'
    | 'not-registered';

export interface ViewerActivityStatus {
    activityId: number;
    kind: PersonalStatusKind;
    /** Short label, e.g. "Registered" or "Waitlist #3". */
    label: string;
    /** One line of private context for the viewer. */
    detail: string;
}

export interface ChatRoom {
    conversation: ChatConversation;
    group: ChatGroup | null;
    messages: ChatMessage[];
    /** Activities the group covers, for the top activity bar and its sheet. */
    activities: ChatActivity[];
    /** Leader-only clean knowledge for inline `Remembered · Undo`. */
    knowledge: KnowledgeItem[];
    /** True when the group assistant endpoints are unavailable (404/501/503). */
    assistantUnavailable?: boolean;
    /** The viewer's own status per covered activity; never posted publicly. */
    viewerStatuses: ViewerActivityStatus[];
    viewer: ChatUser;
}

/** Lightweight assistant refresh payload for an already-open room. */
export interface RoomAssistantState {
    assistantMode: AssistantMode;
    assistantPaused: boolean;
    pausedUntil: string | null;
    knowledge: KnowledgeItem[];
    assistantUnavailable: boolean;
}

export interface ChatGroupDetail {
    conversation: ChatConversation;
    group: ChatGroup;
    assistantActivityTitles: string[];
    coveredActivities: ChatActivity[];
    knowledge: KnowledgeItem[];
    openQuestions: OpenQuestion[];
    conflicts: OpenQuestion[];
    linkableActivities: ChatActivity[];
    viewer: ChatUser;
    /** True when the group assistant endpoints are unavailable (404/501/503). */
    assistantUnavailable?: boolean;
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
    /** `chat` for messages learned in chat, `manual` for Leader Panel entries. */
    sourceKind?: 'chat' | 'manual';
    /** Absent for knowledge typed in the leader panel. */
    sourceMessageId?: string;
    activityId?: number;
}

export type ConflictKind = 'leader-vs-leader' | 'leader-vs-core';

export interface ConflictOption {
    id: string;
    /** "Chandra", "Shiva" or "Activity page". */
    label: string;
    value: string;
    authorId?: string;
    authorName?: string;
    messageId?: string;
    /** False when the option belongs to a sibling group in the same org. */
    isLocal?: boolean;
    /** False when the knowledge item was already edited/removed. */
    isActive?: boolean;
    sourceKind?: 'chat' | 'manual';
}

/**
 * Structured conflict details live on the conflict escalation itself, so
 * disputed Core facts never pollute `What the assistant knows`.
 */
export interface ConflictDetails {
    kind: ConflictKind;
    topic: string;
    activityId?: number;
    summary: string;
    options: ConflictOption[];
    /** Leader-vs-Core: the disputed Core field and its current value. */
    coreField?: string;
    coreValue?: string;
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
    conflictDetails?: ConflictDetails;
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
    assistantMode: AssistantMode;
}

export interface ActivityGroupPreview {
    conversationId: string;
    title: string;
    memberCount: number;
    activityTitle: string;
    assistantMode: AssistantMode;
}

export interface CreateGroupInput {
    name: string;
    description: string;
    activityIds: number[];
    orgId?: number;
    enableAssistant?: boolean;
    assistantMode?: AssistantMode;
    clientKey?: string;
}

export interface EnableAssistantInput {
    orgId?: number;
    activityIds?: number[];
    mode?: AssistantMode;
}

export interface SendMessageInput {
    conversationId: string;
    text: string;
    replyToId?: string;
}

export interface AssistantSettingsInput {
    mode?: AssistantMode;
    pauseMinutes?: number | null;
    pausedUntil?: string | null;
}

export interface KnowledgeInput {
    topic?: string;
    statement: string;
    status: KnowledgeStatus;
    activityId?: number | null;
}

export type ResolveConflictInput =
    | { action: 'choose_item'; winningItemId: string }
    | { action: 'confirm_core' };

export interface ResolveConflictResult {
    conflictId: string;
    clarificationSuggestion: string;
    unchangedForeignItemIds: string[];
    closedRelatedConflictIds: string[];
}

export type DraftReplyOutcome =
    | 'answer'
    | 'undecided'
    | 'confirming'
    | 'public-only'
    | 'ambiguous'
    | 'unanswered'
    | 'decline';

export interface DraftReplySaveTarget {
    groupId: string;
    conversationId: string;
    name: string;
    orgId: number;
    orgName: string;
    activityIds: number[];
}

export interface DraftReplySource {
    kind: 'activity' | 'knowledge';
    label: string;
    activityId?: number | null;
    groupId?: string | null;
}

/** A private DM draft plus the source it was grounded in. */
export interface DraftReply {
    outcome?: DraftReplyOutcome;
    text: string;
    note?: string | null;
    sourceLabel: string;
    sources?: DraftReplySource[];
    topic?: string;
    activityId?: number | null;
    canSaveToKnowledge?: boolean;
    saveTargets?: DraftReplySaveTarget[];
}

export interface ChatInviteSummary {
    code: string;
    maxUses: number | null;
    useCount: number;
}

export type ConversationChangeReason = 'read-ack' | 'assistant' | 'metadata';

export type ChatRepositoryEvent =
    | { type: 'message'; conversationId: string; message: ChatMessage }
    | { type: 'message-recalled'; conversationId: string; message: ChatMessage }
    | {
          type: 'conversation-changed';
          conversationId: string;
          reason?: ConversationChangeReason;
      }
    | { type: 'room-degraded'; conversationId: string; reason: 'ws_handshake' }
    | { type: 'room-ready'; conversationId: string }
    | { type: 'room-error'; conversationId: string; terminal: boolean; message: string }
    | { type: 'notification'; notification: LeaderNotification };

export type ChatRepositoryListener = (event: ChatRepositoryEvent) => void;

export interface ChatRepository {
    readonly source: ChatDataSource;
    getViewer(): ChatUser;
    listConversations(): Promise<ChatConversation[]>;
    getRoom(conversationId: string): Promise<ChatRoom>;
    /** Lightweight settings + leader knowledge refresh without re-fetching room history. */
    refreshRoomAssistant(conversationId: string): Promise<RoomAssistantState>;
    sendMessage(input: SendMessageInput): Promise<ChatMessage>;
    markRead(conversationId: string): Promise<void>;
    searchUsers(query: string): Promise<ChatUser[]>;
    openDirectConversation(userId: string): Promise<ChatConversation>;
    recallMessage(conversationId: string, messageId: string): Promise<ChatMessage>;
    loadOlderMessages(conversationId: string, beforeSeq: number): Promise<ChatMessage[]>;
    regenerateInvite(
        conversationId: string,
        maxUses?: number | null,
    ): Promise<ChatInviteSummary>;
    revokeInvite(conversationId: string): Promise<void>;
    enterRoom(conversationId: string): Promise<void>;
    exitRoom(conversationId: string): Promise<void>;
    getGroupDetail(conversationId: string): Promise<ChatGroupDetail>;
    listEditableActivities(): Promise<ChatActivity[]>;
    /** One activity by id, for source pills and the activity sheet. */
    getActivity(activityId: number): Promise<ChatActivity | null>;
    listLedGroups(): Promise<ChatConversation[]>;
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
    enableAssistant(conversationId: string, input: EnableAssistantInput): Promise<void>;
    linkActivity(conversationId: string, activityId: number): Promise<void>;
    unlinkActivity(conversationId: string, activityId: number): Promise<void>;
    addKnowledge(conversationId: string, input: KnowledgeInput): Promise<void>;
    updateKnowledge(
        conversationId: string,
        knowledgeId: string,
        input: KnowledgeInput,
    ): Promise<void>;
    removeKnowledge(conversationId: string, knowledgeId: string): Promise<void>;
    resolveConflict(
        conversationId: string,
        questionId: string,
        input: ResolveConflictInput,
    ): Promise<ResolveConflictResult>;
    dismissOpenQuestion(conversationId: string, questionId: string): Promise<void>;
    listLeaderNotifications(): Promise<LeaderNotification[]>;
    dismissLeaderNotification(notificationId: string): Promise<void>;
    draftReply(conversationId: string, messageId: string): Promise<DraftReply>;
    openPersonalAssistantDm(): Promise<PersonalAssistantDmInfo>;
    getActionSchema(): Promise<ActionSchemaCatalogResponse>;
    getProposal(proposalId: string): Promise<ProposalDetail | null>;
    patchProposalDraft(
        proposalId: string,
        input: ProposalDraftPatchRequest,
    ): Promise<ProposalDetail>;
    decideProposal(
        proposalId: string,
        input: ProposalDecisionRequest,
    ): Promise<ProposalDetail>;
    listScheduledActions(query?: ScheduledActionsListQuery): Promise<ScheduledActionsListResponse>;
    getScheduledAction(scheduledActionId: string): Promise<ScheduledActionResponse | null>;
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
