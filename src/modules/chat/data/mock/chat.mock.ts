import type {
    ActivityGroupPreview,
    AssistantReply,
    AssistantSettingsInput,
    ChatActivity,
    ChatConversation,
    ChatGroup,
    ChatGroupDetail,
    ChatInvitePreview,
    ChatMessage,
    ChatRepository,
    ChatRepositoryEvent,
    ChatRepositoryListener,
    ChatRoom,
    ChatUser,
    ChatViewerRole,
    CreateGroupInput,
    LeaderNotification,
    SendMessageInput,
} from '../../models/chat.types';
import {
    DEMO_ACTIVITIES,
    DEMO_STATE_VERSION,
    DEMO_USERS,
    VIEWER_BY_ROLE,
    activityById,
    createSeedState,
    type MockChatState,
} from './seed';
import {
    closedLoopReply,
    decideAssistantReply,
    isSocialChatter,
    readLeaderStatement,
    type AssistantContext,
    type AssistantDecision,
    type LeaderStatementEffect,
} from './assistant-engine';
import { formatShortDate } from '../../utils/chat-time';
import { extractMentions } from '../../utils/chat-text';
import {
    CHAT_DATA_STORAGE_KEY,
    CHAT_ROLE_STORAGE_KEY,
} from '../chat.config';
import { setSessionRole } from '../chat.session';

interface MockRepositoryOptions {
    now?: () => Date;
    assistantDelayMs?: number;
    persist?: boolean;
}

const LEARNABLE_TOPICS = new Set([
    'java',
    'certificate',
    'deadline',
    'food',
    'venue',
    'laptop',
    'dress',
    'team',
]);

function isPendingStatement(text: string): boolean {
    return /(depends on|waiting on|not decided|not confirmed|will tell|we.ll tell|let you know|tbd|still)/i.test(
        text,
    );
}

function firstName(name: string): string {
    return name.trim().split(/\s+/)[0] ?? name;
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

export class MockChatRepository implements ChatRepository {
    readonly source = 'mock' as const;

    private state: MockChatState;
    private listeners = new Set<ChatRepositoryListener>();
    private typing = new Set<string>();
    private pendingTimers = new Set<ReturnType<typeof setTimeout>>();
    private messageCounter = 0;
    private readonly now: () => Date;
    private readonly assistantDelayMs: number;
    private readonly persistEnabled: boolean;

    constructor(options: MockRepositoryOptions = {}) {
        this.now = options.now ?? (() => new Date());
        this.assistantDelayMs = options.assistantDelayMs ?? 1450;
        this.persistEnabled = options.persist ?? true;
        this.state = this.loadState();
        this.state.viewerRole = this.getViewerRole();
    }

    private get storageAvailable(): boolean {
        return this.persistEnabled && typeof uni !== 'undefined';
    }

    private loadState(): MockChatState {
        if (this.storageAvailable) {
            try {
                const stored = uni.getStorageSync(CHAT_DATA_STORAGE_KEY) as
                    | MockChatState
                    | string
                    | null;
                const parsed =
                    typeof stored === 'string'
                        ? (JSON.parse(stored) as MockChatState)
                        : stored;
                if (parsed && parsed.version === DEMO_STATE_VERSION && parsed.groups) {
                    return parsed;
                }
            } catch {
                // Corrupt demo storage should never block the preview.
            }
        }
        return createSeedState(this.now());
    }

    private save(): void {
        if (!this.storageAvailable) return;
        try {
            uni.setStorageSync(CHAT_DATA_STORAGE_KEY, this.state);
        } catch {
            // Storage quota or private mode: the in-memory demo keeps working.
        }
    }

    getViewerRole(): ChatViewerRole {
        if (typeof uni !== 'undefined') {
            try {
                const stored = uni.getStorageSync(CHAT_ROLE_STORAGE_KEY);
                if (stored === 'student' || stored === 'leader' || stored === 'president') {
                    return stored;
                }
            } catch {
                // Fall through to the seed role.
            }
        }
        return this.state?.viewerRole ?? 'student';
    }

    getViewer(): ChatUser {
        return DEMO_USERS[VIEWER_BY_ROLE[this.getViewerRole()]] ?? DEMO_USERS['u-ayesha'];
    }

    async setViewerRole(role: ChatViewerRole): Promise<void> {
        this.state.viewerRole = role;
        setSessionRole(role);
        if (typeof uni !== 'undefined') {
            try {
                uni.setStorageSync(CHAT_ROLE_STORAGE_KEY, role);
            } catch {
                // Ignore storage failures in the preview.
            }
        }
        this.save();
        for (const id of Object.keys(this.state.groups)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
        for (const id of Object.keys(this.state.directChats)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
    }

    subscribe(listener: ChatRepositoryListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private emit(event: ChatRepositoryEvent): void {
        for (const listener of this.listeners) {
            try {
                listener(event);
            } catch {
                // A page listener must never break the demo data layer.
            }
        }
    }

    private schedule(callback: () => void, delay: number): void {
        const timer = setTimeout(() => {
            this.pendingTimers.delete(timer);
            callback();
        }, delay);
        this.pendingTimers.add(timer);
    }

    /** Test helper: wait for scripted assistant messages to land. */
    async settle(): Promise<void> {
        while (this.pendingTimers.size) {
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
    }

    private nextMessageId(prefix = 'm'): string {
        this.messageCounter += 1;
        return `${prefix}-${this.now().getTime()}-${this.messageCounter}`;
    }

    private groupMessages(conversationId: string): ChatMessage[] {
        return this.state.messages
            .filter((message) => message.conversationId === conversationId)
            .sort((a, b) => {
                const delta = Date.parse(a.createdAt) - Date.parse(b.createdAt);
                return delta !== 0 ? delta : a.id.localeCompare(b.id);
            });
    }

    private groupFor(conversationId: string): ChatGroup | undefined {
        return this.state.groups[conversationId];
    }

    private isGroupConversation(conversationId: string): boolean {
        return Boolean(this.groupFor(conversationId));
    }

    private directChatFor(conversationId: string) {
        return this.state.directChats[conversationId];
    }

    private requireGroup(conversationId: string): ChatGroup {
        const group = this.groupFor(conversationId);
        if (!group) throw new Error('This group no longer exists.');
        return group;
    }

    private requireMembership(conversationId: string, group?: ChatGroup): ChatGroup | null {
        const viewer = this.getViewer();
        const resolved = group ?? this.groupFor(conversationId);
        if (resolved) {
            if (!resolved.members.some((member) => member.id === viewer.id)) {
                throw new Error('Join this group to see its messages.');
            }
            return resolved;
        }
        const direct = this.directChatFor(conversationId);
        if (!direct) throw new Error('Conversation not found.');
        if (!direct.participantIds.includes(viewer.id)) {
            throw new Error('This conversation is private.');
        }
        return null;
    }

    private requireLeader(conversationId: string): ChatGroup {
        const group = this.requireGroup(conversationId);
        const viewer = this.getViewer();
        if (!group.leaderIds.includes(viewer.id)) {
            throw new Error('Only group leaders can do that.');
        }
        return group;
    }

    private leadsAnyGroup(userId: string): boolean {
        return Object.values(this.state.groups).some((group) =>
            group.leaderIds.includes(userId),
        );
    }

    private markReadMarker(conversationId: string, userId: string): void {
        const markers = this.state.readMarkers[conversationId] ?? {};
        markers[userId] = this.now().toISOString();
        this.state.readMarkers[conversationId] = markers;
    }

    private unreadCount(conversationId: string, userId: string): number {
        const marker = this.state.readMarkers[conversationId]?.[userId];
        const markerMs = marker ? Date.parse(marker) : 0;
        return this.groupMessages(conversationId).filter(
            (message) =>
                message.senderId !== userId &&
                Date.parse(message.createdAt) > markerMs,
        ).length;
    }

    private conversationFor(conversationId: string): ChatConversation {
        const viewer = this.getViewer();
        const group = this.groupFor(conversationId);
        const messages = this.groupMessages(conversationId);
        const last = messages[messages.length - 1];
        if (group) {
            const activityTitles = group.activityIds
                .map((id) => activityById(id)?.title)
                .filter((title): title is string => Boolean(title));
            return {
                id: group.id,
                kind: 'group',
                title: group.name,
                subtitle: `${group.memberCount} member${
                    group.memberCount === 1 ? '' : 's'
                } · ${activityTitles[0] ?? 'Social group'}`,
                lastMessage: last?.text ?? 'No messages yet',
                lastMessageAt: last?.createdAt ?? group.createdAt,
                lastMessageSenderId: last?.senderId ?? null,
                unreadCount: this.unreadCount(group.id, viewer.id),
                assistantEnabled: group.assistant.enabled,
                assistantPaused: this.isPaused(group),
                isLeader: group.leaderIds.includes(viewer.id),
                isAdmin: group.adminIds.includes(viewer.id),
                memberCount: group.memberCount,
                activityTitles,
            };
        }
        const direct = this.directChatFor(conversationId);
        if (!direct) throw new Error('Conversation not found.');
        const otherId = direct.participantIds.find((id) => id !== viewer.id);
        const other = otherId ? DEMO_USERS[otherId] : undefined;
        return {
            id: direct.id,
            kind: 'direct',
            title: other?.name ?? 'Direct message',
            subtitle: 'Direct message',
            lastMessage: last?.text ?? 'No messages yet',
            lastMessageAt: last?.createdAt ?? direct.createdAt,
            lastMessageSenderId: last?.senderId ?? null,
            unreadCount: this.unreadCount(direct.id, viewer.id),
            assistantEnabled: false,
            assistantPaused: false,
            isLeader: this.leadsAnyGroup(viewer.id),
            isAdmin: false,
            memberCount: 2,
            activityTitles: [],
        };
    }

    private isPaused(group: ChatGroup): boolean {
        if (!group.assistant.pausedUntil) return false;
        const until = Date.parse(group.assistant.pausedUntil);
        return Number.isFinite(until) && until > this.now().getTime();
    }

    async listConversations(): Promise<ChatConversation[]> {
        const viewer = this.getViewer();
        const ids: string[] = [];
        for (const group of Object.values(this.state.groups)) {
            if (group.members.some((member) => member.id === viewer.id)) ids.push(group.id);
        }
        for (const direct of Object.values(this.state.directChats)) {
            if (direct.participantIds.includes(viewer.id)) ids.push(direct.id);
        }
        return ids
            .map((id) => this.conversationFor(id))
            .sort((a, b) => {
                const aTime = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
                const bTime = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
                if (aTime === bTime) return a.title.localeCompare(b.title);
                return bTime - aTime;
            });
    }

    async getRoom(conversationId: string): Promise<ChatRoom> {
        const group = this.requireMembership(conversationId);
        const conversation = this.conversationFor(conversationId);
        const messages = this.groupMessages(conversationId).map((message) => ({
            ...message,
            mentions: message.mentions ?? [],
        }));
        return {
            conversation,
            group: group ? clone(group) : null,
            messages,
            assistantTyping: this.typing.has(conversationId),
            viewer: this.getViewer(),
        };
    }

    async markRead(conversationId: string): Promise<void> {
        const viewer = this.getViewer();
        this.requireMembership(conversationId);
        this.markReadMarker(conversationId, viewer.id);
        this.save();
    }

    private assistantContext(group: ChatGroup): AssistantContext {
        return {
            group,
            activities: DEMO_ACTIVITIES,
            knowledge: this.state.knowledge,
            openQuestions: this.state.openQuestions,
            askerName: this.getViewer().name,
        };
    }

    async sendMessage(input: SendMessageInput): Promise<ChatMessage> {
        const text = input.text.trim();
        if (!text) throw new Error('Write a message first.');
        const viewer = this.getViewer();
        const group = this.requireMembership(input.conversationId);
        const replyTo = input.replyToId
            ? this.state.messages.find((message) => message.id === input.replyToId)
            : undefined;
        if (replyTo && replyTo.conversationId !== input.conversationId) {
            throw new Error('That message is in another conversation.');
        }
        const names = (group?.members ?? []).map((member) => member.name);
        const message: ChatMessage = {
            id: this.nextMessageId(),
            conversationId: input.conversationId,
            senderId: viewer.id,
            senderName: viewer.name,
            senderKind: 'human',
            text,
            createdAt: this.now().toISOString(),
            replyToId: replyTo?.id,
            mentions: extractMentions(text, names),
        };
        this.state.messages.push(message);
        this.markReadMarker(input.conversationId, viewer.id);
        this.save();
        this.emit({ type: 'message', conversationId: input.conversationId, message });
        this.emit({ type: 'conversation-changed', conversationId: input.conversationId });

        if (group && group.leaderIds.includes(viewer.id)) {
            this.processLeaderMessage(group, message);
        } else if (group) {
            this.maybeAnswer(group, message);
        }
        return message;
    }

    private maybeAnswer(group: ChatGroup, question: ChatMessage): void {
        if (this.isPaused(group)) return;
        const decision = decideAssistantReply(
            question.text,
            this.assistantContext(group),
        );
        if (!decision) return;

        let escalationId: string | undefined;
        if (decision.escalate) {
            escalationId = `q-${this.nextMessageId('k')}`;
            this.state.openQuestions.push({
                id: escalationId,
                conversationId: group.id,
                questionMessageId: question.id,
                questionText: question.text,
                askerName: question.senderName,
                kind: decision.escalate.kind,
                status: 'open',
                createdAt: this.now().toISOString(),
                note: decision.escalate.note,
            });
            this.save();
            this.emitNotification(group, question, decision.escalate.kind);
        } else if (
            decision.outcome === 'confirming' &&
            !this.state.openQuestions.some(
                (item) =>
                    item.conversationId === group.id &&
                    item.kind === 'conflict' &&
                    item.status === 'open',
            )
        ) {
            const id = `q-${this.nextMessageId('k')}`;
            this.state.openQuestions.push({
                id,
                conversationId: group.id,
                questionMessageId: question.id,
                questionText: question.text,
                askerName: question.senderName,
                kind: 'conflict',
                status: 'open',
                createdAt: this.now().toISOString(),
                note: 'Leader statements disagree about this topic.',
            });
            this.save();
            this.emitNotification(group, question, 'conflict');
        }

        const delay = this.assistantDelayMs;
        this.typing.add(group.id);
        this.emit({ type: 'typing', conversationId: group.id, typing: true });
        this.schedule(() => {
            this.typing.delete(group.id);
            const assistantMessage = this.assistantMessage(
                group.id,
                decision,
                question.id,
                decision.activityId,
            );
            this.state.messages.push(assistantMessage);
            this.save();
            this.emit({ type: 'message', conversationId: group.id, message: assistantMessage });
            this.emit({ type: 'typing', conversationId: group.id, typing: false });
            this.emit({ type: 'conversation-changed', conversationId: group.id });
        }, delay);
    }

    private emitNotification(
        group: ChatGroup,
        question: ChatMessage,
        kind: 'question' | 'conflict',
    ): void {
        const notification: LeaderNotification = {
            id: question.id,
            conversationId: group.id,
            conversationTitle: group.name,
            questionMessageId: question.id,
            text: question.text,
            askerName: firstName(question.senderName),
            kind,
            createdAt: this.now().toISOString(),
        };
        this.emit({ type: 'notification', notification });
    }

    private assistantMessage(
        conversationId: string,
        decision: AssistantDecision,
        questionMessageId: string,
        activityId?: number,
    ): ChatMessage {
        const reply: AssistantReply = {
            outcome: decision.outcome,
            headline: decision.headline,
            body: decision.body,
            sources: decision.sources,
            suggestions: decision.suggestions,
            topic: decision.topic,
            activityId,
        };
        return {
            id: this.nextMessageId('a'),
            conversationId,
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: decision.body,
            createdAt: this.now().toISOString(),
            replyToId: questionMessageId,
            mentions: [],
            assistant: reply,
            pending: false,
        };
    }

    private processLeaderMessage(group: ChatGroup, message: ChatMessage): void {
        if (!group.assistant.enabled || this.isPaused(group)) return;
        if (!message.replyToId && isSocialChatter(message.text)) return;
        const effect = readLeaderStatement(
            message.text,
            this.assistantContext(group),
            message.id,
            message.replyToId,
        );
        if (!effect) return;

        const shouldLearn =
            LEARNABLE_TOPICS.has(effect.topic) ||
            effect.answersQuestionIds.length > 0 ||
            effect.resolvesKnowledgeIds.length > 0 ||
            effect.resolvesConflict;
        if (!shouldLearn) return;

        this.applyKnowledgeEffect(group, message, effect);

        const loopTargets: string[] = [];
        for (const questionId of effect.answersQuestionIds) {
            const question = this.state.openQuestions.find((item) => item.id === questionId);
            if (!question || question.status !== 'open') continue;
            question.status = 'answered';
            if (question.questionMessageId !== message.replyToId) {
                loopTargets.push(question.questionMessageId);
            }
        }

        if (effect.resolvesConflict) {
            for (const question of this.state.openQuestions) {
                if (
                    question.conversationId === group.id &&
                    question.kind === 'conflict' &&
                    question.status === 'open'
                ) {
                    question.status = 'answered';
                    if (question.questionMessageId !== message.replyToId) {
                        loopTargets.push(question.questionMessageId);
                    }
                }
            }
        }

        if (effect.resolvesKnowledgeIds.length) {
            const undecided = this.state.messages
                .filter(
                    (item) =>
                        item.conversationId === group.id &&
                        item.senderKind === 'agent' &&
                        item.assistant?.outcome === 'undecided' &&
                        item.assistant.topic === effect.topic,
                )
                .slice(-1)[0];
            if (undecided?.replyToId && undecided.replyToId !== message.replyToId) {
                loopTargets.push(undecided.replyToId);
            }
        }

        this.save();
        this.emit({ type: 'conversation-changed', conversationId: group.id });
        for (const targetId of [...new Set(loopTargets)]) {
            this.scheduleClosedLoop(group, message, targetId);
        }
    }

    private applyKnowledgeEffect(
        group: ChatGroup,
        message: ChatMessage,
        effect: LeaderStatementEffect,
    ): void {
        if (effect.resolvesConflict) {
            this.state.knowledge = this.state.knowledge.filter(
                (item) =>
                    !(
                        item.conversationId === group.id &&
                        item.topic === effect.topic &&
                        item.status === 'conflict'
                    ),
            );
        } else if (effect.resolvesKnowledgeIds.length) {
            for (const item of this.state.knowledge) {
                if (effect.resolvesKnowledgeIds.includes(item.id)) {
                    item.status = 'answer';
                    item.statement = effect.statement;
                    item.authorId = message.senderId;
                    item.authorName = message.senderName;
                    item.createdAt = message.createdAt;
                    item.sourceMessageId = message.id;
                }
            }
            return;
        }

        const existing = this.state.knowledge.find(
            (item) =>
                item.conversationId === group.id &&
                item.topic === effect.topic &&
                item.status === 'answer',
        );
        if (existing) {
            existing.statement = effect.statement;
            existing.authorId = message.senderId;
            existing.authorName = message.senderName;
            existing.createdAt = message.createdAt;
            existing.sourceMessageId = message.id;
            return;
        }

        this.state.knowledge.push({
            id: `k-${this.nextMessageId('k')}`,
            conversationId: group.id,
            topic: effect.topic,
            statement: effect.statement,
            authorId: message.senderId,
            authorName: message.senderName,
            createdAt: message.createdAt,
            status: isPendingStatement(message.text) ? 'pending' : 'answer',
            sourceMessageId: message.id,
            activityId: effect.activityId,
        });
    }

    private scheduleClosedLoop(
        group: ChatGroup,
        leaderMessage: ChatMessage,
        questionMessageId: string,
    ): void {
        this.typing.add(group.id);
        this.emit({ type: 'typing', conversationId: group.id, typing: true });
        this.schedule(() => {
            this.typing.delete(group.id);
            const decision = closedLoopReply(leaderMessage.senderName, leaderMessage.id);
            const reply = this.assistantMessage(
                group.id,
                decision,
                questionMessageId,
                undefined,
            );
            this.state.messages.push(reply);
            this.save();
            this.emit({ type: 'message', conversationId: group.id, message: reply });
            this.emit({ type: 'typing', conversationId: group.id, typing: false });
            this.emit({ type: 'conversation-changed', conversationId: group.id });
        }, Math.min(this.assistantDelayMs, 1100));
    }

    async getGroupDetail(conversationId: string): Promise<ChatGroupDetail> {
        const group = this.requireMembership(conversationId);
        if (!group) throw new Error('Group info is only available for groups.');
        const viewer = this.getViewer();
        const linkable = DEMO_ACTIVITIES.filter((activity) =>
            activity.editableBy.includes(viewer.id),
        );
        return {
            conversation: this.conversationFor(conversationId),
            group: clone(group),
            assistantActivityTitles: group.activityIds
                .map((id) => activityById(id)?.title)
                .filter((title): title is string => Boolean(title)),
            coveredActivities: clone(
                group.activityIds
                    .map((id) => activityById(id))
                    .filter((activity): activity is ChatActivity => Boolean(activity)),
            ),
            knowledge: clone(
                this.state.knowledge.filter(
                    (item) => item.conversationId === conversationId,
                ),
            ),
            openQuestions: clone(
                this.state.openQuestions.filter(
                    (item) =>
                        item.conversationId === conversationId &&
                        item.status === 'open',
                ),
            ),
            linkableActivities: clone(linkable),
            viewer,
        };
    }

    async listEditableActivities(): Promise<ChatActivity[]> {
        const viewer = this.getViewer();
        return clone(
            DEMO_ACTIVITIES.filter((activity) =>
                activity.editableBy.includes(viewer.id),
            ),
        );
    }

    async createGroup(input: CreateGroupInput): Promise<ChatConversation> {
        const viewer = this.getViewer();
        const name = input.name.trim();
        if (name.length < 2) throw new Error('Give the group a name.');
        if (name.length > 60) throw new Error('Keep the name under 60 characters.');
        const allowedActivities = input.activityIds.filter((id) => {
            const activity = activityById(id);
            return activity?.editableBy.includes(viewer.id);
        });
        const id = `g-${this.now().getTime()}`;
        const nowIso = this.now().toISOString();
        const group: ChatGroup = {
            id,
            name,
            description: input.description.trim(),
            memberCount: 1,
            members: [
                {
                    ...viewer,
                    role: 'leader',
                    joinedAt: nowIso,
                },
            ],
            leaderIds: [viewer.id],
            adminIds: [viewer.id],
            activityIds: allowedActivities,
            assistant: { enabled: true, pausedUntil: null },
            inviteToken: `invite-${this.now().getTime().toString(36)}`,
            createdAt: nowIso,
        };
        this.state.groups[id] = group;
        this.markReadMarker(id, viewer.id);
        this.state.messages.push({
            id: this.nextMessageId(),
            conversationId: id,
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'I’m the assistant for this group. I’ll answer questions about its activities, and pass anything else to the leaders.',
            createdAt: nowIso,
            mentions: [],
            assistant: {
                outcome: 'answer',
                headline: 'Group assistant',
                body: 'I’m the assistant for this group. I’ll answer questions about its activities, and pass anything else to the leaders.',
                sources: [],
                suggestions: [],
                topic: 'intro',
            },
        });
        this.save();
        this.emit({ type: 'conversation-changed', conversationId: id });
        return this.conversationFor(id);
    }

    async getInvitePreview(token: string): Promise<ChatInvitePreview | null> {
        const group = Object.values(this.state.groups).find(
            (item) => item.inviteToken === token,
        );
        if (!group) return null;
        const viewer = this.getViewer();
        return {
            token,
            conversationId: group.id,
            groupName: group.name,
            description: group.description,
            memberCount: group.memberCount,
            activityTitles: group.activityIds
                .map((id) => activityById(id)?.title)
                .filter((title): title is string => Boolean(title)),
            leaderNames: group.leaderIds
                .map((id) => DEMO_USERS[id]?.name)
                .filter((name): name is string => Boolean(name)),
            alreadyMember: group.members.some((member) => member.id === viewer.id),
        };
    }

    async joinGroup(token: string): Promise<ChatConversation> {
        const group = Object.values(this.state.groups).find(
            (item) => item.inviteToken === token,
        );
        if (!group) throw new Error('This invitation is no longer valid.');
        const viewer = this.getViewer();
        if (!group.members.some((member) => member.id === viewer.id)) {
            group.members.push({
                ...viewer,
                role: 'member',
                joinedAt: this.now().toISOString(),
            });
            group.memberCount += 1;
            this.markReadMarker(group.id, viewer.id);
            this.save();
            this.emit({ type: 'conversation-changed', conversationId: group.id });
        }
        return this.conversationFor(group.id);
    }

    async leaveGroup(conversationId: string): Promise<void> {
        const group = this.requireGroup(conversationId);
        const viewer = this.getViewer();
        if (
            group.leaderIds.includes(viewer.id) &&
            group.leaderIds.filter((id) => id !== viewer.id).length === 0 &&
            group.members.length > 1
        ) {
            throw new Error('Make another leader before leaving this group.');
        }
        group.members = group.members.filter((member) => member.id !== viewer.id);
        group.leaderIds = group.leaderIds.filter((id) => id !== viewer.id);
        group.adminIds = group.adminIds.filter((id) => id !== viewer.id);
        group.memberCount = Math.max(0, group.memberCount - 1);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async deleteGroup(conversationId: string): Promise<void> {
        const group = this.requireGroup(conversationId);
        const viewer = this.getViewer();
        if (!group.adminIds.includes(viewer.id)) {
            throw new Error('Only group admins can delete this group.');
        }
        delete this.state.groups[conversationId];
        this.state.messages = this.state.messages.filter(
            (message) => message.conversationId !== conversationId,
        );
        this.state.knowledge = this.state.knowledge.filter(
            (item) => item.conversationId !== conversationId,
        );
        this.state.openQuestions = this.state.openQuestions.filter(
            (item) => item.conversationId !== conversationId,
        );
        delete this.state.readMarkers[conversationId];
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async addLeader(conversationId: string, userId: string): Promise<void> {
        const group = this.requireLeader(conversationId);
        const member = group.members.find((item) => item.id === userId);
        if (!member) throw new Error('That person is not in this group.');
        if (!group.leaderIds.includes(userId)) group.leaderIds.push(userId);
        member.role = 'leader';
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async removeLeader(conversationId: string, userId: string): Promise<void> {
        const group = this.requireLeader(conversationId);
        if (group.leaderIds.length <= 1) {
            throw new Error('A group needs at least one leader.');
        }
        group.leaderIds = group.leaderIds.filter((id) => id !== userId);
        const member = group.members.find((item) => item.id === userId);
        if (member) member.role = 'member';
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async updateAssistantSettings(
        conversationId: string,
        input: AssistantSettingsInput,
    ): Promise<void> {
        const group = this.requireLeader(conversationId);
        if (typeof input.enabled === 'boolean') {
            group.assistant.enabled = input.enabled;
        }
        if (input.pausedUntil !== undefined) {
            group.assistant.pausedUntil = input.pausedUntil;
        } else if (input.pauseMinutes !== undefined) {
            group.assistant.pausedUntil = input.pauseMinutes
                ? new Date(
                      this.now().getTime() + input.pauseMinutes * 60_000,
                  ).toISOString()
                : null;
        }
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async linkActivity(conversationId: string, activityId: number): Promise<void> {
        const group = this.requireLeader(conversationId);
        const viewer = this.getViewer();
        const activity = activityById(activityId);
        if (!activity) throw new Error('Activity not found.');
        if (!activity.editableBy.includes(viewer.id)) {
            throw new Error('You need edit rights on that activity to link it.');
        }
        if (!group.activityIds.includes(activityId)) {
            group.activityIds.push(activityId);
        }
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async unlinkActivity(conversationId: string, activityId: number): Promise<void> {
        const group = this.requireLeader(conversationId);
        group.activityIds = group.activityIds.filter((id) => id !== activityId);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async removeKnowledge(conversationId: string, knowledgeId: string): Promise<void> {
        this.requireLeader(conversationId);
        this.state.knowledge = this.state.knowledge.filter(
            (item) =>
                item.id !== knowledgeId || item.conversationId !== conversationId,
        );
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async dismissOpenQuestion(conversationId: string, questionId: string): Promise<void> {
        this.requireLeader(conversationId);
        const question = this.state.openQuestions.find(
            (item) => item.id === questionId && item.conversationId === conversationId,
        );
        if (question) {
            question.status = 'dismissed';
            this.save();
            this.emit({ type: 'conversation-changed', conversationId });
        }
    }

    async listLeaderNotifications(): Promise<LeaderNotification[]> {
        const viewer = this.getViewer();
        const notifications: LeaderNotification[] = [];
        for (const group of Object.values(this.state.groups)) {
            if (!group.leaderIds.includes(viewer.id)) continue;
            for (const question of this.state.openQuestions) {
                if (question.conversationId !== group.id) continue;
                if (question.status !== 'open') continue;
                if (this.state.dismissedNotificationIds.includes(question.id)) continue;
                notifications.push({
                    id: question.id,
                    conversationId: group.id,
                    conversationTitle: group.name,
                    questionMessageId: question.questionMessageId,
                    text: question.questionText,
                    askerName: firstName(question.askerName),
                    kind: question.kind,
                    createdAt: question.createdAt,
                });
            }
        }
        return notifications.sort(
            (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
        );
    }

    async dismissLeaderNotification(notificationId: string): Promise<void> {
        if (!this.state.dismissedNotificationIds.includes(notificationId)) {
            this.state.dismissedNotificationIds.push(notificationId);
            this.save();
        }
    }

    async draftReply(conversationId: string, messageId: string): Promise<string> {
        const direct = this.directChatFor(conversationId);
        if (!direct) throw new Error('Draft reply is available in direct messages.');
        const viewer = this.getViewer();
        if (!direct.participantIds.includes(viewer.id)) {
            throw new Error('This conversation is private.');
        }
        if (!this.leadsAnyGroup(viewer.id)) {
            throw new Error('Draft reply is available to group leaders.');
        }
        const message = this.state.messages.find(
            (item) => item.id === messageId && item.conversationId === conversationId,
        );
        if (!message) throw new Error('Message not found.');
        const text = message.text.toLowerCase();
        if (/finals?|register|registration/.test(text)) {
            return 'No — you don’t need to register again. Your Code Sprint registration covers the finals on 27 Dec at Innovation Hall B201.';
        }
        if (/certificate/.test(text)) {
            return 'The certificate date is still with the teacher. I’ll post here as soon as it’s confirmed.';
        }
        if (/debate cup|first year/.test(text)) {
            return 'Yes — Debate Cup is open to all students. Registration closes 20 Dec, 23:59.';
        }
        if (/food|lunch|dinner/.test(text)) {
            return 'We don’t have the food details confirmed yet. I’ll post here when the organizers know.';
        }
        if (/venue|where/.test(text)) {
            return 'Code Sprint is at Innovation Hall B201. For the finals, keep an eye on this chat — I’ll post the venue here.';
        }
        return 'Thanks for asking — let me check with the organizers and get back to you here.';
    }

    async openActivityGroup(activityId: number): Promise<ChatConversation | null> {
        const viewer = this.getViewer();
        const group = Object.values(this.state.groups).find(
            (item) =>
                item.activityIds.includes(activityId) &&
                item.members.some((member) => member.id === viewer.id),
        );
        return group ? this.conversationFor(group.id) : null;
    }

    async getActivityGroupPreview(activityId: number): Promise<ActivityGroupPreview | null> {
        const group = Object.values(this.state.groups).find((item) =>
            item.activityIds.includes(activityId),
        );
        const activity = activityById(activityId);
        if (!group) return null;
        return {
            conversationId: group.id,
            title: group.name,
            memberCount: group.memberCount,
            activityTitle: activity?.title ?? group.name,
            assistantEnabled: group.assistant.enabled,
        };
    }

    async createGroupForActivity(
        activityId: number,
        title: string,
        leaderIds: string[],
    ): Promise<ChatConversation> {
        const viewer = this.getViewer();
        const activity = activityById(activityId);
        const id = `g-${this.now().getTime()}`;
        const nowIso = this.now().toISOString();
        const uniqueLeaders = [...new Set([viewer.id, ...leaderIds])];
        const leaderSet = new Set(uniqueLeaders);
        const group: ChatGroup = {
            id,
            name: title.trim() || activity?.title || 'New activity group',
            description: activity?.description.slice(0, 120) ?? '',
            memberCount: uniqueLeaders.length,
            members: uniqueLeaders.map((userId) => ({
                ...(DEMO_USERS[userId] ?? viewer),
                role: 'leader',
                joinedAt: nowIso,
            })),
            leaderIds: uniqueLeaders,
            adminIds: [viewer.id],
            activityIds: [activityId],
            assistant: { enabled: true, pausedUntil: null },
            inviteToken: `invite-${this.now().getTime().toString(36)}`,
            createdAt: nowIso,
        };
        this.state.groups[id] = group;
        this.markReadMarker(id, viewer.id);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId: id });
        return this.conversationFor(id);
    }

    async resetDemoData(): Promise<void> {
        const role = this.getViewerRole();
        this.state = createSeedState(this.now());
        this.state.viewerRole = role;
        this.typing.clear();
        for (const timer of this.pendingTimers) clearTimeout(timer);
        this.pendingTimers.clear();
        this.save();
        for (const id of Object.keys(this.state.groups)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
        for (const id of Object.keys(this.state.directChats)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
    }

    /** Test/demo helper only. */
    getMessageSourceLabel(messageId: string): string {
        const message = this.state.messages.find((item) => item.id === messageId);
        return message ? firstName(message.senderName) : 'Source';
    }

    sourceDate(messageId: string): string {
        const message = this.state.messages.find((item) => item.id === messageId);
        return message ? formatShortDate(message.createdAt) : '';
    }
}
