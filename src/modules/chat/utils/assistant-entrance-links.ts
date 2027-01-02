import type { ProposalDetailResponse } from '../models/chat.models';
import type { ChatMessage, PersonalAssistantMessage } from '../models/chat.types';
import { findHydratedGroup, parseHydratedGroups } from './personal-proposal-preview';

export type EntranceLinkKind =
    | 'activity'
    | 'registrations'
    | 'roster'
    | 'session'
    | 'group'
    | 'group_info'
    | 'scheduled'
    | 'org_team';

export interface AssistantEntranceLink {
    key: string;
    kind: EntranceLinkKind;
    label: string;
    activityId?: number;
    sessionId?: number;
    conversationId?: string;
    scheduledActionId?: string;
}

export interface CachedActivityTitle {
    id: number;
    title?: string;
}

export interface CachedGroupTitle {
    id?: string;
    conversationId?: string;
    conversation_id?: string;
    title?: string;
    name?: string;
}

export interface ResolveAssistantEntranceLinksInput {
    message?: ChatMessage | null;
    pointer?: PersonalAssistantMessage | null;
    messageText?: string;
    proposal?: ProposalDetailResponse | null;
    currentConversationId?: string;
    activities?: CachedActivityTitle[];
    ledGroups?: CachedGroupTitle[];
    canManageMembers?: boolean;
    isPresident?: boolean;
}

const MAX_ENTRANCE_LINKS = 3;

const ATTENDANCE_ACTION_TYPES: ReadonlySet<string> = new Set([
    'create_attendance_window',
    'extend_attendance_window',
    'activate_attendance_window',
    'deactivate_attendance_window',
    'assign_session_volunteers',
    'remove_session_volunteer',
]);

const SESSION_ACTION_TYPES: ReadonlySet<string> = new Set([
    'add_session',
    'update_session',
    'delete_session',
]);

const SCHEDULE_ACTION_TYPES: ReadonlySet<string> = new Set([
    'schedule_action',
    'reschedule_scheduled_action',
    'cancel_scheduled_action',
    'resume_scheduled_action',
]);

const GROUP_ACTION_TYPES: ReadonlySet<string> = new Set([
    'answer_group_escalation',
    'resolve_group_conflict',
    'dismiss_group_escalation',
    'add_group_knowledge',
    'update_group_knowledge',
    'remove_group_knowledge',
    'add_org_group_leader',
]);

const ORG_GOVERNANCE_ACTION_TYPES: ReadonlySet<string> = new Set([
    'add_org_member',
    'update_org_member_powers',
    'update_org_member_title',
    'remove_org_member',
    'assign_acting_president',
    'revoke_acting_president',
]);

const REGISTRATIONS_KEYWORD = /registrat|signup|sign-up|applicant|waitlist/i;
const ATTENDANCE_KEYWORD = /attendance|check-?in|roster|qr|scan|volunteer/i;
const SCHEDULED_KEYWORD = /schedul|reminder|upcoming action|queued/i;
const ORG_TEAM_KEYWORD = /org team|member power|acting president|permissions|delegat/i;

const STOPWORDS: ReadonlySet<string> = new Set([
    'a',
    'an',
    'and',
    'at',
    'for',
    'in',
    'of',
    'on',
    'the',
    'to',
    'with',
]);

function asString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function asPositiveInt(value: unknown): number | null {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const parsed = Number(value.trim());
        return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
}

function asStringList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (let i = 0; i < value.length; i += 1) {
        const item = value[i];
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
    return out;
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

function pointerActivityId(pointer: PersonalAssistantMessage | null): number | null {
    if (!pointer) return null;
    if (pointer.kind === 'report' || pointer.kind === 'reply') {
        return asPositiveInt(pointer.activityId);
    }
    return null;
}

function pointerScheduledActionId(pointer: PersonalAssistantMessage | null): string {
    if (!pointer || pointer.kind !== 'reply') return '';
    const raw = (pointer as { scheduledActionId?: unknown }).scheduledActionId;
    return typeof raw === 'string' ? raw.trim() : '';
}

function actionGroupId(action: Record<string, unknown>): string {
    const direct = asString(action.group_id);
    if (direct) return direct;
    const groupIds = asStringList(action.group_ids);
    if (groupIds.length > 0) return groupIds[0] ?? '';
    const conversationIds = asStringList(action.conversation_ids);
    if (conversationIds.length > 0) return conversationIds[0] ?? '';
    return '';
}

function scheduledActionIdFromAction(action: Record<string, unknown>): string {
    const direct = asString(action.scheduled_action_id);
    if (direct) return direct;
    const parent = asString(action.scheduled_action_ref);
    return parent;
}

function resolvedActivityIdFromAction(action: Record<string, unknown>): number | null {
    const direct = asPositiveInt(action.activity_id);
    if (direct !== null) return direct;
    const linked = asPositiveInt(action.linked_activity_id);
    if (linked !== null) return linked;
    const inner = asRecord(action.action);
    if (inner) {
        const innerActivityId = asPositiveInt(inner.activity_id);
        if (innerActivityId !== null) return innerActivityId;
    }
    const requested = asRecord(action.requested_action);
    if (requested) {
        const requestedActivityId = asPositiveInt(requested.activity_id);
        if (requestedActivityId !== null) return requestedActivityId;
        const requestedInner = asRecord(requested.action);
        if (requestedInner) {
            const nested = asPositiveInt(requestedInner.activity_id);
            if (nested !== null) return nested;
        }
    }
    return null;
}

function collectActions(proposal: ProposalDetailResponse | null | undefined): Record<string, unknown>[] {
    if (!proposal || !Array.isArray(proposal.actions)) return [];
    const out: Record<string, unknown>[] = [];
    for (let i = 0; i < proposal.actions.length; i += 1) {
        const item = asRecord(proposal.actions[i]);
        if (item) out.push(item);
    }
    return out;
}

function collectResolvedScheduledActionId(
    proposal: ProposalDetailResponse | null | undefined,
    actions: Record<string, unknown>[],
): string {
    const result = proposal?.execution_result;
    if (result) {
        for (const list of [
            result.scheduled_action_ids,
            result.cancelled_scheduled_action_ids,
            result.resumed_scheduled_action_ids,
        ]) {
            const ids = asStringList(list);
            if (ids.length > 0) return ids[0] ?? '';
        }
    }
    for (const action of actions) {
        const type = asString(action.type);
        if (!SCHEDULE_ACTION_TYPES.has(type)) continue;
        const id = scheduledActionIdFromAction(action);
        if (id) return id;
    }
    const hydrated = Array.isArray(proposal?.hydrated_entities?.scheduled_actions)
        ? proposal!.hydrated_entities!.scheduled_actions!
        : [];
    for (const item of hydrated) {
        const id = asString(asRecord(item)?.id);
        if (id) return id;
    }
    return '';
}

function normalizeText(value: string): string {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function tokenize(value: string): string[] {
    const normalized = normalizeText(value);
    if (!normalized) return [];
    const out: string[] = [];
    for (const token of normalized.split(' ')) {
        if (!token || STOPWORDS.has(token) || out.includes(token)) continue;
        out.push(token);
    }
    return out;
}

interface TitleCandidate {
    key: string;
    title: string;
    kind: 'activity' | 'group';
    activityId?: number;
    conversationId?: string;
}

function scoreTitleMatch(normalizedText: string, textTokens: string[], title: string): number {
    const normalizedTitle = normalizeText(title);
    if (!normalizedTitle) return 0;
    const paddedText = ` ${normalizedText} `;
    if (
        normalizedTitle.length >= 2 &&
        paddedText.includes(` ${normalizedTitle} `)
    ) {
        return 1;
    }
    const titleTokens = tokenize(title);
    if (titleTokens.length === 0) return 0;
    let matched = 0;
    for (const token of titleTokens) {
        if (textTokens.includes(token)) matched += 1;
    }
    return matched / titleTokens.length;
}

function findUnambiguousTitleMatch(
    text: string,
    candidates: TitleCandidate[],
): TitleCandidate | null {
    if (!candidates.length) return null;
    const normalizedText = normalizeText(text);
    if (!normalizedText) return null;
    const textTokens = tokenize(text);
    const scored: Array<{ candidate: TitleCandidate; score: number }> = [];
    for (const candidate of candidates) {
        const score = scoreTitleMatch(normalizedText, textTokens, candidate.title);
        if (score >= 0.75) scored.push({ candidate, score });
    }
    if (scored.length === 0) return null;
    scored.sort((a, b) => b.score - a.score);
    const top = scored[0];
    const second = scored[1];
    if (second && Math.abs(second.score - top.score) < 1e-9) return null;
    return top.candidate;
}

function collectActivityCandidates(
    input: ResolveAssistantEntranceLinksInput,
): TitleCandidate[] {
    const out: TitleCandidate[] = [];
    const seenIds = new Set<number>();
    const add = (id: number, title: string) => {
        const trimmed = title.trim();
        if (!trimmed || seenIds.has(id)) return;
        seenIds.add(id);
        out.push({
            key: `activity:${id}`,
            title: trimmed,
            kind: 'activity',
            activityId: id,
        });
    };
    for (const item of input.activities ?? []) {
        const id = asPositiveInt(item?.id);
        const title = asString(item?.title);
        if (id !== null && title) add(id, title);
    }
    const hydrated = input.proposal?.hydrated_entities?.activities;
    if (Array.isArray(hydrated)) {
        for (const raw of hydrated) {
            const record = asRecord(raw);
            if (!record) continue;
            const id = asPositiveInt(record.id);
            const title = asString(record.title);
            if (id !== null && title) add(id, title);
        }
    }
    return out;
}

function collectGroupCandidates(
    input: ResolveAssistantEntranceLinksInput,
): TitleCandidate[] {
    const out: TitleCandidate[] = [];
    const seen = new Set<string>();
    const add = (conversationId: string, name: string) => {
        const trimmedName = name.trim();
        const trimmedId = conversationId.trim();
        if (!trimmedName || !trimmedId || seen.has(trimmedId)) return;
        seen.add(trimmedId);
        out.push({
            key: `group_info:${trimmedId}`,
            title: trimmedName,
            kind: 'group',
            conversationId: trimmedId,
        });
    };
    for (const item of input.ledGroups ?? []) {
        const conversationId = asString(
            item?.conversationId ?? item?.conversation_id ?? item?.id,
        );
        const name = asString(item?.name ?? item?.title);
        if (conversationId && name) add(conversationId, name);
    }
    const hydrated = parseHydratedGroups(input.proposal?.hydrated_entities?.groups);
    for (const group of hydrated) {
        const conversationId = group.conversation_id || group.group_id;
        add(conversationId, group.name);
    }
    return out;
}

/**
 * Deterministic 2-tier resolver for quiet assistant entrance links.
 *
 * Tier 1 reads exact structured metadata (execution results, pointers and
 * proposal actions/hydrated entities). Tier 2 only fills remaining slots from
 * unambiguous cached-title matches and conservative keyword rules, gated on
 * organizer access where the destination requires it.
 */
export function resolveAssistantEntranceLinks(
    input: ResolveAssistantEntranceLinksInput,
): AssistantEntranceLink[] {
    const pointer = input.pointer ?? input.message?.personalAssistant ?? null;
    const proposal = input.proposal ?? null;
    const currentConversationId = asString(input.currentConversationId);
    const actions = collectActions(proposal);
    const hydratedGroups = parseHydratedGroups(proposal?.hydrated_entities?.groups);
    const links: AssistantEntranceLink[] = [];
    const seenKeys = new Set<string>();
    const seenKinds = new Set<EntranceLinkKind>();

    const isSelfConversation = (conversationId: string): boolean =>
        Boolean(conversationId && currentConversationId && conversationId === currentConversationId);

    const addLink = (link: AssistantEntranceLink): void => {
        if (!link || !link.key || !link.label) return;
        if (seenKeys.has(link.key)) return;
        if (links.length >= MAX_ENTRANCE_LINKS) return;
        if (link.conversationId && isSelfConversation(link.conversationId)) return;
        seenKeys.add(link.key);
        seenKinds.add(link.kind);
        links.push(link);
    };

    const addActivityLink = (activityId: number, label: string): void => {
        addLink({
            key: `activity:${activityId}`,
            kind: 'activity',
            label,
            activityId,
        });
    };

    const addRosterLink = (activityId: number): void => {
        addLink({
            key: `roster:${activityId}`,
            kind: 'roster',
            label: 'Attendance',
            activityId,
        });
    };

    const addRegistrationsLink = (activityId: number): void => {
        addLink({
            key: `registrations:${activityId}`,
            kind: 'registrations',
            label: 'Registrations',
            activityId,
        });
    };

    const addScheduledLink = (scheduledActionId: string): void => {
        if (seenKinds.has('scheduled')) return;
        const trimmed = scheduledActionId.trim();
        addLink({
            key: `scheduled:${trimmed || 'list'}`,
            kind: 'scheduled',
            label: 'Scheduled',
            ...(trimmed ? { scheduledActionId: trimmed } : {}),
        });
    };

    const addGroupInfoLink = (conversationId: string): void => {
        addLink({
            key: `group_info:${conversationId}`,
            kind: 'group_info',
            label: 'Group Info',
            conversationId,
        });
    };

    // -------------------------------------------------------------------------
    // Tier 1 — exact structured metadata
    // -------------------------------------------------------------------------
    let resolvedActivityId: number | null = null;
    let activityLabel = 'Activity';

    const result = proposal?.execution_result ?? null;
    if (result) {
        const activityId = asPositiveInt(result.activity_id);
        if (activityId !== null) {
            resolvedActivityId = activityId;
            activityLabel = asString(result.activity_status).toUpperCase() === 'DRAFT'
                ? 'Edit Draft'
                : 'Activity';
            addActivityLink(activityId, activityLabel);
        }
        const groupConversationId = asString(result.group_conversation_id);
        if (groupConversationId) {
            addLink({
                key: `group:${groupConversationId}`,
                kind: 'group',
                label: 'Event Group',
                conversationId: groupConversationId,
            });
        }
        const scheduledActionId = collectResolvedScheduledActionId(proposal, actions);
        if (scheduledActionId || (result.scheduled_action_ids?.length ?? 0) > 0 ||
            (result.cancelled_scheduled_action_ids?.length ?? 0) > 0 ||
            (result.resumed_scheduled_action_ids?.length ?? 0) > 0) {
            addScheduledLink(scheduledActionId);
        }
        if (!groupConversationId) {
            const delivered = Array.isArray(result.delivered_groups)
                ? result.delivered_groups
                : [];
            for (const raw of delivered) {
                const record = asRecord(raw);
                if (!record) continue;
                const conversationId = asString(record.conversation_id);
                const name = asString(record.name) || 'Group';
                if (!conversationId) continue;
                addLink({
                    key: `group:${conversationId}`,
                    kind: 'group',
                    label: name,
                    conversationId,
                });
                break;
            }
        }
    }

    const pointerActivity = pointerActivityId(pointer);
    if (resolvedActivityId === null && pointerActivity !== null) {
        resolvedActivityId = pointerActivity;
    }
    let firstActionActivityId: number | null = null;
    for (const action of actions) {
        const id = resolvedActivityIdFromAction(action);
        if (id !== null) {
            firstActionActivityId = id;
            break;
        }
    }
    if (resolvedActivityId === null && firstActionActivityId !== null) {
        resolvedActivityId = firstActionActivityId;
    }
    if (resolvedActivityId !== null && !seenKeys.has(`activity:${resolvedActivityId}`)) {
        const resultActivityId = result ? asPositiveInt(result.activity_id) : null;
        const label =
            resultActivityId === resolvedActivityId && activityLabel === 'Edit Draft'
                ? 'Edit Draft'
                : 'Activity';
        addActivityLink(resolvedActivityId, label);
    }

    const pointerScheduled = pointerScheduledActionId(pointer);
    if (pointerScheduled) addScheduledLink(pointerScheduled);

    if (pointer?.kind === 'report' && resolvedActivityId !== null) {
        addRosterLink(resolvedActivityId);
    }

    for (const action of actions) {
        const type = asString(action.type);
        const actionActivityId = resolvedActivityIdFromAction(action) ?? resolvedActivityId;
        if (ATTENDANCE_ACTION_TYPES.has(type) && actionActivityId !== null) {
            addRosterLink(actionActivityId);
        }
        if (SESSION_ACTION_TYPES.has(type)) {
            const sessionId = asPositiveInt(action.session_id);
            const activityId = asPositiveInt(action.activity_id) ?? resolvedActivityId;
            if (sessionId !== null) {
                addLink({
                    key: `session:${activityId ?? 0}:${sessionId}`,
                    kind: 'session',
                    label: 'Session',
                    ...(activityId !== null ? { activityId } : {}),
                    sessionId,
                });
            }
        }
        if (SCHEDULE_ACTION_TYPES.has(type)) {
            addScheduledLink(scheduledActionIdFromAction(action));
        }
        if (GROUP_ACTION_TYPES.has(type)) {
            const rawGroupId = actionGroupId(action);
            if (rawGroupId) {
                const group = findHydratedGroup(hydratedGroups, rawGroupId);
                if (group && group.conversation_id) {
                    addGroupInfoLink(group.conversation_id);
                }
            }
        }
        if (ORG_GOVERNANCE_ACTION_TYPES.has(type)) {
            addLink({
                key: 'org_team',
                kind: 'org_team',
                label: 'Org Team',
            });
        }
    }

    if (links.length >= MAX_ENTRANCE_LINKS) return links;

    // -------------------------------------------------------------------------
    // Tier 2 — deterministic keyword rules + unambiguous cached-title matching
    // -------------------------------------------------------------------------
    const rawText = [
        input.messageText,
        pointer?.headline,
        pointer?.body,
        proposal?.summary,
    ]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .join(' ');

    const activityMatch = findUnambiguousTitleMatch(rawText, collectActivityCandidates(input));
    if (activityMatch && activityMatch.activityId !== undefined) {
        if (resolvedActivityId === null) resolvedActivityId = activityMatch.activityId;
        addActivityLink(activityMatch.activityId, 'Activity');
    }
    const groupMatch = findUnambiguousTitleMatch(rawText, collectGroupCandidates(input));
    if (groupMatch && groupMatch.conversationId) {
        addGroupInfoLink(groupMatch.conversationId);
    }

    if (links.length >= MAX_ENTRANCE_LINKS) return links;

    if (REGISTRATIONS_KEYWORD.test(rawText) && resolvedActivityId !== null) {
        addRegistrationsLink(resolvedActivityId);
    }
    if (ATTENDANCE_KEYWORD.test(rawText) && resolvedActivityId !== null) {
        addRosterLink(resolvedActivityId);
    }
    if (SCHEDULED_KEYWORD.test(rawText)) {
        addScheduledLink('');
    }
    if (ORG_TEAM_KEYWORD.test(rawText) && (input.canManageMembers === true || input.isPresident === true)) {
        addLink({
            key: 'org_team',
            kind: 'org_team',
            label: 'Org Team',
        });
    }

    return links;
}
