/** Defensive mappers for the activity discussion API. Fail closed; never echo payloads. */

export type MessageKind = 'text' | 'notice';
export type LiveEventType =
    | 'chat.room.created'
    | 'chat.message.created'
    | 'chat.announcement.published'
    | 'chat.room.deleted';

export interface DiscussionMessage {
    id: string;
    roomId: string;
    senderId: number;
    presidentPost: boolean;
    clientMessageId: string;
    sequence: number;
    kind: MessageKind;
    body: string;
    createdAt: string;
    /** UI-only: optimistic send state. Never sent to the server. */
    delivery?: 'pending' | 'failed';
}

export interface ChatPinAction {
    id: number;
    roomId: string;
    sequence: number | null;
    actorId: number;
    createdAt: string;
}

export interface DiscussionHistory {
    roomId: string;
    messages: DiscussionMessage[];
    pin: ChatPinAction | null;
    lastSeenSequence: number;
}

export interface JoinResult {
    activityId: number;
    roomId: string;
}

export interface AnnouncementLink {
    url: string;
    announcementLine: string;
}

export interface SubscriptionTicket {
    token: string;
    roomId: string;
}

export interface LiveEvent {
    eventId: string;
    type: string;
    sequence: number | null;
    entityId: string;
    roomId: string;
    occurredAt: string;
}

export class DiscussionContractError extends Error {
    constructor() {
        super('Invalid discussion response');
        this.name = 'DiscussionContractError';
    }
}

const invalid = (): never => { throw new DiscussionContractError(); };
const record = (v: unknown): Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
const str = (v: unknown): string => typeof v === 'string' ? v : invalid();
const bool = (v: unknown): boolean => typeof v === 'boolean' ? v : invalid();
const int = (v: unknown): number =>
    typeof v === 'number' && Number.isSafeInteger(v) ? v : invalid();
const positive = (v: unknown): number => int(v) > 0 ? int(v) : invalid();
const uuid = (v: unknown): string =>
    typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
        ? v : invalid();
const nullable = <T>(map: (v: unknown) => T): ((v: unknown) => T | null) =>
    v => v === null ? null : map(v);
const array = <T>(map: (v: unknown) => T): ((v: unknown) => T[]) =>
    v => Array.isArray(v) ? v.map(map) : invalid();
/** Server timestamps may be `...Z` or `...+00:00`; accept both. */
const timestamp = (v: unknown): string =>
    typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v)
        && Number.isFinite(Date.parse(v)) ? v : invalid();
const enumeration = <T extends string>(...values: T[]) => (v: unknown): T =>
    typeof v === 'string' && (values as string[]).includes(v) ? v as T : invalid();

export const mapChatMessage = (value: unknown): DiscussionMessage => {
    const s = record(value);
    return {
        id: uuid(s.id),
        roomId: uuid(s.room_id),
        senderId: positive(s.sender_id),
        presidentPost: bool(s.president_post),
        clientMessageId: uuid(s.client_message_id),
        sequence: int(s.sequence),
        kind: enumeration<MessageKind>('text', 'notice')(s.kind),
        body: str(s.body),
        createdAt: timestamp(s.created_at),
    };
};

export const mapPinAction = (value: unknown): ChatPinAction => {
    const s = record(value);
    return {
        id: int(s.id),
        roomId: uuid(s.room_id),
        sequence: nullable(positive)(s.sequence),
        actorId: positive(s.actor_id),
        createdAt: timestamp(s.created_at),
    };
};

export const mapHistory = (value: unknown): DiscussionHistory => {
    const s = record(value);
    return {
        roomId: uuid(s.room_id),
        messages: array(mapChatMessage)(s.messages),
        pin: nullable(mapPinAction)(s.pin),
        lastSeenSequence: int(s.last_seen_sequence),
    };
};

export const mapJoinResult = (value: unknown): JoinResult => {
    const s = record(value);
    return { activityId: positive(s.activity_id), roomId: uuid(s.room_id) };
};

export const mapAnnouncementLink = (value: unknown): AnnouncementLink => {
    const s = record(value);
    return { url: str(s.url), announcementLine: str(s.announcement_line) };
};

export const mapSubscriptionTicket = (value: unknown): SubscriptionTicket => {
    const s = record(value);
    return { token: str(s.token), roomId: uuid(s.room_id) };
};

export const mapReadState = (value: unknown): number => int(record(value).last_seen_sequence);

export const mapLiveEvent = (value: unknown): LiveEvent | null => {
    // A frame that is not an event (e.g. {"type":"ready"}) is ignored, not an error.
    const s = record(value);
    if (s.type === 'ready') return null;
    if (typeof s.event_type !== 'string' || typeof s.event_id !== 'string') return null;
    return {
        eventId: s.event_id,
        type: s.event_type,
        sequence: s.sequence === null ? null : int(s.sequence),
        entityId: str(s.entity_id),
        roomId: uuid(s.room_id),
        occurredAt: timestamp(s.occurred_at),
    };
};

/** Recognize the server-generated HTTPS invitation format. */
const announcementLinkPattern = /https:\/\/[^\s<>"#]+#\/pages\/discussion\/join\?token=([a-f0-9]{64})(?![\w%&=/?#])/g;

export function discussionTokensInPost(text: string): string[] {
    return [...new Set(Array.from(text.matchAll(announcementLinkPattern), match => match[1]!))];
}

export function tokenFromAnnouncementUrl(url: string): string | null {
    const match = url.matchAll(announcementLinkPattern).next().value;
    return match?.[0] === url ? match[1]! : null;
}

/** Order by durable sequence and drop duplicates by canonical id (and idempotency key). */
export function mergeMessages(existing: DiscussionMessage[], incoming: DiscussionMessage[]): DiscussionMessage[] {
    const byId = new Map<string, DiscussionMessage>();
    const byKey = new Map<string, DiscussionMessage>();
    for (const message of [...existing, ...incoming]) {
        const previous = byKey.get(message.clientMessageId);
        if (previous) {
            // A canonical server record always replaces its optimistic placeholder.
            if (previous.delivery && !message.delivery) byId.delete(previous.id);
            // Never revive a placeholder once the canonical record is present.
            else if (!previous.delivery && message.delivery) continue;
            // A confirmed duplicate canonical record adds nothing.
            else if (!previous.delivery && !message.delivery) continue;
            // A retry in flight supersedes a previously failed placeholder.
            else if (previous.delivery === 'failed' && message.delivery === 'pending') byId.delete(previous.id);
        }
        byId.set(message.id, message);
        byKey.set(message.clientMessageId, message);
    }
    return [...byId.values()].sort((a, b) => a.sequence - b.sequence);
}
