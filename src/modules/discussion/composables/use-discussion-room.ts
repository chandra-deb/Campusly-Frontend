import { computed, onScopeDispose, ref } from 'vue';
import * as api from '@/app/data/api/discussion.api';
import { ApiError } from '@/app/data/api/http.client';
import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';
import {
    DISCUSSION_PAGE_SIZE,
    DISCUSSION_READ_ACK_MS,
    DISCUSSION_LIVE_RECONNECT_MS,
    discussionCursorKey,
    discussionPendingKey,
} from '@/app/core/constants/discussion.constants';
import {
    mapLiveEvent,
    mergeMessages,
    tokenFromAnnouncementUrl,
    type ChatPinAction,
    type DiscussionMessage,
    type LiveEvent,
} from '@/app/data/models/discussion.models';

interface PendingSend {
    clientMessageId: string;
    body: string;
    kind: 'text' | 'notice';
    activityId: number;
}

interface Options {
    /** Getter because the route id is only available in onLoad, after setup. */
    activityId: number | (() => number);
    manage?: boolean | (() => boolean);
}

export function useDiscussionRoom(options: Options) {
    const getActivityId = typeof options.activityId === 'function'
        ? options.activityId
        : () => options.activityId as number;
    const getManage = typeof options.manage === 'function'
        ? options.manage
        : () => Boolean(options.manage);

    const messages = ref<DiscussionMessage[]>([]);
    const pending = ref<DiscussionMessage[]>([]);
    const pin = ref<ChatPinAction | null>(null);
    const roomId = ref('');
    const lastSeenSequence = ref(0);
    const loading = ref(true);
    const error = ref('');
    const unavailable = ref(false);
    const deleted = ref(false);
    const isManager = ref(false);
    const shareUrl = ref('');
    const liveState = ref<'off' | 'connecting' | 'live' | 'reconnecting'>('off');
    const sending = ref(false);

    let disposed = false;
    let socket: UniNamespace.SocketTask | null = null;
    let readyTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let lastAckAt = 0;
    let lastAckSequence = 0;

    const allMessages = computed(() => [...messages.value, ...pending.value]);
    const highestSequence = computed(() =>
        messages.value.reduce((max, message) => Math.max(max, message.sequence), 0));

    function persistCursor(): void {
        if (highestSequence.value > 0) {
            setStorageValue(discussionCursorKey(getActivityId()), highestSequence.value);
        }
    }

    function readCursor(): number {
        const value = getStorageValue<number>(discussionCursorKey(getActivityId()));
        return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
    }

    function persistPending(): void {
        const items: PendingSend[] = pending.value
            .filter((message) => message.delivery === 'failed')
            .map((message) => ({
                clientMessageId: message.clientMessageId,
                body: message.body,
                kind: message.kind,
                activityId: getActivityId(),
            }));
        setStorageValue(discussionPendingKey(getActivityId()), items);
    }

    function restorePending(): void {
        const stored = getStorageValue<PendingSend[]>(discussionPendingKey(getActivityId()));
        if (!Array.isArray(stored)) return;
        pending.value = stored
            .filter((item) => item && typeof item.clientMessageId === 'string' && typeof item.body === 'string')
            .map((item) => optimisticMessage(item.body, item.kind, item.clientMessageId, 'failed'));
    }

    function optimisticMessage(
        body: string,
        kind: 'text' | 'notice',
        key: string,
        delivery: 'pending' | 'failed' = 'pending',
    ): DiscussionMessage {
        return {
            id: `local-${key}`,
            roomId: roomId.value,
            senderId: 0,
            presidentPost: isManager.value,
            clientMessageId: key,
            sequence: 0,
            kind,
            body,
            createdAt: new Date().toISOString(),
            delivery,
        };
    }

    async function drainHistory(): Promise<void> {
        let after = 0;
        let collected: DiscussionMessage[] = [];
        for (let page = 0; page < 12; page++) {
            const result = await api.getHistory(getActivityId(), after, DISCUSSION_PAGE_SIZE);
            roomId.value = result.roomId;
            pin.value = result.pin;
            lastSeenSequence.value = Math.max(lastSeenSequence.value, result.lastSeenSequence);
            collected = collected.concat(result.messages);
            if (result.messages.length < DISCUSSION_PAGE_SIZE) break;
            after = result.messages[result.messages.length - 1]!.sequence;
        }
        messages.value = mergeMessages(messages.value, collected);
        persistCursor();
    }

    /** Reconcile after a live hint, socket close or page reload. */
    async function syncNew(): Promise<void> {
        if (disposed) return;
        let after = highestSequence.value;
        for (let page = 0; page < 6; page++) {
            const result = await api.getHistory(getActivityId(), after, DISCUSSION_PAGE_SIZE);
            roomId.value = result.roomId;
            pin.value = result.pin;
            messages.value = mergeMessages(messages.value, result.messages);
            if (result.messages.length < DISCUSSION_PAGE_SIZE) break;
            after = result.messages[result.messages.length - 1]!.sequence;
        }
        persistCursor();
        void acknowledgeRead();
    }

    async function acknowledgeRead(): Promise<void> {
        const sequence = highestSequence.value;
        if (!sequence || sequence <= lastAckSequence) return;
        if (Date.now() - lastAckAt < DISCUSSION_READ_ACK_MS) return;
        lastAckAt = Date.now();
        try {
            lastSeenSequence.value = await api.acknowledgeRead(getActivityId(), sequence);
            lastAckSequence = sequence;
        } catch {
            // A stale cursor is harmless: the server never moves it backwards.
        }
    }

    async function probeManager(): Promise<void> {
        try {
            const link = await api.getAnnouncementLink(getActivityId());
            isManager.value = true;
            shareUrl.value = link.url;
            // The backend requires the manager to be a member before reading or sending.
            const token = tokenFromAnnouncementUrl(link.url);
            if (token) await api.joinDiscussion(token);
        } catch (failure) {
            if (failure instanceof ApiError && failure.statusCode === 403) {
                error.value = 'You do not have permission to manage this discussion.';
                return;
            }
            if (failure instanceof ApiError && failure.statusCode === 503) {
                unavailable.value = true;
                return;
            }
            if (failure instanceof ApiError && failure.statusCode === 404) {
                error.value = 'This discussion is not available.';
                return;
            }
            throw failure;
        }
    }

    async function initialize(): Promise<void> {
        error.value = '';
        unavailable.value = false;
        loading.value = true;
        restorePending();
        try {
            if (getManage()) await probeManager();
            await drainHistory();
            // The durable cursor only narrows where we start; history is still
            // drained from zero so the rendered list stays complete.
            void readCursor();
            void acknowledgeRead();
            connectLive();
        } catch (failure) {
            const status = failure instanceof ApiError ? failure.statusCode : 0;
            if (status === 503) unavailable.value = true;
            else if (status === 404) error.value = 'You are not a member of this discussion, or it no longer exists.';
            else error.value = failure instanceof Error ? failure.message : 'Could not load the discussion.';
        } finally {
            loading.value = false;
        }
    }

    async function recover(): Promise<void> {
        try {
            await api.recoverDiscussion(getActivityId());
            unavailable.value = false;
            error.value = '';
            await initialize();
        } catch (failure) {
            error.value = failure instanceof Error ? failure.message : 'Could not recover the discussion.';
        }
    }

    async function send(body: string, kind: 'text' | 'notice' = 'text'): Promise<boolean> {
        const trimmed = body.trim();
        if (!trimmed || sending.value) return false;
        const key = crypto.randomUUID();
        const bubble = optimisticMessage(trimmed, kind, key);
        pending.value.push(bubble);
        sending.value = true;
        try {
            const canonical = await api.sendMessage(getActivityId(), {
                clientMessageId: key,
                body: trimmed,
                kind,
            });
            pending.value = pending.value.filter((message) => message.clientMessageId !== key);
            messages.value = mergeMessages(messages.value, [canonical]);
            persistCursor();
            void syncNew();
            return true;
        } catch (failure) {
            if (failure instanceof ApiError && failure.statusCode === 409) {
                error.value = 'That message was already sent with different content. Please rephrase.';
            } else if (failure instanceof ApiError && failure.statusCode === 429) {
                error.value = 'Message limit reached. Please wait a moment and retry.';
            } else if (failure instanceof ApiError && failure.statusCode === 503) {
                unavailable.value = true;
            }
            bubble.delivery = 'failed';
            persistPending();
            return false;
        } finally {
            sending.value = false;
        }
    }

    async function retry(message: DiscussionMessage): Promise<void> {
        if (sending.value) return;
        pending.value = pending.value.filter((item) => item.clientMessageId !== message.clientMessageId);
        sending.value = true;
        message.delivery = 'pending';
        pending.value.push(message);
        try {
            const canonical = await api.sendMessage(getActivityId(), {
                clientMessageId: message.clientMessageId,
                body: message.body,
                kind: message.kind,
            });
            pending.value = pending.value.filter((item) => item.clientMessageId !== message.clientMessageId);
            messages.value = mergeMessages(messages.value, [canonical]);
            persistPending();
            persistCursor();
            void syncNew();
        } catch (failure) {
            message.delivery = 'failed';
            error.value = failure instanceof Error ? failure.message : 'Message could not be sent.';
            persistPending();
        } finally {
            sending.value = false;
        }
    }

    async function setPin(sequence: number | null): Promise<void> {
        try {
            pin.value = await api.pinNotice(getActivityId(), sequence);
        } catch (failure) {
            error.value = failure instanceof Error ? failure.message : 'Could not update the pinned notice.';
        }
    }

    async function destroy(): Promise<void> {
        if (disposed) return;
        disposed = true;
        if (readyTimer) clearTimeout(readyTimer);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        try { await acknowledgeRead(); } catch { /* best effort */ }
        closeSocket();
    }

    function closeSocket(): void {
        if (socket) {
            try { socket.close({ code: 1000 }); } catch { /* already closed */ }
            socket = null;
        }
    }

    function scheduleReconnect(): void {
        if (disposed || reconnectTimer) return;
        liveState.value = 'reconnecting';
        reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            void syncNew().catch(() => undefined);
            connectLive();
        }, DISCUSSION_LIVE_RECONNECT_MS);
    }

    function handleLiveEvent(event: LiveEvent): void {
        if (event.roomId && roomId.value && event.roomId !== roomId.value) return;
        if (event.type === 'chat.room.deleted') {
            deleted.value = true;
            liveState.value = 'off';
            closeSocket();
            removeStorageValue(discussionCursorKey(getActivityId()));
            removeStorageValue(discussionPendingKey(getActivityId()));
            return;
        }
        if (event.type === 'chat.message.created' || event.type === 'chat.announcement.published') {
            void syncNew().catch(() => undefined);
        }
    }

    async function connectLive(): Promise<void> {
        if (disposed) return;
        closeSocket();
        if (readyTimer) clearTimeout(readyTimer);
        liveState.value = 'connecting';
        void api.getSubscriptionTicket(getActivityId()).then(async (ticket) => {
            if (disposed || !ticket.token) { scheduleReconnect(); return; }
            let ready = false;
            const task = await uni.connectSocket({ url: api.discussionWebSocketUrl(getActivityId()) });
            if (disposed) { try { task.close({}); } catch { /* ignore */ } return; }
            socket = task;
            task.onOpen(() => {
                task.send({ data: JSON.stringify({ room: ticket.roomId, token: ticket.token }) });
                readyTimer = setTimeout(() => {
                    if (!ready) { closeSocket(); scheduleReconnect(); }
                }, 5000);
            });
            task.onMessage((frame: { data?: unknown }) => {
                let parsed: unknown;
                try { parsed = JSON.parse(String((frame as { data?: unknown }).data ?? '')); }
                catch { return; }
                if (parsed && typeof parsed === 'object' && (parsed as { type?: string }).type === 'ready') {
                    ready = true;
                    if (readyTimer) clearTimeout(readyTimer);
                    liveState.value = 'live';
                    // A hint can arrive before the HTTP send response, so always reconcile.
                    void syncNew().catch(() => undefined);
                    return;
                }
                const event = mapLiveEvent(parsed);
                if (event) handleLiveEvent(event);
            });
            task.onClose(() => { if (!disposed && !deleted.value) scheduleReconnect(); });
            task.onError(() => { if (!disposed && !deleted.value) scheduleReconnect(); });
        }).catch(() => scheduleReconnect());
    }

    onScopeDispose(() => { void destroy(); });

    return {
        messages,
        allMessages,
        pending,
        pin,
        roomId,
        lastSeenSequence,
        highestSequence,
        loading,
        error,
        unavailable,
        deleted,
        isManager,
        shareUrl,
        liveState,
        sending,
        initialize,
        recover,
        send,
        retry,
        setPin,
        syncNew,
        acknowledgeRead,
        destroy,
    };
}
