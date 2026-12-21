import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load } = harness();
const { CHAT_DATA_SOURCE } = load('modules/chat/data/chat.config.ts');
const { ApiChatRepository, extractInviteCode, parseAssistantMetadata } = load(
    'modules/chat/data/api/chat.repository.api.ts',
);
const {
    currentAuthEpoch,
    notifyAuthSessionChange,
    onAuthSessionChange,
} = load('app/core/services/session-lifecycle.service.ts');
const {
    CHAT_CACHE_KEY_PREFIX,
    CURSOR_STORAGE_PREFIX,
} = load('app/core/messaging/uni-adapters.ts');

const CONV_GROUP = '11111111-1111-4111-8111-111111111111';
const CONV_DM = '22222222-2222-4222-8222-222222222222';
const CONV_COLD = '33333333-3333-4333-8333-333333333333';

function toBase64Url(obj) {
    return Buffer.from(JSON.stringify(obj), 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

let tokenCounter = 0;
function makeJwt({ sub, app = 'campusly', iss = 'campusly-core-local', ttlSec = 600, nowSec = 1_760_000_000 }) {
    tokenCounter += 1;
    const header = { alg: 'EdDSA', typ: 'messaging+jwt', kid: 'k1' };
    const payload = {
        iss,
        aud: ['campusly-messaging-v1'],
        app,
        kind: 'human',
        sub,
        scope: 'join send history leave discover invites:write invites:read members:read',
        iat: nowSec,
        exp: nowSec + ttlSec,
        jti: `jti-${tokenCounter}`,
    };
    const sig = Buffer.alloc(64, (tokenCounter % 250) + 1)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    return `${toBase64Url(header)}.${toBase64Url(payload)}.${sig}`;
}

class FakeClock {
    constructor(startWallMs = 1_760_000_000_000) {
        this.mono = 1_000;
        this.wall = startWallMs;
        this.nextId = 1;
        this.timers = new Map();
    }

    monotonicMs() {
        return this.mono;
    }

    wallNowMs() {
        return this.wall;
    }

    random() {
        return 0;
    }

    setTimer(fn, delayMs) {
        const id = this.nextId;
        this.nextId += 1;
        this.timers.set(id, { fn, due: this.mono + Math.max(0, delayMs) });
        return id;
    }

    clearTimer(handle) {
        this.timers.delete(handle);
    }

    advance(ms) {
        const target = this.mono + ms;
        while (true) {
            let nextEntry = null;
            let nextId = null;
            for (const [id, entry] of this.timers.entries()) {
                if (entry.due <= target && (nextEntry === null || entry.due < nextEntry.due)) {
                    nextEntry = entry;
                    nextId = id;
                }
            }
            if (nextEntry === null) break;
            this.timers.delete(nextId);
            const delta = nextEntry.due - this.mono;
            this.mono = nextEntry.due;
            this.wall += delta;
            nextEntry.fn();
        }
        const rem = target - this.mono;
        this.mono = target;
        this.wall += rem;
    }
}

function createFakeUniStorage(initialEntries = []) {
    const data = new Map(initialEntries);
    return {
        data,
        facade: {
            getStorageSync(key) {
                return data.has(key) ? data.get(key) : '';
            },
            setStorageSync(key, value) {
                data.set(key, String(value));
            },
            removeStorageSync(key) {
                data.delete(key);
            },
            getStorageInfoSync() {
                return { keys: [...data.keys()] };
            },
        },
    };
}

function createFakeWsTransport() {
    const sockets = [];
    return {
        sockets,
        transport: {
            connect(url, handlers) {
                const record = {
                    url,
                    handlers,
                    sent: [],
                    closed: false,
                    open() {
                        handlers.onOpen();
                    },
                    emitText(obj) {
                        handlers.onText(typeof obj === 'string' ? obj : JSON.stringify(obj));
                    },
                    emitClose(code, reason = '', opened = true) {
                        record.closed = true;
                        handlers.onClose({ code, reason, opened });
                    },
                };
                sockets.push(record);
                return {
                    send(frame) {
                        record.sent.push(frame);
                        const parsed = JSON.parse(frame);
                        if (parsed.type === 'auth') {
                            queueMicrotask(() => {
                                if (!record.closed) {
                                    record.emitText({ type: 'ready' });
                                }
                            });
                        }
                    },
                    close() {
                        record.closed = true;
                    },
                };
            },
        },
    };
}

function makeFakeEngineState() {
    const calls = [];
    const messagesByRoom = new Map([
        [
            CONV_GROUP,
            [
                {
                    id: 'msg-1',
                    seq: 1,
                    sender: 'human:user-alice',
                    created_at: '2026-12-15T10:00:00.000000Z',
                    text: 'Welcome to the group!',
                },
            ],
        ],
    ]);
    const membersByRoom = new Map([
        [
            CONV_GROUP,
            [
                {
                    principal: 'human:user-alice',
                    role: 'manager',
                    joined_at: '2026-12-15T09:00:00.000000Z',
                },
                {
                    principal: 'human:user-bob',
                    role: 'member',
                    joined_at: '2026-12-15T09:05:00.000000Z',
                },
            ],
        ],
    ]);
    const inboxByUser = new Map([
        [
            'user-alice',
            [
                {
                    id: CONV_GROUP,
                    kind: 'group',
                    visibility: 'private',
                    admission: 'managed',
                    created_at: '2026-12-15T09:00:00.000000Z',
                    last_activity_at: '2026-12-15T10:00:00.000000Z',
                    role: 'manager',
                    last_seq: 1,
                    read_seq: 0,
                    unread_count: 1,
                    last_message: {
                        id: 'msg-1',
                        seq: 1,
                        sender: 'human:user-alice',
                        created_at: '2026-12-15T10:00:00.000000Z',
                        text: 'Welcome to the group!',
                    },
                },
                {
                    id: CONV_DM,
                    kind: 'direct',
                    visibility: 'private',
                    admission: 'managed',
                    created_at: '2026-12-15T08:00:00.000000Z',
                    last_activity_at: '2026-12-15T09:30:00.000000Z',
                    role: 'member',
                    last_seq: 0,
                    read_seq: 0,
                    unread_count: 0,
                    peer: 'human:user-bob',
                },
            ],
        ],
    ]);

    let nextMsgNum = 10;
    let rejectTokenOnce = null;

    const http = {
        async request(req) {
            calls.push({
                method: req.method,
                url: req.url,
                body: req.body,
                auth: req.headers.Authorization,
            });
            const token = (req.headers.Authorization || '').replace(/^Bearer\s+/, '');
            if (rejectTokenOnce && token === rejectTokenOnce) {
                rejectTokenOnce = null;
                return {
                    status: 401,
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ error: 'invalid_credential' }),
                };
            }
            const payloadB64 = token.split('.')[1] || '';
            const claims = JSON.parse(
                Buffer.from(
                    payloadB64.replace(/-/g, '+').replace(/_/g, '/'),
                    'base64',
                ).toString('utf8'),
            );

            const pathAndQuery = req.url.replace(/^https?:\/\/[^/]+/, '');
            const [path, qs = ''] = pathAndQuery.split('?');
            const params = {};
            for (const pair of qs.split('&').filter(Boolean)) {
                const [k, v = ''] = pair.split('=');
                params[decodeURIComponent(k)] = decodeURIComponent(v);
            }

            if (req.method === 'GET' && path === '/v1/conversations') {
                return {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        conversations: inboxByUser.get(claims.sub) || [],
                    }),
                };
            }

            const membersMatch = /^\/v1\/conversations\/([^/]+)\/members$/.exec(path);
            if (req.method === 'GET' && membersMatch) {
                const cid = membersMatch[1];
                return {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        members: membersByRoom.get(cid) || [],
                    }),
                };
            }

            const msgMatch = /^\/v1\/conversations\/([^/]+)\/messages$/.exec(path);
            if (req.method === 'GET' && msgMatch) {
                const cid = msgMatch[1];
                const all = (messagesByRoom.get(cid) || []).slice().sort((a, b) => a.seq - b.seq);
                const lastSeq = all.length ? all[all.length - 1].seq : 0;
                let filtered = all;
                if (params.after !== undefined) {
                    const after = Number(params.after);
                    filtered = all.filter((m) => m.seq > after);
                } else if (params.before !== undefined) {
                    const before = Number(params.before);
                    filtered = all.filter((m) => m.seq < before);
                }
                const limit = params.limit ? Number(params.limit) : 50;
                if (params.before !== undefined || (params.after === undefined && params.before === undefined)) {
                    filtered = filtered.slice(-limit);
                } else {
                    filtered = filtered.slice(0, limit);
                }
                return {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        messages: filtered,
                        last_seq: lastSeq,
                    }),
                };
            }

            if (req.method === 'POST' && msgMatch) {
                const cid = msgMatch[1];
                const body = JSON.parse(req.body);
                const list = messagesByRoom.get(cid) || [];
                const nextSeq = (list.length ? list[list.length - 1].seq : 0) + 1;
                nextMsgNum += 1;
                const created = {
                    id: `msg-${nextMsgNum}`,
                    seq: nextSeq,
                    sender: `human:${claims.sub}`,
                    created_at: `2026-12-15T10:00:${String(nextSeq).padStart(2, '0')}.000000Z`,
                    text: body.text,
                    ...(body.reply_to_seq !== undefined ? { reply_to_seq: body.reply_to_seq } : {}),
                    ...(body.mentions !== undefined
                        ? { mentions: body.mentions.map((p) => `${p.kind}:${p.sub}`) }
                        : {}),
                };
                list.push(created);
                messagesByRoom.set(cid, list);
                return {
                    status: 201,
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(created),
                };
            }

            const redactMatch = /^\/v1\/conversations\/([^/]+)\/messages\/(\d+)\/redact$/.exec(path);
            if (req.method === 'POST' && redactMatch) {
                assert.equal(req.body, null, 'redact must send zero-byte body');
                const cid = redactMatch[1];
                const seq = Number(redactMatch[2]);
                const list = messagesByRoom.get(cid) || [];
                const idx = list.findIndex((m) => m.seq === seq);
                const existing = list[idx];
                const tombstone = {
                    id: existing.id,
                    seq: existing.seq,
                    sender: existing.sender,
                    created_at: existing.created_at,
                    redacted_at: '2026-12-15T10:00:10.000000Z',
                };
                list[idx] = tombstone;
                return {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(tombstone),
                };
            }

            const readMatch = /^\/v1\/conversations\/([^/]+)\/read$/.exec(path);
            if (req.method === 'POST' && readMatch) {
                const cid = readMatch[1];
                const body = JSON.parse(req.body);
                const list = messagesByRoom.get(cid) || [];
                const lastSeq = list.length ? list[list.length - 1].seq : 0;
                return {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        read_seq: body.seq,
                        last_seq: lastSeq,
                        unread_count: Math.max(0, lastSeq - body.seq),
                    }),
                };
            }

            const leaveMatch = /^\/v1\/conversations\/([^/]+)\/leave$/.exec(path);
            if (req.method === 'POST' && leaveMatch) {
                assert.equal(req.body, null);
                return { status: 204, headers: {}, body: '' };
            }

            const deleteMatch = /^\/v1\/conversations\/([^/]+)\/delete$/.exec(path);
            if (req.method === 'POST' && deleteMatch) {
                return { status: 204, headers: {}, body: '' };
            }

            return {
                status: 404,
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ error: 'not_found' }),
            };
        },
    };

    return {
        http,
        calls,
        messagesByRoom,
        membersByRoom,
        inboxByUser,
        setRejectTokenOnce(tok) {
            rejectTokenOnce = tok;
        },
    };
}

function makeFakeCoreApi(getActiveUserId, clock) {
    let down = false;
    const calls = [];
    const groups = new Map([
        [
            CONV_GROUP,
            {
                conversation_id: CONV_GROUP,
                name: 'Algorithms Study',
                description: 'Weekly problem sets',
                created_at: '2026-12-15T09:00:00.000000Z',
                caller_role: 'manager',
                member_count: 2,
                active_invite: {
                    code: 'ALGO2026CODE',
                    max_uses: 10,
                    use_count: 2,
                    created_at: '2026-12-15T09:00:00.000000Z',
                },
            },
        ],
    ]);
    const principals = new Map([
        [
            'user-alice',
            { id: 'user-alice', display_name: 'Alice Chen', avatar_url: null, kind: 'human', org: 'CESS' },
        ],
        [
            'user-bob',
            { id: 'user-bob', display_name: 'Bob Li', avatar_url: null, kind: 'human', org: 'Robotics' },
        ],
    ]);

    function guard(op, arg) {
        calls.push({ op, arg, userId: getActiveUserId(), down });
        if (down) {
            const err = new Error('Core service unavailable');
            err.statusCode = 503;
            throw err;
        }
    }

    return {
        calls,
        groups,
        principals,
        setDown(flag) {
            down = flag;
        },
        api: {
            async fetchMessagingToken(opts) {
                guard('fetchMessagingToken', opts);
                const sub = getActiveUserId();
                const nowSec = Math.floor(clock.wallNowMs() / 1000);
                return {
                    token: makeJwt({ sub, nowSec }),
                    token_type: 'messaging+jwt',
                    expires_in: 600,
                    expires_at: new Date((nowSec + 600) * 1000).toISOString(),
                    app_id: 'campusly',
                    issuer: 'campusly-core-local',
                    principal: { kind: 'human', sub },
                    http_base_url: 'http://127.0.0.1:28094',
                    ws_url: 'ws://127.0.0.1:28096/v1/ws',
                };
            },
            async openDirectMessage(peerUserId) {
                guard('openDirectMessage', peerUserId);
                return {
                    conversation_id: CONV_DM,
                    kind: 'direct',
                    peer: principals.get(peerUserId),
                };
            },
            async createMessagingGroup(input) {
                guard('createMessagingGroup', input);
                const cid = '44444444-4444-4444-8444-444444444444';
                const created = {
                    conversation_id: cid,
                    name: input.name,
                    description: input.description || '',
                    created_at: '2026-12-15T10:10:00.000000Z',
                };
                groups.set(cid, {
                    ...created,
                    caller_role: 'manager',
                    member_count: 1,
                    active_invite: null,
                });
                return created;
            },
            async resolveMessagingGroups(conversationIds) {
                guard('resolveMessagingGroups', conversationIds);
                const out = [];
                for (const cid of conversationIds) {
                    const g = groups.get(cid);
                    if (g) {
                        out.push({
                            conversation_id: g.conversation_id,
                            name: g.name,
                            description: g.description,
                            created_at: g.created_at,
                        });
                    }
                }
                return { groups: out };
            },
            async getMessagingGroupDetail(conversationId) {
                guard('getMessagingGroupDetail', conversationId);
                const g = groups.get(conversationId);
                if (!g) {
                    const err = new Error('Not found');
                    err.statusCode = 404;
                    throw err;
                }
                return g;
            },
            async deleteMessagingGroup(conversationId) {
                guard('deleteMessagingGroup', conversationId);
                if (!groups.has(conversationId)) {
                    const err = new Error('Not found');
                    err.statusCode = 404;
                    throw err;
                }
                groups.delete(conversationId);
            },
            async setMessagingGroupMemberRole(conversationId, userId, role) {
                guard('setMessagingGroupMemberRole', { conversationId, userId, role });
            },
            async createMessagingGroupInvite(conversationId, maxUses) {
                guard('createMessagingGroupInvite', { conversationId, maxUses });
                return {
                    code: 'NEWCODE12345',
                    max_uses: maxUses ?? null,
                    use_count: 0,
                    created_at: '2026-12-15T10:15:00.000000Z',
                };
            },
            async revokeMessagingGroupInvite(conversationId) {
                guard('revokeMessagingGroupInvite', conversationId);
            },
            async getMessagingInvitePreview(code) {
                guard('getMessagingInvitePreview', code);
                if (code !== 'ALGO2026CODE') {
                    const err = new Error('Not found');
                    err.statusCode = 404;
                    throw err;
                }
                return {
                    code: 'ALGO2026CODE',
                    conversation_id: null,
                    group_name: 'Algorithms Study',
                    description: 'Weekly problem sets',
                    member_count: 2,
                    manager_names: ['Alice Chen'],
                    already_member: false,
                };
            },
            async redeemMessagingInvite(code) {
                guard('redeemMessagingInvite', code);
                return {
                    conversation_id: CONV_GROUP,
                    name: 'Algorithms Study',
                    description: 'Weekly problem sets',
                    already_member: false,
                };
            },
            async resolveMessagingPrincipals(ids) {
                guard('resolveMessagingPrincipals', ids);
                const out = [];
                for (const id of ids) {
                    const p = principals.get(id);
                    if (p) out.push(p);
                }
                return { principals: out };
            },
            async searchMessagingPrincipals(query, limit, excludeSelf) {
                guard('searchMessagingPrincipals', { query, limit, excludeSelf });
                return {
                    principals: [...principals.values()].filter((p) =>
                        p.display_name.toLowerCase().includes(query.toLowerCase()),
                    ),
                };
            },
        },
    };
}

test('chat.config.ts defaults CHAT_DATA_SOURCE to mock cleanly under CJS social-harness', () => {
    assert.equal(CHAT_DATA_SOURCE, 'mock');
});

test('extractInviteCode parses raw codes and hash-router invite URLs without new URL()', () => {
    assert.equal(extractInviteCode('ALGO2026CODE'), 'ALGO2026CODE');
    assert.equal(
        extractInviteCode('#/modules/chat/pages/join?token=ALGO2026CODE'),
        'ALGO2026CODE',
    );
    assert.equal(
        extractInviteCode('https://ncams.tech/#/modules/chat/pages/join?token=ALGO-2026&from=share'),
        'ALGO-2026',
    );
    assert.equal(extractInviteCode('   '), '');
});

test('epoch-fenced tokenProvider blocks cross-account post-logout flush and logout sweeps cold cursors', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage([
        [`${CURSOR_STORAGE_PREFIX}user-alice:${CONV_COLD}`, '77'],
        [`${CURSOR_STORAGE_PREFIX}user-bob:${CONV_GROUP}`, '5'],
        [`${CHAT_CACHE_KEY_PREFIX}user-bob`, '{"groups":{},"principals":{}}'],
    ]);
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    let activeUser = { id: 'user-alice', name: 'Alice Chen' };
    let accessToken = 'core-token-alice';
    const core = makeFakeCoreApi(() => activeUser.id, clock);

    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => accessToken,
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    // Warm up Alice's session and enter room
    await repo.listConversations();
    await repo.getRoom(CONV_GROUP);
    await repo.enterRoom(CONV_GROUP);
    ws.sockets[0].open();
    await new Promise((r) => setImmediate(r));

    // Queue a debounced read mark on ReadSeqSyncer and force the cached token to be rejected on flush
    await repo.markRead(CONV_GROUP);
    const aliceTokenUsed = engine.calls[engine.calls.length - 1].auth.replace(/^Bearer\s+/, '');
    engine.setRejectTokenOnce(aliceTokenUsed);

    const tokenCallsBeforeLogout = core.calls.filter((c) => c.op === 'fetchMessagingToken').length;
    assert.equal(tokenCallsBeforeLogout, 1);

    // Logout Alice and immediately log in Bob (simulating rapid account switch during ReadSeqSyncer stop flush)
    accessToken = null;
    activeUser = { id: null, name: null };
    notifyAuthSessionChange({ type: 'logout', prevUserId: 'user-alice', nextUserId: null });

    // Storage sweep must be synchronous on logout, clearing cold-reload cursors + metadata cache
    assert.equal(storage.data.has(`${CURSOR_STORAGE_PREFIX}user-alice:${CONV_COLD}`), false);
    assert.equal(storage.data.has(`${CHAT_CACHE_KEY_PREFIX}user-alice`), false);
    assert.equal(storage.data.get(`${CURSOR_STORAGE_PREFIX}user-bob:${CONV_GROUP}`), '5');
    assert.equal(storage.data.has(`${CHAT_CACHE_KEY_PREFIX}user-bob`), true);

    // Immediately switch to Bob while Alice's old session dispose/ReadSeqSyncer stop settles
    accessToken = 'core-token-bob';
    activeUser = { id: 'user-bob', name: 'Bob Li' };
    notifyAuthSessionChange({ type: 'login', prevUserId: null, nextUserId: 'user-bob' });

    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    // Verify the stop-time POST /read actually fired (and was rejected with 401), proving
    // the epoch fence was exercised rather than skipped!
    const readFlushCalls = engine.calls.filter(
        (c) => c.method === 'POST' && c.url.endsWith(`/v1/conversations/${CONV_GROUP}/read`),
    );
    assert.equal(
        readFlushCalls.length,
        1,
        'stop-time ReadSeqSyncer flush must actually attempt POST /read',
    );

    // Alice's disposed session MUST NOT have minted a token under Bob's credentials!
    const tokenCallsAfterSwitch = core.calls.filter((c) => c.op === 'fetchMessagingToken');
    assert.equal(
        tokenCallsAfterSwitch.length,
        1,
        'post-logout ReadSeqSyncer flush must never mint a token for the next logged-in user',
    );

    await repo.dispose();
});

test('Core-outage degraded continuity: Engine messaging succeeds with zero Core calls and errors are never negative-cached', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    const activeUser = { id: 'user-alice', name: 'Alice Chen' };
    const core = makeFakeCoreApi(() => activeUser.id, clock);

    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => 'core-token-alice',
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    // 1. Prime session & cache while Core is healthy
    const initialInbox = await repo.listConversations();
    assert.equal(initialInbox.find((c) => c.id === CONV_GROUP).title, 'Algorithms Study');
    assert.equal(initialInbox.find((c) => c.id === CONV_DM).title, 'Bob Li');

    // Add an older message seq=1 and newer seq=2 so loadOlderMessages has data
    engine.messagesByRoom.set(CONV_GROUP, [
        {
            id: 'msg-1',
            seq: 1,
            sender: 'human:user-alice',
            created_at: '2026-12-15T10:00:00.000000Z',
            text: 'First message',
        },
        {
            id: 'msg-2',
            seq: 2,
            sender: 'human:user-bob',
            created_at: '2026-12-15T10:00:05.000000Z',
            text: 'Second message',
        },
    ]);

    // 2. Flip Core into complete outage!
    core.setDown(true);
    const coreCallCountAtOutageStart = core.calls.length;

    const events = [];
    const unsub = repo.subscribe((ev) => events.push(ev));

    // getRoom succeeds with cached names and ZERO Core calls
    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.conversation.title, 'Algorithms Study');
    assert.equal(room.messages.length, 2);
    assert.equal(room.messages[1].senderName, 'Bob Li');
    assert.equal(core.calls.length, coreCallCountAtOutageStart, 'cached getRoom makes 0 Core calls');

    // enterRoom opens live WS with ZERO Core calls
    await repo.enterRoom(CONV_GROUP);
    ws.sockets[0].open();
    await new Promise((r) => setImmediate(r));
    assert.equal(core.calls.length, coreCallCountAtOutageStart, 'enterRoom makes 0 Core calls');

    // sendMessage succeeds with ZERO Core calls
    const sent = await repo.sendMessage({
        conversationId: CONV_GROUP,
        text: 'Hello during Core outage',
    });
    assert.equal(sent.seq, 3);
    assert.equal(core.calls.length, coreCallCountAtOutageStart, 'sendMessage makes 0 Core calls');

    // Live WS hint for a message from Bob succeeds with ZERO Core calls
    engine.messagesByRoom.get(CONV_GROUP).push({
        id: 'msg-4',
        seq: 4,
        sender: 'human:user-bob',
        created_at: '2026-12-15T10:00:09.000000Z',
        text: 'Live WS message during outage',
    });
    ws.sockets[0].emitText({
        type: 'hint',
        hint: {
            schema_version: 1,
            event_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            event_type: 'message.created.v1',
            app: 'campusly',
            conversation_id: CONV_GROUP,
            seq: 4,
            created_at: '2026-12-15T10:00:09.000000Z',
        },
    });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.ok(
        events.some((ev) => ev.type === 'message' && ev.message.id === 'msg-4'),
        'live WS hint must deliver new message during Core outage',
    );
    assert.equal(core.calls.length, coreCallCountAtOutageStart, 'live WS delivery makes 0 Core calls');

    // markRead flushes through ReadSeqSyncer with ZERO Core calls
    await repo.markRead(CONV_GROUP);
    clock.advance(600);
    await new Promise((r) => setImmediate(r));
    assert.ok(
        engine.calls.some((c) => c.method === 'POST' && c.url.endsWith(`/v1/conversations/${CONV_GROUP}/read`)),
    );
    assert.equal(core.calls.length, coreCallCountAtOutageStart, 'markRead makes 0 Core calls');

    // recallMessage succeeds with ZERO Core calls
    const recalled = await repo.recallMessage(CONV_GROUP, sent.id);
    assert.equal(recalled.recalled, true);
    assert.equal(recalled.text, '');
    assert.ok(recalled.redactedAt);
    assert.equal(core.calls.length, coreCallCountAtOutageStart, 'recallMessage makes 0 Core calls');

    // loadOlderMessages succeeds with ZERO Core calls
    const older = await repo.loadOlderMessages(CONV_GROUP, 3);
    assert.equal(older.length, 2);
    assert.equal(older[0].seq, 1);
    assert.equal(core.calls.length, coreCallCountAtOutageStart, 'loadOlderMessages makes 0 Core calls');

    // New uncached DM during Core outage degrades to 'Member' and NEVER negative-caches
    const CONV_DM_NEW = '55555555-5555-4555-8555-555555555555';
    engine.inboxByUser.get('user-alice').push({
        id: CONV_DM_NEW,
        kind: 'direct',
        visibility: 'private',
        admission: 'managed',
        created_at: '2026-12-15T10:01:00.000000Z',
        last_activity_at: '2026-12-15T10:01:00.000000Z',
        role: 'member',
        last_seq: 0,
        read_seq: 0,
        unread_count: 0,
        peer: 'human:user-charlie',
    });
    const degradedInbox = await repo.listConversations();
    assert.equal(
        degradedInbox.find((c) => c.id === CONV_DM_NEW).title,
        'Member',
        'Core outage falls back to Member',
    );

    // 3. Restore Core: Charlie (present) resolves to real name; deactivated user (omitted from 200) negative-caches as 'Former member' for 5m
    core.setDown(false);
    core.principals.set('user-charlie', {
        id: 'user-charlie',
        display_name: 'Charlie Wu',
        avatar_url: null,
        kind: 'human',
        org: null,
    });
    const CONV_DM_GONE = '66666666-6666-4666-8666-666666666666';
    engine.inboxByUser.get('user-alice').push({
        id: CONV_DM_GONE,
        kind: 'direct',
        visibility: 'private',
        admission: 'managed',
        created_at: '2026-12-15T10:02:00.000000Z',
        last_activity_at: '2026-12-15T10:02:00.000000Z',
        role: 'member',
        last_seq: 0,
        read_seq: 0,
        unread_count: 0,
        peer: 'human:user-deactivated',
    });

    const recoveredInbox = await repo.listConversations();
    assert.equal(recoveredInbox.find((c) => c.id === CONV_DM_NEW).title, 'Charlie Wu');
    assert.equal(recoveredInbox.find((c) => c.id === CONV_DM_GONE).title, 'Former member');

    // Second listConversations within 5m must not re-query Core for the negative-cached deactivated user
    const resolveCallsBefore = core.calls.filter((c) => c.op === 'resolveMessagingPrincipals').length;
    const cachedAgain = await repo.listConversations();
    assert.equal(cachedAgain.find((c) => c.id === CONV_DM_GONE).title, 'Former member');
    assert.equal(
        core.calls.filter((c) => c.op === 'resolveMessagingPrincipals').length,
        resolveCallsBefore,
    );

    unsub();
    await repo.dispose();
});

test('reply_to_seq, human-only @mentions, recallMessage, and live WS tombstone updates work end-to-end', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    const activeUser = { id: 'user-alice', name: 'Alice Chen' };
    const core = makeFakeCoreApi(() => activeUser.id, clock);

    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => 'core-token-alice',
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    const events = [];
    repo.subscribe((ev) => events.push(ev));

    await repo.getRoom(CONV_GROUP);
    await repo.enterRoom(CONV_GROUP);
    ws.sockets[0].open();
    await new Promise((r) => setImmediate(r));

    const sent = await repo.sendMessage({
        conversationId: CONV_GROUP,
        text: 'Hey @Bob Li and @assistant please review this!',
        replyToId: 'msg-1',
    });
    assert.equal(sent.replyToId, 'msg-1');
    assert.deepEqual(sent.mentions, ['Bob Li']);

    const sendCall = engine.calls.find(
        (c) => c.method === 'POST' && c.url.endsWith(`/v1/conversations/${CONV_GROUP}/messages`),
    );
    const sendBody = JSON.parse(sendCall.body);
    assert.equal(sendBody.reply_to_seq, 1);
    assert.deepEqual(sendBody.mentions, [{ kind: 'human', sub: 'user-bob' }]);

    // Simulate remote redaction of seq 1 arriving via WS message.redacted.v1 hint
    const roomMsgs = engine.messagesByRoom.get(CONV_GROUP);
    roomMsgs[0] = {
        id: 'msg-1',
        seq: 1,
        sender: 'human:user-alice',
        created_at: '2026-12-15T10:00:00.000000Z',
        redacted_at: '2026-12-15T10:00:12.000000Z',
    };
    ws.sockets[0].emitText({
        type: 'hint',
        hint: {
            schema_version: 1,
            event_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
            event_type: 'message.redacted.v1',
            app: 'campusly',
            conversation_id: CONV_GROUP,
            seq: 1,
            created_at: '2026-12-15T10:00:12.000000Z',
        },
    });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    const recalledEvent = events.find(
        (ev) => ev.type === 'message-recalled' && ev.message.id === 'msg-1',
    );
    assert.ok(recalledEvent, 'live message.redacted.v1 hint must emit message-recalled');
    assert.equal(recalledEvent.message.recalled, true);
    assert.equal(recalledEvent.message.text, '');
    assert.equal(recalledEvent.message.redactedAt, '2026-12-15T10:00:12.000000Z');

    await repo.dispose();
});

test('deleteGroup routes exclusively through Core and never invokes Engine deleteGroup; group lifecycle APIs match ADR', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    const activeUser = { id: 'user-alice', name: 'Alice Chen' };
    const core = makeFakeCoreApi(() => activeUser.id, clock);

    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => 'core-token-alice',
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    // createGroup sends client_key
    const created = await repo.createGroup({
        name: 'New Study Group',
        description: 'Exam prep',
        activityIds: [],
    });
    assert.equal(created.title, 'New Study Group');
    const createCall = core.calls.find((c) => c.op === 'createMessagingGroup');
    assert.ok(createCall.arg.client_key && createCall.arg.client_key.startsWith('grp'));

    // getGroupDetail combines Engine members + Core detail + invite fields
    const detail = await repo.getGroupDetail(CONV_GROUP);
    assert.equal(detail.group.name, 'Algorithms Study');
    assert.equal(detail.group.inviteToken, 'ALGO2026CODE');
    assert.equal(detail.group.inviteMaxUses, 10);
    assert.equal(detail.group.inviteUseCount, 2);
    assert.equal(detail.group.members.length, 2);

    // getInvitePreview parses URL and returns preview
    const preview = await repo.getInvitePreview('#/modules/chat/pages/join?token=ALGO2026CODE');
    assert.equal(preview.groupName, 'Algorithms Study');
    assert.equal(preview.token, 'ALGO2026CODE');

    // deleteGroup routes through Core and NEVER calls Engine /delete
    await repo.enterRoom(CONV_GROUP);
    await repo.deleteGroup(CONV_GROUP);
    assert.ok(
        core.calls.some((c) => c.op === 'deleteMessagingGroup' && c.arg === CONV_GROUP),
        'deleteGroup must call Core DELETE /messaging/groups/{cid}',
    );
    assert.equal(
        engine.calls.some((c) => c.url.endsWith('/delete')),
        false,
        'ApiChatRepository must NEVER call Engine deleteGroup',
    );

    // Second deleteGroup treats 404 as already cleaned up
    await repo.deleteGroup(CONV_GROUP);

    await repo.dispose();
});

test('auth.store.ts login and logout notify session-lifecycle bus synchronously with prev/next user IDs', async () => {
    const events = [];
    const { load: loadAuth } = harness({
        '@/app/core/services/webpushr.service': { rememberWebpushrUser() {} },
        '@/app/core/services/pending-verification.service': {
            clearPendingVerification() {},
            getPendingVerificationStatus: () => ({ hasRecord: false }),
        },
        '@/app/core/services/president-shortcut.service': { removePresidentShortcut() {} },
        '@/app/core/services/storage.service': {
            getStorageValue: () => null,
            setStorageValue() {},
            removeStorageValue() {},
        },
        '@/app/data/api/auth.api': {
            loginRequest: async ({ email }) => ({
                access_token: makeJwt({ sub: email === 'alice@nuist.edu.cn' ? 'user-alice' : 'user-bob' }),
                refresh_token: 'refresh-tok',
                token_type: 'bearer',
            }),
            meRequest: async () => ({ id: 'user-alice', name: 'Alice' }),
            registerStudentRequest: async () => ({ message: 'ok' }),
            resendVerificationRequest: async () => ({ message: 'ok' }),
            verifyEmailRequest: async () => ({ message: 'ok' }),
            forgotPasswordRequest: async () => ({ message: 'ok' }),
            resetPasswordRequest: async () => ({ message: 'ok' }),
        },
    });

    const lifecycle = loadAuth('app/core/services/session-lifecycle.service.ts');
    const { useAuthStore } = loadAuth('app/store/auth.store.ts');
    const unsub = lifecycle.onAuthSessionChange((evt) => events.push(evt));

    const store = useAuthStore();
    const epoch0 = lifecycle.currentAuthEpoch();

    await store.login('alice@nuist.edu.cn', 'pw');
    assert.equal(lifecycle.currentAuthEpoch(), epoch0 + 1);
    assert.equal(events[0].type, 'login');
    assert.equal(events[0].prevUserId, null);
    assert.equal(events[0].nextUserId, 'user-alice');

    store.logout();
    assert.equal(lifecycle.currentAuthEpoch(), epoch0 + 2);
    assert.equal(events[1].type, 'logout');
    assert.equal(events[1].prevUserId, 'user-alice');
    assert.equal(events[1].nextUserId, null);

    unsub();
});

test('getRoom before enterRoom seeds RoomSyncer with zero full-history replay and preserves enriched sender names and tombstones', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();
    engine.messagesByRoom.set(CONV_GROUP, [
        {
            id: 'm-1',
            seq: 1,
            sender: 'human:user-bob',
            created_at: '2026-12-15T10:00:01.000000Z',
            text: 'First message',
        },
        {
            id: 'm-2',
            seq: 2,
            sender: 'human:user-bob',
            created_at: '2026-12-15T10:00:02.000000Z',
            redacted_at: '2026-12-15T10:00:05.000000Z',
        },
    ]);

    const activeUser = { id: 'user-alice', name: 'Alice Chen' };
    const core = makeFakeCoreApi(() => activeUser.id, clock);
    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => 'core-token-alice',
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    const events = [];
    repo.subscribe((ev) => events.push(ev));

    // Correct call order: getRoom() seeds messages/cursor BEFORE enterRoom()
    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.messages.length, 2);
    assert.equal(room.messages[0].senderName, 'Bob Li');
    assert.equal(room.messages[1].recalled, true);

    await repo.enterRoom(CONV_GROUP);
    ws.sockets[0].open();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    const replayedMessages = events.filter((ev) => ev.type === 'message');
    assert.equal(replayedMessages.length, 0, 'seeded enterRoom must not replay prior history');

    // Re-calling getRoom() while room is active must preserve enriched names and tombstones
    const roomAgain = await repo.getRoom(CONV_GROUP);
    assert.equal(roomAgain.messages[0].senderName, 'Bob Li');
    assert.equal(roomAgain.messages[1].recalled, true);

    // Ref-counted enterRoom/exitRoom: second enter + first exit keeps syncer open; second exit closes it
    await repo.enterRoom(CONV_GROUP);
    await repo.exitRoom(CONV_GROUP);
    assert.equal(ws.sockets[0].closed, false, 'first exit with refCount=2 must keep socket alive');
    await repo.exitRoom(CONV_GROUP);
    assert.equal(ws.sockets[0].closed, true, 'final exit at refCount=0 must stop syncer');

    await repo.dispose();
});

test('fenced Core 401 triggers single refreshAccessToken within same epoch, preserves stable clientKey, and enriches loadOlderMessages', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    const activeUser = { id: 'user-alice', name: 'Alice Chen' };
    let coreAccess = 'expired-core-token';
    const core = makeFakeCoreApi(() => activeUser.id, clock);
    let refreshCount = 0;

    const baseFetch = core.api.fetchMessagingToken.bind(core.api);
    core.api.fetchMessagingToken = async (opts) => {
        if (coreAccess === 'expired-core-token') {
            const err = new Error('Unauthorized');
            err.statusCode = 401;
            throw err;
        }
        return baseFetch(opts);
    };

    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => coreAccess,
        refreshCoreAccessToken: async () => {
            refreshCount += 1;
            coreAccess = 'fresh-core-token';
            return coreAccess;
        },
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    // 1. Cold start with expired Core token refreshes once within the same epoch and succeeds
    const list = await repo.listConversations();
    assert.equal(refreshCount, 1);
    assert.ok(list.length >= 1);

    // 2. createGroup forwards caller-supplied stable clientKey across retries
    let failFirstCreate = true;
    const attemptedCreateKeys = [];
    const baseCreateGroup = core.api.createMessagingGroup.bind(core.api);
    core.api.createMessagingGroup = async (body) => {
        attemptedCreateKeys.push(body.client_key);
        if (failFirstCreate) {
            failFirstCreate = false;
            const err = new Error('Gateway Timeout');
            err.statusCode = 504;
            throw err;
        }
        return baseCreateGroup(body);
    };
    await assert.rejects(
        repo.createGroup({
            name: 'Retryable Group',
            description: 'Stable key test',
            activityIds: [],
            clientKey: 'grp-stable-intent-123',
        }),
        /Gateway Timeout/,
    );
    const created = await repo.createGroup({
        name: 'Retryable Group',
        description: 'Stable key test',
        activityIds: [],
        clientKey: 'grp-stable-intent-123',
    });
    assert.equal(created.title, 'Retryable Group');
    assert.deepEqual(
        attemptedCreateKeys,
        ['grp-stable-intent-123', 'grp-stable-intent-123'],
        'retry must send identical client_key to Core',
    );

    // 3. loadOlderMessages enriches previously uncached older senders
    engine.messagesByRoom.set(CONV_GROUP, [
        {
            id: 'old-1',
            seq: 1,
            sender: 'human:user-bob',
            created_at: '2026-12-15T09:00:00.000000Z',
            text: 'Older history message',
        },
        {
            id: 'new-2',
            seq: 2,
            sender: 'human:user-alice',
            created_at: '2026-12-15T10:00:00.000000Z',
            text: 'Latest message',
        },
    ]);
    const older = await repo.loadOlderMessages(CONV_GROUP, 2);
    assert.equal(older.length, 1);
    assert.equal(older[0].senderName, 'Bob Li');

    await repo.dispose();
});

test('failed enterRoom rolls back ref count so retry plus single exitRoom stops the syncer; invalid Core refresh invokes onSessionInvalid', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    const activeUser = { id: 'user-alice', name: 'Alice Chen' };
    const core = makeFakeCoreApi(() => activeUser.id, clock);
    let failToken = true;
    const baseFetch = core.api.fetchMessagingToken.bind(core.api);
    core.api.fetchMessagingToken = async (opts) => {
        if (failToken) {
            const err = new Error('Messaging unavailable');
            err.statusCode = 503;
            throw err;
        }
        return baseFetch(opts);
    };

    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => 'core-token-alice',
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    // Two concurrent failed enterRoom attempts must both roll back their ref counts
    const [r1, r2] = await Promise.allSettled([
        repo.enterRoom(CONV_GROUP),
        repo.enterRoom(CONV_GROUP),
    ]);
    assert.equal(r1.status, 'rejected');
    assert.equal(r2.status, 'rejected');
    assert.equal(ws.sockets.length, 0);

    // Retry succeeds, repeated getRoom does not add refs, and a single exitRoom closes the WS
    failToken = false;
    await repo.getRoom(CONV_GROUP);
    await repo.enterRoom(CONV_GROUP);
    assert.equal(ws.sockets.length, 1);
    ws.sockets[0].open();
    await new Promise((r) => setImmediate(r));
    await repo.getRoom(CONV_GROUP);
    await repo.exitRoom(CONV_GROUP);
    assert.equal(
        ws.sockets[0].closed,
        true,
        'single exitRoom after failed enterRoom + retry must close WebSocket cleanly',
    );
    await repo.dispose();

    // Invalid Core refresh (401) within same epoch triggers onSessionInvalid; transient 503 does not
    let invalidatedCount = 0;
    let refreshMode = 'transient';
    const core2 = makeFakeCoreApi(() => activeUser.id, clock);
    core2.api.fetchMessagingToken = async () => {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    };
    const repo2 = new ApiChatRepository({
        coreApi: core2.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => activeUser,
        getAccessToken: () => 'expired-core-token',
        refreshCoreAccessToken: async () => {
            const err = new Error(refreshMode === 'invalid' ? 'Refresh revoked' : 'Network down');
            err.statusCode = refreshMode === 'invalid' ? 401 : 0;
            throw err;
        },
        onSessionInvalid: () => {
            invalidatedCount += 1;
        },
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    await assert.rejects(repo2.listConversations(), /Network down/);
    assert.equal(invalidatedCount, 0, 'transient refresh failure must not invalidate session');

    refreshMode = 'invalid';
    await assert.rejects(repo2.listConversations(), /Refresh revoked/);
    assert.equal(invalidatedCount, 1, '401 refresh rejection in same epoch must invalidate session');

    await repo2.dispose();
});

test('parses AI engine message.metadata into AssistantReply and emits @assistant agent mentions when agent is a member', async () => {
    const parsed = parseAssistantMetadata(
        {
            v: 1,
            outcome: 'answer',
            headline: 'Answer',
            body: 'Bring a laptop with Python 3.',
            sources: [
                { label: 'From the activity page', activityId: 101 },
                { label: 'Chandra · 22 Dec', messageId: 'msg-1' },
                { label: '', activityId: 999 },
            ],
            suggestions: [
                { label: 'Code Sprint 2026', message: 'What is the venue for Code Sprint 2026?' },
            ],
            topic: 'laptop',
            activityId: 101,
        },
        'fallback text',
    );
    assert.deepEqual(parsed, {
        outcome: 'answer',
        headline: 'Answer',
        body: 'Bring a laptop with Python 3.',
        sources: [
            { label: 'From the activity page', activityId: 101 },
            { label: 'Chandra · 22 Dec', messageId: 'msg-1' },
        ],
        suggestions: [
            { label: 'Code Sprint 2026', message: 'What is the venue for Code Sprint 2026?' },
        ],
        topic: 'laptop',
        activityId: 101,
    });
    assert.equal(parseAssistantMetadata({ outcome: 'unknown' }, 'fallback'), undefined);
    assert.equal(parseAssistantMetadata(null, 'fallback'), undefined);

    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const ws = createFakeWsTransport();
    const core = makeFakeCoreApi(() => 'user-alice', clock);
    const engine = makeFakeEngineState();

    engine.membersByRoom.set(CONV_GROUP, [
        { principal: 'human:user-alice', role: 'manager', joined_at: '2026-12-22T09:00:00.000000Z' },
        {
            principal: 'agent:org-cess-assistant',
            role: 'member',
            joined_at: '2026-12-22T09:00:00.000000Z',
        },
    ]);
    engine.messagesByRoom.set(CONV_GROUP, [
        {
            id: 'msg-q1',
            seq: 1,
            sender: 'human:user-alice',
            created_at: '2026-12-22T09:01:00.000000Z',
            text: '@assistant do we need a laptop?',
            mentions: ['agent:org-cess-assistant'],
        },
        {
            id: 'msg-a1',
            seq: 2,
            sender: 'agent:org-cess-assistant',
            created_at: '2026-12-22T09:01:02.000000Z',
            text: 'Yes — bring a laptop with Python 3.',
            reply_to_seq: 1,
            metadata: {
                v: 1,
                outcome: 'answer',
                headline: 'Answer',
                body: 'Yes — bring a laptop with Python 3.',
                sources: [{ label: 'From the activity page', activityId: 101 }],
                suggestions: [],
                topic: 'laptop',
                activityId: 101,
            },
        },
    ]);

    const repo = new ApiChatRepository({
        coreApi: core.api,
        uniRuntime: storage.facade,
        httpTransport: engine.http,
        wsTransport: ws.transport,
        clock,
        getViewer: () => ({ id: 'user-alice', name: 'Alice' }),
        getAccessToken: () => 'core-token-alice',
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.messages.length, 2);
    assert.equal(room.messages[1].senderKind, 'agent');
    assert.equal(room.messages[1].replyToId, 'msg-q1');
    assert.deepEqual(room.messages[1].assistant, {
        outcome: 'answer',
        headline: 'Answer',
        body: 'Yes — bring a laptop with Python 3.',
        sources: [{ label: 'From the activity page', activityId: 101 }],
        suggestions: [],
        topic: 'laptop',
        activityId: 101,
    });

    // Sending @assistant in a room with an agent member sends { kind: 'agent', sub }
    const sent = await repo.sendMessage({
        conversationId: CONV_GROUP,
        text: 'Hey @assistant when does registration close?',
    });
    assert.deepEqual(sent.mentions, ['Assistant']);
    const lastSend = engine.calls
        .filter((r) => r.method === 'POST' && r.url.endsWith(`/v1/conversations/${CONV_GROUP}/messages`))
        .pop();
    const lastSendBody = JSON.parse(lastSend.body);
    assert.deepEqual(lastSendBody.mentions, [{ kind: 'agent', sub: 'org-cess-assistant' }]);

    await repo.dispose();
});
