import { computed, onScopeDispose, ref } from 'vue';
import * as api from '@/app/data/api/discussion.api';
import { ApiError } from '@/app/data/api/http.client';
import {
    DISCUSSION_DELETE_CONFIRMATION,
    DISCUSSION_PAGE_SIZE,
    DISCUSSION_LIVE_RECONNECT_MS,
    DISCUSSION_READ_ACK_MS,
    DISCUSSION_REVALIDATE_MS,
    DISCUSSION_TICKET_RENEW_MS,
} from '@/app/core/constants/discussion.constants';
import {
    mapLiveEvent,
    mergeMessages,
    tokenFromAnnouncementUrl,
    type ChatPinAction,
    type DiscussionMessage,
    type MessageKind,
    type MessageVisibility,
} from '@/app/data/models/discussion.models';

const refreshError = 'Could not refresh the discussion. Try again.';
const statusOf = (error: unknown) => error instanceof ApiError ? error.statusCode : 0;
const messageOf = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export function useDiscussionRoom(getActivityId: () => number, manageOnEntry: () => boolean, studentId: () => number | null) {
    const messages = ref<DiscussionMessage[]>([]);
    const pending = ref<DiscussionMessage[]>([]);
    const pin = ref<ChatPinAction | null>(null);
    const roomId = ref('');
    const loading = ref(true);
    const error = ref('');
    const access = ref<'loading' | 'open' | 'unavailable' | 'deleted'>('loading');
    const isManager = ref(false);
    const shareLine = ref('');
    const setupUnavailable = ref(false);
    const liveState = ref<'off' | 'connecting' | 'live' | 'reconnecting'>('off');
    const sending = ref(false);
    const managing = ref(false);

    let active = false;
    let lifecycle = 0;
    let cursor = 0;
    let requested: 'full' | 'incremental' | null = null;
    let syncTask: Promise<void> | null = null;
    let socket: UniNamespace.SocketTask | null = null;
    let socketVersion = 0;
    let socketTimer: ReturnType<typeof setTimeout> | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let ackTimer: ReturnType<typeof setTimeout> | undefined;
    let readTarget = 0;
    let lastAck = 0;
    let acking = false;

    const allMessages = computed(() => [...messages.value, ...pending.value]);
    const current = (epoch: number) => active && epoch === lifecycle;

    function stopSocket() {
        socketVersion++;
        clearTimeout(socketTimer);
        socket?.close({ code: 1000, fail: () => undefined });
        socket = null;
        liveState.value = 'off';
    }

    function stop() {
        active = false;
        lifecycle++;
        requested = null;
        syncTask = null;
        stopSocket();
        clearTimeout(refreshTimer);
        clearTimeout(ackTimer);
        ackTimer = undefined;
        readTarget = 0;
        acking = false;
        loading.value = false;
        sending.value = false;
        managing.value = false;
        messages.value = messages.value.filter(message => message.visibility === 'public');
        pending.value = pending.value.filter(message => message.visibility === 'public');
    }

    function closeRoom(deleted: boolean) {
        stop();
        access.value = deleted ? 'deleted' : 'unavailable';
        messages.value = [];
        pending.value = [];
        roomId.value = '';
        pin.value = null;
        isManager.value = false;
        shareLine.value = '';
    }

    async function probeManager(epoch: number, allowJoin = false) {
        try {
            const link = await api.getAnnouncementLink(getActivityId());
            if (!current(epoch)) return;
            isManager.value = true;
            setupUnavailable.value = false;
            shareLine.value = link.announcementLine;
            if (allowJoin) {
                const token = tokenFromAnnouncementUrl(link.url);
                if (!token) throw new Error('The discussion link is incomplete.');
                await api.joinDiscussion(token);
            }
        } catch (failure) {
            if (!current(epoch)) return;
            isManager.value = false;
            shareLine.value = '';
            setupUnavailable.value = manageOnEntry() && statusOf(failure) === 503;
        }
    }

    async function readPages(epoch: number, full: boolean) {
        let after = full ? 0 : cursor;
        const collected: DiscussionMessage[] = [];
        while (current(epoch)) {
            const result = await api.getHistory(getActivityId(), after, DISCUSSION_PAGE_SIZE);
            if (!current(epoch)) return;
            const tail = result.messages.at(-1)?.sequence ?? after;
            if (result.messages.length && tail <= after) throw new Error('Invalid discussion page');
            roomId.value = result.roomId;
            pin.value = result.pin;
            lastAck = result.lastSeenSequence;
            collected.push(...result.messages);
            after = tail;
            if (result.messages.length < DISCUSSION_PAGE_SIZE) break;
        }
        if (!current(epoch)) return;
        const visible = mergeMessages(full ? [] : messages.value, collected);
        if (full) {
            const ids = new Set(visible.map(message => message.id));
            pending.value = pending.value.filter(message =>
                !message.replyToMessageId || ids.has(message.replyToMessageId));
        }
        const committed = new Set(collected.filter(message => message.senderId === studentId())
            .map(message => message.clientMessageId));
        if (committed.size) pending.value = pending.value.filter(message => !committed.has(message.clientMessageId));
        messages.value = visible;
        if (error.value === refreshError) error.value = '';
        cursor = after;
        access.value = 'open';
    }

    function sync(full = false): Promise<void> {
        if (!active) return Promise.resolve();
        if (full || requested !== 'full') requested = full ? 'full' : 'incremental';
        if (syncTask) return syncTask;
        const epoch = lifecycle;
        syncTask = (async () => {
            while (requested && current(epoch)) {
                const fresh = requested === 'full';
                requested = null;
                try {
                    await readPages(epoch, fresh);
                } catch (failure) {
                    if (!current(epoch)) return;
                    const status = statusOf(failure);
                    if ([401, 403, 404].includes(status)) {
                        closeRoom(status === 404 && Boolean(roomId.value));
                        error.value = 'This discussion is unavailable.';
                        return;
                    }
                    messages.value = messages.value.filter(message => message.visibility === 'public');
                    pending.value = pending.value.filter(message => message.visibility === 'public');
                    if (!roomId.value) access.value = 'unavailable';
                    error.value = refreshError;
                }
            }
        })().finally(() => {
            if (current(epoch)) syncTask = null;
        });
        return syncTask;
    }

    function queueRead(sequence: number) {
        if (!active || !sequence) return;
        readTarget = Math.max(readTarget, sequence);
        if (ackTimer || acking || readTarget <= lastAck) return;
        ackTimer = setTimeout(async () => {
            ackTimer = undefined;
            const epoch = lifecycle;
            const target = readTarget;
            if (!current(epoch) || target <= lastAck) return;
            if (!messages.value.some(message => message.sequence === target)) {
                readTarget = lastAck;
                return;
            }
            acking = true;
            try {
                const acknowledged = await api.acknowledgeRead(getActivityId(), target);
                if (current(epoch)) lastAck = acknowledged;
            } catch {
                if (current(epoch) && readTarget === target) readTarget = lastAck;
            } finally {
                if (current(epoch)) {
                    acking = false;
                    queueRead(readTarget);
                }
            }
        }, DISCUSSION_READ_ACK_MS);
    }

    function scheduleReconnect(version: number, delay = DISCUSSION_LIVE_RECONNECT_MS) {
        if (!active || version !== socketVersion) return;
        stopSocket();
        liveState.value = 'reconnecting';
        socketTimer = setTimeout(() => {
            void sync(true);
            void connectLive();
        }, delay);
    }

    async function connectLive() {
        if (!active || access.value !== 'open') return;
        stopSocket();
        const version = socketVersion;
        liveState.value = 'connecting';
        try {
            const ticket = await api.getSubscriptionTicket(getActivityId());
            if (!active || version !== socketVersion) return;
            if (ticket.roomId !== roomId.value) {
                scheduleReconnect(version);
                return;
            }
            const task = uni.connectSocket({
                url: api.discussionWebSocketUrl(getActivityId()),
                complete: () => undefined,
            }) as UniNamespace.SocketTask;
            socket = task;
            socketTimer = setTimeout(() => scheduleReconnect(version), 5000);
            task.onOpen(() => {
                if (version === socketVersion) {
                    task.send({ data: JSON.stringify({ room: ticket.roomId, token: ticket.token }),
                        fail: () => scheduleReconnect(version) });
                }
            });
            task.onMessage(({ data }) => {
                if (version !== socketVersion) return;
                try {
                    const frame = JSON.parse(String(data));
                    if (frame?.type === 'ready') {
                        clearTimeout(socketTimer);
                        liveState.value = 'live';
                        socketTimer = setTimeout(() => scheduleReconnect(version, 0), DISCUSSION_TICKET_RENEW_MS);
                        void sync();
                        return;
                    }
                    const event = mapLiveEvent(frame);
                    if (!event || event.roomId !== roomId.value) return;
                    if (event.type === 'chat.room.deleted') closeRoom(true);
                    else if (['chat.message.created', 'chat.announcement.published', 'chat.private.created'].includes(event.type)) {
                        void sync();
                    }
                } catch {
                    // Ignore malformed hints. History remains the source of truth.
                }
            });
            task.onClose(() => scheduleReconnect(version));
            task.onError(() => scheduleReconnect(version));
        } catch {
            scheduleReconnect(version);
        }
    }

    function scheduleRefresh(epoch: number) {
        refreshTimer = setTimeout(async () => {
            await sync(true);
            if (!current(epoch)) return;
            void probeManager(epoch);
            if (access.value === 'open' && liveState.value === 'off') void connectLive();
            scheduleRefresh(epoch);
        }, DISCUSSION_REVALIDATE_MS);
    }

    async function start() {
        if (active || access.value === 'deleted') return;
        if (!Number.isSafeInteger(getActivityId()) || getActivityId() <= 0) {
            access.value = 'unavailable';
            loading.value = false;
            return;
        }
        active = true;
        const epoch = ++lifecycle;
        loading.value = true;
        error.value = '';
        await probeManager(epoch, manageOnEntry());
        if (!current(epoch)) return;
        if (setupUnavailable.value) {
            access.value = 'unavailable';
            loading.value = false;
            return;
        }
        await sync(true);
        if (!current(epoch)) return;
        loading.value = false;
        if (access.value === 'open') void connectLive();
        scheduleRefresh(epoch);
    }

    async function reload() {
        if (active && access.value === 'open') {
            error.value = '';
            await sync(true);
        } else {
            stop();
            await start();
        }
    }

    async function manage(action: 'recover' | 'pin' | 'delete', sequence: number | null = null) {
        if (managing.value || (!isManager.value && !(action === 'recover' && setupUnavailable.value))) return;
        managing.value = true;
        error.value = '';
        const epoch = lifecycle;
        try {
            if (action === 'recover') {
                await api.recoverDiscussion(getActivityId());
                if (current(epoch)) await reload();
            } else if (action === 'pin') {
                await api.pinNotice(getActivityId(), sequence);
                if (current(epoch)) await sync();
            } else {
                await api.deleteGroup(getActivityId(), DISCUSSION_DELETE_CONFIRMATION);
                if (current(epoch)) closeRoom(true);
            }
        } catch (failure) {
            if (!current(epoch)) return;
            error.value = messageOf(failure, 'Could not update the discussion.');
            if (statusOf(failure) === 403) void probeManager(epoch);
        } finally {
            if (current(epoch)) managing.value = false;
        }
    }

    async function submit(message: DiscussionMessage) {
        if (!active || access.value !== 'open' || sending.value) return;
        const epoch = lifecycle;
        sending.value = true;
        error.value = '';
        pending.value = [...pending.value.filter(item => item.id !== message.id), { ...message, delivery: 'pending' }];
        try {
            await api.sendMessage(getActivityId(), message);
            if (!current(epoch)) return;
            pending.value = pending.value.filter(item => item.id !== message.id);
            await sync();
        } catch (failure) {
            if (!current(epoch)) return;
            error.value = messageOf(failure, 'Could not send the message.');
            const retryable = [0, 429, 500, 502, 503, 504].includes(statusOf(failure));
            pending.value = retryable
                ? pending.value.map(item => item.id === message.id ? { ...item, delivery: 'failed' } : item)
                : pending.value.filter(item => item.id !== message.id);
            if ([401, 403, 404].includes(statusOf(failure))) await sync(true);
        } finally {
            if (current(epoch)) sending.value = false;
        }
    }

    function send(body: string, kind: MessageKind, visibility: MessageVisibility, replyToMessageId: string | null) {
        if (replyToMessageId && !messages.value.some(message => message.id === replyToMessageId)) return;
        const key = crypto.randomUUID();
        return submit({
            id: `local-${key}`, roomId: roomId.value, senderId: 0, senderName: null, presidentPost: isManager.value,
            clientMessageId: key, sequence: 0, kind, body, visibility, replyToMessageId,
            createdAt: new Date().toISOString(),
        });
    }

    onScopeDispose(stop);
    return {
        messages, allMessages, pin, access, loading, error, isManager, shareLine,
        setupUnavailable, liveState, sending, managing,
        start, stop, reload, queueRead, manage, send, retry: submit,
        clear: () => closeRoom(false),
    };
}
