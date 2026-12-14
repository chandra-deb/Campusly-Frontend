import type {
    AssistantSuggestion,
    ChatActivity,
    ChatGroup,
    ChatMessage,
    ConflictDetails,
    KnowledgeItem,
    OpenQuestion,
} from '../../models/chat.types';
import { formatShortDate } from '../../utils/chat-time';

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
    if (normalized.includes('@assistant')) return true;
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
    if (/@assistant\b/i.test(text)) return false;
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

    const mentioned = /@assistant\b/i.test(text);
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
