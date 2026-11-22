/** Defensive mappers for the activity discussion API. Fail closed; never echo payloads. */

export type MessageKind = 'text' | 'notice';
export type MessageVisibility = 'public' | 'private';

export interface DiscussionMessage {
    id: string;
    roomId: string;
    senderId: number;
    /** Optional display name; null until the backend includes it in the payload. */
    senderName: string | null;
    presidentPost: boolean;
    clientMessageId: string;
    sequence: number;
    kind: MessageKind;
    body: string;
    visibility: MessageVisibility;
    replyToMessageId: string | null;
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
/** Optional text: a missing or null field stays null; any present value must still be a valid string. */
const optionalText = (v: unknown): string | null =>
    v === undefined || v === null ? null : str(v);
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
        senderName: optionalText(s.sender_name),
        presidentPost: bool(s.president_post),
        clientMessageId: uuid(s.client_message_id),
        sequence: int(s.sequence),
        kind: enumeration<MessageKind>('text', 'notice')(s.kind),
        body: str(s.body),
        visibility: nullable(positive)(s.private_owner_id) === null ? 'public' : 'private',
        replyToMessageId: nullable(uuid)(s.reply_to_message_id),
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

/** Canonical IDs are global; idempotency keys are only unique per sender and room. */
export function mergeMessages(existing: DiscussionMessage[], incoming: DiscussionMessage[]): DiscussionMessage[] {
    const byId = new Map([...existing, ...incoming].map(message => [message.id, message]));
    return [...byId.values()].sort((a, b) => a.sequence - b.sequence);
}

export function discussionDraft(
    raw: string,
    privateMode: boolean,
    kind: MessageKind,
    parent?: DiscussionMessage,
) {
    const trimmed = raw.trim();
    const command = /^\/private(?:\s|$)/.test(trimmed);
    const body = command ? trimmed.slice('/private'.length).trimStart() : trimmed;
    const visibility: MessageVisibility = parent?.visibility ?? (privateMode || command ? 'private' : 'public');
    const valid = Boolean(body) && !body.includes('\0') &&
        !(command && parent?.visibility === 'public') &&
        !(kind === 'notice' && (parent || visibility === 'private'));
    return { body: trimmed, visibility, replyToMessageId: parent?.id ?? null, valid };
}
