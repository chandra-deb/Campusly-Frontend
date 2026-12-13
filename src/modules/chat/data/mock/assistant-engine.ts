import type {
    AssistantSuggestion,
    ChatActivity,
    ChatGroup,
    ChatMessage,
    KnowledgeItem,
    OpenQuestion,
} from '../../models/chat.types';
import { formatShortDate } from '../../utils/chat-time';

export interface AssistantContext {
    group: ChatGroup;
    activities: ChatActivity[];
    knowledge: KnowledgeItem[];
    openQuestions: OpenQuestion[];
    askerName: string;
}

export interface AssistantDecision extends Omit<AssistantReplyShape, 'sources'> {
    sources: Array<{ label: string; messageId?: string }>;
    suggestions: AssistantSuggestion[];
    activityId?: number;
    topic?: string;
    escalate?: {
        kind: 'question' | 'conflict';
        note?: string;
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
        | 'decline'
        | 'closed-loop';
    headline: string;
    body: string;
    sources: Array<{ label: string; messageId?: string }>;
    suggestions: AssistantSuggestion[];
}

const SOCIAL_CHATTER =
    /^(same|same here|\+1|thanks|thank you|thanks!|ty|ok|okay|cool|nice|great|yes|no|yeah|yep|lol|haha|hello|hi|hey|good morning|good night|see you|congrats|congratulations)[.!?\s]*$/i;

const QUESTION_START =
    /^(what|when|where|which|who|why|how|do|does|did|can|could|will|would|should|is|are|was|were|am|any|has|have|may|might)\b/i;

const OTHER_STUDENT_INFO =
    /(registration|registered|status|student id|phone|email|attendance|check.?in|grade|score|application)/i;

const TOPIC_RULES: Array<{ topic: string; pattern: RegExp }> = [
    { topic: 'java', pattern: /\bjava\b/i },
    { topic: 'certificate', pattern: /certificate|certificates/i },
    { topic: 'deadline', pattern: /deadline|submit by|submission (?:close|closes|cut.?off)/i },
    { topic: 'venue', pattern: /\bvenue\b|where (?:is|will|do)|which (?:hall|building|room)/i },
    { topic: 'laptop', pattern: /laptop|python|computer|bring/i },
    {
        topic: 'registration',
        pattern: /register|registration|sign.?up|enrol|final/i,
    },
    { topic: 'food', pattern: /\bfood\b|lunch|dinner|snack|catering|meal/i },
    { topic: 'schedule', pattern: /schedule|\btime\b|what time|when (?:is|does|do)/i },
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
    return sorted.find((activity) => normalized.includes(activity.title.toLowerCase()));
}

export function detectActivity(
    text: string,
    group: ChatGroup,
    activities: ChatActivity[],
): ChatActivity | undefined {
    const named = namedActivity(text, activities);
    if (named) return named;
    const covered = group.activityIds
        .map((id) => activities.find((activity) => activity.id === id))
        .filter((activity): activity is ChatActivity => Boolean(activity));
    if (covered.length === 1) return covered[0];
    if (covered.some((activity) => /finals?/i.test(activity.title)) && /\bfinals?\b/i.test(text)) {
        return covered.find((activity) => /finals?/i.test(activity.title));
    }
    if (covered.length > 1) {
        const codeSprint = covered.find((activity) => /code sprint/i.test(activity.title));
        if (codeSprint && /code sprint/i.test(text)) return codeSprint;
    }
    return undefined;
}

function firstName(name: string): string {
    return name.trim().split(/\s+/)[0] ?? name;
}

function sourceLabel(item: KnowledgeItem): { label: string; messageId?: string } {
    return {
        label: `${firstName(item.authorName)} · ${formatShortDate(item.createdAt)}`,
        messageId: item.sourceMessageId,
    };
}

function knowledgeFor(
    context: AssistantContext,
    topic: string,
    activityId?: number,
): KnowledgeItem | undefined {
    const items = context.knowledge.filter((item) => {
        if (item.conversationId !== context.group.id) return false;
        if (item.topic !== topic) return false;
        if (activityId && item.activityId && item.activityId !== activityId) return false;
        return true;
    });
    return items[0];
}

function openQuestionFor(
    context: AssistantContext,
    topic: string,
): OpenQuestion | undefined {
    const pattern = topicPattern(topic);
    return context.openQuestions.find(
        (question) =>
            question.conversationId === context.group.id &&
            question.status === 'open' &&
            (question.kind === 'conflict' && topic === 'deadline'
                ? true
                : pattern.test(question.questionText)),
    );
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
        sources: [{ label: `From ${activity.title}’s public page` }],
        suggestions: [],
        activityId: activity.id,
        topic: inferTopic(text),
    };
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

function alreadyPassedOn(context: AssistantContext, topic: string): boolean {
    return Boolean(openQuestionFor(context, topic));
}

function pageAnswer(activity: ChatActivity, topic: string): AssistantDecision | null {
    const basicSources = [{ label: 'From the activity page' }];
    if (topic === 'laptop') {
        return {
            outcome: 'answer',
            headline: 'From the activity page',
            body: 'Yes — bring a laptop with Python 3 installed.',
            sources: basicSources,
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
            sources: basicSources,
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
            sources: basicSources,
            suggestions: [],
            activityId: activity.id,
            topic,
        };
    }
    if (topic === 'registration') {
        return {
            outcome: 'answer',
            headline: 'From the activity page',
            body: `${activity.registrationCloseLabel ?? 'See the activity page for registration details'}.`,
            sources: basicSources,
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
                sources: basicSources,
                suggestions: [],
                activityId: activity.id,
                topic,
            };
        }
    }
    return null;
}

function chooseActivityDecision(
    group: ChatGroup,
    activities: ChatActivity[],
    originalText: string,
): AssistantDecision {
    const covered = group.activityIds
        .map((id) => activities.find((activity) => activity.id === id))
        .filter((activity): activity is ChatActivity => Boolean(activity));
    const suggestions = covered.map((activity) => ({
        label: activity.title,
        message: `About ${activity.title}: ${originalText.trim()}`,
    }));
    const names = covered.map((activity) => activity.title).join(' or ');
    return {
        outcome: 'choose-activity',
        headline: 'Which activity?',
        body: `This group covers ${names}. Which one do you mean?`,
        sources: [],
        suggestions,
        topic: inferTopic(originalText),
    };
}

function answerFromKnowledge(item: KnowledgeItem): AssistantDecision {
    return {
        outcome: 'answer',
        headline: 'From what the organizers said',
        body: item.statement,
        sources: [sourceLabel(item)],
        suggestions: [],
        activityId: item.activityId,
        topic: item.topic,
    };
}

function undecidedDecision(item: KnowledgeItem): AssistantDecision {
    return {
        outcome: 'undecided',
        headline: 'Not decided yet',
        body: 'Not decided yet — the organizers will post it here.',
        sources: [sourceLabel(item)],
        suggestions: [],
        activityId: item.activityId,
        topic: item.topic,
    };
}

function confirmingDecision(context: AssistantContext): AssistantDecision {
    const sources = context.knowledge
        .filter(
            (item) =>
                item.conversationId === context.group.id &&
                item.topic === 'deadline' &&
                item.status === 'conflict',
        )
        .map(sourceLabel);
    return {
        outcome: 'confirming',
        headline: 'Organizers confirming',
        body: 'The organizers are confirming this.',
        sources,
        suggestions: [],
        topic: 'deadline',
        activityId: 101,
    };
}

/**
 * The scripted answer for a student question. `null` means the assistant stays
 * silent (chatter, a non-question, or a group with nothing activity-related).
 */
export function decideAssistantReply(
    text: string,
    context: AssistantContext,
): AssistantDecision | null {
    if (!isQuestionLike(text)) return null;
    if (!context.group.assistant.enabled) return null;
    if (context.group.assistant.pausedUntil) {
        const pausedUntil = Date.parse(context.group.assistant.pausedUntil);
        if (Number.isFinite(pausedUntil) && pausedUntil > Date.now()) return null;
    }

    const mentioned = /@assistant\b/i.test(text);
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

    if (declinesAnotherStudent(context, text)) {
        return {
            outcome: 'decline',
            headline: 'Private information',
            body: 'I can’t share that here — please ask an organizer.',
            sources: [],
            suggestions: [],
            topic: 'private',
        };
    }

    const allActivities = context.activities;
    const named = namedActivity(text, allActivities);
    if (named && !context.group.activityIds.includes(named.id)) {
        return publicOnlyDecision(named, text);
    }

    const activity = detectActivity(text, context.group, allActivities);
    const covered = context.group.activityIds
        .map((id) => allActivities.find((item) => item.id === id))
        .filter((item): item is ChatActivity => Boolean(item));
    const topic = inferTopic(text);

    const ambiguousTopics = new Set(['venue', 'schedule', 'deadline', 'certificate', 'dress']);
    if (covered.length > 1 && !named && ambiguousTopics.has(topic)) {
        const recentNamed = detectActivity(text, context.group, allActivities);
        if (!recentNamed) return chooseActivityDecision(context.group, allActivities, text);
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

    if (topic === 'java') {
        const knowledge = knowledgeFor(context, topic, activity.id);
        if (knowledge?.status === 'answer') return answerFromKnowledge(knowledge);
        if (knowledge?.status === 'pending') return undecidedDecision(knowledge);
        if (knowledge?.status === 'conflict') return confirmingDecision(context);
        if (alreadyPassedOn(context, topic)) {
            return {
                outcome: 'already-escalated',
                headline: 'Already with the organizers',
                body: 'Good question — the organizers have it and will answer here.',
                sources: [],
                suggestions: [],
                topic,
                activityId: activity.id,
            };
        }
        return {
            outcome: 'passed-on',
            headline: 'Passed to the organizers',
            body: 'I’ve passed this to the organizers.',
            sources: [],
            suggestions: [],
            topic,
            activityId: activity.id,
            escalate: { kind: 'question', note: 'Nothing in the activity details or group knowledge answers this yet.' },
        };
    }

    const knowledge = knowledgeFor(context, topic, activity.id);
    if (knowledge?.status === 'answer') return answerFromKnowledge(knowledge);
    if (knowledge?.status === 'pending') return undecidedDecision(knowledge);
    if (knowledge?.status === 'conflict') return confirmingDecision(context);

    const fromPage = pageAnswer(activity, topic);
    if (fromPage) return fromPage;

    if (topic === 'food') {
        if (alreadyPassedOn(context, topic)) {
            return {
                outcome: 'already-escalated',
                headline: 'Already with the organizers',
                body: 'Good question — the organizers have it and will answer here.',
                sources: [],
                suggestions: [],
                topic,
                activityId: activity.id,
            };
        }
        return {
            outcome: 'passed-on',
            headline: 'Passed to the organizers',
            body: 'I’ve passed this to the organizers.',
            sources: [],
            suggestions: [],
            topic,
            activityId: activity.id,
            escalate: { kind: 'question' },
        };
    }

    if (alreadyPassedOn(context, topic)) {
        return {
            outcome: 'already-escalated',
            headline: 'Already with the organizers',
            body: 'Good question — the organizers have it and will answer here.',
            sources: [],
            suggestions: [],
            topic,
            activityId: activity.id,
        };
    }

    return {
        outcome: 'passed-on',
        headline: 'Passed to the organizers',
        body: 'I’ve passed this to the organizers.',
        sources: [],
        suggestions: [],
        topic,
        activityId: activity.id,
        escalate: { kind: 'question' },
    };
}

export interface LeaderStatementEffect {
    topic: string;
    activityId?: number;
    statement: string;
    /** Open questions this statement answers by topic. */
    answersQuestionIds: string[];
    /** Pending knowledge items this statement resolves. */
    resolvesKnowledgeIds: string[];
    /** A deadline conflict this statement settles. */
    resolvesConflict: boolean;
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

    return {
        topic,
        activityId,
        statement: normalized,
        answersQuestionIds,
        resolvesKnowledgeIds,
        resolvesConflict:
            topic === 'deadline' &&
            context.knowledge.some(
                (item) =>
                    item.topic === 'deadline' &&
                    item.status === 'conflict' &&
                    item.conversationId === context.group.id,
            ),
    };
}

export function closedLoopReply(
    leaderName: string,
    leaderMessageId: string,
): AssistantDecision {
    return {
        outcome: 'closed-loop',
        headline: 'Answered',
        body: `Answered by ${firstName(leaderName)} ↓`,
        sources: [{ label: 'Jump to answer', messageId: leaderMessageId }],
        suggestions: [],
        topic: 'closed-loop',
    };
}

export function seededAssistantMessages(messages: ChatMessage[]): ChatMessage[] {
    return messages.filter((message) => message.senderKind === 'agent' && message.assistant);
}
