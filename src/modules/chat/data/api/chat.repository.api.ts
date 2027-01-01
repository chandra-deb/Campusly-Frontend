import {
    DisposedError,
    MessagingSession,
    cursorStorageKey,
    defaultClock,
    newClientKey,
    type Clock,
    type CursorStore,
    type HttpTransport,
    type InboxConversation,
    type Member,
    type Message,
    type Principal,
    type ReadSeqSyncer,
    type RoomSyncer,
    type WebSocketTransport,
} from '@campusly/messaging-sdk';
import {
    CHAT_CACHE_KEY_PREFIX,
    createUniCursorStore,
    createUniHttpTransport,
    createUniWebSocketTransport,
    resolveUniFacade,
    sweepUserMessagingStorage,
    type UniMessagingFacade,
} from '@/app/core/messaging/uni-adapters';
import {
    currentAuthEpoch,
    onAuthSessionChange,
    type AuthSessionChangeEvent,
} from '@/app/core/services/session-lifecycle.service';
import { getAccessToken, getStoredUserId } from '@/app/core/services/token.service';
import { refreshAccessToken } from '@/app/core/services/token-refresh.service';
import { isSessionInvalidError } from '@/app/core/utils/session-errors';
import { useAuthStore } from '@/app/store/auth.store';
import { defaultCoreMessagingApi, type CoreMessagingApi } from '../../api/chat.api';
import { MESSAGING_HTTP_BASE_URL, MESSAGING_WS_URL } from '../chat.config';
import type {
    ActionSchemaCatalogResponse,
    AssistantConflictEscalationResponse,
    AssistantConflictItemResponse,
    AssistantEscalationsResponse,
    AssistantKnowledgeItemResponse,
    AssistantQuestionEscalationResponse,
    AssistantSettingsResponse,
    CreateAssistantKnowledgeRequest,
    CreateMessagingGroupInput,
    DraftReplyRequest,
    EligibleActivityResponse,
    EnableAssistantRequest,
    LedGroupItemResponse,
    LinkedActivitySummaryResponse,
    MessagingGroupDetailResponse,
    MessagingPrincipalProfile,
    PatchScheduledActionRequest,
    PersonalDmResponse,
    ProposalDecisionRequest,
    ProposalDetailResponse,
    ProposalDraftPatchRequest,
    ResolveConflictRequest,
    ResumeScheduledActionRequest,
    ScheduledActionEditRevRequest,
    ScheduledActionResponse,
    ScheduledActionsListQuery,
    ScheduledActionsListResponse,
    UpdateAssistantKnowledgeRequest,
    UpdateAssistantSettingsRequest,
    ViewerActivityStatusResponse,
} from '../../models/chat.models';
import { normalizeProposalDetail } from '../../models/chat.models';
import type {
    ActivityGroupPreview,
    AssistantOutcome,
    AssistantReply,
    AssistantSettingsInput,
    AssistantSource,
    AssistantSuggestion,
    ChatActivity,
    ChatConversation,
    ChatGroup,
    ChatGroupDetail,
    ChatInvitePreview,
    ChatInviteSummary,
    ChatMember,
    ChatMessage,
    ChatRepository,
    ChatRepositoryEvent,
    ChatRepositoryListener,
    ChatRoom,
    ChatUser,
    ChatViewerRole,
    ConflictDetails,
    ConflictOption,
    CreateGroupInput,
    DraftReply,
    DraftReplySaveTarget,
    EnableAssistantInput,
    KnowledgeInput,
    KnowledgeItem,
    LeaderNotification,
    MemberRole,
    OpenQuestion,
    OrgNoticeMeta,
    PersonalAssistantDmInfo,
    PersonalAssistantMessage,
    PersonalReportMetric,
    ResolveConflictInput,
    ResolveConflictResult,
    RoomAssistantState,
    SendMessageInput,
    SenderKind,
    ViewerActivityStatus,
} from '../../models/chat.types';

const NEGATIVE_CACHE_TTL_MS = 5 * 60_000;
const RESOLVE_BATCH_LIMIT = 100;
const MAX_MENTIONS_PER_MESSAGE = 20;
const DEFAULT_HISTORY_LIMIT = 50;
const ASSISTANT_KNOWLEDGE_PAGE_LIMIT = 200;
const MAX_ASSISTANT_KNOWLEDGE_PAGES = 5;
const DEFAULT_ASSISTANT_READ_TIMEOUT_MS = 3000;

function normalizeAssistantTopic(topic: string | undefined, statement: string): string {
    const trimmedTopic = (topic ?? '').trim();
    if (trimmedTopic) return trimmedTopic.slice(0, 120);
    const firstLine = statement.trim().split(/\r?\n/)[0] ?? '';
    const collapsed = firstLine.replace(/\s+/g, ' ').trim();
    return (collapsed.slice(0, 60) || 'group note').trim();
}

const ACTIVITY_DATE_MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
];

function parseDateMs(value: string | null | undefined): number | null {
    if (!value) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
}

function formatActivityDay(ms: number): string {
    const date = new Date(ms);
    return `${date.getUTCDate()} ${ACTIVITY_DATE_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function formatActivityDateLabel(
    startDate?: string | null,
    endDate?: string | null,
): string {
    const start = parseDateMs(startDate);
    const end = parseDateMs(endDate);
    if (start === null && end === null) return 'Date to be announced';
    if (start === null) return formatActivityDay(end as number);
    if (end === null) return formatActivityDay(start);
    if (start === end) return formatActivityDay(start);
    const startDateObj = new Date(start);
    const endDateObj = new Date(end);
    if (
        startDateObj.getUTCFullYear() === endDateObj.getUTCFullYear() &&
        startDateObj.getUTCMonth() === endDateObj.getUTCMonth() &&
        startDateObj.getUTCDate() === endDateObj.getUTCDate()
    ) {
        return formatActivityDay(start);
    }
    if (
        startDateObj.getUTCFullYear() === endDateObj.getUTCFullYear() &&
        startDateObj.getUTCMonth() === endDateObj.getUTCMonth()
    ) {
        return `${startDateObj.getUTCDate()}–${endDateObj.getUTCDate()} ${
            ACTIVITY_DATE_MONTHS[startDateObj.getUTCMonth()]
        } ${startDateObj.getUTCFullYear()}`;
    }
    if (startDateObj.getUTCFullYear() === endDateObj.getUTCFullYear()) {
        return `${startDateObj.getUTCDate()} ${
            ACTIVITY_DATE_MONTHS[startDateObj.getUTCMonth()]
        } – ${endDateObj.getUTCDate()} ${
            ACTIVITY_DATE_MONTHS[endDateObj.getUTCMonth()]
        } ${startDateObj.getUTCFullYear()}`;
    }
    return `${formatActivityDay(start)} – ${formatActivityDay(end)}`;
}

function formatRegistrationCloseLabel(value?: string | null): string | undefined {
    const ms = parseDateMs(value);
    if (ms === null) return undefined;
    const date = new Date(ms);
    return `Registration closes ${date.getUTCDate()} ${ACTIVITY_DATE_MONTHS[date.getUTCMonth()]}`;
}

function mapActivityStatus(status: string | null | undefined): ChatActivity['status'] {
    if (
        status === 'DRAFT' ||
        status === 'PUBLISHED' ||
        status === 'ACTIVE' ||
        status === 'COMPLETED'
    ) {
        return status;
    }
    return 'PUBLISHED';
}

function mapLinkedActivitySummary(raw: LinkedActivitySummaryResponse): ChatActivity {
    const dateLabel = formatActivityDateLabel(raw.start_date, raw.end_date);
    const venue = (raw.venue ?? '').trim() || 'TBD';
    const registrationCloseLabel = formatRegistrationCloseLabel(raw.registration_close);
    return {
        id: raw.id,
        orgId: `org-${raw.org_id}`,
        title: raw.title,
        status: mapActivityStatus(raw.status),
        description: '',
        dateLabel,
        venue,
        ...(registrationCloseLabel ? { registrationCloseLabel } : {}),
        publicFacts: [dateLabel, venue],
        editableBy: [],
    };
}

function mapEligibleActivity(raw: EligibleActivityResponse): ChatActivity {
    const base = mapLinkedActivitySummary(raw);
    return {
        ...base,
        description: (raw.description ?? '').trim(),
    };
}

function mapViewerActivityStatus(raw: ViewerActivityStatusResponse): ViewerActivityStatus {
    return {
        activityId: raw.activity_id,
        kind: raw.kind,
        label: raw.label,
        detail: raw.detail,
    };
}

function mapLedGroupSaveTarget(raw: LedGroupItemResponse): DraftReplySaveTarget {
    return {
        groupId: raw.group_id,
        conversationId: raw.conversation_id,
        name: raw.name,
        orgId: raw.org_id,
        orgName: raw.org_name,
        activityIds: Array.isArray(raw.activity_ids) ? [...raw.activity_ids] : [],
    };
}

function mapLedGroupConversation(raw: LedGroupItemResponse): ChatConversation {
    return {
        id: raw.conversation_id,
        kind: 'group',
        title: raw.name,
        subtitle: raw.org_name || 'Group',
        lastMessage: '',
        lastMessageAt: null,
        lastMessageSenderId: null,
        unreadCount: 0,
        assistantMode: 'off',
        assistantPaused: false,
        isLeader: true,
        isAdmin: false,
        memberCount: 0,
        activityTitles: [],
        activityIds: Array.isArray(raw.activity_ids) ? [...raw.activity_ids] : [],
        peerId: null,
        openQuestionCount: 0,
    };
}

export interface ApiChatRepositoryOptions {
    coreApi?: CoreMessagingApi;
    uniRuntime?: UniMessagingFacade;
    httpTransport?: HttpTransport;
    wsTransport?: WebSocketTransport;
    cursorStore?: CursorStore;
    clock?: Clock;
    getViewer?: () => { id: string | null; name: string | null };
    getAccessToken?: () => string | null;
    refreshCoreAccessToken?: () => Promise<string>;
    onSessionInvalid?: () => void;
    httpBaseUrl?: string;
    wsUrl?: string;
    subscribeAuthSessionChange?: typeof onAuthSessionChange;
    getCurrentAuthEpoch?: typeof currentAuthEpoch;
    sweepStorage?: (userId: string) => void;
    assistantReadTimeoutMs?: number;
}

interface CachedGroupMeta {
    conversationId: string;
    name: string;
    description: string;
    createdAt: string;
}

interface CachedPrincipal {
    id: string;
    displayName: string;
    org: string | null;
    negative?: boolean;
    expiresAtMs?: number;
}

interface PersistedUserChatCache {
    groups: Record<string, CachedGroupMeta>;
    principals: Record<string, { id: string; displayName: string; org: string | null }>;
}

interface RoomRuntimeState {
    conversationId: string;
    roomSyncer: RoomSyncer;
    readSeqSyncer: ReadSeqSyncer;
    messagesBySeq: Map<number, ChatMessage>;
    lastSeq: number;
    degraded: boolean;
}

interface ActiveUserChatContext {
    readonly userId: string;
    readonly authEpoch: number;
    session: MessagingSession | null;
    sessionInitPromise: Promise<MessagingSession> | null;
    disposed: boolean;
    rooms: Map<string, RoomRuntimeState>;
    roomRefCounts: Map<string, number>;
    enteringRooms: Map<string, Promise<void>>;
    roomMessagesByRoom: Map<string, Map<number, ChatMessage>>;
    seedEngineMessagesByRoom: Map<string, Message[]>;
    seqByIdByRoom: Map<string, Map<string, number>>;
    idBySeqByRoom: Map<string, Map<number, string>>;
    lastSeqByRoom: Map<string, number>;
    lastInboxByRoom: Map<string, InboxConversation>;
    membersByRoom: Map<string, Map<string, ChatMember>>;
    groupMetaCache: Map<string, CachedGroupMeta>;
    /** Last known `assistant_enabled` per group, hydrated from Core group detail. */
    groupAssistantEnabled: Map<string, boolean>;
    knownDirectIds: Set<string>;
    principalCache: Map<string, CachedPrincipal>;
    /** Latest eligibility/conversation info from Core's personal-dm endpoint. */
    personalDm: PersonalAssistantDmInfo | null;
}

function mergeChatMessage(
    existing: ChatMessage | undefined,
    incoming: ChatMessage,
): ChatMessage {
    if (!existing) return incoming;
    // Never overwrite a recalled tombstone with stale unredacted text.
    if (existing.recalled && !incoming.recalled) {
        return existing;
    }
    // Preserve already-resolved display names over generic 'Member' fallbacks.
    const senderName =
        incoming.senderName === 'Member' && existing.senderName !== 'Member'
            ? existing.senderName
            : incoming.senderName;
    let mentions = incoming.mentions;
    if (
        existing.mentions &&
        existing.mentions.length > 0 &&
        incoming.mentions &&
        incoming.mentions.length === existing.mentions.length &&
        incoming.mentions.some(
            (name, idx) => name === 'Member' && existing.mentions![idx] !== 'Member',
        )
    ) {
        mentions = incoming.mentions.map((name, idx) =>
            name === 'Member' && existing.mentions![idx] !== 'Member'
                ? existing.mentions![idx]!
                : name,
        );
    }
    if (senderName !== incoming.senderName || mentions !== incoming.mentions) {
        return {
            ...incoming,
            senderName,
            mentions,
        };
    }
    return incoming;
}

function parsePrincipalString(principal: string): { kind: SenderKind; sub: string } {
    const colon = principal.indexOf(':');
    if (colon === -1) {
        return { kind: 'human', sub: principal };
    }
    const prefix = principal.slice(0, colon);
    const sub = principal.slice(colon + 1);
    return {
        kind: prefix === 'agent' ? 'agent' : 'human',
        sub,
    };
}

function isHttpStatus(error: unknown, statusCode: number): boolean {
    if (!error || typeof error !== 'object') return false;
    const record = error as { statusCode?: unknown; status?: unknown };
    return record.statusCode === statusCode || record.status === statusCode;
}

/**
 * Pure string parser for invite codes or invite URLs
 * (e.g. `ABCD1234`, `#/modules/chat/pages/join?token=ABCD1234`,
 * or `https://example.com/#/modules/chat/pages/join?token=ABCD1234`).
 * Avoids browser-only URL parsing globals for Android `app-plus` V8 parity.
 */
export function extractInviteCode(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';

    const queryIdx = trimmed.indexOf('?');
    if (queryIdx !== -1) {
        const queryPart = trimmed.slice(queryIdx + 1);
        const hashIdx = queryPart.indexOf('#');
        const cleanQuery = hashIdx === -1 ? queryPart : queryPart.slice(0, hashIdx);
        const pairs = cleanQuery.split('&');
        for (let i = 0; i < pairs.length; i += 1) {
            const pair = pairs[i];
            if (!pair) continue;
            const eq = pair.indexOf('=');
            const key = eq === -1 ? pair : pair.slice(0, eq);
            if (key === 'token' || key === 'code') {
                const value = eq === -1 ? '' : pair.slice(eq + 1);
                try {
                    return decodeURIComponent(value).trim();
                } catch {
                    return value.trim();
                }
            }
        }
    }

    if (trimmed.indexOf('/') !== -1) {
        const hashIdx = trimmed.indexOf('#');
        const pathPart = hashIdx === -1 ? trimmed : trimmed.slice(0, hashIdx);
        const segments = pathPart.split('/').filter(Boolean);
        const last = segments[segments.length - 1] ?? '';
        if (last) {
            try {
                return decodeURIComponent(last).trim();
            } catch {
                return last.trim();
            }
        }
    }

    return trimmed;
}

const VALID_ASSISTANT_OUTCOMES: Record<string, AssistantOutcome> = {
    answer: 'answer',
    undecided: 'undecided',
    'passed-on': 'passed-on',
    'already-escalated': 'already-escalated',
    confirming: 'confirming',
    'public-only': 'public-only',
    'choose-activity': 'choose-activity',
    'personal-status': 'personal-status',
    decline: 'decline',
};

/**
 * Parse validated AI Engine `message.metadata` into `AssistantReply`.
 * Returns `undefined` when metadata is absent or does not match a known outcome,
 * letting `assistant-reply.vue` fall back cleanly to plain `message.text`.
 */
export function parseAssistantMetadata(
    metadata: unknown,
    fallbackText: string,
): AssistantReply | undefined {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
        return undefined;
    }
    const record = metadata as Record<string, unknown>;
    const rawOutcome = typeof record.outcome === 'string' ? record.outcome : '';
    const outcome = VALID_ASSISTANT_OUTCOMES[rawOutcome];
    if (!outcome) {
        return undefined;
    }

    const headline =
        typeof record.headline === 'string' && record.headline.trim().length > 0
            ? record.headline.trim()
            : 'Assistant';
    const body =
        typeof record.body === 'string' && record.body.trim().length > 0
            ? record.body.trim()
            : fallbackText;

    const sources: AssistantSource[] = [];
    if (Array.isArray(record.sources)) {
        for (let i = 0; i < record.sources.length; i += 1) {
            const raw = record.sources[i];
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
            const item = raw as Record<string, unknown>;
            const label = typeof item.label === 'string' ? item.label.trim() : '';
            if (!label) continue;
            const source: AssistantSource = { label };
            if (typeof item.messageId === 'string' && item.messageId.trim().length > 0) {
                source.messageId = item.messageId.trim();
            }
            if (
                typeof item.activityId === 'number' &&
                Number.isSafeInteger(item.activityId) &&
                item.activityId > 0
            ) {
                source.activityId = item.activityId;
            }
            sources.push(source);
        }
    }

    const suggestions: AssistantSuggestion[] = [];
    if (Array.isArray(record.suggestions)) {
        for (let i = 0; i < record.suggestions.length; i += 1) {
            const raw = record.suggestions[i];
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
            const item = raw as Record<string, unknown>;
            const label = typeof item.label === 'string' ? item.label.trim() : '';
            const message = typeof item.message === 'string' ? item.message.trim() : '';
            if (label && message) {
                suggestions.push({ label, message });
            }
        }
    }

    const reply: AssistantReply = {
        outcome,
        headline,
        body,
        sources,
        suggestions,
    };
    if (typeof record.topic === 'string' && record.topic.trim().length > 0) {
        reply.topic = record.topic.trim();
    }
    if (
        typeof record.activityId === 'number' &&
        Number.isSafeInteger(record.activityId) &&
        record.activityId > 0
    ) {
        reply.activityId = record.activityId;
    }
    return reply;
}

function parsePersonalSuggestionList(value: unknown): AssistantSuggestion[] {
    const suggestions: AssistantSuggestion[] = [];
    if (!Array.isArray(value)) return suggestions;
    for (let i = 0; i < value.length; i += 1) {
        const raw = value[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const item = raw as Record<string, unknown>;
        const label = typeof item.label === 'string' ? item.label.trim() : '';
        const message = typeof item.message === 'string' ? item.message.trim() : '';
        if (label && message) {
            suggestions.push({ label, message });
        }
    }
    return suggestions;
}

/**
 * Parse validated Personal Assistant `metadata` v2 into the domain message.
 * V1 group metadata stays untouched and returns `undefined` here so callers
 * fall back cleanly to plain `message.text`.
 */
export function parsePersonalAssistantMetadata(
    metadata: unknown,
    fallbackText: string,
): PersonalAssistantMessage | undefined {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
        return undefined;
    }
    const record = metadata as Record<string, unknown>;
    if (record.v !== 2 && record.v !== '2') {
        return undefined;
    }
    const kind = typeof record.kind === 'string' ? record.kind : '';
    if (kind !== 'proposal' && kind !== 'report' && kind !== 'reply') {
        return undefined;
    }

    const headline =
        typeof record.headline === 'string' && record.headline.trim().length > 0
            ? record.headline.trim()
            : kind === 'proposal'
              ? 'Review proposal'
              : kind === 'report'
                ? 'Report'
                : 'Personal Assistant';
    const body =
        typeof record.body === 'string' && record.body.trim().length > 0
            ? record.body.trim()
            : fallbackText;
    const suggestions = parsePersonalSuggestionList(record.suggestions);
    const activityId =
        typeof record.activityId === 'number' &&
        Number.isSafeInteger(record.activityId) &&
        record.activityId > 0
            ? record.activityId
            : undefined;

    if (kind === 'proposal') {
        const proposalId =
            typeof record.proposalId === 'string' ? record.proposalId.trim() : '';
        const revision =
            typeof record.revision === 'number' &&
            Number.isSafeInteger(record.revision) &&
            record.revision > 0
                ? record.revision
                : 0;
        if (!proposalId || revision <= 0) return undefined;
        const proposal: Extract<PersonalAssistantMessage, { kind: 'proposal' }> = {
            kind: 'proposal',
            headline,
            body,
            proposalId,
            revision,
            proposalKind:
                typeof record.proposalKind === 'string' ? record.proposalKind.trim() : '',
            summary: typeof record.summary === 'string' ? record.summary.trim() : '',
            suggestions,
        };
        if (record.origin === 'member_request' || record.origin === 'self') {
            proposal.origin = record.origin;
        }
        if (typeof record.requestedByName === 'string' && record.requestedByName.trim()) {
            proposal.requestedByName = record.requestedByName.trim();
        }
        return proposal;
    }

    if (kind === 'report') {
        const reportType =
            typeof record.reportType === 'string' && record.reportType.trim().length > 0
                ? record.reportType.trim()
                : 'attendance';
        const metrics: PersonalReportMetric[] = [];
        if (Array.isArray(record.metrics)) {
            for (let i = 0; i < record.metrics.length && metrics.length < 8; i += 1) {
                const raw = record.metrics[i];
                if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
                const item = raw as Record<string, unknown>;
                const label = typeof item.label === 'string' ? item.label.trim() : '';
                const value = typeof item.value === 'string' ? item.value.trim() : '';
                if (label && value) metrics.push({ label, value });
            }
        }
        const report: Extract<PersonalAssistantMessage, { kind: 'report' }> = {
            kind: 'report',
            headline,
            body,
            reportType,
            metrics,
            suggestions,
        };
        if (activityId !== undefined) report.activityId = activityId;
        return report;
    }

    const reply: Extract<PersonalAssistantMessage, { kind: 'reply' }> = {
        kind: 'reply',
        headline,
        body,
        suggestions,
    };
    if (activityId !== undefined) reply.activityId = activityId;
    const proposalId =
        typeof record.proposalId === 'string' && record.proposalId.trim().length > 0
            ? record.proposalId.trim()
            : undefined;
    if (proposalId !== undefined) reply.proposalId = proposalId;
    const scheduledActionId =
        typeof record.scheduledActionId === 'string' &&
        record.scheduledActionId.trim().length > 0
            ? record.scheduledActionId.trim()
            : undefined;
    if (scheduledActionId !== undefined) reply.scheduledActionId = scheduledActionId;
    return reply;
}

export function parseOrgNoticeMetadata(metadata: unknown): OrgNoticeMeta | undefined {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
        return undefined;
    }
    const record = metadata as Record<string, unknown>;
    if (record.kind !== 'org_notice') return undefined;
    const orgId = record.orgId;
    if (
        typeof orgId !== 'number' ||
        !Number.isFinite(orgId) ||
        !Number.isInteger(orgId) ||
        orgId <= 0
    ) {
        return undefined;
    }
    const orgName = typeof record.orgName === 'string' ? record.orgName.trim() : '';
    if (!orgName) return undefined;
    const notice: OrgNoticeMeta = { orgId, orgName };
    if (typeof record.title === 'string' && record.title.trim()) {
        notice.title = record.title.trim();
    }
    if (typeof record.proposalId === 'string' && record.proposalId.trim()) {
        notice.proposalId = record.proposalId.trim();
    }
    if (typeof record.scheduledActionId === 'string' && record.scheduledActionId.trim()) {
        notice.scheduledActionId = record.scheduledActionId.trim();
    }
    return notice;
}

export function mapPersonalDmResponse(raw: PersonalDmResponse): PersonalAssistantDmInfo {
    const organizations = Array.isArray(raw.organizations) ? raw.organizations : [];
    return {
        eligible: raw.eligible === true,
        conversationId: raw.conversation_id ?? null,
        agentSub: raw.agent_sub ?? null,
        assistantName: raw.assistant_name ?? null,
        defaultTimezone: raw.default_timezone || 'Asia/Shanghai',
        organizations: organizations.map((org) => {
            const mapped: PersonalAssistantDmInfo['organizations'][number] = {
                orgId: org.org_id,
                name: org.name,
                role: org.role,
                isActing: org.is_acting === true,
                displayTitle: org.display_title ?? null,
                powers: Array.isArray(org.powers) ? org.powers : [],
            };
            if (typeof org.can_manage_members === 'boolean') {
                mapped.can_manage_members = org.can_manage_members;
                mapped.canManageMembers = org.can_manage_members;
            }
            if (typeof org.can_manage_acting_presidents === 'boolean') {
                mapped.can_manage_acting_presidents = org.can_manage_acting_presidents;
                mapped.canManageActingPresidents = org.can_manage_acting_presidents;
            }
            return mapped;
        }),
    };
}

function extractHumanMentionPrincipals(
    text: string,
    members: Map<string, ChatMember> | undefined,
): Principal[] {
    if (!members || members.size === 0) return [];
    const lower = text.toLowerCase();
    const candidates: Array<{ id: string; name: string }> = [];
    let agentMember: ChatMember | null = null;
    members.forEach((member) => {
        if (member.isAgent) {
            if (agentMember === null) {
                agentMember = member;
            }
            return;
        }
        const name = member.name.trim();
        if (!name || name.toLowerCase() === 'assistant') return;
        candidates.push({ id: member.id, name });
    });
    // Match longer display names first so partial prefix names don't shadow full names.
    candidates.sort((a, b) => b.name.length - a.name.length);

    const seenSubs = new Set<string>();
    const mentions: Principal[] = [];

    if (agentMember !== null) {
        const needle = '@assistant';
        let index = lower.indexOf(needle);
        while (index !== -1) {
            const before = index === 0 ? ' ' : lower[index - 1];
            const afterIdx = index + needle.length;
            const after = afterIdx >= lower.length ? ' ' : lower[afterIdx];
            const boundaryBefore = before === undefined || /[\s(,.:;!?]/.test(before);
            const boundaryAfter = after === undefined || /[\s,.:;!?)]/.test(after);
            if (boundaryBefore && boundaryAfter) {
                mentions.push({ kind: 'agent', sub: (agentMember as ChatMember).id });
                break;
            }
            index = lower.indexOf(needle, index + 1);
        }
    }

    for (let i = 0; i < candidates.length; i += 1) {
        if (mentions.length >= MAX_MENTIONS_PER_MESSAGE) break;
        const candidate = candidates[i];
        if (!candidate || seenSubs.has(candidate.id)) continue;
        const needle = `@${candidate.name.toLowerCase()}`;
        let index = lower.indexOf(needle);
        while (index !== -1) {
            const before = index === 0 ? ' ' : lower[index - 1];
            const afterIdx = index + needle.length;
            const after = afterIdx >= lower.length ? ' ' : lower[afterIdx];
            const boundaryBefore = before === undefined || /[\s(,.:;!?]/.test(before);
            const boundaryAfter = after === undefined || /[\s,.:;!?)]/.test(after);
            if (boundaryBefore && boundaryAfter) {
                seenSubs.add(candidate.id);
                mentions.push({ kind: 'human', sub: candidate.id });
                break;
            }
            index = lower.indexOf(needle, index + 1);
        }
    }

    return mentions;
}

function chunkIds(ids: string[], size: number): string[][] {
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += size) {
        out.push(ids.slice(i, i + size));
    }
    return out;
}

export class ApiChatRepository implements ChatRepository {
    readonly source = 'api' as const;

    private readonly coreApi: CoreMessagingApi;
    private readonly uniRuntime: UniMessagingFacade | undefined;
    private readonly httpTransport: HttpTransport;
    private readonly wsTransport: WebSocketTransport;
    private readonly cursorStore: CursorStore;
    private readonly clock: Clock;
    private readonly viewerResolver: () => { id: string | null; name: string | null };
    private readonly accessTokenResolver: () => string | null;
    private readonly refreshCoreAccessTokenFn: () => Promise<string>;
    private readonly onSessionInvalidFn: () => void;
    private readonly configuredHttpBaseUrl: string | undefined;
    private readonly configuredWsUrl: string | undefined;
    private readonly getCurrentAuthEpoch: typeof currentAuthEpoch;
    private readonly sweepStorageFn: (userId: string) => void;
    private readonly unsubscribeAuth: () => void;
    private readonly assistantReadTimeoutMs: number;

    private activeCtx: ActiveUserChatContext | null = null;
    private listeners = new Set<ChatRepositoryListener>();

    constructor(options: ApiChatRepositoryOptions = {}) {
        this.coreApi = options.coreApi ?? defaultCoreMessagingApi;
        this.uniRuntime = resolveUniFacade(options.uniRuntime);
        this.httpTransport = options.httpTransport ?? createUniHttpTransport(this.uniRuntime);
        this.wsTransport = options.wsTransport ?? createUniWebSocketTransport(this.uniRuntime);
        this.cursorStore = options.cursorStore ?? createUniCursorStore(this.uniRuntime);
        this.clock = options.clock ?? defaultClock;
        this.viewerResolver =
            options.getViewer ??
            (() => {
                const authUser = useAuthStore().user.value;
                return {
                    id: authUser?.id ?? getStoredUserId(),
                    name: authUser?.name ?? null,
                };
            });
        this.accessTokenResolver = options.getAccessToken ?? getAccessToken;
        this.refreshCoreAccessTokenFn = options.refreshCoreAccessToken ?? refreshAccessToken;
        this.onSessionInvalidFn = options.onSessionInvalid ?? (() => useAuthStore().logout());
        this.configuredHttpBaseUrl = options.httpBaseUrl ?? MESSAGING_HTTP_BASE_URL;
        this.configuredWsUrl = options.wsUrl ?? MESSAGING_WS_URL;
        this.getCurrentAuthEpoch = options.getCurrentAuthEpoch ?? currentAuthEpoch;
        this.sweepStorageFn =
            options.sweepStorage ??
            ((userId: string) => sweepUserMessagingStorage(userId, this.uniRuntime));
        this.assistantReadTimeoutMs =
            options.assistantReadTimeoutMs ?? DEFAULT_ASSISTANT_READ_TIMEOUT_MS;

        const subscribeAuth = options.subscribeAuthSessionChange ?? onAuthSessionChange;
        this.unsubscribeAuth = subscribeAuth((evt) => {
            this.handleAuthSessionChange(evt);
        });
    }

    getViewer(): ChatUser {
        const resolved = this.viewerResolver();
        return {
            id: resolved.id ?? '',
            name: resolved.name ?? 'You',
        };
    }

    getViewerRole(): ChatViewerRole {
        return 'student';
    }

    subscribe(listener: ChatRepositoryListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private emit(event: ChatRepositoryEvent): void {
        const snapshot = [...this.listeners];
        for (let i = 0; i < snapshot.length; i += 1) {
            const listener = snapshot[i];
            if (!listener) continue;
            try {
                listener(event);
            } catch {
                // UI listener errors must not break repository state.
            }
        }
    }

    async dispose(options?: { forgetCursors?: boolean }): Promise<void> {
        this.unsubscribeAuth();
        const old = this.activeCtx;
        this.activeCtx = null;
        if (old) {
            await this.disposeContext(old, { forgetCursors: options?.forgetCursors === true });
        }
    }

    private handleAuthSessionChange(evt: AuthSessionChangeEvent): void {
        const old = this.activeCtx;
        this.activeCtx = null;
        const forgetCursors = evt.type === 'logout';

        if (old) {
            old.disposed = true;
            // Synchronously stop RoomSyncers via session.dispose() before sweeping storage
            // so no active syncer can write back a cursor key after logout cleanup.
            void this.disposeContext(old, { forgetCursors });
        }

        if (evt.type === 'logout') {
            if (evt.prevUserId) {
                this.sweepStorageFn(evt.prevUserId);
            }
            if (old && old.userId && old.userId !== evt.prevUserId) {
                this.sweepStorageFn(old.userId);
            }
        }
    }

    private async disposeContext(
        ctx: ActiveUserChatContext,
        options: { forgetCursors: boolean },
    ): Promise<void> {
        ctx.disposed = true;
        const session = ctx.session;
        ctx.session = null;
        ctx.sessionInitPromise = null;
        ctx.rooms.clear();
        ctx.roomRefCounts.clear();
        ctx.enteringRooms.clear();
        ctx.roomMessagesByRoom.clear();
        ctx.seedEngineMessagesByRoom.clear();
        ctx.seqByIdByRoom.clear();
        ctx.idBySeqByRoom.clear();
        ctx.lastSeqByRoom.clear();
        ctx.lastInboxByRoom.clear();
        ctx.membersByRoom.clear();
        ctx.groupMetaCache.clear();
        ctx.knownDirectIds.clear();
        ctx.principalCache.clear();
        ctx.personalDm = null;

        if (session) {
            try {
                await session.dispose({ forgetCursors: options.forgetCursors });
            } catch {
                // Best-effort teardown.
            }
        }
    }

    private requireActiveContext(): ActiveUserChatContext {
        const viewer = this.viewerResolver();
        const userId = viewer.id;
        if (!userId) {
            throw new Error('Sign in to access messages.');
        }
        const epoch = this.getCurrentAuthEpoch();

        if (
            this.activeCtx &&
            !this.activeCtx.disposed &&
            this.activeCtx.userId === userId &&
            this.activeCtx.authEpoch === epoch
        ) {
            return this.activeCtx;
        }

        const previous = this.activeCtx;
        this.activeCtx = null;
        if (previous) {
            previous.disposed = true;
            void this.disposeContext(previous, { forgetCursors: false });
        }

        const next: ActiveUserChatContext = {
            userId,
            authEpoch: epoch,
            session: null,
            sessionInitPromise: null,
            disposed: false,
            rooms: new Map(),
            roomRefCounts: new Map(),
            enteringRooms: new Map(),
            roomMessagesByRoom: new Map(),
            seedEngineMessagesByRoom: new Map(),
            seqByIdByRoom: new Map(),
            idBySeqByRoom: new Map(),
            lastSeqByRoom: new Map(),
            lastInboxByRoom: new Map(),
            membersByRoom: new Map(),
            groupMetaCache: new Map(),
            groupAssistantEnabled: new Map(),
            knownDirectIds: new Set(),
            principalCache: new Map(),
            personalDm: null,
        };
        this.hydrateUserCache(next);
        this.activeCtx = next;
        return next;
    }

    private cacheStorageKey(userId: string): string {
        return `${CHAT_CACHE_KEY_PREFIX}${userId}`;
    }

    private hydrateUserCache(ctx: ActiveUserChatContext): void {
        const host = this.uniRuntime;
        if (!host || typeof host.getStorageSync !== 'function') return;
        try {
            const raw = host.getStorageSync(this.cacheStorageKey(ctx.userId));
            if (typeof raw !== 'string' || raw.length === 0) return;
            const parsed = JSON.parse(raw) as Partial<PersistedUserChatCache>;
            if (parsed && typeof parsed === 'object') {
                if (parsed.groups && typeof parsed.groups === 'object') {
                    const groupKeys = Object.keys(parsed.groups);
                    for (let i = 0; i < groupKeys.length; i += 1) {
                        const key = groupKeys[i];
                        if (!key) continue;
                        const item = parsed.groups[key];
                        if (item && typeof item.name === 'string') {
                            ctx.groupMetaCache.set(key, {
                                conversationId: item.conversationId || key,
                                name: item.name,
                                description: item.description ?? '',
                                createdAt: item.createdAt ?? '',
                            });
                        }
                    }
                }
                if (parsed.principals && typeof parsed.principals === 'object') {
                    const principalKeys = Object.keys(parsed.principals);
                    for (let i = 0; i < principalKeys.length; i += 1) {
                        const key = principalKeys[i];
                        if (!key) continue;
                        const item = parsed.principals[key];
                        if (item && typeof item.displayName === 'string') {
                            ctx.principalCache.set(key, {
                                id: item.id || key,
                                displayName: item.displayName,
                                org: item.org ?? null,
                            });
                        }
                    }
                }
            }
        } catch {
            // Corrupt cache must never block messaging.
        }
    }

    private persistUserCache(ctx: ActiveUserChatContext): void {
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) return;
        const host = this.uniRuntime;
        if (!host || typeof host.setStorageSync !== 'function') return;
        try {
            const groups: Record<string, CachedGroupMeta> = {};
            ctx.groupMetaCache.forEach((value, key) => {
                groups[key] = value;
            });
            const principals: Record<
                string,
                { id: string; displayName: string; org: string | null }
            > = {};
            ctx.principalCache.forEach((value, key) => {
                if (value.negative) return;
                principals[key] = {
                    id: value.id,
                    displayName: value.displayName,
                    org: value.org,
                };
            });
            const payload: PersistedUserChatCache = { groups, principals };
            host.setStorageSync(this.cacheStorageKey(ctx.userId), JSON.stringify(payload));
        } catch {
            // Storage quota or private mode: in-memory cache still works.
        }
    }

    private assertContextAuthValid(ctx: ActiveUserChatContext, message: string): void {
        if (
            ctx.disposed ||
            this.getCurrentAuthEpoch() !== ctx.authEpoch ||
            !this.accessTokenResolver()
        ) {
            throw new DisposedError(message);
        }
        const currentUid = this.viewerResolver().id;
        if (currentUid && currentUid !== ctx.userId) {
            throw new DisposedError(message);
        }
    }

    /**
     * Fetch a Messaging JWT under the strict `(userId, authEpoch)` fence.
     * On Core 401 (e.g. Core's 15-minute access token expired while a user stays
     * active in chat), performs at most one fenced `refreshAccessToken()`, re-checks
     * epoch and `userId`, and retries `POST /api/messaging/token` once.
     */
    private async fetchMessagingTokenFenced(ctx: ActiveUserChatContext) {
        this.assertContextAuthValid(ctx, 'Auth session changed; blocking messaging token fetch');
        try {
            const resp = await this.coreApi.fetchMessagingToken({ retryOnUnauthorized: false });
            this.assertContextAuthValid(ctx, 'Auth session changed during messaging token fetch');
            return resp;
        } catch (error) {
            if (!isHttpStatus(error, 401)) {
                throw error;
            }
            this.assertContextAuthValid(
                ctx,
                'Auth session changed; skipping Core refresh after 401',
            );
            try {
                await this.refreshCoreAccessTokenFn();
            } catch (refreshError) {
                if (
                    isSessionInvalidError(refreshError) &&
                    !ctx.disposed &&
                    this.getCurrentAuthEpoch() === ctx.authEpoch &&
                    this.viewerResolver().id === ctx.userId
                ) {
                    this.onSessionInvalidFn();
                }
                throw refreshError;
            }
            this.assertContextAuthValid(
                ctx,
                'Auth session changed during Core access token refresh',
            );
            try {
                const retryResp = await this.coreApi.fetchMessagingToken({
                    retryOnUnauthorized: false,
                });
                this.assertContextAuthValid(
                    ctx,
                    'Auth session changed during messaging token retry',
                );
                return retryResp;
            } catch (retryError) {
                if (
                    isHttpStatus(retryError, 401) &&
                    !ctx.disposed &&
                    this.getCurrentAuthEpoch() === ctx.authEpoch &&
                    this.viewerResolver().id === ctx.userId
                ) {
                    this.onSessionInvalidFn();
                }
                throw retryError;
            }
        }
    }

    private async ensureSession(ctx: ActiveUserChatContext): Promise<MessagingSession> {
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset due to an auth change');
        }
        if (ctx.session && !ctx.session.disposed) {
            return ctx.session;
        }
        if (ctx.sessionInitPromise) {
            return ctx.sessionInitPromise;
        }

        const initPromise = (async (): Promise<MessagingSession> => {
            const firstToken = await this.fetchMessagingTokenFenced(ctx);

            const httpBaseUrl = (
                this.configuredHttpBaseUrl || firstToken.http_base_url
            ).replace(/\/+$/, '');
            const wsUrl = this.configuredWsUrl || firstToken.ws_url;
            const expectedApp = firstToken.app_id || 'campusly';
            const expectedIssuer = firstToken.issuer || 'campusly-core-local';
            const boundUserId = ctx.userId;
            const boundEpoch = ctx.authEpoch;

            let bootstrapToken: { token: string; expiresIn?: number } | null = {
                token: firstToken.token,
                expiresIn: firstToken.expires_in,
            };

            const session = new MessagingSession({
                baseUrl: httpBaseUrl,
                wsUrl,
                http: this.httpTransport,
                ws: this.wsTransport,
                cursorStore: this.cursorStore,
                cursorScope: boundUserId,
                clock: this.clock,
                tokenOptions: {
                    expectedSub: boundUserId,
                    expectedApp,
                    expectedIssuer,
                    jitterRatio: 0.1,
                },
                tokenProvider: async (providerCtx) => {
                    this.assertContextAuthValid(
                        ctx,
                        'Auth session changed; blocking messaging token refresh',
                    );
                    if (
                        bootstrapToken !== null &&
                        providerCtx.reason !== 'rejected' &&
                        providerCtx.reason !== 'forced'
                    ) {
                        const initial = bootstrapToken;
                        bootstrapToken = null;
                        return initial;
                    }
                    bootstrapToken = null;
                    const resp = await this.fetchMessagingTokenFenced(ctx);
                    return {
                        token: resp.token,
                        expiresIn: resp.expires_in,
                    };
                },
            });

            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) {
                void session.dispose({ forgetCursors: false });
                throw new DisposedError('Auth session changed during messaging initialization');
            }

            ctx.session = session;
            return session;
        })();

        ctx.sessionInitPromise = initPromise;
        try {
            return await initPromise;
        } finally {
            if (ctx.sessionInitPromise === initPromise) {
                ctx.sessionInitPromise = null;
            }
        }
    }

    private isPrincipalCached(ctx: ActiveUserChatContext, userId: string): boolean {
        const entry = ctx.principalCache.get(userId);
        if (!entry) return false;
        if (!entry.negative) return true;
        if (entry.expiresAtMs !== undefined && this.clock.wallNowMs() < entry.expiresAtMs) {
            return true;
        }
        ctx.principalCache.delete(userId);
        return false;
    }

    private resolvePrincipalName(
        ctx: ActiveUserChatContext,
        userId: string,
        roomMembers?: Map<string, ChatMember>,
    ): string {
        const cached = ctx.principalCache.get(userId);
        if (cached) {
            if (!cached.negative) {
                return cached.displayName;
            }
            if (cached.expiresAtMs !== undefined && this.clock.wallNowMs() < cached.expiresAtMs) {
                return 'Former member';
            }
            ctx.principalCache.delete(userId);
        }
        const memberName = roomMembers?.get(userId)?.name;
        if (memberName && memberName !== 'Member') {
            return memberName;
        }
        if (userId === ctx.userId) {
            const viewerName = this.viewerResolver().name;
            if (viewerName) return viewerName;
        }
        return 'Member';
    }

    private resolvePrincipalHeadline(
        ctx: ActiveUserChatContext,
        userId: string,
    ): string | undefined {
        const cached = ctx.principalCache.get(userId);
        if (cached && !cached.negative && cached.org) {
            return cached.org;
        }
        return undefined;
    }

    private cachePrincipalProfile(
        ctx: ActiveUserChatContext,
        profile: MessagingPrincipalProfile,
    ): void {
        ctx.principalCache.set(profile.id, {
            id: profile.id,
            displayName: profile.display_name,
            org: profile.org,
        });
    }

    /**
     * Resolve an assistant author/asker sub to a friendly name, falling back to a
     * role label instead of showing raw UUIDs or "Former member" in the Leader Panel.
     */
    private resolveAssistantName(
        ctx: ActiveUserChatContext,
        sub: string | null | undefined,
        fallback: string,
        roomMembers?: Map<string, ChatMember>,
        preferredFallback?: string | null,
    ): string {
        const fallbackName = (preferredFallback ?? '').trim() || fallback;
        const id = (sub ?? '').trim();
        if (!id) return fallbackName;
        const cached = ctx.principalCache.get(id);
        if (cached) {
            if (!cached.negative && cached.displayName) return cached.displayName;
            return fallbackName;
        }
        const memberName = roomMembers?.get(id)?.name;
        if (memberName && memberName !== 'Member') return memberName;
        if (id === ctx.userId) {
            const viewerName = this.viewerResolver().name;
            if (viewerName) return viewerName;
        }
        return fallbackName;
    }

    private applyAssistantSettings(
        settings: AssistantSettingsResponse,
        conversation: ChatConversation,
        group: ChatGroup | null,
    ): void {
        conversation.assistantMode = settings.mode;
        conversation.assistantPaused = settings.is_paused === true;
        if (group) {
            group.assistant = {
                mode: settings.mode,
                pausedUntil: settings.paused_until ?? null,
            };
        }
    }

    private withAssistantReadTimeout<T>(
        promise: Promise<T>,
        label: string,
        timeoutMs: number = this.assistantReadTimeoutMs,
    ): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error(`Assistant read timed out (${label})`));
            }, Math.max(1, timeoutMs));
            promise.then(
                (value) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    resolve(value);
                },
                (error) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    reject(error);
                },
            );
        });
    }

    private async fetchAllAssistantKnowledge(
        ctx: ActiveUserChatContext,
        conversationId: string,
        deadlineMs?: number,
    ): Promise<AssistantKnowledgeItemResponse[]> {
        const boundEpoch = ctx.authEpoch;
        const items: AssistantKnowledgeItemResponse[] = [];
        let cursor: number | undefined;
        for (let page = 0; page < MAX_ASSISTANT_KNOWLEDGE_PAGES; page += 1) {
            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) {
                throw new DisposedError('Chat session was reset');
            }
            if (deadlineMs !== undefined && Date.now() >= deadlineMs) {
                throw new Error('Assistant knowledge request timed out');
            }
            const res = await this.coreApi.listAssistantKnowledge(conversationId, {
                limit: ASSISTANT_KNOWLEDGE_PAGE_LIMIT,
                ...(cursor !== undefined ? { cursor } : {}),
            });
            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) {
                throw new DisposedError('Chat session was reset');
            }
            const pageItems = res.items ?? [];
            for (let i = 0; i < pageItems.length; i += 1) {
                const item = pageItems[i];
                if (item) items.push(item);
            }
            const next = res.next_cursor;
            if (next === null || next === undefined) break;
            if (cursor !== undefined && next <= cursor) break;
            if (next === cursor) break;
            cursor = next;
            if (items.length >= ASSISTANT_KNOWLEDGE_PAGE_LIMIT * MAX_ASSISTANT_KNOWLEDGE_PAGES) {
                break;
            }
        }
        return items;
    }

    private async fetchGroupCoreDetail(
        conversationId: string,
        options: { bounded?: boolean } = {},
    ): Promise<{ detail: MessagingGroupDetailResponse | null; unavailable: boolean }> {
        try {
            const pending = this.coreApi.getMessagingGroupDetail(conversationId);
            const detail = options.bounded
                ? await this.withAssistantReadTimeout(pending, 'group-detail')
                : await pending;
            return { detail, unavailable: false };
        } catch (error) {
            if (isHttpStatus(error, 404)) {
                return { detail: null, unavailable: false };
            }
            return { detail: null, unavailable: true };
        }
    }

    private async hydrateRoomAssistant(
        ctx: ActiveUserChatContext,
        conversationId: string,
        isLeader: boolean,
    ): Promise<{
        settings: AssistantSettingsResponse | null;
        knowledge: KnowledgeItem[];
        unavailable: boolean;
    }> {
        const deadlineMs = Date.now() + this.assistantReadTimeoutMs;
        const settingsPromise = this.withAssistantReadTimeout(
            this.coreApi.getAssistantSettings(conversationId),
            'settings',
        );
        const knowledgePromise = isLeader
            ? this.withAssistantReadTimeout(
                  this.fetchAllAssistantKnowledge(ctx, conversationId, deadlineMs),
                  'knowledge',
              )
            : Promise.resolve<AssistantKnowledgeItemResponse[] | null>(null);
        const [settingsResult, knowledgeResult] = await Promise.allSettled([
            settingsPromise,
            knowledgePromise,
        ]);
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        let settings: AssistantSettingsResponse | null = null;
        let assistantUnavailable = false;
        if (settingsResult.status === 'fulfilled') {
            settings = settingsResult.value;
        } else {
            assistantUnavailable = true;
        }
        let knowledge: KnowledgeItem[] = [];
        if (isLeader) {
            if (knowledgeResult.status === 'fulfilled' && knowledgeResult.value !== null) {
                const rawItems = knowledgeResult.value;
                const authorIds: string[] = [];
                for (let i = 0; i < rawItems.length; i += 1) {
                    const rawItem = rawItems[i];
                    if (rawItem?.author_sub) authorIds.push(rawItem.author_sub);
                }
                const remainingMs = deadlineMs - Date.now();
                if (remainingMs > 0) {
                    try {
                        await this.withAssistantReadTimeout(
                            this.enrichAssistantPrincipals(ctx, authorIds),
                            'principals',
                            remainingMs,
                        );
                    } catch {
                        // Display names are best-effort; keep the loaded assistant data usable.
                    }
                }
                if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
                    throw new DisposedError('Chat session was reset');
                }
                knowledge = rawItems.map((rawItem) =>
                    this.mapKnowledgeItem(ctx, conversationId, rawItem),
                );
            } else if (knowledgeResult.status === 'rejected') {
                assistantUnavailable = true;
            }
        }
        return { settings, knowledge, unavailable: assistantUnavailable };
    }

    private async enrichAssistantPrincipals(
        ctx: ActiveUserChatContext,
        ids: Iterable<string | null | undefined>,
    ): Promise<void> {
        const unique = new Set<string>();
        for (const raw of ids) {
            const id = (raw ?? '').trim();
            if (id) unique.add(id);
        }
        if (unique.size === 0) return;
        await this.enrichPrincipals(ctx, [...unique]);
    }

    private mapKnowledgeItem(
        ctx: ActiveUserChatContext,
        conversationId: string,
        raw: AssistantKnowledgeItemResponse,
    ): KnowledgeItem {
        const item: KnowledgeItem = {
            id: String(raw.id),
            conversationId,
            topic: raw.topic,
            statement: raw.statement,
            authorId: raw.author_sub,
            authorName: this.resolveAssistantName(ctx, raw.author_sub, 'Organizer'),
            createdAt: raw.created_at || raw.stated_at,
            status: raw.status,
            sourceKind: raw.source_kind === 'manual' ? 'manual' : 'chat',
        };
        if (raw.source_message_id) {
            item.sourceMessageId = raw.source_message_id;
        }
        if (raw.activity_id !== null && raw.activity_id !== undefined) {
            item.activityId = raw.activity_id;
        }
        return item;
    }

    private buildRoomMessageById(
        ctx: ActiveUserChatContext,
        conversationId: string,
    ): Map<string, ChatMessage> {
        const map = new Map<string, ChatMessage>();
        const bySeq = ctx.roomMessagesByRoom.get(conversationId);
        if (!bySeq) return map;
        bySeq.forEach((message) => {
            if (message && message.id) map.set(message.id, message);
        });
        return map;
    }

    private escalationStatus(
        status: 'open' | 'closed',
        closedReason: string | null,
    ): OpenQuestion['status'] {
        if (status === 'open') return 'open';
        if (closedReason === 'dismissed') return 'dismissed';
        return 'answered';
    }

    private mapQuestionEscalation(
        ctx: ActiveUserChatContext,
        conversationId: string,
        raw: AssistantQuestionEscalationResponse,
        roomById: Map<string, ChatMessage>,
    ): OpenQuestion {
        const roomMsg = roomById.get(raw.message_id);
        const messageText = roomMsg && !roomMsg.recalled ? roomMsg.text.trim() : '';
        const topic = (raw.topic ?? '').trim();
        const askerFallback =
            roomMsg?.senderName && roomMsg.senderName !== 'Member'
                ? roomMsg.senderName
                : 'Member';
        return {
            id: String(raw.id),
            conversationId,
            questionMessageId: raw.message_id,
            questionText: messageText || topic || 'Question waiting for a leader',
            askerName: this.resolveAssistantName(ctx, raw.asker_sub, askerFallback),
            kind: 'question',
            status: this.escalationStatus(raw.status, raw.closed_reason),
            createdAt: raw.created_at,
        };
    }

    private mapConflictEscalation(
        ctx: ActiveUserChatContext,
        conversationId: string,
        raw: AssistantConflictEscalationResponse,
        roomById: Map<string, ChatMessage>,
        roomMembers?: Map<string, ChatMember>,
    ): OpenQuestion {
        const details = raw.conflict_details;
        const isCore = raw.conflict_type === 'leader_vs_core';
        const leaderName = (details?.leader_name ?? '').trim();
        const roomMsg = roomById.get(raw.message_id);
        const messageText = roomMsg && !roomMsg.recalled ? roomMsg.text.trim() : '';
        const rawItems: AssistantConflictItemResponse[] = Array.isArray(raw.items)
            ? raw.items
            : [];
        const options: ConflictOption[] = rawItems.map((item) => {
            const authorName = this.resolveAssistantName(
                ctx,
                item.author_sub,
                'Organizer',
                roomMembers,
            );
            const option: ConflictOption = {
                id: String(item.id),
                label: authorName,
                value: item.statement,
                authorId: item.author_sub,
                authorName,
                isLocal: item.is_local,
                isActive: item.is_active,
                sourceKind: item.source_kind === 'manual' ? 'manual' : 'chat',
            };
            if (item.is_local && item.source_message_id) {
                option.messageId = item.source_message_id;
            }
            return option;
        });
        const coreField = (details?.core_field ?? '').trim();
        const coreValue = (details?.core_value ?? '').trim();
        if (isCore && coreValue) {
            options.push({
                id: 'core',
                label: 'Activity page',
                value: coreValue,
                isLocal: true,
                isActive: true,
            });
        }
        const topic = (raw.topic ?? '').trim();
        const summary =
            (details?.summary ?? '').trim() ||
            messageText ||
            (coreValue ? `Activity page says ${coreValue}` : '') ||
            topic ||
            'Conflict needs resolution';
        const firstItem = rawItems[0];
        const askerFallback =
            leaderName ||
            (roomMsg?.senderName && roomMsg.senderName !== 'Member'
                ? roomMsg.senderName
                : '') ||
            'Organizer';
        const askerName = firstItem
            ? this.resolveAssistantName(
                  ctx,
                  firstItem.author_sub,
                  askerFallback,
                  roomMembers,
              )
            : askerFallback;
        const conflictDetails: ConflictDetails = {
            kind: isCore ? 'leader-vs-core' : 'leader-vs-leader',
            topic: topic || 'topic',
            summary,
            options,
        };
        if (raw.activity_id !== null && raw.activity_id !== undefined) {
            conflictDetails.activityId = raw.activity_id;
        }
        if (coreField) conflictDetails.coreField = coreField;
        if (coreValue) conflictDetails.coreValue = coreValue;
        return {
            id: String(raw.id),
            conversationId,
            questionMessageId: raw.message_id,
            questionText: messageText || summary,
            askerName,
            kind: 'conflict',
            status: this.escalationStatus(raw.status, raw.closed_reason),
            createdAt: raw.created_at,
            conflictDetails,
        };
    }

    private async enrichGroups(
        ctx: ActiveUserChatContext,
        conversationIds: string[],
    ): Promise<void> {
        const missingSet = new Set<string>();
        for (let i = 0; i < conversationIds.length; i += 1) {
            const cid = conversationIds[i];
            if (!cid || ctx.groupMetaCache.has(cid)) continue;
            missingSet.add(cid);
        }
        const missing = [...missingSet];
        if (missing.length === 0) return;

        let updated = false;
        const batches = chunkIds(missing, RESOLVE_BATCH_LIMIT);
        for (let b = 0; b < batches.length; b += 1) {
            const batch = batches[b];
            if (!batch || batch.length === 0) continue;
            try {
                const res = await this.coreApi.resolveMessagingGroups(batch);
                if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) return;
                const returnedIds = new Set<string>();
                for (let i = 0; i < res.groups.length; i += 1) {
                    const g = res.groups[i];
                    if (!g) continue;
                    returnedIds.add(g.conversation_id);
                    ctx.knownDirectIds.delete(g.conversation_id);
                    ctx.groupMetaCache.set(g.conversation_id, {
                        conversationId: g.conversation_id,
                        name: g.name,
                        description: g.description ?? '',
                        createdAt: g.created_at,
                    });
                    updated = true;
                }
                // Only on a 200 OK response: remember IDs omitted from group metadata
                // (e.g. DMs opened before inbox load) so we don't re-query Core per event.
                for (let i = 0; i < batch.length; i += 1) {
                    const id = batch[i];
                    if (id && !returnedIds.has(id) && !ctx.groupMetaCache.has(id)) {
                        ctx.knownDirectIds.add(id);
                    }
                }
            } catch {
                // Core outage / transient failure: soft-fallback to cached or default names.
                return;
            }
        }

        if (updated) {
            this.persistUserCache(ctx);
        }
    }

    private async enrichPrincipals(
        ctx: ActiveUserChatContext,
        userIds: string[],
    ): Promise<void> {
        const missingSet = new Set<string>();
        for (let i = 0; i < userIds.length; i += 1) {
            const id = userIds[i];
            if (!id || this.isPrincipalCached(ctx, id)) continue;
            missingSet.add(id);
        }
        const missing = [...missingSet];
        if (missing.length === 0) return;

        let updatedPositive = false;
        const batches = chunkIds(missing, RESOLVE_BATCH_LIMIT);
        for (let b = 0; b < batches.length; b += 1) {
            const batch = batches[b];
            if (!batch || batch.length === 0) continue;
            try {
                const res = await this.coreApi.resolveMessagingPrincipals(batch);
                if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) return;
                const found = new Set<string>();
                for (let i = 0; i < res.principals.length; i += 1) {
                    const profile = res.principals[i];
                    if (!profile) continue;
                    found.add(profile.id);
                    this.cachePrincipalProfile(ctx, profile);
                    updatedPositive = true;
                }
                const expiresAtMs = this.clock.wallNowMs() + NEGATIVE_CACHE_TTL_MS;
                for (let i = 0; i < batch.length; i += 1) {
                    const requestedId = batch[i];
                    if (!requestedId || found.has(requestedId)) continue;
                    // Only negative-cache when Core returned 200 OK and omitted this user.
                    ctx.principalCache.set(requestedId, {
                        id: requestedId,
                        displayName: 'Former member',
                        org: null,
                        negative: true,
                        expiresAtMs,
                    });
                }
            } catch {
                // NEVER negative-cache on Core network/5xx errors.
                return;
            }
        }

        if (updatedPositive) {
            this.persistUserCache(ctx);
        }
    }

    private getSeqByIdMap(ctx: ActiveUserChatContext, conversationId: string): Map<string, number> {
        let map = ctx.seqByIdByRoom.get(conversationId);
        if (!map) {
            map = new Map();
            ctx.seqByIdByRoom.set(conversationId, map);
        }
        return map;
    }

    private getIdBySeqMap(ctx: ActiveUserChatContext, conversationId: string): Map<number, string> {
        let map = ctx.idBySeqByRoom.get(conversationId);
        if (!map) {
            map = new Map();
            ctx.idBySeqByRoom.set(conversationId, map);
        }
        return map;
    }

    private getRoomMessagesMap(
        ctx: ActiveUserChatContext,
        conversationId: string,
    ): Map<number, ChatMessage> {
        let map = ctx.roomMessagesByRoom.get(conversationId);
        if (!map) {
            map = new Map();
            ctx.roomMessagesByRoom.set(conversationId, map);
        }
        return map;
    }

    private recordMessageIndex(
        ctx: ActiveUserChatContext,
        conversationId: string,
        message: Message,
    ): void {
        this.getSeqByIdMap(ctx, conversationId).set(message.id, message.seq);
        this.getIdBySeqMap(ctx, conversationId).set(message.seq, message.id);
        const currentLast = ctx.lastSeqByRoom.get(conversationId) ?? 0;
        if (message.seq > currentLast) {
            ctx.lastSeqByRoom.set(conversationId, message.seq);
        }
    }

    private isPersonalAssistantConversation(
        ctx: ActiveUserChatContext,
        conversationId: string,
    ): boolean {
        if (ctx.personalDm?.conversationId === conversationId) return true;
        const inbox = ctx.lastInboxByRoom.get(conversationId);
        if (inbox?.kind === 'direct' && inbox.peer) {
            const peer = parsePrincipalString(inbox.peer);
            if (peer.kind === 'agent' && peer.sub.startsWith('pa-')) return true;
        }
        const members = ctx.membersByRoom.get(conversationId);
        if (members) {
            let found = false;
            members.forEach((member) => {
                if (member.isAgent && member.id.startsWith('pa-')) found = true;
            });
            if (found) return true;
        }
        return false;
    }

    private toChatMessage(
        ctx: ActiveUserChatContext,
        conversationId: string,
        message: Message,
    ): ChatMessage {
        this.recordMessageIndex(ctx, conversationId, message);
        const idBySeq = this.getIdBySeqMap(ctx, conversationId);
        const roomMembers = ctx.membersByRoom.get(conversationId);
        const { kind, sub } = parsePrincipalString(message.sender);
        const senderName =
            kind === 'agent'
                ? this.isPersonalAssistantConversation(ctx, conversationId)
                    ? ctx.personalDm?.assistantName ?? 'Campusly Assistant'
                    : 'Assistant'
                : this.resolvePrincipalName(ctx, sub, roomMembers);

        if (message.redacted_at !== undefined) {
            return {
                id: message.id,
                conversationId,
                senderId: sub,
                senderName,
                senderKind: kind,
                text: '',
                createdAt: message.created_at,
                seq: message.seq,
                redactedAt: message.redacted_at,
                recalled: true,
                mentions: [],
            };
        }

        const replyToId =
            message.reply_to_seq !== undefined
                ? idBySeq.get(message.reply_to_seq)
                : undefined;

        const mentions: string[] = [];
        if (message.mentions && message.mentions.length > 0) {
            for (let i = 0; i < message.mentions.length; i += 1) {
                const rawMention = message.mentions[i];
                if (!rawMention) continue;
                const parsed = parsePrincipalString(rawMention);
                if (parsed.kind === 'agent') {
                    mentions.push('Assistant');
                } else {
                    mentions.push(this.resolvePrincipalName(ctx, parsed.sub, roomMembers));
                }
            }
        }

        const personalAssistant =
            kind === 'agent'
                ? parsePersonalAssistantMetadata(message.metadata, message.text)
                : undefined;
        const assistant =
            kind === 'agent' && personalAssistant === undefined
                ? parseAssistantMetadata(message.metadata, message.text)
                : undefined;
        const orgNotice =
            kind === 'human' ? parseOrgNoticeMetadata(message.metadata) : undefined;

        return {
            id: message.id,
            conversationId,
            senderId: sub,
            senderName,
            senderKind: kind,
            text: message.text,
            createdAt: message.created_at,
            seq: message.seq,
            recalled: false,
            ...(replyToId !== undefined ? { replyToId } : {}),
            mentions,
            ...(assistant !== undefined ? { assistant } : {}),
            ...(personalAssistant !== undefined ? { personalAssistant } : {}),
            ...(orgNotice !== undefined ? { orgNotice } : {}),
        };
    }

    private toConversationFromInbox(
        ctx: ActiveUserChatContext,
        inbox: InboxConversation,
    ): ChatConversation {
        const parsedPeer =
            inbox.kind === 'direct' && inbox.peer
                ? parsePrincipalString(inbox.peer)
                : null;
        const peerSub = parsedPeer ? parsedPeer.sub : null;
        const personalAssistant =
            inbox.kind === 'direct' &&
            ((parsedPeer !== null &&
                parsedPeer.kind === 'agent' &&
                parsedPeer.sub.startsWith('pa-')) ||
                ctx.personalDm?.conversationId === inbox.id);
        const groupMeta =
            inbox.kind === 'group' ? ctx.groupMetaCache.get(inbox.id) : undefined;
        const title =
            inbox.kind === 'group'
                ? groupMeta?.name ?? 'Group'
                : personalAssistant
                  ? 'Personal Assistant'
                  : peerSub
                    ? this.resolvePrincipalName(ctx, peerSub)
                    : 'Direct message';

        let lastMessage = 'No messages yet';
        let lastMessageSenderId: string | null = null;
        let lastMessageAt: string | null = inbox.last_activity_at || inbox.created_at || null;
        if (inbox.last_message) {
            this.recordMessageIndex(ctx, inbox.id, inbox.last_message);
            lastMessageSenderId = parsePrincipalString(inbox.last_message.sender).sub;
            lastMessageAt = inbox.last_message.created_at;
            lastMessage =
                inbox.last_message.redacted_at !== undefined
                    ? 'Message recalled'
                    : inbox.last_message.text;
        }

        const memberCount =
            inbox.kind === 'direct' ? 2 : ctx.membersByRoom.get(inbox.id)?.size ?? 0;

        return {
            id: inbox.id,
            kind: inbox.kind,
            title,
            subtitle:
                inbox.kind === 'direct'
                    ? personalAssistant
                        ? 'Create, edit & manage activities'
                        : 'Direct message'
                    : groupMeta?.description || 'Group chat',
            lastMessage,
            lastMessageAt,
            lastMessageSenderId,
            unreadCount: inbox.unread_count,
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: personalAssistant ? false : inbox.role === 'manager',
            isAdmin: personalAssistant ? false : inbox.role === 'manager',
            memberCount,
            activityTitles: [],
            peerId: peerSub,
            openQuestionCount: 0,
            ...(personalAssistant ? { isPersonalAssistant: true } : {}),
        };
    }

    private async listAllEngineMembers(
        session: MessagingSession,
        conversationId: string,
    ): Promise<Member[]> {
        const all: Member[] = [];
        let cursor: string | undefined;
        for (let page = 0; page < 20; page += 1) {
            const res = await session.client.listMembers(conversationId, {
                limit: 100,
                ...(cursor !== undefined ? { cursor } : {}),
            });
            for (let i = 0; i < res.members.length; i += 1) {
                const m = res.members[i];
                if (m) all.push(m);
            }
            if (!res.next_cursor) break;
            cursor = res.next_cursor;
        }
        return all;
    }

    private buildMembersList(
        ctx: ActiveUserChatContext,
        conversationId: string,
        engineMembers: Member[],
    ): { members: ChatMember[]; leaderIds: string[]; adminIds: string[] } {
        const members: ChatMember[] = [];
        const leaderIds: string[] = [];
        const adminIds: string[] = [];
        const byId = new Map<string, ChatMember>();

        for (let i = 0; i < engineMembers.length; i += 1) {
            const raw = engineMembers[i];
            if (!raw) continue;
            const parsed = parsePrincipalString(raw.principal);
            const role: MemberRole = raw.role === 'manager' ? 'leader' : 'member';
            const displayName =
                parsed.kind === 'agent'
                    ? 'Assistant'
                    : this.resolvePrincipalName(ctx, parsed.sub);
            const headline =
                parsed.kind === 'agent'
                    ? undefined
                    : this.resolvePrincipalHeadline(ctx, parsed.sub);
            const member: ChatMember = {
                id: parsed.sub,
                name: displayName,
                ...(headline !== undefined ? { headline } : {}),
                ...(parsed.kind === 'agent' ? { isAgent: true } : {}),
                role,
                joinedAt: raw.joined_at,
            };
            members.push(member);
            byId.set(member.id, member);
            if (role === 'leader') {
                leaderIds.push(member.id);
                adminIds.push(member.id);
            }
        }

        ctx.membersByRoom.set(conversationId, byId);
        return { members, leaderIds, adminIds };
    }

    async listConversations(): Promise<ChatConversation[]> {
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);
        const page = await session.client.listConversations({ limit: 100 });
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }

        const uncachedGroupIds: string[] = [];
        const uncachedPrincipalIds: string[] = [];

        for (let i = 0; i < page.conversations.length; i += 1) {
            const conv = page.conversations[i];
            if (!conv) continue;
            ctx.lastInboxByRoom.set(conv.id, conv);
            if (conv.last_seq > (ctx.lastSeqByRoom.get(conv.id) ?? 0)) {
                ctx.lastSeqByRoom.set(conv.id, conv.last_seq);
            }
            if (conv.kind === 'group' && !ctx.groupMetaCache.has(conv.id)) {
                uncachedGroupIds.push(conv.id);
            }
            if (conv.kind === 'direct' && conv.peer) {
                const parsed = parsePrincipalString(conv.peer);
                if (parsed.kind === 'human' && !this.isPrincipalCached(ctx, parsed.sub)) {
                    uncachedPrincipalIds.push(parsed.sub);
                }
            }
            if (conv.last_message) {
                const sender = parsePrincipalString(conv.last_message.sender);
                if (sender.kind === 'human' && !this.isPrincipalCached(ctx, sender.sub)) {
                    uncachedPrincipalIds.push(sender.sub);
                }
            }
        }

        await Promise.all([
            this.enrichGroups(ctx, uncachedGroupIds),
            this.enrichPrincipals(ctx, uncachedPrincipalIds),
        ]);

        const conversations = page.conversations.map((conv) =>
            this.toConversationFromInbox(ctx, conv),
        );
        conversations.sort((a, b) => {
            const aMs = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
            const bMs = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
            if (aMs === bMs) return a.title.localeCompare(b.title);
            return bMs - aMs;
        });
        return conversations;
    }

    async getRoom(conversationId: string): Promise<ChatRoom> {
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);

        const [history, engineMembers] = await Promise.all([
            session.client.getHistory(conversationId, { limit: DEFAULT_HISTORY_LIMIT }),
            this.listAllEngineMembers(session, conversationId).catch(() => [] as Member[]),
        ]);

        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }

        ctx.seedEngineMessagesByRoom.set(conversationId, history.messages);
        if (history.last_seq > (ctx.lastSeqByRoom.get(conversationId) ?? 0)) {
            ctx.lastSeqByRoom.set(conversationId, history.last_seq);
        }

        // Index all history messages first so reply_to_seq -> replyToId resolves within the page.
        for (let i = 0; i < history.messages.length; i += 1) {
            const m = history.messages[i];
            if (m) this.recordMessageIndex(ctx, conversationId, m);
        }

        // Collect ONLY uncached IDs for best-effort soft-fail enrichment.
        const uncachedPrincipalIds: string[] = [];
        for (let i = 0; i < engineMembers.length; i += 1) {
            const m = engineMembers[i];
            if (!m) continue;
            const parsed = parsePrincipalString(m.principal);
            if (parsed.kind === 'human' && !this.isPrincipalCached(ctx, parsed.sub)) {
                uncachedPrincipalIds.push(parsed.sub);
            }
        }
        for (let i = 0; i < history.messages.length; i += 1) {
            const msg = history.messages[i];
            if (!msg) continue;
            const sender = parsePrincipalString(msg.sender);
            if (sender.kind === 'human' && !this.isPrincipalCached(ctx, sender.sub)) {
                uncachedPrincipalIds.push(sender.sub);
            }
            if (msg.mentions) {
                for (let j = 0; j < msg.mentions.length; j += 1) {
                    const mentionRaw = msg.mentions[j];
                    if (!mentionRaw) continue;
                    const parsedMention = parsePrincipalString(mentionRaw);
                    if (
                        parsedMention.kind === 'human' &&
                        !this.isPrincipalCached(ctx, parsedMention.sub)
                    ) {
                        uncachedPrincipalIds.push(parsedMention.sub);
                    }
                }
            }
        }

        const inbox = ctx.lastInboxByRoom.get(conversationId);
        const isKnownDirect =
            inbox?.kind === 'direct' || ctx.knownDirectIds.has(conversationId);
        const uncachedGroupIds =
            !isKnownDirect && !ctx.groupMetaCache.has(conversationId) ? [conversationId] : [];

        if (uncachedGroupIds.length > 0 || uncachedPrincipalIds.length > 0) {
            await Promise.all([
                this.enrichGroups(ctx, uncachedGroupIds),
                this.enrichPrincipals(ctx, uncachedPrincipalIds),
            ]);
        }

        const { members, leaderIds, adminIds } = this.buildMembersList(
            ctx,
            conversationId,
            engineMembers,
        );

        const roomMessagesMap = this.getRoomMessagesMap(ctx, conversationId);
        for (let i = 0; i < history.messages.length; i += 1) {
            const m = history.messages[i];
            if (!m) continue;
            const mapped = this.toChatMessage(ctx, conversationId, m);
            roomMessagesMap.set(m.seq, mergeChatMessage(roomMessagesMap.get(m.seq), mapped));
        }

        const activeRoom = ctx.rooms.get(conversationId);
        if (activeRoom) {
            activeRoom.messagesBySeq.forEach((msg, seq) => {
                const merged = mergeChatMessage(roomMessagesMap.get(seq), msg);
                roomMessagesMap.set(seq, merged);
                activeRoom.messagesBySeq.set(seq, merged);
            });
            if (history.last_seq > activeRoom.lastSeq) {
                activeRoom.lastSeq = history.last_seq;
            }
        }

        const messages = [...roomMessagesMap.values()].sort(
            (a, b) => (a.seq ?? 0) - (b.seq ?? 0),
        );
        const lastMsg = messages[messages.length - 1];

        const groupMeta = ctx.groupMetaCache.get(conversationId);
        const kind: 'group' | 'direct' = inbox
            ? inbox.kind
            : groupMeta
              ? 'group'
              : members.length === 2 && leaderIds.length === 0
                ? 'direct'
                : 'group';
        if (kind === 'direct') {
            ctx.knownDirectIds.add(conversationId);
        }

        const coreDetailResult =
            kind === 'group'
                ? await this.fetchGroupCoreDetail(conversationId, { bounded: true })
                : { detail: null as MessagingGroupDetailResponse | null, unavailable: false };
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        const coreDetail = coreDetailResult.detail;
        const coveredActivities = (coreDetail?.linked_activities ?? []).map((activity) =>
            mapLinkedActivitySummary(activity),
        );
        const assistantEnabled = coreDetail?.assistant_enabled === true;
        if (coreDetail) {
            ctx.groupAssistantEnabled.set(conversationId, assistantEnabled);
        }

        const peerId =
            kind === 'direct'
                ? inbox?.peer
                    ? parsePrincipalString(inbox.peer).sub
                    : members.find((m) => m.id !== ctx.userId)?.id ?? null
                : null;

        const personalAssistant =
            kind === 'direct' &&
            (ctx.personalDm?.conversationId === conversationId ||
                (inbox?.kind === 'direct' && inbox.peer
                    ? (() => {
                          const peer = parsePrincipalString(inbox.peer as string);
                          return peer.kind === 'agent' && peer.sub.startsWith('pa-');
                      })()
                    : false) ||
                members.some((member) => member.isAgent && member.id.startsWith('pa-')));

        const title =
            kind === 'group'
                ? groupMeta?.name ?? 'Group'
                : personalAssistant
                  ? 'Personal Assistant'
                  : peerId
                    ? this.resolvePrincipalName(
                          ctx,
                          peerId,
                          ctx.membersByRoom.get(conversationId),
                      )
                    : 'Direct message';

        const viewerIsManager =
            !personalAssistant &&
            (leaderIds.includes(ctx.userId) || inbox?.role === 'manager');
        const canManageAssistant =
            kind === 'group' ? (coreDetail?.can_manage_assistant ?? viewerIsManager) : false;

        const conversation: ChatConversation = {
            id: conversationId,
            kind,
            title,
            subtitle:
                kind === 'direct'
                    ? personalAssistant
                        ? 'Create, edit & manage activities'
                        : 'Direct message'
                    : groupMeta?.description ||
                      `${members.length} member${members.length === 1 ? '' : 's'}`,
            lastMessage: lastMsg
                ? lastMsg.recalled
                    ? 'Message recalled'
                    : lastMsg.text
                : 'No messages yet',
            lastMessageAt:
                lastMsg?.createdAt ??
                inbox?.last_activity_at ??
                groupMeta?.createdAt ??
                null,
            lastMessageSenderId: lastMsg?.senderId ?? null,
            unreadCount: inbox?.unread_count ?? 0,
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: viewerIsManager,
            isAdmin: viewerIsManager,
            memberCount: kind === 'direct' ? 2 : members.length,
            activityTitles: coveredActivities.map((activity) => activity.title),
            peerId,
            openQuestionCount: 0,
            ...(personalAssistant ? { isPersonalAssistant: true } : {}),
            ...(kind === 'group' ? { canManageAssistant } : {}),
        };

        const group: ChatGroup | null =
            kind === 'group'
                ? {
                      id: conversationId,
                      orgId:
                          coreDetail?.org_id !== null && coreDetail?.org_id !== undefined
                              ? `org-${coreDetail.org_id}`
                              : '',
                      orgNumericId: coreDetail?.org_id ?? null,
                      orgName: coreDetail?.org_name ?? null,
                      name: groupMeta?.name ?? 'Group',
                      description: groupMeta?.description ?? '',
                      memberCount: members.length,
                      members,
                      leaderIds,
                      adminIds,
                      activityIds: coveredActivities.map((activity) => activity.id),
                      assistant: { mode: 'off', pausedUntil: null },
                      assistantEnabled,
                      inviteToken: '',
                      createdAt: groupMeta?.createdAt ?? inbox?.created_at ?? '',
                  }
                : null;

        let knowledge: KnowledgeItem[] = [];
        let assistantUnavailable = coreDetailResult.unavailable;
        let viewerStatuses: ViewerActivityStatus[] = [];
        if (kind === 'group') {
            const viewerStatusesPromise =
                coveredActivities.length > 0
                    ? this.withAssistantReadTimeout(
                          this.coreApi.getGroupViewerStatuses(conversationId),
                          'viewer-statuses',
                      )
                          .then((res) =>
                              (res.statuses ?? []).map(mapViewerActivityStatus),
                          )
                          .catch((): ViewerActivityStatus[] => [])
                    : Promise.resolve<ViewerActivityStatus[]>([]);
            if (assistantEnabled) {
                const hydration = await this.hydrateRoomAssistant(
                    ctx,
                    conversationId,
                    viewerIsManager,
                );
                if (hydration.settings) {
                    this.applyAssistantSettings(hydration.settings, conversation, group);
                }
                knowledge = hydration.knowledge;
                assistantUnavailable = assistantUnavailable || hydration.unavailable;
            }
            viewerStatuses = await viewerStatusesPromise;
            if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
                throw new DisposedError('Chat session was reset');
            }
        }

        return {
            conversation,
            group,
            messages,
            activities: coveredActivities,
            knowledge,
            assistantUnavailable,
            viewerStatuses,
            viewer: this.getViewer(),
        };
    }

    async refreshRoomAssistant(conversationId: string): Promise<RoomAssistantState> {
        const ctx = this.requireActiveContext();
        const inbox = ctx.lastInboxByRoom.get(conversationId);
        const isDirect =
            inbox?.kind === 'direct' ||
            (inbox === undefined && ctx.knownDirectIds.has(conversationId));
        if (isDirect) {
            return {
                assistantMode: 'off',
                assistantPaused: false,
                pausedUntil: null,
                knowledge: [],
                assistantUnavailable: false,
            };
        }
        const roomMembers = ctx.membersByRoom.get(conversationId);
        const viewerMember = roomMembers?.get(ctx.userId);
        const isLeader =
            inbox?.role === 'manager' || viewerMember?.role === 'leader';
        let assistantEnabled = ctx.groupAssistantEnabled.get(conversationId);
        if (assistantEnabled === undefined) {
            const result = await this.fetchGroupCoreDetail(conversationId, { bounded: true });
            if (result.detail) {
                assistantEnabled = result.detail.assistant_enabled === true;
                ctx.groupAssistantEnabled.set(conversationId, assistantEnabled);
            } else if (result.unavailable) {
                return {
                    assistantMode: 'off',
                    assistantPaused: false,
                    pausedUntil: null,
                    knowledge: [],
                    assistantUnavailable: true,
                };
            } else {
                assistantEnabled = false;
                ctx.groupAssistantEnabled.set(conversationId, false);
            }
        }
        if (!assistantEnabled) {
            return {
                assistantMode: 'off',
                assistantPaused: false,
                pausedUntil: null,
                knowledge: [],
                assistantUnavailable: false,
            };
        }
        const hydration = await this.hydrateRoomAssistant(ctx, conversationId, isLeader);
        if (!hydration.settings) {
            return {
                assistantMode: 'off',
                assistantPaused: false,
                pausedUntil: null,
                knowledge: hydration.knowledge,
                assistantUnavailable: hydration.unavailable,
            };
        }
        return {
            assistantMode: hydration.settings.mode,
            assistantPaused: hydration.settings.is_paused === true,
            pausedUntil: hydration.settings.paused_until ?? null,
            knowledge: hydration.knowledge,
            assistantUnavailable: hydration.unavailable,
        };
    }

    private releaseRoomRef(ctx: ActiveUserChatContext, conversationId: string): number {
        const next = Math.max(0, (ctx.roomRefCounts.get(conversationId) ?? 0) - 1);
        if (next <= 0) {
            ctx.roomRefCounts.delete(conversationId);
        } else {
            ctx.roomRefCounts.set(conversationId, next);
        }
        return next;
    }

    async enterRoom(conversationId: string): Promise<void> {
        const ctx = this.requireActiveContext();
        const nextCount = (ctx.roomRefCounts.get(conversationId) ?? 0) + 1;
        ctx.roomRefCounts.set(conversationId, nextCount);
        if (ctx.rooms.has(conversationId)) {
            return;
        }
        let enterPromise = ctx.enteringRooms.get(conversationId);
        if (!enterPromise) {
            const boundEpoch = ctx.authEpoch;
            let created!: Promise<void>;
            created = (async (): Promise<void> => {
                try {
                    const session = await this.ensureSession(ctx);
                    if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) {
                        throw new DisposedError('Chat session was reset');
                    }
                    if ((ctx.roomRefCounts.get(conversationId) ?? 0) <= 0) {
                        return;
                    }
                    if (ctx.rooms.has(conversationId)) {
                        return;
                    }

                    const roomMessagesMap = this.getRoomMessagesMap(ctx, conversationId);
                    const seedEngineMessages = ctx.seedEngineMessagesByRoom.get(conversationId);

                    let storedCursor: number | null | 'error' = null;
                    try {
                        storedCursor = await this.cursorStore.load(
                            cursorStorageKey(ctx.userId, conversationId),
                        );
                    } catch {
                        storedCursor = 'error';
                    }
                    if (
                        ctx.disposed ||
                        this.getCurrentAuthEpoch() !== boundEpoch ||
                        (ctx.roomRefCounts.get(conversationId) ?? 0) <= 0
                    ) {
                        return;
                    }
                    if (ctx.rooms.has(conversationId)) {
                        return;
                    }

                    const readSeqSyncer = session.createReadSeqSyncer(conversationId, {
                        onAck: (state) => {
                            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) return;
                            const inboxItem = ctx.lastInboxByRoom.get(conversationId);
                            if (inboxItem) {
                                ctx.lastInboxByRoom.set(conversationId, {
                                    ...inboxItem,
                                    read_seq: state.read_seq,
                                    last_seq: Math.max(inboxItem.last_seq, state.last_seq),
                                    unread_count: state.unread_count,
                                });
                            }
                            this.emit({
                                type: 'conversation-changed',
                                conversationId,
                                reason: 'read-ack',
                            });
                        },
                        onError: () => {
                            // Handled internally by ReadSeqSyncer retry/terminal logic.
                        },
                    });

                    const knownReadSeq = ctx.lastInboxByRoom.get(conversationId)?.read_seq ?? 0;
                    if (knownReadSeq > 0) {
                        readSeqSyncer.noteServerReadSeq(knownReadSeq);
                    }

                    const roomState: RoomRuntimeState = {
                        conversationId,
                        roomSyncer: null as unknown as RoomSyncer,
                        readSeqSyncer,
                        messagesBySeq: new Map(roomMessagesMap),
                        lastSeq: ctx.lastSeqByRoom.get(conversationId) ?? 0,
                        degraded: false,
                    };

                    const syncerOptions: Parameters<MessagingSession['createRoomSyncer']>[1] = {
                        onMessage: (engineMsg) => {
                            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) return;
                            const existing = roomState.messagesBySeq.get(engineMsg.seq);
                            const mapped = mergeChatMessage(
                                existing,
                                this.toChatMessage(ctx, conversationId, engineMsg),
                            );
                            roomState.messagesBySeq.set(engineMsg.seq, mapped);
                            roomMessagesMap.set(engineMsg.seq, mapped);
                            if (engineMsg.seq > roomState.lastSeq) {
                                roomState.lastSeq = engineMsg.seq;
                            }
                            const unchanged =
                                existing !== undefined &&
                                existing.id === mapped.id &&
                                existing.recalled === mapped.recalled &&
                                existing.text === mapped.text &&
                                existing.senderName === mapped.senderName;
                            if (!unchanged) {
                                this.emit({
                                    type: mapped.recalled ? 'message-recalled' : 'message',
                                    conversationId,
                                    message: mapped,
                                });
                            }
                            // Best-effort soft-fail enrichment if a live message arrives from a sender
                            // not yet in principalCache (zero blocking; safe during Core outage).
                            const parsedSender = parsePrincipalString(engineMsg.sender);
                            if (
                                parsedSender.kind === 'human' &&
                                mapped.senderName === 'Member' &&
                                !this.isPrincipalCached(ctx, parsedSender.sub)
                            ) {
                                void this.enrichPrincipals(ctx, [parsedSender.sub]).then(() => {
                                    if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) return;
                                    const resolvedName = this.resolvePrincipalName(
                                        ctx,
                                        parsedSender.sub,
                                        ctx.membersByRoom.get(conversationId),
                                    );
                                    if (resolvedName === 'Member') return;
                                    const latest = roomState.messagesBySeq.get(engineMsg.seq);
                                    if (!latest || latest.senderName === resolvedName) return;
                                    const updated: ChatMessage = {
                                        ...latest,
                                        senderName: resolvedName,
                                    };
                                    roomState.messagesBySeq.set(engineMsg.seq, updated);
                                    roomMessagesMap.set(engineMsg.seq, updated);
                                    this.emit({
                                        type: updated.recalled ? 'message-recalled' : 'message',
                                        conversationId,
                                        message: updated,
                                    });
                                });
                            }
                        },
                        onRedaction: (tombstoneMsg) => {
                            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) return;
                            const existing = roomState.messagesBySeq.get(tombstoneMsg.seq);
                            const mapped = mergeChatMessage(
                                existing,
                                this.toChatMessage(ctx, conversationId, tombstoneMsg),
                            );
                            roomState.messagesBySeq.set(tombstoneMsg.seq, mapped);
                            roomMessagesMap.set(tombstoneMsg.seq, mapped);
                            const unchanged =
                                existing !== undefined &&
                                existing.recalled === true &&
                                existing.redactedAt === mapped.redactedAt;
                            if (!unchanged) {
                                this.emit({
                                    type: 'message-recalled',
                                    conversationId,
                                    message: mapped,
                                });
                            }
                        },
                        onReady: () => {
                            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) return;
                            if (roomState.degraded) {
                                roomState.degraded = false;
                            }
                            this.emit({
                                type: 'room-ready',
                                conversationId,
                            });
                        },
                        onDegraded: (info) => {
                            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) return;
                            roomState.degraded = true;
                            this.emit({
                                type: 'room-degraded',
                                conversationId,
                                reason: info.reason,
                            });
                        },
                        onError: (error, info) => {
                            if (ctx.disposed || this.getCurrentAuthEpoch() !== boundEpoch) return;
                            if (!info.terminal) return;
                            const message =
                                error instanceof Error && error.message
                                    ? error.message
                                    : 'This conversation is no longer available.';
                            this.emit({
                                type: 'room-error',
                                conversationId,
                                terminal: true,
                                message,
                            });
                        },
                    };

                    const seedOpts =
                        storedCursor === null && seedEngineMessages && seedEngineMessages.length > 0
                            ? {
                                  cursor: seedEngineMessages.reduce(
                                      (max, item) => (item.seq > max ? item.seq : max),
                                      0,
                                  ),
                                  seedMessages: seedEngineMessages,
                              }
                            : {};

                    const roomSyncer = session.createRoomSyncer(conversationId, {
                        ...syncerOptions,
                        ...seedOpts,
                    });
                    roomState.roomSyncer = roomSyncer;
                    ctx.rooms.set(conversationId, roomState);

                    try {
                        await roomSyncer.start();
                    } catch (startError) {
                        if (ctx.rooms.get(conversationId) === roomState) {
                            ctx.rooms.delete(conversationId);
                        }
                        roomSyncer.stop();
                        try {
                            await readSeqSyncer.stop();
                        } catch {
                            // Best-effort cleanup on failed start.
                        }
                        throw startError;
                    }
                    if ((ctx.roomRefCounts.get(conversationId) ?? 0) <= 0) {
                        await this.forceStopRoom(ctx, conversationId);
                    }
                } finally {
                    if (ctx.enteringRooms.get(conversationId) === created) {
                        ctx.enteringRooms.delete(conversationId);
                    }
                }
            })();

            enterPromise = created;
            ctx.enteringRooms.set(conversationId, created);
        }

        try {
            await enterPromise;
        } catch (error) {
            this.releaseRoomRef(ctx, conversationId);
            throw error;
        }
    }

    private async forceStopRoom(
        ctx: ActiveUserChatContext,
        conversationId: string,
    ): Promise<void> {
        ctx.roomRefCounts.delete(conversationId);
        const roomState = ctx.rooms.get(conversationId);
        if (!roomState) return;
        ctx.rooms.delete(conversationId);
        roomState.roomSyncer.stop();
        try {
            await roomState.readSeqSyncer.stop();
        } catch {
            // Best-effort read-state flush on room exit.
        }
    }

    async exitRoom(conversationId: string): Promise<void> {
        const ctx = this.activeCtx;
        if (!ctx) return;
        const current = ctx.roomRefCounts.get(conversationId) ?? 0;
        if (current > 1) {
            ctx.roomRefCounts.set(conversationId, current - 1);
            return;
        }
        await this.forceStopRoom(ctx, conversationId);
    }

    async sendMessage(input: SendMessageInput): Promise<ChatMessage> {
        const text = input.text.trim();
        if (!text) {
            throw new Error('Write a message first.');
        }
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);

        const seqById = this.getSeqByIdMap(ctx, input.conversationId);
        const replyToSeq =
            input.replyToId !== undefined ? seqById.get(input.replyToId) : undefined;
        const mentions = extractHumanMentionPrincipals(
            text,
            ctx.membersByRoom.get(input.conversationId),
        );

        const sent = await session.client.sendMessage(input.conversationId, {
            client_key: newClientKey('msg'),
            text,
            ...(replyToSeq !== undefined ? { reply_to_seq: replyToSeq } : {}),
            ...(mentions.length > 0 ? { mentions } : {}),
        });

        const mapped = this.toChatMessage(ctx, input.conversationId, sent);
        this.getRoomMessagesMap(ctx, input.conversationId).set(sent.seq, mapped);

        const roomState = ctx.rooms.get(input.conversationId);
        if (roomState) {
            roomState.messagesBySeq.set(sent.seq, mapped);
            if (sent.seq > roomState.lastSeq) {
                roomState.lastSeq = sent.seq;
            }
            roomState.roomSyncer.recordSentMessage(sent);
            roomState.readSeqSyncer.noteServerReadSeq(sent.seq);
        }

        this.emit({
            type: 'message',
            conversationId: input.conversationId,
            message: mapped,
        });
        return mapped;
    }

    async recallMessage(conversationId: string, messageId: string): Promise<ChatMessage> {
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);

        const seq = this.getSeqByIdMap(ctx, conversationId).get(messageId);
        if (seq === undefined) {
            throw new Error('Message sequence not found for recall.');
        }

        const redacted = await session.client.redactMessage(conversationId, seq);
        const mapped = this.toChatMessage(ctx, conversationId, redacted);
        this.getRoomMessagesMap(ctx, conversationId).set(redacted.seq, mapped);

        const roomState = ctx.rooms.get(conversationId);
        if (roomState) {
            roomState.messagesBySeq.set(redacted.seq, mapped);
        }

        this.emit({
            type: 'message-recalled',
            conversationId,
            message: mapped,
        });
        return mapped;
    }

    async markRead(conversationId: string): Promise<void> {
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);

        const roomState = ctx.rooms.get(conversationId);
        const lastSeq = Math.max(
            ctx.lastSeqByRoom.get(conversationId) ?? 0,
            roomState?.lastSeq ?? 0,
            ctx.lastInboxByRoom.get(conversationId)?.last_seq ?? 0,
        );
        if (lastSeq <= 0) {
            return;
        }

        if (roomState) {
            roomState.readSeqSyncer.markRead(lastSeq);
            return;
        }

        await session.client.markRead(conversationId, lastSeq);
        this.emit({ type: 'conversation-changed', conversationId, reason: 'read-ack' });
    }

    async loadOlderMessages(
        conversationId: string,
        beforeSeq: number,
    ): Promise<ChatMessage[]> {
        if (!Number.isSafeInteger(beforeSeq) || beforeSeq <= 1) {
            return [];
        }
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);
        const history = await session.client.getHistory(conversationId, {
            before: beforeSeq,
            limit: DEFAULT_HISTORY_LIMIT,
        });

        const uncachedPrincipalIds: string[] = [];
        for (let i = 0; i < history.messages.length; i += 1) {
            const m = history.messages[i];
            if (!m) continue;
            this.recordMessageIndex(ctx, conversationId, m);
            const sender = parsePrincipalString(m.sender);
            if (sender.kind === 'human' && !this.isPrincipalCached(ctx, sender.sub)) {
                uncachedPrincipalIds.push(sender.sub);
            }
        }
        if (uncachedPrincipalIds.length > 0) {
            await this.enrichPrincipals(ctx, uncachedPrincipalIds);
        }

        const roomMessagesMap = this.getRoomMessagesMap(ctx, conversationId);
        const roomState = ctx.rooms.get(conversationId);
        const mapped = history.messages.map((m) => {
            const item = mergeChatMessage(
                roomMessagesMap.get(m.seq),
                this.toChatMessage(ctx, conversationId, m),
            );
            roomMessagesMap.set(m.seq, item);
            if (roomState) {
                roomState.messagesBySeq.set(m.seq, item);
            }
            return item;
        });
        mapped.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
        return mapped;
    }

    async searchUsers(query: string): Promise<ChatUser[]> {
        const trimmed = query.trim().slice(0, 64);
        if (!trimmed) return [];
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.searchMessagingPrincipals(trimmed, 20, true);
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            return [];
        }
        let updated = false;
        const users: ChatUser[] = [];
        for (let i = 0; i < res.principals.length; i += 1) {
            const p = res.principals[i];
            if (!p) continue;
            this.cachePrincipalProfile(ctx, p);
            updated = true;
            users.push({
                id: p.id,
                name: p.display_name,
                ...(p.org ? { headline: p.org } : {}),
            });
        }
        if (updated) {
            this.persistUserCache(ctx);
        }
        return users;
    }

    async openDirectConversation(userId: string): Promise<ChatConversation> {
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.openDirectMessage(userId);
        ctx.knownDirectIds.add(res.conversation_id);
        this.cachePrincipalProfile(ctx, res.peer);
        this.persistUserCache(ctx);

        this.emit({ type: 'conversation-changed', conversationId: res.conversation_id });
        return {
            id: res.conversation_id,
            kind: 'direct',
            title: res.peer.display_name,
            subtitle: 'Direct message',
            lastMessage: 'No messages yet',
            lastMessageAt: null,
            lastMessageSenderId: null,
            unreadCount: 0,
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: false,
            isAdmin: false,
            memberCount: 2,
            activityTitles: [],
            peerId: res.peer.id,
            openQuestionCount: 0,
        };
    }

    async createGroup(input: CreateGroupInput): Promise<ChatConversation> {
        const name = input.name.trim();
        if (name.length < 2) {
            throw new Error('Give the group a name.');
        }
        const ctx = this.requireActiveContext();
        const clientKey =
            input.clientKey && input.clientKey.trim().length > 0
                ? input.clientKey.trim()
                : newClientKey('grp');
        const activityIds: number[] = [];
        if (Array.isArray(input.activityIds)) {
            for (let i = 0; i < input.activityIds.length; i += 1) {
                const aid = input.activityIds[i];
                if (aid !== undefined && Number.isSafeInteger(aid) && aid > 0 && !activityIds.includes(aid)) {
                    activityIds.push(aid);
                }
            }
        }
        const wantsAssistant = input.enableAssistant === true;
        const payload: CreateMessagingGroupInput = {
            name,
            description: input.description.trim(),
            client_key: clientKey,
        };
        if (input.orgId !== undefined) {
            payload.org_id = input.orgId;
        }
        if (activityIds.length > 0) {
            payload.activity_ids = activityIds;
        }
        if (wantsAssistant) {
            payload.enable_assistant = true;
            if (input.assistantMode !== undefined) {
                payload.assistant_mode = input.assistantMode;
            }
        } else if (activityIds.length > 0) {
            payload.enable_assistant = false;
        }
        const created = await this.coreApi.createMessagingGroup(payload);

        ctx.groupMetaCache.set(created.conversation_id, {
            conversationId: created.conversation_id,
            name: created.name,
            description: created.description ?? '',
            createdAt: created.created_at,
        });
        const assistantEnabled = created.assistant_enabled === true;
        ctx.groupAssistantEnabled.set(created.conversation_id, assistantEnabled);
        this.persistUserCache(ctx);
        this.emit({ type: 'conversation-changed', conversationId: created.conversation_id });

        return {
            id: created.conversation_id,
            kind: 'group',
            title: created.name,
            subtitle: created.description || '1 member',
            lastMessage: 'No messages yet',
            lastMessageAt: created.created_at,
            lastMessageSenderId: null,
            unreadCount: 0,
            assistantMode: assistantEnabled ? (input.assistantMode ?? 'auto') : 'off',
            assistantPaused: false,
            isLeader: true,
            isAdmin: true,
            memberCount: 1,
            activityTitles: [],
            peerId: null,
            openQuestionCount: 0,
        };
    }

    async getGroupDetail(conversationId: string): Promise<ChatGroupDetail> {
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);

        const [engineMembers, coreDetailResult] = await Promise.all([
            this.listAllEngineMembers(session, conversationId),
            this.fetchGroupCoreDetail(conversationId),
        ]);

        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }

        const coreDetail = coreDetailResult.detail;
        const coveredActivities = (coreDetail?.linked_activities ?? []).map((activity) =>
            mapLinkedActivitySummary(activity),
        );
        const assistantEnabled = coreDetail?.assistant_enabled === true;
        if (coreDetail) {
            ctx.groupAssistantEnabled.set(conversationId, assistantEnabled);
            ctx.groupMetaCache.set(conversationId, {
                conversationId,
                name: coreDetail.name,
                description: coreDetail.description ?? '',
                createdAt: coreDetail.created_at,
            });
            this.persistUserCache(ctx);
        }

        const memberIds: string[] = [];
        for (let i = 0; i < engineMembers.length; i += 1) {
            const m = engineMembers[i];
            if (!m) continue;
            const parsed = parsePrincipalString(m.principal);
            if (parsed.kind === 'human') {
                memberIds.push(parsed.sub);
            }
        }
        await this.enrichPrincipals(ctx, memberIds);

        const { members, leaderIds, adminIds } = this.buildMembersList(
            ctx,
            conversationId,
            engineMembers,
        );
        const cachedMeta = ctx.groupMetaCache.get(conversationId);
        const name = coreDetail?.name ?? cachedMeta?.name ?? 'Group';
        const description = coreDetail?.description ?? cachedMeta?.description ?? '';
        const createdAt = coreDetail?.created_at ?? cachedMeta?.createdAt ?? '';
        const memberCount = coreDetail?.member_count ?? members.length;
        const isManager =
            coreDetail !== null
                ? coreDetail.caller_role === 'manager'
                : leaderIds.includes(ctx.userId);
        const canManageAssistant = coreDetail?.can_manage_assistant ?? isManager;
        const canManageAssistantData = isManager || canManageAssistant;

        const group: ChatGroup = {
            id: conversationId,
            orgId:
                coreDetail?.org_id !== null && coreDetail?.org_id !== undefined
                    ? `org-${coreDetail.org_id}`
                    : '',
            orgNumericId: coreDetail?.org_id ?? null,
            orgName: coreDetail?.org_name ?? null,
            name,
            description,
            memberCount,
            members,
            leaderIds,
            adminIds,
            activityIds: coveredActivities.map((activity) => activity.id),
            assistant: { mode: 'off', pausedUntil: null },
            assistantEnabled,
            inviteToken: coreDetail?.active_invite?.code ?? '',
            inviteMaxUses: coreDetail?.active_invite?.max_uses ?? null,
            inviteUseCount: coreDetail?.active_invite?.use_count ?? 0,
            createdAt,
        };

        const inbox = ctx.lastInboxByRoom.get(conversationId);
        const conversation: ChatConversation = {
            id: conversationId,
            kind: 'group',
            title: name,
            subtitle: description || `${memberCount} member${memberCount === 1 ? '' : 's'}`,
            lastMessage:
                inbox?.last_message?.redacted_at !== undefined
                    ? 'Message recalled'
                    : inbox?.last_message?.text ?? 'No messages yet',
            lastMessageAt: inbox?.last_activity_at ?? createdAt ?? null,
            lastMessageSenderId: inbox?.last_message
                ? parsePrincipalString(inbox.last_message.sender).sub
                : null,
            unreadCount: inbox?.unread_count ?? 0,
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: isManager,
            isAdmin: isManager,
            memberCount,
            activityTitles: coveredActivities.map((activity) => activity.title),
            peerId: null,
            openQuestionCount: 0,
            canManageAssistant,
        };

        let assistantUnavailable = coreDetailResult.unavailable;
        let knowledgeRaw: AssistantKnowledgeItemResponse[] = [];
        let escalationsRaw: AssistantEscalationsResponse | null = null;
        let linkableActivities: ChatActivity[] = [];
        const deadlineMs = Date.now() + this.assistantReadTimeoutMs;
        const settingsPromise: Promise<AssistantSettingsResponse | null> = assistantEnabled
            ? this.withAssistantReadTimeout(
                  this.coreApi.getAssistantSettings(conversationId),
                  'settings',
              )
            : Promise.resolve(null);
        const knowledgePromise: Promise<AssistantKnowledgeItemResponse[] | null> =
            assistantEnabled && canManageAssistantData
                ? this.withAssistantReadTimeout(
                      this.fetchAllAssistantKnowledge(ctx, conversationId, deadlineMs),
                      'knowledge',
                  )
                : Promise.resolve(null);
        const escalationsPromise: Promise<AssistantEscalationsResponse | null> =
            assistantEnabled && canManageAssistantData
                ? this.withAssistantReadTimeout(
                      this.coreApi.listAssistantEscalations(conversationId, { status: 'open' }),
                      'escalations',
                  )
                : Promise.resolve(null);
        const linkablePromise: Promise<ChatActivity[]> = canManageAssistantData
            ? this.withAssistantReadTimeout(
                  this.listEditableActivities(),
                  'eligible-activities',
                  Math.max(1, deadlineMs - Date.now()),
              ).catch((): ChatActivity[] => [])
            : Promise.resolve([]);
        const [settingsResult, knowledgeResult, escalationsResult, linkableResult] =
            await Promise.allSettled([
                settingsPromise,
                knowledgePromise,
                escalationsPromise,
                linkablePromise,
            ]);
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        if (settingsResult.status === 'fulfilled' && settingsResult.value !== null) {
            this.applyAssistantSettings(settingsResult.value, conversation, group);
        } else if (settingsResult.status === 'rejected') {
            assistantUnavailable = true;
        }
        if (canManageAssistantData && assistantEnabled) {
            if (knowledgeResult.status === 'fulfilled' && knowledgeResult.value !== null) {
                knowledgeRaw = knowledgeResult.value;
            } else if (knowledgeResult.status === 'rejected') {
                assistantUnavailable = true;
            }
            if (
                escalationsResult.status === 'fulfilled' &&
                escalationsResult.value !== null
            ) {
                escalationsRaw = escalationsResult.value;
            } else if (escalationsResult.status === 'rejected') {
                assistantUnavailable = true;
            }
        }
        if (linkableResult.status === 'fulfilled') {
            const orgKey =
                group.orgNumericId !== null && group.orgNumericId !== undefined
                    ? `org-${group.orgNumericId}`
                    : null;
            linkableActivities = linkableResult.value.filter(
                (activity) => orgKey === null || activity.orgId === orgKey,
            );
        }

        const principalIds: string[] = [];
        for (let i = 0; i < knowledgeRaw.length; i += 1) {
            const item = knowledgeRaw[i];
            if (item?.author_sub) principalIds.push(item.author_sub);
        }
        const questionsRaw = escalationsRaw?.questions ?? [];
        for (let i = 0; i < questionsRaw.length; i += 1) {
            const question = questionsRaw[i];
            if (question?.asker_sub) principalIds.push(question.asker_sub);
        }
        const conflictsRaw = escalationsRaw?.conflicts ?? [];
        for (let i = 0; i < conflictsRaw.length; i += 1) {
            const conflict = conflictsRaw[i];
            const items = conflict?.items ?? [];
            for (let j = 0; j < items.length; j += 1) {
                const item = items[j];
                if (item?.author_sub) principalIds.push(item.author_sub);
            }
        }
        const remainingMs = deadlineMs - Date.now();
        if (remainingMs > 0) {
            try {
                await this.withAssistantReadTimeout(
                    this.enrichAssistantPrincipals(ctx, principalIds),
                    'principals',
                    remainingMs,
                );
            } catch {
                // Display names are best-effort; keep the loaded assistant data usable.
            }
        }
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }

        const roomById = this.buildRoomMessageById(ctx, conversationId);
        const roomMembers = ctx.membersByRoom.get(conversationId);
        const knowledge = knowledgeRaw.map((rawItem) =>
            this.mapKnowledgeItem(ctx, conversationId, rawItem),
        );
        const openQuestions = questionsRaw.map((rawQuestion) =>
            this.mapQuestionEscalation(ctx, conversationId, rawQuestion, roomById),
        );
        const conflicts = conflictsRaw.map((rawConflict) =>
            this.mapConflictEscalation(
                ctx,
                conversationId,
                rawConflict,
                roomById,
                roomMembers,
            ),
        );

        return {
            conversation,
            group,
            assistantActivityTitles: coveredActivities.map((activity) => activity.title),
            coveredActivities,
            knowledge,
            openQuestions,
            conflicts,
            linkableActivities,
            viewer: this.getViewer(),
            assistantUnavailable,
        };
    }

    async getInvitePreview(token: string): Promise<ChatInvitePreview | null> {
        const code = extractInviteCode(token);
        if (!code) return null;
        try {
            const res = await this.coreApi.getMessagingInvitePreview(code);
            return {
                token: res.code,
                conversationId: res.conversation_id ?? '',
                groupName: res.group_name,
                description: res.description,
                memberCount: res.member_count,
                activityTitles: [],
                leaderNames: res.manager_names,
                alreadyMember: res.already_member,
                assistantMode: 'off',
            };
        } catch (error) {
            if (isHttpStatus(error, 404)) {
                return null;
            }
            throw error;
        }
    }

    async joinGroup(token: string): Promise<ChatConversation> {
        const code = extractInviteCode(token);
        if (!code) {
            throw new Error('This invitation is no longer valid.');
        }
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.redeemMessagingInvite(code);

        const nowIso = new Date(this.clock.wallNowMs()).toISOString();
        ctx.groupMetaCache.set(res.conversation_id, {
            conversationId: res.conversation_id,
            name: res.name,
            description: res.description ?? '',
            createdAt: nowIso,
        });
        this.persistUserCache(ctx);
        this.emit({ type: 'conversation-changed', conversationId: res.conversation_id });

        return {
            id: res.conversation_id,
            kind: 'group',
            title: res.name,
            subtitle: res.description || 'Group chat',
            lastMessage: 'No messages yet',
            lastMessageAt: nowIso,
            lastMessageSenderId: null,
            unreadCount: 0,
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: false,
            isAdmin: false,
            memberCount: 0,
            activityTitles: [],
            peerId: null,
            openQuestionCount: 0,
        };
    }

    async regenerateInvite(
        conversationId: string,
        maxUses: number | null = null,
    ): Promise<ChatInviteSummary> {
        const res = await this.coreApi.createMessagingGroupInvite(conversationId, maxUses);
        this.emit({ type: 'conversation-changed', conversationId });
        return {
            code: res.code,
            maxUses: res.max_uses,
            useCount: res.use_count,
        };
    }

    async revokeInvite(conversationId: string): Promise<void> {
        await this.coreApi.revokeMessagingGroupInvite(conversationId);
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async addLeader(conversationId: string, userId: string): Promise<void> {
        await this.coreApi.setMessagingGroupMemberRole(conversationId, userId, 'manager');
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async removeLeader(conversationId: string, userId: string): Promise<void> {
        await this.coreApi.setMessagingGroupMemberRole(conversationId, userId, 'member');
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async leaveGroup(conversationId: string): Promise<void> {
        const ctx = this.requireActiveContext();
        const session = await this.ensureSession(ctx);
        await session.client.leaveGroup(conversationId);
        await this.forceStopRoom(ctx, conversationId);
        this.evictRoomState(ctx, conversationId, false);
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async deleteGroup(conversationId: string): Promise<void> {
        const ctx = this.requireActiveContext();
        // Group deletion MUST route through Core so human tokens never carry
        // `conversations:delete` and Core atomically revokes invites/tombstones metadata.
        try {
            await this.coreApi.deleteMessagingGroup(conversationId);
        } catch (error) {
            if (!isHttpStatus(error, 404)) {
                throw error;
            }
        }
        await this.forceStopRoom(ctx, conversationId);
        this.evictRoomState(ctx, conversationId, true);
        this.persistUserCache(ctx);
        this.emit({ type: 'conversation-changed', conversationId });
    }

    private evictRoomState(
        ctx: ActiveUserChatContext,
        conversationId: string,
        evictGroupMeta: boolean,
    ): void {
        ctx.lastInboxByRoom.delete(conversationId);
        ctx.membersByRoom.delete(conversationId);
        ctx.roomMessagesByRoom.delete(conversationId);
        ctx.seedEngineMessagesByRoom.delete(conversationId);
        ctx.seqByIdByRoom.delete(conversationId);
        ctx.idBySeqByRoom.delete(conversationId);
        ctx.lastSeqByRoom.delete(conversationId);
        ctx.groupAssistantEnabled.delete(conversationId);
        if (evictGroupMeta) {
            ctx.groupMetaCache.delete(conversationId);
        }
    }

    // --- Non-engine AI / leader-panel / activity methods ---

    async listEditableActivities(): Promise<ChatActivity[]> {
        try {
            const res = await this.coreApi.listAssistantEligibleActivities();
            return (res.activities ?? []).map(mapEligibleActivity);
        } catch (error) {
            if (
                isHttpStatus(error, 404) ||
                isHttpStatus(error, 501) ||
                isHttpStatus(error, 503)
            ) {
                return [];
            }
            throw error;
        }
    }

    async getActivity(_activityId: number): Promise<ChatActivity | null> {
        // TODO(F8): Wire activity lookup when activity-linked chat assistant is enabled.
        return null;
    }

    async listLedGroups(): Promise<ChatConversation[]> {
        try {
            const res = await this.coreApi.listAssistantLedGroups();
            return (res.groups ?? []).map(mapLedGroupConversation);
        } catch (error) {
            if (
                isHttpStatus(error, 404) ||
                isHttpStatus(error, 501) ||
                isHttpStatus(error, 503)
            ) {
                return [];
            }
            throw error;
        }
    }

    async updateAssistantSettings(
        conversationId: string,
        input: AssistantSettingsInput,
    ): Promise<void> {
        const payload: UpdateAssistantSettingsRequest = {};
        if (input.mode !== undefined) {
            payload.mode = input.mode;
        }
        if (input.pausedUntil !== undefined) {
            payload.paused_until = input.pausedUntil;
        } else if (input.pauseMinutes !== undefined) {
            payload.paused_until =
                input.pauseMinutes === null
                    ? null
                    : new Date(
                          this.clock.wallNowMs() + input.pauseMinutes * 60_000,
                      ).toISOString();
        }
        if (payload.mode === undefined && payload.paused_until === undefined) {
            throw new Error('Choose an assistant setting to update.');
        }
        await this.coreApi.updateAssistantSettings(conversationId, payload);
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async enableAssistant(
        conversationId: string,
        input: EnableAssistantInput,
    ): Promise<void> {
        const payload: EnableAssistantRequest = {};
        if (input.orgId !== undefined) {
            payload.org_id = input.orgId;
        }
        if (input.activityIds !== undefined && input.activityIds.length > 0) {
            payload.activity_ids = input.activityIds;
        }
        if (input.mode !== undefined) {
            payload.mode = input.mode;
        }
        const res = await this.coreApi.enableGroupAssistant(conversationId, payload);
        const ctx = this.activeCtx;
        if (ctx) {
            ctx.groupAssistantEnabled.set(conversationId, res.assistant_enabled !== false);
        }
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async linkActivity(conversationId: string, activityId: number): Promise<void> {
        await this.coreApi.linkGroupActivity(conversationId, { activity_id: activityId });
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async unlinkActivity(conversationId: string, activityId: number): Promise<void> {
        await this.coreApi.unlinkGroupActivity(conversationId, activityId);
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async addKnowledge(conversationId: string, input: KnowledgeInput): Promise<void> {
        const statement = input.statement.trim();
        if (!statement) {
            throw new Error('Write what the assistant should remember.');
        }
        const payload: CreateAssistantKnowledgeRequest = {
            topic: normalizeAssistantTopic(input.topic, statement),
            statement,
            status: input.status,
        };
        if (input.activityId !== undefined && input.activityId !== null) {
            payload.activity_id = input.activityId;
        }
        await this.coreApi.createAssistantKnowledge(conversationId, payload);
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async updateKnowledge(
        conversationId: string,
        knowledgeId: string,
        input: KnowledgeInput,
    ): Promise<void> {
        const payload: UpdateAssistantKnowledgeRequest = {};
        if (input.topic !== undefined) {
            const topic = input.topic.trim();
            if (!topic) {
                throw new Error('Add a short topic.');
            }
            payload.topic = topic;
        }
        if (input.statement !== undefined) {
            const statement = input.statement.trim();
            if (!statement) {
                throw new Error('Write what the assistant should remember.');
            }
            payload.statement = statement;
        }
        if (input.status !== undefined) {
            payload.status = input.status;
        }
        if (input.activityId !== undefined) {
            payload.activity_id = input.activityId;
        }
        if (
            payload.topic === undefined &&
            payload.statement === undefined &&
            payload.status === undefined &&
            payload.activity_id === undefined
        ) {
            throw new Error('Change at least one field before saving.');
        }
        await this.coreApi.updateAssistantKnowledge(conversationId, knowledgeId, payload);
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async removeKnowledge(conversationId: string, knowledgeId: string): Promise<void> {
        await this.coreApi.deleteAssistantKnowledge(conversationId, knowledgeId);
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async resolveConflict(
        conversationId: string,
        questionId: string,
        input: ResolveConflictInput,
    ): Promise<ResolveConflictResult> {
        let request: ResolveConflictRequest;
        if (input.action === 'confirm_core') {
            request = { action: 'confirm_core' };
        } else {
            const winningItemId = Number(input.winningItemId);
            if (!Number.isSafeInteger(winningItemId) || winningItemId < 1) {
                throw new Error('That conflict option is no longer valid.');
            }
            request = { action: 'choose_item', winning_item_id: winningItemId };
        }
        const res = await this.coreApi.resolveAssistantConflict(
            conversationId,
            questionId,
            request,
        );
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
        const resolution = res.resolution;
        const unchanged = Array.isArray(resolution?.unchanged_foreign_item_ids)
            ? resolution.unchanged_foreign_item_ids
            : [];
        const related = Array.isArray(res.closed_related_conflict_ids)
            ? res.closed_related_conflict_ids
            : [];
        return {
            conflictId: String(res.conflict_id),
            clarificationSuggestion: res.clarification_suggestion ?? '',
            unchangedForeignItemIds: unchanged.map((id) => String(id)),
            closedRelatedConflictIds: related.map((id) => String(id)),
        };
    }

    async dismissOpenQuestion(conversationId: string, questionId: string): Promise<void> {
        await this.coreApi.dismissAssistantEscalation(conversationId, questionId);
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async listLeaderNotifications(): Promise<LeaderNotification[]> {
        // TODO(F8): Leader escalation notifications remain mock-only until F8.
        return [];
    }

    async dismissLeaderNotification(_notificationId: string): Promise<void> {
        // TODO(F8): Leader escalation notifications remain mock-only until F8.
    }

    async draftReply(conversationId: string, messageId: string): Promise<DraftReply> {
        const ctx = this.requireActiveContext();
        const roomMessages = ctx.roomMessagesByRoom.get(conversationId);
        const sorted = roomMessages ? [...roomMessages.values()] : [];
        sorted.sort((a, b) => {
            if (
                typeof a.seq === 'number' &&
                typeof b.seq === 'number' &&
                a.seq !== b.seq
            ) {
                return a.seq - b.seq;
            }
            const delta = Date.parse(a.createdAt) - Date.parse(b.createdAt);
            if (Number.isFinite(delta) && delta !== 0) return delta;
            return a.id.localeCompare(b.id);
        });
        const targetIndex = sorted.findIndex((message) => message.id === messageId);
        const target = targetIndex >= 0 ? sorted[targetIndex] : undefined;
        if (!target) {
            throw new Error('Message not found.');
        }
        if (target.recalled || !target.text.trim()) {
            throw new Error('That message is no longer available.');
        }

        const recentMessages = sorted
            .slice(0, targetIndex)
            .filter(
                (message) =>
                    !message.recalled &&
                    message.senderKind === 'human' &&
                    message.text.trim().length > 0,
            )
            .slice(-10)
            .map((message) => ({
                sender_role: (message.senderId === ctx.userId
                    ? 'leader'
                    : 'student') as 'student' | 'leader',
                text: message.text.trim().slice(0, 1000),
            }));

        const payload: DraftReplyRequest = {
            message_text: target.text.trim().slice(0, 2000),
        };
        if (recentMessages.length > 0) {
            payload.recent_messages = recentMessages;
        }

        const res = await this.coreApi.draftAssistantReply(payload);
        return {
            outcome: res.outcome,
            text: res.draft_text ?? '',
            note: res.note ?? null,
            sourceLabel: res.source_label ?? '',
            sources: (res.sources ?? []).map((source) => ({
                kind: source.kind === 'knowledge' ? ('knowledge' as const) : ('activity' as const),
                label: source.label ?? '',
                activityId: source.activity_id ?? null,
                groupId: source.group_id ?? null,
            })),
            topic: res.topic,
            activityId: res.activity_id ?? null,
            canSaveToKnowledge: res.can_save_to_knowledge === true,
            saveTargets: (res.save_targets ?? []).map(mapLedGroupSaveTarget),
        };
    }

    async openPersonalAssistantDm(): Promise<PersonalAssistantDmInfo> {
        const ctx = this.requireActiveContext();
        try {
            const raw = await this.coreApi.openPersonalAssistantDm();
            if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
                throw new DisposedError('Chat session was reset');
            }
            const info = mapPersonalDmResponse(raw);
            ctx.personalDm = info;
            if (info.eligible && info.conversationId) {
                ctx.knownDirectIds.add(info.conversationId);
            }
            return info;
        } catch (error) {
            ctx.personalDm = null;
            throw error;
        }
    }

    async getActionSchema(): Promise<ActionSchemaCatalogResponse> {
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.getActionSchema();
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        return res;
    }

    async getProposal(proposalId: string): Promise<ReturnType<typeof normalizeProposalDetail> | null> {
        const ctx = this.requireActiveContext();
        const trimmed = proposalId.trim();
        if (!trimmed) return null;
        try {
            const res = await this.coreApi.getProposal(trimmed);
            if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
                throw new DisposedError('Chat session was reset');
            }
            return normalizeProposalDetail(res);
        } catch (error) {
            if (isHttpStatus(error, 404)) return null;
            throw error;
        }
    }

    async patchProposalDraft(
        proposalId: string,
        input: ProposalDraftPatchRequest,
    ): Promise<ReturnType<typeof normalizeProposalDetail>> {
        const ctx = this.requireActiveContext();
        const trimmed = proposalId.trim();
        if (!trimmed) {
            throw new Error('Proposal id is required.');
        }
        const payload: ProposalDraftPatchRequest = input.reset_to_ai_baseline
            ? {
                  expected_revision: input.expected_revision,
                  reset_to_ai_baseline: true,
              }
            : {
                  expected_revision: input.expected_revision,
                  actions: Array.isArray(input.actions) ? input.actions : [],
                  ...(input.preferred_variant !== undefined && input.preferred_variant !== null
                      ? { preferred_variant: input.preferred_variant }
                      : {}),
              };
        const res = await this.coreApi.patchProposalDraft(trimmed, payload);
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        return normalizeProposalDetail(res);
    }

    async decideProposal(
        proposalId: string,
        input: ProposalDecisionRequest,
    ): Promise<ReturnType<typeof normalizeProposalDetail>> {
        const ctx = this.requireActiveContext();
        const payload: ProposalDecisionRequest = {
            revision: input.revision,
            decision: input.decision,
        };
        if (
            input.decision === 'approve' &&
            input.variant !== undefined &&
            input.variant !== null
        ) {
            payload.variant = input.variant;
        }
        if (
            input.decision === 'approve' &&
            input.overrides &&
            typeof input.overrides === 'object'
        ) {
            const overrides: NonNullable<ProposalDecisionRequest['overrides']> = {};
            if (typeof input.overrides.send_notice === 'boolean') {
                overrides.send_notice = input.overrides.send_notice;
            }
            if (Array.isArray(input.overrides.selected_notice_conversation_ids)) {
                overrides.selected_notice_conversation_ids =
                    input.overrides.selected_notice_conversation_ids.filter(
                        (item): item is string => typeof item === 'string' && item.trim().length > 0,
                    );
            }
            if (typeof input.overrides.save_as_knowledge === 'boolean') {
                overrides.save_as_knowledge = input.overrides.save_as_knowledge;
            }
            if (typeof input.overrides.create_group === 'boolean') {
                overrides.create_group = input.overrides.create_group;
            }
            if (typeof input.overrides.publish_children === 'boolean') {
                overrides.publish_children = input.overrides.publish_children;
            }
            if (Object.keys(overrides).length > 0) {
                payload.overrides = overrides;
            }
        }
        const res = await this.coreApi.decideProposal(proposalId, payload);
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        return normalizeProposalDetail(res);
    }

    async listScheduledActions(
        query: ScheduledActionsListQuery = {},
    ): Promise<ScheduledActionsListResponse> {
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.listScheduledActions(query);
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        const items = Array.isArray(res?.items) ? res.items : [];
        return {
            items,
            total:
                typeof res?.total === 'number' && Number.isFinite(res.total)
                    ? res.total
                    : items.length,
        };
    }

    async getScheduledAction(
        scheduledActionId: string,
    ): Promise<ScheduledActionResponse | null> {
        const ctx = this.requireActiveContext();
        const trimmed = scheduledActionId.trim();
        if (!trimmed) return null;
        try {
            const res = await this.coreApi.getScheduledAction(trimmed);
            if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
                throw new DisposedError('Chat session was reset');
            }
            return res;
        } catch (error) {
            if (isHttpStatus(error, 404)) return null;
            throw error;
        }
    }

    async patchScheduledAction(
        scheduledActionId: string,
        input: PatchScheduledActionRequest,
    ): Promise<ScheduledActionResponse> {
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.patchScheduledAction(
            scheduledActionId.trim(),
            input,
        );
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        return res;
    }

    async resumeScheduledAction(
        scheduledActionId: string,
        input: ResumeScheduledActionRequest,
    ): Promise<ScheduledActionResponse> {
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.resumeScheduledAction(
            scheduledActionId.trim(),
            input,
        );
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        return res;
    }

    async cancelScheduledAction(
        scheduledActionId: string,
        input: ScheduledActionEditRevRequest,
    ): Promise<ScheduledActionResponse> {
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.cancelScheduledAction(
            scheduledActionId.trim(),
            input,
        );
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        return res;
    }

    async runScheduledActionNow(
        scheduledActionId: string,
        input: ScheduledActionEditRevRequest,
    ): Promise<ScheduledActionResponse> {
        const ctx = this.requireActiveContext();
        const res = await this.coreApi.runScheduledActionNow(
            scheduledActionId.trim(),
            input,
        );
        if (ctx.disposed || this.getCurrentAuthEpoch() !== ctx.authEpoch) {
            throw new DisposedError('Chat session was reset');
        }
        return res;
    }

    private async fetchActivityGroups(activityId: number) {
        try {
            return await this.coreApi.getActivityGroups(activityId);
        } catch (error) {
            if (
                isHttpStatus(error, 404) ||
                isHttpStatus(error, 501) ||
                isHttpStatus(error, 503)
            ) {
                return null;
            }
            throw error;
        }
    }

    async openActivityGroup(activityId: number): Promise<ChatConversation | null> {
        const res = await this.fetchActivityGroups(activityId);
        const first = res?.groups?.[0];
        if (!res || !first) return null;
        return {
            id: first.conversation_id,
            kind: 'group',
            title: first.name,
            subtitle:
                first.description ||
                `${first.member_count} member${first.member_count === 1 ? '' : 's'}`,
            lastMessage: 'No messages yet',
            lastMessageAt: null,
            lastMessageSenderId: null,
            unreadCount: 0,
            assistantMode: first.assistant_enabled ? 'auto' : 'off',
            assistantPaused: false,
            isLeader: false,
            isAdmin: false,
            memberCount: first.member_count,
            activityTitles: res.activity_title ? [res.activity_title] : [],
            peerId: null,
            openQuestionCount: 0,
        };
    }

    async getActivityGroupPreview(activityId: number): Promise<ActivityGroupPreview | null> {
        const res = await this.fetchActivityGroups(activityId);
        const first = res?.groups?.[0];
        if (!res || !first) return null;
        return {
            conversationId: first.conversation_id,
            title: first.name,
            memberCount: first.member_count,
            activityTitle: res.activity_title,
            assistantMode: first.assistant_enabled ? 'auto' : 'off',
        };
    }

    async createGroupForActivity(
        _activityId: number,
        title: string,
        _leaderIds: string[],
    ): Promise<ChatConversation> {
        // TODO(F8): Activity linking is decoupled in F7.2b; create a standalone group instead.
        return this.createGroup({
            name: title,
            description: '',
            activityIds: [],
        });
    }

    async resetDemoData(): Promise<void> {
        // Live mode has no demo data to reset.
    }

    async setViewerRole(_role: ChatViewerRole): Promise<void> {
        // Live mode always reflects the authenticated user.
    }
}
