import type {
    AssistantSuggestion,
    ChatActivity,
    ChatGroup,
    ChatMessage,
    ConflictDetails,
    KnowledgeItem,
    OpenQuestion,
    PersonalAssistantMessage,
} from '../../models/chat.types';
import type { ProposalDetailResponse, ProposalVariant } from '../../models/chat.models';
import { formatShortDate } from '../../utils/chat-time';
import { buildDebateBrainstormReply } from './v3-launch-fixtures';
import {
    PERSONAL_ASSISTANT_CONVERSATION_ID,
    PERSONAL_ASSISTANT_ORGANIZATION,
} from './seed';

export interface AssistantContext {
    group: ChatGroup;
    /** Every group, so knowledge can be shared inside one organization. */
    groups?: ChatGroup[];
    activities: ChatActivity[];
    knowledge: KnowledgeItem[];
    openQuestions: OpenQuestion[];
    askerName: string;
    /** The unanswered multi-activity question this message may be answering. */
    pendingQuestion?: string;
}

export interface AssistantDecision extends Omit<AssistantReplyShape, 'sources'> {
    sources: Array<{ label: string; messageId?: string; activityId?: number }>;
    suggestions: AssistantSuggestion[];
    activityId?: number;
    topic?: string;
    /** Set by `choose-activity` so the next message can resolve the choice. */
    pendingQuestion?: string;
    escalate?: {
        kind: 'question' | 'conflict';
        note?: string;
        conflictDetails?: ConflictDetails;
    };
}

interface AssistantReplyShape {
    outcome:
        | 'answer'
        | 'undecided'
        | 'passed-on'
        | 'already-escalated'
        | 'confirming'
        | 'public-only'
        | 'choose-activity'
        | 'personal-status'
        | 'decline';
    headline: string;
    body: string;
    sources: Array<{ label: string; messageId?: string; activityId?: number }>;
    suggestions: AssistantSuggestion[];
}

const SOCIAL_CHATTER =
    /^(same|same here|\+1|thanks|thank you|thanks!|ty|ok|okay|cool|nice|great|yes|no|yeah|yep|lol|haha|hello|hi|hey|good morning|good night|see you|congrats|congratulations)[.!?\s]*$/i;

const QUESTION_START =
    /^(what|when|where|which|who|why|how|do|does|did|can|could|will|would|should|is|are|was|were|am|any|has|have|may|might)\b/i;

const OTHER_STUDENT_INFO =
    /(registration|registered|status|student id|phone|email|attendance|check.?in|grade|score|application|waitlist)/i;

const OWN_STATUS =
    /(am i (?:registered|on the waitlist|in the waitlist|checked in|checking in)|my (?:registration|status|waitlist|check.?in)|is my registration|did i register|do i need to check in|can i check in|where am i on the waitlist|what(?:'s| is) my (?:registration|waitlist|check.?in))/i;

/** Topics whose truth is owned by Core and read live from the activity page. */
export const CORE_FACT_TOPICS = new Set(['venue', 'schedule', 'registration', 'deadline']);

/** Short factual questions a 2–3 activity group answers in one reply. */
const SHORT_FACT_TOPICS = new Set(['venue', 'schedule', 'registration', 'deadline']);

const TOPIC_RULES: Array<{ topic: string; pattern: RegExp }> = [
    { topic: 'java', pattern: /\bjava\b/i },
    { topic: 'certificate', pattern: /certificate|certificates/i },
    { topic: 'deadline', pattern: /deadline|submit by|submission (?:close|closes|cut.?off|deadline)/i },
    { topic: 'venue', pattern: /\bvenue\b|where (?:is|are|will|do)|which (?:hall|building|room)/i },
    { topic: 'laptop', pattern: /laptop|python|computer|bring/i },
    {
        topic: 'registration',
        pattern: /register|registration|sign.?up|enrol/i,
    },
    { topic: 'food', pattern: /\bfood\b|lunch|dinner|snack|catering|meal/i },
    { topic: 'schedule', pattern: /schedule|\btime\b|what time|when (?:is|does|do|are|will)|what day/i },
    { topic: 'team', pattern: /team|group size|how many people/i },
    { topic: 'dress', pattern: /dress code|what should i wear|attire/i },
];

export function normalizeText(text: string): string {
    return text.trim().toLowerCase();
}

/** Group assistant can be addressed as Maya or the legacy @assistant handle. */
export function isAssistantMentioned(text: string): boolean {
    return /@(?:assistant|maya)\b/i.test(text);
}

export function isSocialChatter(text: string): boolean {
    const normalized = normalizeText(text);
    if (!normalized) return true;
    if (SOCIAL_CHATTER.test(normalized)) return true;
    if (normalized.length <= 3 && /^(?:same|\+1|ty|ok|👍|🎉|🙌|❤️)+$/u.test(normalized)) {
        return true;
    }
    return false;
}

export function isQuestionLike(text: string): boolean {
    const normalized = normalizeText(text);
    if (!normalized) return false;
    if (isSocialChatter(normalized)) return false;
    if (isAssistantMentioned(normalized)) return true;
    if (normalized.includes('?')) return true;
    if (QUESTION_START.test(normalized)) return true;
    return /(any update|any news|tell me|do we|are we|is there|will there|can we|need to|supposed to)/i.test(
        normalized,
    );
}

export function inferTopic(text: string): string {
    for (const rule of TOPIC_RULES) {
        if (rule.pattern.test(text)) return rule.topic;
    }
    return 'general';
}

export function namedActivity(
    text: string,
    activities: ChatActivity[],
): ChatActivity | undefined {
    const normalized = normalizeText(text);
    const sorted = [...activities].sort((a, b) => b.title.length - a.title.length);
    const exact = sorted.find((activity) => normalized.includes(activity.title.toLowerCase()));
    if (exact) return exact;
    // "Code Sprint" alone should still find "Code Sprint 2026".
    return sorted.find((activity) => {
        const alias = activity.title.replace(/\s+\d{4}$/, '').trim().toLowerCase();
        return alias.length >= 8 && normalized.includes(alias);
    });
}

export function detectActivity(
    text: string,
    group: ChatGroup,
    activities: ChatActivity[],
): ChatActivity | undefined {
    const named = namedActivity(text, activities);
    if (named) return named;
    const covered = coveredActivities(group, activities);
    if (covered.length === 1) return covered[0];
    if (covered.some((activity) => /finals?/i.test(activity.title)) && /\bfinals?\b/i.test(text)) {
        return covered.find((activity) => /finals?/i.test(activity.title));
    }
    if (covered.length > 1) {
        const codeSprint = covered.find(
            (activity) => /code sprint/i.test(activity.title) && !/finals?/i.test(activity.title),
        );
        if (codeSprint && /code sprint/i.test(text)) return codeSprint;
    }
    return undefined;
}

export function coveredActivities(group: ChatGroup, activities: ChatActivity[]): ChatActivity[] {
    return group.activityIds
        .map((id) => activities.find((activity) => activity.id === id))
        .filter((activity): activity is ChatActivity => Boolean(activity));
}

function firstName(name: string): string {
    return name.trim().split(/\s+/)[0] ?? name;
}

function groupNameFor(context: AssistantContext, conversationId: string): string {
    return (
        (context.groups ?? []).find((group) => group.id === conversationId)?.name ??
        context.group.name
    );
}

/** Knowledge may cross groups inside one organization, never across orgs. */
function sameOrgGroupIds(context: AssistantContext): Set<string> {
    const groups = context.groups?.length ? context.groups : [context.group];
    return new Set(
        groups
            .filter((group) => group.orgId === context.group.orgId)
            .map((group) => group.id),
    );
}

function sourceLabel(
    item: KnowledgeItem,
    context: AssistantContext,
): { label: string; messageId?: string } {
    const base = `${firstName(item.authorName)} · ${formatShortDate(item.createdAt)}`;
    if (item.conversationId !== context.group.id) {
        return { label: `${base} · ${groupNameFor(context, item.conversationId)}` };
    }
    return { label: base, messageId: item.sourceMessageId };
}

function activitySource(activity: ChatActivity) {
    return { label: `From ${activity.title}`, activityId: activity.id };
}

function knowledgeFor(
    context: AssistantContext,
    topic: string,
    activityId?: number,
): KnowledgeItem | undefined {
    const groups = sameOrgGroupIds(context);
    const candidates = context.knowledge.filter((item) => {
        if (!groups.has(item.conversationId)) return false;
        if (item.topic !== topic) return false;
        if (item.status !== 'answer' && item.status !== 'pending') return false;
        if (activityId) {
            if (item.activityId && item.activityId !== activityId) return false;
        } else if (item.activityId) {
            return false;
        }
        if (!item.activityId && item.conversationId !== context.group.id) return false;
        return true;
    });
    // Prefer this group's own knowledge, then the most recent statement.
    return candidates.sort((a, b) => {
        const ownA = a.conversationId === context.group.id ? 1 : 0;
        const ownB = b.conversationId === context.group.id ? 1 : 0;
        if (ownA !== ownB) return ownB - ownA;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    })[0];
}

function conflictFor(
    context: AssistantContext,
    topic: string,
    activityId?: number,
): OpenQuestion | undefined {
    return context.openQuestions.find((question) => {
        if (question.conversationId !== context.group.id) return false;
        if (question.kind !== 'conflict' || question.status !== 'open') return false;
        const details = question.conflictDetails;
        if (details) {
            if (details.topic !== topic) return false;
            if (activityId && details.activityId && details.activityId !== activityId) return false;
            return true;
        }
        return topic === 'deadline' && topicPattern(topic).test(question.questionText);
    });
}

function openQuestionFor(
    context: AssistantContext,
    topic: string,
    activityId?: number,
): OpenQuestion | undefined {
    const pattern = topicPattern(topic);
    return context.openQuestions.find((question) => {
        if (question.conversationId !== context.group.id) return false;
        if (question.status !== 'open') return false;
        if (question.kind === 'conflict') {
            const details = question.conflictDetails;
            if (details?.topic === topic) {
                if (!activityId || !details.activityId || details.activityId === activityId) {
                    return true;
                }
            }
            return false;
        }
        return pattern.test(question.questionText);
    });
}

function topicPattern(topic: string): RegExp {
    const rule = TOPIC_RULES.find((item) => item.topic === topic);
    return rule ? rule.pattern : new RegExp(topic, 'i');
}

function factsSentence(activity: ChatActivity): string {
    return `${activity.dateLabel} · ${activity.venue}. ${activity.publicFacts.slice(2).join('. ')}.`;
}

function publicOnlyDecision(activity: ChatActivity, text: string): AssistantDecision {
    const normalized = normalizeText(text);
    let body: string;
    if (/(close|closes|closing|deadline|registration|register)/i.test(normalized)) {
        body = `${activity.registrationCloseLabel ?? activity.dateLabel} (from ${activity.title}’s public page). For anything else, ask its organizers.`;
    } else if (/(when|date|time)/i.test(normalized)) {
        body = `${activity.title} is on ${activity.dateLabel} at ${activity.venue} (from its public page). For anything else, ask its organizers.`;
    } else if (/(where|venue)/i.test(normalized)) {
        body = `${activity.title} is at ${activity.venue} (from its public page). For anything else, ask its organizers.`;
    } else {
        body = `${factsSentence(activity)} For anything else, ask its organizers.`;
    }
    return {
        outcome: 'public-only',
        headline: 'Public details only',
        body,
        sources: [{ label: `From ${activity.title}’s public page`, activityId: activity.id }],
        suggestions: [],
        activityId: activity.id,
        topic: inferTopic(text),
    };
}

function asksOwnStatus(text: string): boolean {
    return OWN_STATUS.test(normalizeText(text));
}

function declinesAnotherStudent(context: AssistantContext, text: string): boolean {
    if (!OTHER_STUDENT_INFO.test(text)) return false;
    const askerName = normalizeText(context.askerName);
    const otherNames = context.group.members
        .map((member) => member.name)
        .filter((name) => normalizeText(name) !== askerName)
        .map((name) => firstName(name).toLowerCase())
        .filter((name) => name.length > 2);
    const normalized = normalizeText(text);
    if (otherNames.some((name) => new RegExp(`\\b${name}\\b`).test(normalized))) return true;
    return /(another student|someone else|his |her |their |my friend|my friend's|classmate)/i.test(
        text,
    );
}

/** A message aimed at a human peer is not for the assistant. */
function mentionsPeerOnly(context: AssistantContext, text: string): boolean {
    if (isAssistantMentioned(text)) return false;
    const tokens = [...text.matchAll(/@([A-Za-z][\w'-]*)/g)].map((match) =>
        match[1].toLowerCase(),
    );
    if (!tokens.length) return false;
    const leaders = new Set(context.group.leaderIds);
    const peers = context.group.members
        .filter((member) => !member.isAgent && !leaders.has(member.id))
        .flatMap((member) => [
            member.name.toLowerCase(),
            firstName(member.name).toLowerCase(),
        ]);
    return tokens.some((token) => peers.includes(token));
}

function pageAnswer(activity: ChatActivity, topic: string): AssistantDecision | null {
    const sources = [activitySource(activity)];
    if (topic === 'laptop') {
        return {
            outcome: 'answer',
            headline: 'From the activity page',
            body: 'Yes — bring a laptop with Python 3 installed.',
            sources,
            suggestions: [],
            activityId: activity.id,
            topic,
        };
    }
    if (topic === 'venue') {
        return {
            outcome: 'answer',
            headline: 'From the activity page',
            body: `${activity.title} is at ${activity.venue}.`,
            sources,
            suggestions: [],
            activityId: activity.id,
            topic,
        };
    }
    if (topic === 'schedule') {
        return {
            outcome: 'answer',
            headline: 'From the activity page',
            body: `${activity.title} is on ${activity.dateLabel}.`,
            sources,
            suggestions: [],
            activityId: activity.id,
            topic,
        };
    }
    if (topic === 'registration') {
        return {
            outcome: 'answer',
            headline: 'From the activity page',
            body: `${activity.registrationCloseLabel ?? `See the ${activity.title} page for registration details`}.`,
            sources,
            suggestions: [],
            activityId: activity.id,
            topic,
        };
    }
    if (topic === 'team') {
        const fact = activity.publicFacts.find((item) => /team|people/i.test(item));
        if (fact) {
            return {
                outcome: 'answer',
                headline: 'From the activity page',
                body: `${fact}.`,
                sources,
                suggestions: [],
                activityId: activity.id,
                topic,
            };
        }
    }
    return null;
}

function factValue(activity: ChatActivity, topic: string): string | null {
    if (topic === 'venue') return activity.venue;
    if (topic === 'schedule') return activity.dateLabel;
    if (topic === 'registration') return activity.registrationCloseLabel ?? null;
    return null;
}

/**
 * A 2–3 activity group answers a short factual question for every covered
 * activity at once instead of forcing a disambiguation round-trip.
 */
function multiActivityAnswer(
    context: AssistantContext,
    topic: string,
): AssistantDecision | null {
    if (!SHORT_FACT_TOPICS.has(topic)) return null;
    const covered = coveredActivities(context.group, context.activities);
    if (covered.length < 2) return null;
    if (conflictFor(context, topic)) {
        const conflict = conflictFor(context, topic);
        if (conflict) return confirmingDecision(context, conflict);
    }

    const facts: Array<{ activity: ChatActivity; value: string }> = [];
    for (const activity of covered) {
        const value = factValue(activity, topic);
        if (value) {
            facts.push({ activity, value });
            continue;
        }
        const knowledge = knowledgeFor(context, topic, activity.id);
        if (knowledge?.status === 'answer') {
            facts.push({ activity, value: knowledge.statement.replace(/\.$/, '') });
        }
    }
    if (!facts.length) return null;

    const distinct = [...new Set(facts.map((fact) => fact.value))];
    let body: string;
    if (distinct.length === 1 && facts.length === covered.length) {
        const names = facts.map((fact) => fact.activity.title).join(' and ');
        const separator = topic === 'venue' ? ' are at ' : ' share: ';
        body = `${names}${separator}${distinct[0]}.`;
    } else {
        body = facts
            .map((fact) => `${fact.activity.title}: ${fact.value}`)
            .join('\n');
    }
    return {
        outcome: 'answer',
        headline: 'From the activity pages',
        body,
        sources: facts.map((fact) => activitySource(fact.activity)),
        suggestions: [],
        topic,
    };
}

function chooseActivityDecision(
    context: AssistantContext,
    originalText: string,
): AssistantDecision {
    const covered = coveredActivities(context.group, context.activities);
    const suggestions = covered.map((activity) => ({
        label: activity.title,
        message: activity.title,
    }));
    const names = covered.map((activity) => activity.title).join(' or ');
    return {
        outcome: 'choose-activity',
        headline: 'Which activity?',
        body: `This group covers ${names}. Which one do you mean?`,
        sources: [],
        suggestions,
        topic: inferTopic(originalText),
        pendingQuestion: originalText,
    };
}

function answerFromKnowledge(
    item: KnowledgeItem,
    context: AssistantContext,
): AssistantDecision {
    return {
        outcome: 'answer',
        headline: 'From what the organizers said',
        body: item.statement,
        sources: [sourceLabel(item, context)],
        suggestions: [],
        activityId: item.activityId,
        topic: item.topic,
    };
}

function undecidedDecision(
    item: KnowledgeItem,
    context: AssistantContext,
): AssistantDecision {
    return {
        outcome: 'undecided',
        headline: 'Not decided yet',
        body: 'Not decided yet — the organizers will post it here.',
        sources: [sourceLabel(item, context)],
        suggestions: [],
        activityId: item.activityId,
        topic: item.topic,
    };
}

function confirmingDecision(
    context: AssistantContext,
    conflict: OpenQuestion,
): AssistantDecision {
    const details = conflict.conflictDetails;
    const sources: Array<{ label: string; messageId?: string }> = details
        ? details.options
              .filter((option) => option.messageId)
              .map((option) => ({
                  label: `${option.label} · ${formatShortDate(conflict.createdAt)}`,
                  messageId: option.messageId,
              }))
        : [];
    if (!sources.length) sources.push({ label: 'Activity page' });
    return {
        outcome: 'confirming',
        headline: 'Organizers confirming',
        body: 'The organizers are confirming this.',
        sources,
        suggestions: [],
        topic: details?.topic ?? 'deadline',
        activityId: details?.activityId,
    };
}

function alreadyEscalatedDecision(topic: string, activityId?: number): AssistantDecision {
    return {
        outcome: 'already-escalated',
        headline: 'Already with the organizers',
        body: 'Good question — the organizers have it and will answer here.',
        sources: [],
        suggestions: [],
        topic,
        activityId,
    };
}

function passedOnDecision(topic: string, activityId?: number): AssistantDecision {
    return {
        outcome: 'passed-on',
        headline: 'Passed to the organizers',
        body: 'I’ve passed this to the organizers.',
        sources: [],
        suggestions: [],
        topic,
        activityId,
        escalate: { kind: 'question' },
    };
}

/**
 * An activity from the same organization but not linked to this group is
 * answered from its public details plus the org's matching knowledge.
 */
function sameOrgAnswer(
    context: AssistantContext,
    activity: ChatActivity,
    topic: string,
): AssistantDecision | null {
    const conflict = conflictFor(context, topic, activity.id);
    if (conflict) return confirmingDecision(context, conflict);
    const knowledge = knowledgeFor(context, topic, activity.id);
    if (knowledge?.status === 'answer') return answerFromKnowledge(knowledge, context);
    if (knowledge?.status === 'pending') return undecidedDecision(knowledge, context);
    return pageAnswer(activity, topic) ?? null;
}

function resolvePendingChoice(
    context: AssistantContext,
    text: string,
): string {
    const pending = context.pendingQuestion?.trim();
    if (!pending) return text;
    if (text.trim().length > 40) return text;
    const chosen = detectActivity(text, context.group, context.activities);
    if (!chosen) return text;
    return `${text} ${pending}`;
}

/**
 * The scripted answer for a student question. `null` means the assistant stays
 * silent (chatter, a non-question, or a mode that ignores this message).
 */
export function decideAssistantReply(
    text: string,
    context: AssistantContext,
): AssistantDecision | null {
    const mode = context.group.assistant.mode;
    if (mode === 'off') return null;
    if (context.group.assistant.pausedUntil) {
        const pausedUntil = Date.parse(context.group.assistant.pausedUntil);
        if (Number.isFinite(pausedUntil) && pausedUntil > Date.now()) return null;
    }

    const mentioned = isAssistantMentioned(text);
    if (mode === 'mention_only' && !mentioned) return null;
    if (!mentioned && mentionsPeerOnly(context, text)) return null;

    const resolvedText = resolvePendingChoice(context, text);
    if (!isQuestionLike(resolvedText)) return null;

    if (declinesAnotherStudent(context, resolvedText)) {
        return {
            outcome: 'decline',
            headline: 'Private information',
            body: 'I can’t share that here — please ask an organizer.',
            sources: [],
            suggestions: [],
            topic: 'private',
        };
    }

    if (asksOwnStatus(resolvedText)) {
        return {
            outcome: 'personal-status',
            headline: 'Your status is private',
            body: 'Tap the activity bar at the top to check your own registration and check-in status.',
            sources: [],
            suggestions: [],
            topic: 'personal-status',
        };
    }

    const allActivities = context.activities;
    const topic = inferTopic(resolvedText);
    const named = namedActivity(resolvedText, allActivities);
    if (named && !context.group.activityIds.includes(named.id)) {
        if (named.orgId !== context.group.orgId) return publicOnlyDecision(named, resolvedText);
        const sameOrg = sameOrgAnswer(context, named, topic);
        if (sameOrg) return sameOrg;
        return passedOnDecision(topic, named.id);
    }

    if (context.group.activityIds.length === 0) {
        if (!mentioned) return null;
        return {
            outcome: 'answer',
            headline: 'Group assistant',
            body: 'This group doesn’t cover an activity yet. Ask a leader to link one, and I can answer questions from its details.',
            sources: [],
            suggestions: [],
            topic: 'general',
        };
    }

    const covered = coveredActivities(context.group, allActivities);
    const activity = detectActivity(resolvedText, context.group, allActivities);
    if (covered.length > 1 && !named && !activity) {
        if (covered.length <= 3 && SHORT_FACT_TOPICS.has(topic)) {
            const combined = multiActivityAnswer(context, topic);
            if (combined) return combined;
        }
        if (covered.length > 3 || !SHORT_FACT_TOPICS.has(topic)) {
            return chooseActivityDecision(context, resolvedText);
        }
    }

    if (!activity) {
        if (mentioned) {
            return {
                outcome: 'decline',
                headline: 'Which activity?',
                body: 'I can help with a covered activity. Ask a leader to link the activity you mean.',
                sources: [],
                suggestions: [],
                topic,
            };
        }
        return null;
    }

    const conflict = conflictFor(context, topic, activity.id);
    if (conflict) return confirmingDecision(context, conflict);

    const fromPage = pageAnswer(activity, topic);
    if (fromPage && CORE_FACT_TOPICS.has(topic)) return fromPage;

    const knowledge = knowledgeFor(context, topic, activity.id);
    if (knowledge?.status === 'answer') return answerFromKnowledge(knowledge, context);
    if (knowledge?.status === 'pending') return undecidedDecision(knowledge, context);

    if (fromPage) return fromPage;

    if (openQuestionFor(context, topic, activity.id)) {
        return alreadyEscalatedDecision(topic, activity.id);
    }

    return passedOnDecision(topic, activity.id);
}

export interface LeaderStatementEffect {
    topic: string;
    activityId?: number;
    statement: string;
    /** Open questions this statement answers by topic. */
    answersQuestionIds: string[];
    /** Pending knowledge items this statement resolves. */
    resolvesKnowledgeIds: string[];
    /** Conflict escalations this statement settles. */
    resolvesConflictIds: string[];
}

/**
 * Decide what a leader's message teaches the group. Returns null for chatter,
 * questions and statements with nothing reusable in them.
 */
export function readLeaderStatement(
    text: string,
    context: AssistantContext,
    messageId: string,
    replyToId?: string,
): LeaderStatementEffect | null {
    const normalized = text.trim();
    if (!normalized) return null;

    const replyQuestion = replyToId
        ? context.openQuestions.find((question) => question.questionMessageId === replyToId)
        : undefined;

    // Leader chatter never becomes knowledge unless it directly answers an
    // open escalation ("Yes" / "No" are real answers there).
    if (!replyQuestion && normalized.length < 8) return null;
    if (!replyQuestion && isSocialChatter(normalized)) return null;
    if (/\?$/.test(normalized) && !replyToId) return null;
    const topic = replyQuestion
        ? inferTopic(replyQuestion.questionText)
        : inferTopic(normalized);
    const activityId = replyQuestion
        ? detectActivity(
              replyQuestion.questionText,
              context.group,
              context.activities ?? [],
          )?.id
        : detectActivity(normalized, context.group, context.activities ?? [])?.id;

    if (topic === 'general' && !replyQuestion) return null;

    const answersQuestionIds = context.openQuestions
        .filter((question) => {
            if (question.status !== 'open') return false;
            if (question.questionMessageId === replyToId) return true;
            if (question.questionMessageId === messageId) return false;
            if (replyQuestion) return false;
            if (question.kind === 'conflict') return false;
            return topicPattern(topic).test(question.questionText);
        })
        .map((question) => question.id);

    const resolvesKnowledgeIds = context.knowledge
        .filter((item) => {
            if (item.conversationId !== context.group.id) return false;
            if (item.topic !== topic) return false;
            return item.status === 'pending';
        })
        .map((item) => item.id);

    const resolvesConflictIds = context.openQuestions
        .filter((question) => {
            if (question.status !== 'open' || question.kind !== 'conflict') return false;
            if (question.conversationId !== context.group.id) return false;
            const details = question.conflictDetails;
            if (!details) return topic === 'deadline';
            if (details.topic !== topic) return false;
            if (activityId && details.activityId && details.activityId !== activityId) return false;
            return true;
        })
        .map((question) => question.id);

    return {
        topic,
        activityId,
        statement: normalized,
        answersQuestionIds,
        resolvesKnowledgeIds,
        resolvesConflictIds,
    };
}

// ---------------------------------------------------------------------------
// V2 Personal Assistant DM scenarios (mock mode)
// ---------------------------------------------------------------------------

export interface MockVolunteerStudent {
    studentId: number;
    universityId: string;
    name: string;
    department: string;
    year: number;
}

export const MOCK_VOLUNTEER_STUDENTS: Record<
    'krishnaRoy' | 'krishnaMurthi' | 'sita' | 'kartikeya' | 'siddharthaGoutam',
    MockVolunteerStudent
> = {
    krishnaRoy: {
        studentId: 88,
        universityId: 'STU-2023-0012',
        name: 'Krishna Roy',
        department: 'CST',
        year: 3,
    },
    krishnaMurthi: {
        studentId: 89,
        universityId: 'STU-2022-0104',
        name: 'Krishna Murthi',
        department: 'AI',
        year: 4,
    },
    sita: {
        studentId: 90,
        universityId: 'STU-2023-0041',
        name: 'Sita',
        department: 'CST',
        year: 3,
    },
    kartikeya: {
        studentId: 91,
        universityId: 'STU-2024-0007',
        name: 'Kartikeya',
        department: 'EIE',
        year: 2,
    },
    siddharthaGoutam: {
        studentId: 95,
        universityId: 'STU-2023-0021',
        name: 'Siddhartha Goutam',
        department: 'IET',
        year: 4,
    },
};

export const MOCK_KRISHNA_CHIPS: AssistantSuggestion[] = [
    {
        label: 'Krishna Roy · STU-2023-0012 · CST',
        message: 'Use Krishna Roy (STU-2023-0012)',
    },
    {
        label: 'Krishna Murthi · STU-2022-0104 · AI',
        message: 'Use Krishna Murthi (STU-2022-0104)',
    },
];

const SHANGHAI_OFFSET_MS = 8 * 3_600_000;
const PERSONAL_MONTHS = [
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

function shanghaiDateParts(now: Date, addDays: number): { year: number; month: number; day: number } {
    const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MS + addDays * 86_400_000);
    return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
    };
}

function shanghaiDateString(now: Date, addDays: number): string {
    const { year, month, day } = shanghaiDateParts(now, addDays);
    return `${year}-${`${month}`.padStart(2, '0')}-${`${day}`.padStart(2, '0')}`;
}

function nextWeekdayDate(now: Date, weekday: number): string {
    const shifted = new Date(now.getTime() + SHANGHAI_OFFSET_MS);
    const current = shifted.getUTCDay();
    const delta = (weekday - current + 7) % 7 || 7;
    return shanghaiDateString(now, delta);
}

function shanghaiUtcIso(dateStr: string, hour: number, minute = 0, second = 0): string {
    const parts = dateStr.split('-').map((part) => Number(part));
    const year = parts[0] ?? 2026;
    const month = parts[1] ?? 1;
    const day = parts[2] ?? 1;
    return new Date(
        Date.UTC(year, month - 1, day, hour - 8, minute, second, 0),
    ).toISOString();
}

function dateLabelFromIsoDate(dateStr: string): string {
    const parts = dateStr.split('-').map((part) => Number(part));
    const month = parts[1] ?? 1;
    const day = parts[2] ?? 1;
    return `${day} ${PERSONAL_MONTHS[month - 1] ?? 'Jan'}`;
}

function formatShanghaiHHMM(iso: string): string {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
    return `${`${shifted.getUTCHours()}`.padStart(2, '0')}:${`${shifted.getUTCMinutes()}`.padStart(2, '0')}`;
}

function formatShanghaiTime12(iso: string): string {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
    const rawHours = shifted.getUTCHours();
    const suffix = rawHours >= 12 ? 'PM' : 'AM';
    const hours = rawHours % 12 || 12;
    const minutes = `${shifted.getUTCMinutes()}`.padStart(2, '0');
    return `${hours}:${minutes} ${suffix}`;
}

function baseProposal(
    now: Date,
    input: Partial<ProposalDetailResponse> &
        Pick<ProposalDetailResponse, 'proposal_id' | 'revision' | 'status' | 'kind' | 'title' | 'summary' | 'actions'>,
): ProposalDetailResponse {
    const created = input.created_at ?? now.toISOString();
    return {
        proposal_id: input.proposal_id,
        conversation_id: PERSONAL_ASSISTANT_CONVERSATION_ID,
        org_id: PERSONAL_ASSISTANT_ORGANIZATION.orgId,
        org_name: PERSONAL_ASSISTANT_ORGANIZATION.name,
        revision: input.revision,
        status: input.status,
        kind: input.kind,
        title: input.title,
        summary: input.summary,
        cloned_from: input.cloned_from ?? null,
        changes_from_previous: input.changes_from_previous ?? [],
        allowed_variants: input.allowed_variants ?? ['execute'],
        preferred_variant: input.preferred_variant ?? 'execute',
        publish_blockers: input.publish_blockers ?? [],
        warnings: input.warnings ?? [],
        expires_at:
            input.expires_at ?? new Date(now.getTime() + 24 * 3_600_000).toISOString(),
        created_at: created,
        updated_at: input.updated_at ?? created,
        actions: input.actions,
        hydrated_entities: input.hydrated_entities ?? {
            activities: [],
            sessions: [],
            students: [],
        },
        decision: input.decision ?? null,
        execution_result: input.execution_result ?? null,
        error: input.error ?? null,
    };
}

export function buildPersonalWorkshopProposal(
    now: Date,
    proposalId = 'mock-prop-create-1',
): ProposalDetailResponse {
    const sessionDate = shanghaiDateString(now, 3);
    const closeDate = shanghaiDateString(now, 2);
    const start = shanghaiUtcIso(sessionDate, 14, 0);
    const end = shanghaiUtcIso(sessionDate, 17, 0);
    const registrationClose = shanghaiUtcIso(closeDate, 23, 59, 59);
    const dateLabel = dateLabelFromIsoDate(sessionDate);
    return baseProposal(now, {
        proposal_id: proposalId,
        revision: 1,
        status: 'pending_approval',
        kind: 'create_activity_bundle',
        title: 'Create Python Workshop',
        summary: `1 session · ${dateLabel} · 2:00 PM–5:00 PM · Engineering Hall B201 · 60 seats + waitlist`,
        allowed_variants: ['publish', 'draft'],
        preferred_variant: 'draft',
        changes_from_previous: [],
        actions: [
            {
                type: 'create_activity_bundle',
                title: 'Python Workshop',
                activity_type: 'WORKSHOP',
                category: 'Technology',
                entry_mode: 'REGISTERED',
                description: 'Hands-on Python 3.12 workshop for campus builders.',
                max_participants: 60,
                has_waitlist: true,
                waitlist_max: 20,
                registration_open: now.toISOString(),
                registration_close: registrationClose,
                priority_departments: ['CST', 'AI'],
                priority_academic_levels: ['BACHELOR'],
                required_platform_for_competition: null,
                requires_approval: false,
                reviewer_emails: [],
                questionnaire_questions: [],
                questionnaire_schema: { questions: [] },
                create_group: true,
                overridden_fields: [],
                sessions: [
                    {
                        session_date: sessionDate,
                        start_time: start,
                        end_time: end,
                        location: 'Engineering Hall B201',
                    },
                ],
            },
        ],
    });
}

function parseSeatCount(text: string): number | null {
    const match =
        /(?:seats?|capacity|participants|max(?:imum)?)\D{0,24}(\d{1,4})|(\d{1,4})\s*(?:seats?|participants)/i.exec(
            text,
        );
    if (!match) return null;
    const raw = Number(match[1] ?? match[2]);
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
}

function parseRequestedStartHour(text: string): { hour: number; minute: number } | null {
    const match =
        /(?:move|shift|start|set|change)[^0-9]{0,24}(?:to\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(
            text,
        );
    if (!match) return null;
    let hour = Number(match[1]);
    const minute = Number(match[2] ?? '0');
    const meridiem = (match[3] ?? '').toLowerCase();
    if (!Number.isFinite(hour) || hour > 23 || !Number.isFinite(minute) || minute > 59) {
        return null;
    }
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (!meridiem && hour <= 7) hour += 12;
    return { hour, minute };
}

export function isPersonalAssistantTweakPrompt(text: string): boolean {
    const normalized = text.trim();
    if (!normalized) return false;
    if (/\b(change|set|update)\b[^.!?]{0,40}\b(seats?|capacity|participants|max)\b/i.test(normalized)) {
        return true;
    }
    if (/\b(add|insert|include)\b[^.!?]{0,30}\bquestions?\b/i.test(normalized)) {
        return true;
    }
    if (
        /\b(move|shift|change|set)\b[^.!?]{0,24}\b(?:to\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/i.test(
            normalized,
        )
    ) {
        return true;
    }
    return false;
}

export function buildPersonalWorkshopRevision(
    now: Date,
    base: ProposalDetailResponse,
    tweakText: string,
): ProposalDetailResponse {
    const baseAction = (base.actions[0] ?? {}) as Record<string, unknown>;
    const action: Record<string, unknown> = JSON.parse(JSON.stringify(baseAction));
    const changes: string[] = [];

    const oldMax = Number(action.max_participants);
    const requestedSeats = parseSeatCount(tweakText);
    if (requestedSeats !== null && requestedSeats !== oldMax) {
        action.max_participants = requestedSeats;
        changes.push(`Max participants: ${oldMax} → ${requestedSeats}`);
    }

    const sessions = Array.isArray(action.sessions)
        ? (action.sessions as Array<Record<string, unknown>>)
        : [];
    const firstSession = sessions[0];
    let start = typeof firstSession?.start_time === 'string' ? firstSession.start_time : '';
    let end = typeof firstSession?.end_time === 'string' ? firstSession.end_time : '';
    const requestedTime = parseRequestedStartHour(tweakText);
    if (requestedTime && firstSession && typeof firstSession.session_date === 'string') {
        const oldStart = start;
        const oldEnd = end;
        const oldDuration = Math.max(
            30 * 60_000,
            (Date.parse(oldEnd) || 0) - (Date.parse(oldStart) || 0),
        );
        const nextStart = shanghaiUtcIso(
            firstSession.session_date,
            requestedTime.hour,
            requestedTime.minute,
        );
        const nextEnd = new Date(Date.parse(nextStart) + oldDuration).toISOString();
        firstSession.start_time = nextStart;
        firstSession.end_time = nextEnd;
        start = nextStart;
        end = nextEnd;
        if (nextStart !== oldStart) {
            changes.push(
                `Session 1 start time: ${formatShanghaiHHMM(oldStart)} → ${formatShanghaiHHMM(nextStart)}`,
            );
        }
    }

    const existingQuestions: Array<Record<string, unknown>> = Array.isArray(
        action.questionnaire_questions,
    )
        ? [...(action.questionnaire_questions as Array<Record<string, unknown>>)]
        : Array.isArray((action.questionnaire_schema as Record<string, unknown> | undefined)?.questions)
          ? [
                ...(((action.questionnaire_schema as Record<string, unknown>).questions ??
                    []) as Array<Record<string, unknown>>),
            ]
          : [];
    const questions = existingQuestions;
    if (!questions.some((question) => question.id === 'q1')) {
        const firstQuestion = {
            id: 'q1',
            type: 'text',
            label: 'Why do you want to join this workshop?',
            required: true,
            max_length: 500,
            options: null,
            min: null,
            max: null,
        };
        questions.push(firstQuestion);
        changes.push(`Added question: ${firstQuestion.label} (text, required)`);
    }
    if (
        /\bquestions\b/i.test(tweakText) &&
        !questions.some((question) => question.id === 'q2')
    ) {
        const secondQuestion = {
            id: 'q2',
            type: 'single_choice',
            label: 'Which track are you interested in?',
            required: false,
            max_length: null,
            options: ['Web', 'AI', 'Systems'],
            min: null,
            max: null,
        };
        questions.push(secondQuestion);
        changes.push(`Added question: ${secondQuestion.label} (single_choice, optional)`);
    }
    action.questionnaire_questions = questions;
    action.questionnaire_schema = { questions };

    if (changes.length === 0) {
        changes.push('Updated workshop details');
    }

    const nextMax = Number(action.max_participants);
    const location =
        typeof firstSession?.location === 'string' && firstSession.location.trim()
            ? firstSession.location.trim()
            : 'Engineering Hall B201';
    const dateLabel =
        typeof firstSession?.session_date === 'string'
            ? dateLabelFromIsoDate(firstSession.session_date)
            : 'Date to be announced';
    const hasWaitlist = action.has_waitlist === true;
    const summary = `1 session · ${dateLabel} · ${formatShanghaiTime12(start)}–${formatShanghaiTime12(end)} · ${location} · ${nextMax} seats${hasWaitlist ? ' + waitlist' : ''}`;

    return baseProposal(now, {
        ...base,
        proposal_id: base.proposal_id,
        revision: base.revision + 1,
        status: 'pending_approval',
        kind: 'create_activity_bundle',
        title: base.title,
        summary,
        changes_from_previous: changes,
        allowed_variants: ['publish', 'draft'],
        preferred_variant: 'publish',
        publish_blockers: [],
        warnings: [],
        expires_at: new Date(now.getTime() + 24 * 3_600_000).toISOString(),
        created_at: base.created_at,
        updated_at: now.toISOString(),
        actions: [action],
        decision: null,
        execution_result: null,
        error: null,
    });
}

export function isPersonalAssistantDebateBrainstormPrompt(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    return (
        /\bdebate\b/i.test(trimmed) &&
        /\b(brainstorm|outline|ideas?|plan(?:ning)?|shape)\b/i.test(trimmed)
    );
}

export function isPersonalAssistantDebateLaunchPrompt(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (isPersonalAssistantDebateBrainstormPrompt(trimmed)) return false;
    if (/\bdebate\b/i.test(trimmed)) {
        if (
            /\b(make|create|launch|build|publish|notify|audience|teams?\s+of)\b/i.test(trimmed)
        ) {
            return true;
        }
    }
    return (
        /\bdebate\s+competition\b/i.test(trimmed) &&
        /\b(launch|build|ready|card|notice)\b/i.test(trimmed)
    );
}

export function isPersonalAssistantDebatePartialPrompt(text: string): boolean {
    return /\b(?:test\s+launch\s+partial\s+notice|partial\s+launch\s+notice|simulate\s+partial\s+launch)\b/i.test(
        text,
    );
}

export function isPersonalAssistantDebateSchedulePrompt(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (
        /\bschedule\b[^.!?]{0,60}\bdebate\b[^.!?]{0,60}\b(launch|reminders?)\b/i.test(
            trimmed,
        )
    ) {
        return true;
    }
    return /\bdebate\b[^.!?]{0,40}\b(schedule|reminders?)\b/i.test(trimmed) &&
        /\b(launch|publish|remind)\b/i.test(trimmed);
}

export function isPersonalAssistantDebateLaunchTweakPrompt(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    return (
        /\baudience\b[^.!?]{0,40}\b\d{1,4}\s*seats?\b/i.test(trimmed) ||
        /\b\d{1,4}\s*seats?[^.!?]{0,30}\baudience\b/i.test(trimmed) ||
        /\baudience[^.!?]{0,30}\bwalk[- ]?in\b/i.test(trimmed) ||
        /\b(?:remove|exclude|add|include)\b[^.!?]{0,20}\btech\s+team\b/i.test(trimmed) ||
        /\b(?:turn\s+off|skip|remove)\b[^.!?]{0,20}\b(?:the\s+)?announcement\b/i.test(
            trimmed,
        )
    );
}

export function buildPersonalDebateBrainstormReply(): Extract<
    PersonalAssistantMessage,
    { kind: 'reply' }
> {
    return buildDebateBrainstormReply();
}

export function isPersonalAssistantDebateReminderChipPrompt(text: string): boolean {
    return /remind groups 24h before close|open check-in 15m before start|remind.*close|check-in.*start/i.test(
        text,
    );
}

export function isPersonalAssistantDebateRetryPrompt(text: string): boolean {
    return /\bretry\b[^.!?]{0,40}\b(failed|delivery|group|notice|launch)\b/i.test(text);
}

export function isPersonalAssistantClonePrompt(text: string): boolean {
    return (
        /\bclone\b/i.test(text) ||
        /\blike\s+(?:last|the|a|an|my|past|previous|code sprint)\b/i.test(text) ||
        /\bsimilar to\b/i.test(text)
    );
}

export function isPersonalAssistantCreatePrompt(text: string): boolean {
    return (
        /\bcreate\b/i.test(text) &&
        /\b(workshop|activity)\b/i.test(text) &&
        !/\b(attendance|window|volunteer|volunteers|session)\b/i.test(text)
    );
}

export function isPersonalAssistantAttendanceReportPrompt(text: string): boolean {
    return (
        (/\battendance\b/i.test(text) &&
            /\b(report|stats|statistics|today|summary)\b/i.test(text)) ||
        /\bhow many\b[^?]{0,30}\b(attended|checked in|registered)\b/i.test(text)
    );
}

export function isPersonalAssistantSideQuestion(text: string): boolean {
    return (
        /\bhow many\b/i.test(text) ||
        /\bcan (?:people|students|i)?\s*walk[- ]?in\b/i.test(text) ||
        /\bwalk[- ]?in\b/i.test(text) ||
        /^\s*(?:what|when|where|who|why|how|is|are|does|do|can)\b/i.test(text) ||
        text.includes('?')
    );
}

export function isPersonalAssistantApproveText(text: string): boolean {
    return /\b(approve|publish(?: it)?|go ahead|looks good|do it|confirm)\b/i.test(text);
}

export function mentionsAmbiguousKrishna(text: string): boolean {
    const lower = text.toLowerCase();
    if (!/\bkrishna\b/.test(lower)) return false;
    if (lower.includes('stu-2023-0012') || lower.includes('stu-2022-0104')) return false;
    if (/\bkrishna\s+roy\b/.test(lower) || /\bkrishna\s+murthi\b/.test(lower)) return false;
    return true;
}

export function resolveVolunteerStudent(text: string): MockVolunteerStudent | null {
    const lower = text.toLowerCase();
    if (lower.includes('stu-2023-0012') || /\bkrishna roy\b/.test(lower)) {
        return MOCK_VOLUNTEER_STUDENTS.krishnaRoy;
    }
    if (lower.includes('stu-2022-0104') || /\bkrishna murthi\b/.test(lower)) {
        return MOCK_VOLUNTEER_STUDENTS.krishnaMurthi;
    }
    if (/\bsita\b/.test(lower)) return MOCK_VOLUNTEER_STUDENTS.sita;
    if (/\bkartikeya\b/.test(lower)) return MOCK_VOLUNTEER_STUDENTS.kartikeya;
    if (/\bsiddhartha\b/.test(lower) || /\bsiddhartha goutam\b/.test(lower)) {
        return MOCK_VOLUNTEER_STUDENTS.siddharthaGoutam;
    }
    return null;
}

export function collectVolunteerStudents(text: string): MockVolunteerStudent[] {
    const lower = text.toLowerCase();
    const out: MockVolunteerStudent[] = [];
    const push = (student: MockVolunteerStudent) => {
        if (!out.some((item) => item.studentId === student.studentId)) out.push(student);
    };
    if (lower.includes('stu-2023-0012') || /\bkrishna roy\b/.test(lower)) {
        push(MOCK_VOLUNTEER_STUDENTS.krishnaRoy);
    }
    if (lower.includes('stu-2022-0104') || /\bkrishna murthi\b/.test(lower)) {
        push(MOCK_VOLUNTEER_STUDENTS.krishnaMurthi);
    }
    if (/\bsita\b/.test(lower)) push(MOCK_VOLUNTEER_STUDENTS.sita);
    if (/\bkartikeya\b/.test(lower)) push(MOCK_VOLUNTEER_STUDENTS.kartikeya);
    if (/\bsiddhartha\b/.test(lower) || /\bsiddhartha goutam\b/.test(lower)) {
        push(MOCK_VOLUNTEER_STUDENTS.siddharthaGoutam);
    }
    return out;
}

export function isPersonalAssistantVolunteerPrompt(text: string): boolean {
    return /\b(volunteer|volunteers|attendance window|assign)\b/i.test(text);
}

export function buildPersonalCloneProposal(
    now: Date,
    proposalId = 'mock-prop-clone-1',
): ProposalDetailResponse {
    const sessionDate = nextWeekdayDate(now, 6);
    const closeDate = (() => {
        const parts = sessionDate.split('-').map((part) => Number(part));
        const date = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, (parts[2] ?? 1) - 1));
        return `${date.getUTCFullYear()}-${`${date.getUTCMonth() + 1}`.padStart(2, '0')}-${`${date.getUTCDate()}`.padStart(2, '0')}`;
    })();
    const start = shanghaiUtcIso(sessionDate, 10, 0);
    const end = shanghaiUtcIso(sessionDate, 12, 0);
    const registrationClose = shanghaiUtcIso(closeDate, 23, 59, 59);
    const dateLabel = dateLabelFromIsoDate(sessionDate);
    return baseProposal(now, {
        proposal_id: proposalId,
        revision: 1,
        status: 'pending_approval',
        kind: 'create_activity_bundle',
        title: 'Clone Code Sprint 2025',
        summary: `1 session · ${dateLabel} · 10:00 AM–12:00 PM · Innovation Hall B201 · 120 seats + waitlist`,
        cloned_from: { activity_id: 101, title: 'Code Sprint 2025' },
        changes_from_previous: [],
        allowed_variants: ['publish', 'draft'],
        preferred_variant: 'publish',
        actions: [
            {
                type: 'create_activity_bundle',
                title: 'Code Sprint 2026',
                activity_type: 'COMPETITION',
                category: 'Technology',
                entry_mode: 'REGISTERED',
                description:
                    'Cloned from Code Sprint 2025 with updated capacity, priority audiences, and a Saturday morning session.',
                max_participants: 120,
                has_waitlist: true,
                waitlist_max: 20,
                registration_open: now.toISOString(),
                registration_close: registrationClose,
                priority_departments: ['CST', 'AI'],
                priority_academic_levels: ['BACHELOR', 'MASTER'],
                required_platform_for_competition: 'HACKERRANK',
                requires_approval: false,
                reviewer_emails: [],
                questionnaire_questions: [],
                questionnaire_schema: { questions: [] },
                create_group: true,
                overridden_fields: [
                    'title',
                    'max_participants',
                    'priority_departments',
                    'priority_academic_levels',
                    'required_platform_for_competition',
                    'sessions',
                ],
                sessions: [
                    {
                        session_date: sessionDate,
                        start_time: start,
                        end_time: end,
                        location: 'Innovation Hall B201',
                    },
                ],
            },
        ],
    });
}

export function buildPersonalAttendanceReport(): Extract<
    PersonalAssistantMessage,
    { kind: 'report' }
> {
    return {
        kind: 'report',
        headline: 'Attendance report',
        body: 'Code Sprint 2026 · Session 1: 44 of 60 checked in (73%). Window 1 is active until 2:30 PM.',
        reportType: 'attendance',
        metrics: [
            { label: 'Registered', value: '60' },
            { label: 'Checked in', value: '44 (73%)' },
            { label: 'Active window', value: 'Window 1 · Volunteer QR' },
            { label: 'Volunteers on shift', value: '2 / 3' },
        ],
        activityId: 101,
        suggestions: [
            {
                label: 'Extend window 15m',
                message: 'Extend Window 1 for Code Sprint 2026 by 15 minutes',
            },
            {
                label: "Who hasn't checked in?",
                message: "Show who hasn't checked in for Window 1 of Code Sprint 2026",
            },
        ],
    };
}

export function buildPersonalKrishnaDisambiguation(): Extract<
    PersonalAssistantMessage,
    { kind: 'reply' }
> {
    return {
        kind: 'reply',
        headline: 'Which student?',
        body: 'I found 2 students named Krishna. Tap one to assign as volunteer:',
        activityId: 101,
        suggestions: MOCK_KRISHNA_CHIPS,
    };
}

function mockVolunteerSession(now: Date) {
    const sessionDate = shanghaiDateString(now, 0);
    return {
        id: 501,
        activity_id: 101,
        session_number: 1,
        session_date: sessionDate,
        start_time: shanghaiUtcIso(sessionDate, 14, 0),
        end_time: shanghaiUtcIso(sessionDate, 17, 0),
        location: 'Engineering Hall B201',
    };
}

function mockVolunteerHydratedEntities(
    now: Date,
    students: MockVolunteerStudent[],
) {
    return {
        activities: [{ id: 101, title: 'Code Sprint 2026', status: 'PUBLISHED' }],
        sessions: [mockVolunteerSession(now)],
        students: students.map((student) => ({
            student_id: student.studentId,
            university_id: student.universityId,
            name: student.name,
            department: student.department,
            year: student.year,
        })),
    };
}

export function buildPersonalVolunteerBundleProposal(
    now: Date,
    students: MockVolunteerStudent[],
    proposalId = 'mock-prop-volunteer-1',
): ProposalDetailResponse {
    const safeStudents = students.length > 0 ? students : [MOCK_VOLUNTEER_STUDENTS.krishnaRoy];
    return baseProposal(now, {
        proposal_id: proposalId,
        revision: 1,
        status: 'pending_approval',
        kind: 'create_attendance_window',
        title: 'Set up volunteer attendance',
        summary: `Live · 30 min · Volunteer QR · ${safeStudents.length} volunteer${safeStudents.length === 1 ? '' : 's'}`,
        changes_from_previous: [],
        allowed_variants: ['execute'],
        preferred_variant: 'execute',
        hydrated_entities: mockVolunteerHydratedEntities(now, safeStudents),
        actions: [
            {
                type: 'create_attendance_window',
                activity_id: 101,
                session_id: 501,
                attendance_mode: 'VOLUNTEER',
                is_live: true,
                duration_minutes: 30,
            },
            {
                type: 'assign_session_volunteers',
                activity_id: 101,
                session_id: 501,
                student_ids: safeStudents.map((student) => student.studentId),
            },
        ],
    });
}

export function buildPersonalRemoveVolunteerProposal(
    now: Date,
    student: MockVolunteerStudent = MOCK_VOLUNTEER_STUDENTS.krishnaRoy,
    proposalId = 'mock-prop-remove-volunteer-1',
): ProposalDetailResponse {
    return baseProposal(now, {
        proposal_id: proposalId,
        revision: 1,
        status: 'pending_approval',
        kind: 'remove_session_volunteer',
        title: 'Remove session volunteer',
        summary: `Remove ${student.name} from Session 1`,
        changes_from_previous: [],
        allowed_variants: ['execute'],
        preferred_variant: 'execute',
        hydrated_entities: mockVolunteerHydratedEntities(now, [student]),
        actions: [
            {
                type: 'remove_session_volunteer',
                activity_id: 101,
                session_id: 501,
                student_id: student.studentId,
            },
        ],
    });
}

export function personalAssistantProposalReply(
    proposal: ProposalDetailResponse,
    variant: ProposalVariant | null,
): Extract<PersonalAssistantMessage, { kind: 'reply' }> {
    const activityId = proposal.execution_result?.activity_id ?? undefined;
    const scheduledActionId =
        proposal.execution_result?.scheduled_action_ids?.[0] ??
        proposal.execution_result?.resumed_scheduled_action_ids?.[0] ??
        proposal.execution_result?.cancelled_scheduled_action_ids?.[0];
    const summary =
        proposal.execution_result?.summary ??
        (variant === 'draft' ? 'Saved as draft' : 'Done');
    return {
        kind: 'reply',
        headline: 'Done',
        body: summary,
        ...(activityId !== undefined ? { activityId } : {}),
        proposalId: proposal.proposal_id,
        ...(scheduledActionId !== undefined ? { scheduledActionId } : {}),
        suggestions: [],
    };
}
