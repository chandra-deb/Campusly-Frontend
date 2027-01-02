import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load } = harness();
const { CHAT_DATA_SOURCE } = load('modules/chat/data/chat.config.ts');
const { ApiChatRepository, extractInviteCode, groupAssistantDisplayName, parseAssistantMetadata } = load(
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

const ASSISTANT_OPS = new Set([
    'getAssistantSettings',
    'updateAssistantSettings',
    'listAssistantKnowledge',
    'createAssistantKnowledge',
    'updateAssistantKnowledge',
    'deleteAssistantKnowledge',
    'listAssistantEscalations',
    'dismissAssistantEscalation',
    'resolveAssistantConflict',
    'listAssistantEligibleActivities',
    'enableGroupAssistant',
    'linkGroupActivity',
    'unlinkGroupActivity',
    'getGroupViewerStatuses',
    'getActivityGroups',
    'listAssistantLedGroups',
    'draftAssistantReply',
]);

function isAssistantCall(call) {
    return ASSISTANT_OPS.has(call.op);
}

function httpError(statusCode, data) {
    const err = new Error(
        data && typeof data === 'object' && typeof data.error === 'string'
            ? data.error
            : `HTTP ${statusCode}`,
    );
    err.statusCode = statusCode;
    err.data = data;
    return err;
}

function makeFakeCoreApi(getActiveUserId, clock) {
    let down = false;
    const calls = [];
    const assistantSettingsByGroup = new Map();
    const assistantKnowledge = [];
    const assistantEscalationsByGroup = new Map();
    const assistantErrors = new Map();
    let nextKnowledgeId = 1000;
    let nextResolveResponse = null;
    let nextDraftResponse = null;
    const ledGroups = [
        {
            group_id: 'grp-algorithms',
            conversation_id: CONV_GROUP,
            name: 'Algorithms Study',
            org_id: 12,
            org_name: 'CESS',
            activity_ids: [101],
        },
    ];
    const assistantCalls = [];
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
                org_id: 12,
                org_name: 'CESS',
                assistant_enabled: true,
                agent_sub: 'org-12-assistant',
                linked_activities: [],
            },
        ],
    ]);
    const eligibleActivities = [
        {
            id: 101,
            org_id: 12,
            org_name: 'CESS',
            title: 'Code Sprint 2026',
            description: 'Bring a laptop with Python 3.12+.',
            status: 'PUBLISHED',
            start_date: '2026-12-26T09:00:00Z',
            end_date: '2026-12-26T17:00:00Z',
            registration_close: '2026-12-24T23:59:00Z',
            venue: 'Engineering Hall B201',
            registration_mode: 'individual',
        },
        {
            id: 103,
            org_id: 13,
            org_name: 'Campus Debate Society',
            title: 'Debate Cup',
            description: 'Campus debate tournament.',
            status: 'PUBLISHED',
            start_date: '2026-12-29T09:00:00Z',
            end_date: '2026-12-29T17:00:00Z',
            registration_close: '2026-12-27T23:59:00Z',
            venue: 'Sports Hall',
            registration_mode: 'team',
        },
    ];
    const viewerStatusesByGroup = new Map([
        [
            CONV_GROUP,
            [
                {
                    activity_id: 101,
                    title: 'Code Sprint 2026',
                    kind: 'registered',
                    label: 'Registered',
                    detail: 'You are registered for this activity',
                },
            ],
        ],
    ]);
    const activityGroupsByActivity = new Map([
        [
            101,
            {
                activity_id: 101,
                activity_title: 'Code Sprint 2026',
                groups: [
                    {
                        conversation_id: CONV_GROUP,
                        name: 'Algorithms Study',
                        description: 'Weekly problem sets',
                        member_count: 2,
                        assistant_enabled: true,
                    },
                ],
            },
        ],
    ]);

    function linkedSummaryFromEligible(activity) {
        return {
            id: activity.id,
            org_id: activity.org_id,
            title: activity.title,
            status: activity.status,
            start_date: activity.start_date,
            end_date: activity.end_date,
            registration_close: activity.registration_close,
            venue: activity.venue,
            registration_mode: activity.registration_mode,
        };
    }
    const principals = new Map([
        [
            'user-alice',
            { id: 'user-alice', display_name: 'Radha', avatar_url: null, kind: 'human', org: 'CESS' },
        ],
        [
            'user-bob',
            { id: 'user-bob', display_name: 'Krishna Roy', avatar_url: null, kind: 'human', org: 'Robotics' },
        ],
    ]);

    function guard(op, arg) {
        const call = { op, arg, userId: getActiveUserId(), down };
        calls.push(call);
        if (isAssistantCall(call)) assistantCalls.push(call);
        if (down) {
            const err = new Error('Core service unavailable');
            err.statusCode = 503;
            err.data = { error: 'service_unavailable' };
            throw err;
        }
        if (isAssistantCall(call)) {
            const forced = assistantErrors.get(op) ?? assistantErrors.get('*');
            if (forced) {
                throw httpError(forced.statusCode, forced.data ?? null);
            }
        }
    }

    function assistantSettingsFor(conversationId) {
        let settings = assistantSettingsByGroup.get(conversationId);
        if (!settings) {
            settings = {
                group_id: conversationId,
                mode: 'auto',
                paused_until: null,
                is_paused: false,
            };
            assistantSettingsByGroup.set(conversationId, settings);
        }
        return settings;
    }

    function toWireKnowledgeItem(item) {
        return JSON.parse(JSON.stringify(item));
    }

    return {
        calls,
        assistantCalls,
        groups,
        principals,
        assistantKnowledge,
        assistantSettingsByGroup,
        assistantEscalationsByGroup,
        eligibleActivities,
        viewerStatusesByGroup,
        activityGroupsByActivity,
        ledGroups,
        setDown(flag) {
            down = flag;
        },
        setDraftReplyResponse(response) {
            nextDraftResponse = response;
        },
        setAssistantError(op, statusCode, data = null) {
            assistantErrors.set(op, { statusCode, data });
        },
        clearAssistantError(op) {
            if (op) assistantErrors.delete(op);
            else assistantErrors.clear();
        },
        setResolveConflictResponse(response) {
            nextResolveResponse = response;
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
                const selectedActivities = (input.activity_ids ?? [])
                    .map((aid) => eligibleActivities.find((a) => a.id === aid))
                    .filter(Boolean);
                const orgId =
                    input.org_id ?? (selectedActivities[0]?.org_id ?? null);
                const assistantEnabled = input.enable_assistant === true;
                const created = {
                    conversation_id: cid,
                    name: input.name,
                    description: input.description || '',
                    created_at: '2026-12-15T10:10:00.000000Z',
                    active_invite: null,
                    org_id: orgId,
                    assistant_enabled: assistantEnabled,
                    agent_sub: assistantEnabled && orgId ? `org-${orgId}-assistant` : null,
                    assistant_synced: assistantEnabled,
                };
                groups.set(cid, {
                    ...created,
                    caller_role: 'manager',
                    member_count: 1,
                    linked_activities: selectedActivities.map(linkedSummaryFromEligible),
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
                    manager_names: ['Radha'],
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
            async getAssistantSettings(conversationId) {
                guard('getAssistantSettings', conversationId);
                return JSON.parse(JSON.stringify(assistantSettingsFor(conversationId)));
            },
            async updateAssistantSettings(conversationId, input) {
                guard('updateAssistantSettings', { conversationId, input });
                const settings = assistantSettingsFor(conversationId);
                if (input.mode !== undefined) {
                    settings.mode = input.mode;
                }
                if (input.paused_until !== undefined) {
                    settings.paused_until = input.paused_until;
                    settings.is_paused =
                        input.paused_until !== null &&
                        Date.parse(input.paused_until) > clock.wallNowMs();
                }
                return JSON.parse(JSON.stringify(settings));
            },
            async listAssistantKnowledge(conversationId, query = {}) {
                guard('listAssistantKnowledge', { conversationId, query });
                const limit = query.limit ?? 100;
                const cursor = query.cursor;
                const filtered = assistantKnowledge
                    .filter((item) => item.group_id === conversationId)
                    .filter((item) =>
                        query.source_message_id
                            ? item.source_message_id === query.source_message_id
                            : true,
                    )
                    .filter((item) =>
                        query.activity_id !== undefined
                            ? item.activity_id === query.activity_id
                            : true,
                    )
                    .filter((item) =>
                        query.status !== undefined ? item.status === query.status : true,
                    )
                    .sort((a, b) => a.id - b.id)
                    .filter((item) => (cursor !== undefined ? item.id > cursor : true));
                const page = filtered.slice(0, limit);
                const nextCursor =
                    filtered.length > limit ? page[page.length - 1].id : null;
                return {
                    items: page.map(toWireKnowledgeItem),
                    next_cursor: nextCursor,
                };
            },
            async createAssistantKnowledge(conversationId, input) {
                guard('createAssistantKnowledge', { conversationId, input });
                const nowIso = new Date(clock.wallNowMs()).toISOString();
                const item = {
                    id: nextKnowledgeId,
                    org_id: 'org-cess',
                    group_id: conversationId,
                    activity_id:
                        input.activity_id !== undefined ? input.activity_id : null,
                    topic: input.topic,
                    statement: input.statement,
                    status: input.status ?? 'answer',
                    source_kind: 'manual',
                    source_message_id: null,
                    source_seq: null,
                    author_sub: getActiveUserId(),
                    stated_at: nowIso,
                    created_at: nowIso,
                };
                nextKnowledgeId += 1;
                assistantKnowledge.push(item);
                return toWireKnowledgeItem(item);
            },
            async updateAssistantKnowledge(conversationId, itemId, input) {
                guard('updateAssistantKnowledge', { conversationId, itemId, input });
                const idx = assistantKnowledge.findIndex(
                    (item) =>
                        item.id === Number(itemId) && item.group_id === conversationId,
                );
                if (idx === -1) {
                    throw httpError(404, { error: 'knowledge_not_found' });
                }
                const old = assistantKnowledge[idx];
                const nowIso = new Date(clock.wallNowMs()).toISOString();
                const replacement = {
                    ...old,
                    id: nextKnowledgeId,
                    topic: input.topic !== undefined ? input.topic : old.topic,
                    statement:
                        input.statement !== undefined ? input.statement : old.statement,
                    status: input.status !== undefined ? input.status : old.status,
                    activity_id:
                        input.activity_id !== undefined
                            ? input.activity_id
                            : old.activity_id,
                    source_kind: 'manual',
                    source_message_id: null,
                    source_seq: null,
                    author_sub: getActiveUserId(),
                    stated_at: nowIso,
                    created_at: nowIso,
                };
                nextKnowledgeId += 1;
                assistantKnowledge.splice(idx, 1, replacement);
                return {
                    item: toWireKnowledgeItem(replacement),
                    superseded_item_id: Number(itemId),
                    closed_conflict_ids: [],
                };
            },
            async deleteAssistantKnowledge(conversationId, itemId) {
                guard('deleteAssistantKnowledge', { conversationId, itemId });
                const idx = assistantKnowledge.findIndex(
                    (item) =>
                        item.id === Number(itemId) && item.group_id === conversationId,
                );
                if (idx === -1) {
                    throw httpError(404, { error: 'knowledge_not_found' });
                }
                assistantKnowledge.splice(idx, 1);
            },
            async listAssistantEscalations(conversationId, query = {}) {
                guard('listAssistantEscalations', { conversationId, query });
                const stored = assistantEscalationsByGroup.get(conversationId);
                return JSON.parse(
                    JSON.stringify(
                        stored ?? {
                            questions: [],
                            conflicts: [],
                        },
                    ),
                );
            },
            async dismissAssistantEscalation(conversationId, escalationId) {
                guard('dismissAssistantEscalation', { conversationId, escalationId });
                return {
                    id: Number(escalationId),
                    group_id: conversationId,
                    kind: 'question',
                    status: 'closed',
                    closed_reason: 'dismissed',
                    closed_at: new Date(clock.wallNowMs()).toISOString(),
                    closed_by: getActiveUserId(),
                };
            },
            async resolveAssistantConflict(conversationId, conflictId, input) {
                guard('resolveAssistantConflict', { conversationId, conflictId, input });
                if (nextResolveResponse) {
                    const response = nextResolveResponse;
                    nextResolveResponse = null;
                    return JSON.parse(JSON.stringify(response));
                }
                const nowIso = new Date(clock.wallNowMs()).toISOString();
                return {
                    conflict_id: Number(conflictId),
                    group_id: conversationId,
                    status: 'closed',
                    closed_reason: 'resolved',
                    closed_at: nowIso,
                    closed_by: getActiveUserId(),
                    resolution:
                        input.action === 'choose_item'
                            ? {
                                  action: 'choose_item',
                                  winning_item_id: input.winning_item_id,
                                  superseded_item_ids: [],
                                  removed_item_ids: [],
                                  unchanged_foreign_item_ids: [],
                              }
                            : {
                                  action: 'confirm_core',
                                  removed_item_ids: [],
                                  unchanged_foreign_item_ids: [],
                              },
                    clarification_suggestion:
                        input.action === 'choose_item'
                            ? 'Quick update on venue: Room B201'
                            : 'Quick update on venue: Innovation Hall B201',
                    closed_related_conflict_ids: [],
                };
            },
            async listAssistantEligibleActivities() {
                guard('listAssistantEligibleActivities');
                return {
                    activities: JSON.parse(JSON.stringify(eligibleActivities)),
                };
            },
            async enableGroupAssistant(conversationId, input) {
                guard('enableGroupAssistant', { conversationId, input });
                const g = groups.get(conversationId);
                if (!g) throw httpError(404, { error: 'group_not_found' });
                const selectedIds = input.activity_ids ?? [];
                const selectedActivities = selectedIds
                    .map((aid) => eligibleActivities.find((a) => a.id === aid))
                    .filter(Boolean);
                const orgId =
                    input.org_id ??
                    g.org_id ??
                    selectedActivities[0]?.org_id ??
                    12;
                const linked = Array.isArray(g.linked_activities)
                    ? [...g.linked_activities]
                    : [];
                for (const activity of selectedActivities) {
                    if (!linked.some((item) => item.id === activity.id)) {
                        linked.push(linkedSummaryFromEligible(activity));
                    }
                }
                g.org_id = orgId;
                g.org_name = g.org_name ?? 'CESS';
                g.assistant_enabled = true;
                g.agent_sub = `org-${orgId}-assistant`;
                g.linked_activities = linked;
                return {
                    conversation_id: conversationId,
                    group_id: `grp-${conversationId}`,
                    org_id: orgId,
                    assistant_enabled: true,
                    agent_sub: g.agent_sub,
                    assistant_synced: true,
                    linked_activities: JSON.parse(JSON.stringify(linked)),
                };
            },
            async linkGroupActivity(conversationId, input) {
                guard('linkGroupActivity', { conversationId, input });
                const g = groups.get(conversationId);
                if (!g) throw httpError(404, { error: 'group_not_found' });
                const activity = eligibleActivities.find(
                    (item) => item.id === input.activity_id,
                );
                if (!activity) throw httpError(404, { error: 'activity_not_found' });
                if (
                    g.org_id !== undefined &&
                    g.org_id !== null &&
                    g.org_id !== activity.org_id
                ) {
                    throw httpError(409, {
                        error: 'Conflict Error',
                        message: 'Cannot link an activity from a different organization',
                    });
                }
                g.org_id = g.org_id ?? activity.org_id;
                g.org_name = g.org_name ?? activity.org_name;
                const linked = Array.isArray(g.linked_activities)
                    ? [...g.linked_activities]
                    : [];
                if (!linked.some((item) => item.id === activity.id)) {
                    linked.push(linkedSummaryFromEligible(activity));
                }
                g.linked_activities = linked;
                return {
                    conversation_id: conversationId,
                    org_id: g.org_id,
                    linked_activities: JSON.parse(JSON.stringify(linked)),
                };
            },
            async unlinkGroupActivity(conversationId, activityId) {
                guard('unlinkGroupActivity', { conversationId, activityId });
                const g = groups.get(conversationId);
                if (!g) throw httpError(404, { error: 'group_not_found' });
                g.linked_activities = (g.linked_activities ?? []).filter(
                    (item) => item.id !== activityId,
                );
            },
            async getGroupViewerStatuses(conversationId) {
                guard('getGroupViewerStatuses', conversationId);
                return {
                    conversation_id: conversationId,
                    statuses: JSON.parse(
                        JSON.stringify(viewerStatusesByGroup.get(conversationId) ?? []),
                    ),
                };
            },
            async getActivityGroups(activityId) {
                guard('getActivityGroups', activityId);
                const entry = activityGroupsByActivity.get(activityId);
                if (!entry) throw httpError(404, { error: 'not_found' });
                return JSON.parse(JSON.stringify(entry));
            },
            async listAssistantLedGroups() {
                guard('listAssistantLedGroups');
                return { groups: JSON.parse(JSON.stringify(ledGroups)) };
            },
            async draftAssistantReply(input) {
                guard('draftAssistantReply', input);
                if (nextDraftResponse) {
                    const response = nextDraftResponse;
                    nextDraftResponse = null;
                    return JSON.parse(JSON.stringify(response));
                }
                return {
                    outcome: 'answer',
                    draft_text: 'Yes — Java submissions are fine for Code Sprint 2026.',
                    note: null,
                    source_label: 'Chandra · 13 Dec · Code Sprint 2026',
                    sources: [
                        {
                            kind: 'knowledge',
                            label: 'Chandra · 13 Dec · Code Sprint 2026',
                            activity_id: 101,
                            group_id: 'grp-algorithms',
                        },
                    ],
                    topic: 'submission language',
                    activity_id: 101,
                    can_save_to_knowledge: false,
                    save_targets: JSON.parse(JSON.stringify(ledGroups)),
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

    let activeUser = { id: 'user-alice', name: 'Radha' };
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

    // Warm up Radha's session and enter room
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

    // Logout Radha and immediately log in Krishna Roy (simulating rapid account switch during ReadSeqSyncer stop flush)
    accessToken = null;
    activeUser = { id: null, name: null };
    notifyAuthSessionChange({ type: 'logout', prevUserId: 'user-alice', nextUserId: null });

    // Storage sweep must be synchronous on logout, clearing cold-reload cursors + metadata cache
    assert.equal(storage.data.has(`${CURSOR_STORAGE_PREFIX}user-alice:${CONV_COLD}`), false);
    assert.equal(storage.data.has(`${CHAT_CACHE_KEY_PREFIX}user-alice`), false);
    assert.equal(storage.data.get(`${CURSOR_STORAGE_PREFIX}user-bob:${CONV_GROUP}`), '5');
    assert.equal(storage.data.has(`${CHAT_CACHE_KEY_PREFIX}user-bob`), true);

    // Immediately switch to Krishna Roy while Radha's old session dispose/ReadSeqSyncer stop settles
    accessToken = 'core-token-bob';
    activeUser = { id: 'user-bob', name: 'Krishna Roy' };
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

    // Radha's disposed session MUST NOT have minted a token under Krishna Roy's credentials!
    const tokenCallsAfterSwitch = core.calls.filter((c) => c.op === 'fetchMessagingToken');
    assert.equal(
        tokenCallsAfterSwitch.length,
        1,
        'post-logout ReadSeqSyncer flush must never mint a token for the next logged-in user',
    );

    await repo.dispose();
});

test('Core-outage degraded continuity: Engine messaging succeeds with zero blocking messaging Core calls and errors are never negative-cached', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    const activeUser = { id: 'user-alice', name: 'Radha' };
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
    assert.equal(initialInbox.find((c) => c.id === CONV_DM).title, 'Krishna Roy');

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
    const nonAssistantCoreCallCount = () =>
        core.calls.filter((call) => !isAssistantCall(call)).length;
    const coreCallCountAtOutageStart = nonAssistantCoreCallCount();

    const events = [];
    const unsub = repo.subscribe((ev) => events.push(ev));

    // getRoom succeeds with cached names. Assistant hydration fails soft (503):
    // only one bounded, best-effort Core group-detail probe is made; messaging endpoints are not called.
    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.conversation.title, 'Algorithms Study');
    assert.equal(room.messages.length, 2);
    assert.equal(room.messages[1].senderName, 'Krishna Roy');
    assert.equal(room.assistantUnavailable, true);
    assert.equal(
        nonAssistantCoreCallCount(),
        coreCallCountAtOutageStart + 1,
        'cached getRoom makes only one best-effort group-detail probe while Core is down',
    );
    const coreCallCountAfterGetRoom = nonAssistantCoreCallCount();

    // enterRoom opens live WS with ZERO additional Core calls
    await repo.enterRoom(CONV_GROUP);
    ws.sockets[0].open();
    await new Promise((r) => setImmediate(r));
    assert.equal(nonAssistantCoreCallCount(), coreCallCountAfterGetRoom, 'enterRoom makes 0 Core calls');

    // sendMessage succeeds with ZERO Core calls
    const sent = await repo.sendMessage({
        conversationId: CONV_GROUP,
        text: 'Hello during Core outage',
    });
    assert.equal(sent.seq, 3);
    assert.equal(nonAssistantCoreCallCount(), coreCallCountAfterGetRoom, 'sendMessage makes 0 Core calls');

    // Live WS hint for a message from Krishna Roy succeeds with ZERO Core calls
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
    assert.equal(nonAssistantCoreCallCount(), coreCallCountAfterGetRoom, 'live WS delivery makes 0 Core calls');

    // markRead flushes through ReadSeqSyncer with ZERO Core calls
    await repo.markRead(CONV_GROUP);
    clock.advance(600);
    await new Promise((r) => setImmediate(r));
    assert.ok(
        engine.calls.some((c) => c.method === 'POST' && c.url.endsWith(`/v1/conversations/${CONV_GROUP}/read`)),
    );
    assert.equal(nonAssistantCoreCallCount(), coreCallCountAfterGetRoom, 'markRead makes 0 Core calls');

    // recallMessage succeeds with ZERO Core calls
    const recalled = await repo.recallMessage(CONV_GROUP, sent.id);
    assert.equal(recalled.recalled, true);
    assert.equal(recalled.text, '');
    assert.ok(recalled.redactedAt);
    assert.equal(nonAssistantCoreCallCount(), coreCallCountAfterGetRoom, 'recallMessage makes 0 Core calls');

    // loadOlderMessages succeeds with ZERO Core calls
    const older = await repo.loadOlderMessages(CONV_GROUP, 3);
    assert.equal(older.length, 2);
    assert.equal(older[0].seq, 1);
    assert.equal(nonAssistantCoreCallCount(), coreCallCountAfterGetRoom, 'loadOlderMessages makes 0 Core calls');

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

    const activeUser = { id: 'user-alice', name: 'Radha' };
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
        text: 'Hey @Krishna Roy and @assistant please review this!',
        replyToId: 'msg-1',
    });
    assert.equal(sent.replyToId, 'msg-1');
    assert.deepEqual(sent.mentions, ['Krishna Roy']);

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

    const activeUser = { id: 'user-alice', name: 'Radha' };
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
            meRequest: async () => ({ id: 'user-alice', name: 'Radha' }),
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

    const activeUser = { id: 'user-alice', name: 'Radha' };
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
    assert.equal(room.messages[0].senderName, 'Krishna Roy');
    assert.equal(room.messages[1].recalled, true);

    await repo.enterRoom(CONV_GROUP);
    ws.sockets[0].open();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    const replayedMessages = events.filter((ev) => ev.type === 'message');
    assert.equal(replayedMessages.length, 0, 'seeded enterRoom must not replay prior history');

    // Re-calling getRoom() while room is active must preserve enriched names and tombstones
    const roomAgain = await repo.getRoom(CONV_GROUP);
    assert.equal(roomAgain.messages[0].senderName, 'Krishna Roy');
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

    const activeUser = { id: 'user-alice', name: 'Radha' };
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
    assert.equal(older[0].senderName, 'Krishna Roy');

    await repo.dispose();
});

test('failed enterRoom rolls back ref count so retry plus single exitRoom stops the syncer; invalid Core refresh invokes onSessionInvalid', async () => {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();

    const activeUser = { id: 'user-alice', name: 'Radha' };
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

test('parses AI engine message.metadata into AssistantReply and resolves @assistant/@Maya agent mentions for Maya', async () => {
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
    assert.equal(groupAssistantDisplayName(''), 'Maya');
    assert.equal(groupAssistantDisplayName(null), 'Maya');
    assert.equal(groupAssistantDisplayName('Assistant'), 'Maya');
    assert.equal(groupAssistantDisplayName('Campusly Assistant'), 'Maya');
    assert.equal(groupAssistantDisplayName('Maya'), 'Maya');
    assert.equal(groupAssistantDisplayName('Nova'), 'Nova');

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
        getViewer: () => ({ id: 'user-alice', name: 'Radha' }),
        getAccessToken: () => 'core-token-alice',
        subscribeAuthSessionChange: onAuthSessionChange,
        getCurrentAuthEpoch: currentAuthEpoch,
    });

    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.messages.length, 2);
    assert.equal(room.messages[1].senderKind, 'agent');
    assert.equal(room.messages[1].senderName, 'Maya');
    assert.equal(room.messages[1].replyToId, 'msg-q1');
    assert.deepEqual(room.messages[0].mentions, ['Maya']);
    const members = room.group?.members ?? [];
    assert.equal(members.find((member) => member.isAgent)?.name, 'Maya');
    assert.deepEqual(room.messages[1].assistant, {
        outcome: 'answer',
        headline: 'Answer',
        body: 'Yes — bring a laptop with Python 3.',
        sources: [{ label: 'From the activity page', activityId: 101 }],
        suggestions: [],
        topic: 'laptop',
        activityId: 101,
    });

    // Sending @assistant or @Maya in a room with an agent member sends { kind: 'agent', sub }
    const sent = await repo.sendMessage({
        conversationId: CONV_GROUP,
        text: 'Hey @assistant when does registration close?',
    });
    assert.deepEqual(sent.mentions, ['Maya']);
    const lastSend = engine.calls
        .filter((r) => r.method === 'POST' && r.url.endsWith(`/v1/conversations/${CONV_GROUP}/messages`))
        .pop();
    const lastSendBody = JSON.parse(lastSend.body);
    assert.deepEqual(lastSendBody.mentions, [{ kind: 'agent', sub: 'org-cess-assistant' }]);

    const sentMaya = await repo.sendMessage({
        conversationId: CONV_GROUP,
        text: 'Thanks @Maya!',
    });
    assert.deepEqual(sentMaya.mentions, ['Maya']);
    const mayaSend = engine.calls
        .filter((r) => r.method === 'POST' && r.url.endsWith(`/v1/conversations/${CONV_GROUP}/messages`))
        .pop();
    assert.deepEqual(JSON.parse(mayaSend.body).mentions, [
        { kind: 'agent', sub: 'org-cess-assistant' },
    ]);

    await repo.dispose();
});

test('maps human org_notice metadata to orgNotice and ignores agent or redacted messages', async () => {
    const { engine, repo } = createApiRepoFixture();
    engine.membersByRoom.set(CONV_GROUP, [
        { principal: 'human:user-alice', role: 'manager', joined_at: '2026-12-26T09:00:00.000000Z' },
    ]);
    engine.messagesByRoom.set(CONV_GROUP, [
        {
            id: 'msg-notice',
            seq: 1,
            sender: 'human:user-alice',
            created_at: '2026-12-26T09:01:00.000000Z',
            text: '**Venue Change**\n\nMeet in Innovation Hall B201.',
            metadata: {
                v: 1,
                kind: 'org_notice',
                skipKnowledgeExtraction: true,
                orgId: 12,
                orgName: 'CESS',
                title: 'Venue Change',
                proposalId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
            },
        },
        {
            id: 'msg-plain',
            seq: 2,
            sender: 'human:user-alice',
            created_at: '2026-12-26T09:02:00.000000Z',
            text: 'Plain update',
            metadata: { v: 1, kind: 'other', orgId: 12, orgName: 'CESS' },
        },
        {
            id: 'msg-agent-notice',
            seq: 3,
            sender: 'agent:org-cess-assistant',
            created_at: '2026-12-26T09:03:00.000000Z',
            text: 'Agent text',
            metadata: { v: 1, kind: 'org_notice', orgId: 12, orgName: 'CESS' },
        },
        {
            id: 'msg-redacted-notice',
            seq: 4,
            sender: 'human:user-alice',
            created_at: '2026-12-26T09:04:00.000000Z',
            redacted_at: '2026-12-26T09:05:00.000000Z',
            text: '',
            metadata: { v: 1, kind: 'org_notice', orgId: 12, orgName: 'CESS' },
        },
    ]);

    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.messages.length, 4);
    assert.deepEqual(room.messages[0].orgNotice, {
        orgId: 12,
        orgName: 'CESS',
        title: 'Venue Change',
        proposalId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    });
    assert.equal(room.messages[1].orgNotice, undefined);
    assert.equal(room.messages[2].orgNotice, undefined, 'agent messages never get human org_notice badges');
    assert.equal(room.messages[3].recalled, true);
    assert.equal(room.messages[3].orgNotice, undefined, 'redacted messages drop org_notice metadata');

    await repo.dispose();
});

function createApiRepoFixture(options = {}) {
    const clock = new FakeClock();
    const storage = createFakeUniStorage();
    const engine = makeFakeEngineState();
    const ws = createFakeWsTransport();
    const activeUser = { id: 'user-alice', name: 'Radha' };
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
        ...options,
    });
    return { clock, storage, engine, ws, activeUser, core, repo };
}

function makeWireKnowledgeItem(overrides = {}) {
    return {
        id: 1,
        org_id: 'org-cess',
        group_id: CONV_GROUP,
        activity_id: 101,
        topic: 'laptop',
        statement: 'Bring a laptop with Python 3.12+ installed.',
        status: 'answer',
        source_kind: 'chat',
        source_message_id: null,
        source_seq: null,
        author_sub: 'user-alice',
        stated_at: '2026-12-22T10:00:00Z',
        created_at: '2026-12-22T10:00:01Z',
        ...overrides,
    };
}

test('M2 settings: reads mode/pause, converts pauseMinutes to UTC ISO, clears pause and degrades on 503', async () => {
    const { clock, core, repo } = createApiRepoFixture();
    core.assistantSettingsByGroup.set(CONV_GROUP, {
        group_id: 'grp-code-sprint',
        mode: 'mention_only',
        paused_until: null,
        is_paused: false,
    });

    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.conversation.assistantMode, 'mention_only');
    assert.equal(room.conversation.assistantPaused, false);
    assert.equal(room.group.assistant.mode, 'mention_only');
    assert.equal(room.assistantUnavailable, false);
    assert.ok(core.calls.some((c) => c.op === 'getAssistantSettings' && c.arg === CONV_GROUP));

    const events = [];
    repo.subscribe((ev) => events.push(ev));

    await repo.updateAssistantSettings(CONV_GROUP, { pauseMinutes: 60 });
    const pauseCall = core.calls
        .filter((c) => c.op === 'updateAssistantSettings')
        .pop();
    const expectedUntil = new Date(clock.wallNowMs() + 60 * 60_000).toISOString();
    assert.deepEqual(pauseCall.arg.input, { paused_until: expectedUntil });
    assert.equal('pauseMinutes' in pauseCall.arg.input, false);
    const pausedRoom = await repo.getRoom(CONV_GROUP);
    assert.equal(pausedRoom.conversation.assistantPaused, true);
    assert.equal(pausedRoom.group.assistant.pausedUntil, expectedUntil);
    assert.ok(
        events.some(
            (ev) => ev.type === 'conversation-changed' && ev.conversationId === CONV_GROUP,
        ),
    );

    await repo.updateAssistantSettings(CONV_GROUP, { pausedUntil: null });
    const resumeCall = core.calls
        .filter((c) => c.op === 'updateAssistantSettings')
        .pop();
    assert.deepEqual(resumeCall.arg.input, { paused_until: null });
    const resumedRoom = await repo.getRoom(CONV_GROUP);
    assert.equal(resumedRoom.conversation.assistantPaused, false);

    await repo.updateAssistantSettings(CONV_GROUP, { mode: 'auto' });
    const modeCall = core.calls
        .filter((c) => c.op === 'updateAssistantSettings')
        .pop();
    assert.deepEqual(modeCall.arg.input, { mode: 'auto' });

    core.setAssistantError('getAssistantSettings', 503, { error: 'service_unavailable' });
    core.setAssistantError('listAssistantKnowledge', 503, { error: 'service_unavailable' });
    core.setAssistantError('listAssistantEscalations', 503, { error: 'service_unavailable' });
    const degradedRoom = await repo.getRoom(CONV_GROUP);
    assert.equal(degradedRoom.messages.length > 0, true);
    assert.equal(degradedRoom.assistantUnavailable, true);
    assert.deepEqual(degradedRoom.knowledge, []);
    const degradedDetail = await repo.getGroupDetail(CONV_GROUP);
    assert.equal(degradedDetail.group.name, 'Algorithms Study');
    assert.equal(degradedDetail.assistantUnavailable, true);
    assert.deepEqual(degradedDetail.knowledge, []);
    assert.deepEqual(degradedDetail.openQuestions, []);
    assert.deepEqual(degradedDetail.conflicts, []);
    await repo.dispose();
});

test('M2 knowledge: paginates next_cursor, creates/edits/deletes manual items and only loads room knowledge for leaders', async () => {
    const { core, engine, repo } = createApiRepoFixture();
    for (let i = 0; i < 205; i += 1) {
        core.assistantKnowledge.push(
            makeWireKnowledgeItem({
                id: i + 1,
                topic: `topic-${i + 1}`,
                statement: `Statement ${i + 1}`,
                source_kind: i % 2 === 0 ? 'chat' : 'manual',
                source_message_id: i % 2 === 0 ? `msg-src-${i + 1}` : null,
                source_seq: i % 2 === 0 ? i + 1 : null,
            }),
        );
    }

    const room = await repo.getRoom(CONV_GROUP);
    const listCalls = core.calls.filter(
        (c) => c.op === 'listAssistantKnowledge' && c.arg.conversationId === CONV_GROUP,
    );
    assert.equal(listCalls.length, 2, 'leader knowledge list follows next_cursor');
    assert.equal(listCalls[0].arg.query.limit, 200);
    assert.equal(listCalls[0].arg.query.cursor, undefined);
    assert.equal(listCalls[1].arg.query.cursor, 200);
    assert.equal(room.knowledge.length, 205);
    assert.equal(room.knowledge[0].authorName, 'Radha');
    assert.equal(room.knowledge[0].sourceKind, 'chat');
    assert.equal(room.knowledge[0].sourceMessageId, 'msg-src-1');
    assert.equal(room.knowledge[1].sourceKind, 'manual');

    const events = [];
    repo.subscribe((ev) => events.push(ev));
    await repo.addKnowledge(CONV_GROUP, {
        topic: 'parking',
        statement: 'Free parking is available at Lot C.',
        status: 'answer',
        activityId: 101,
    });
    const createCall = core.calls
        .filter((c) => c.op === 'createAssistantKnowledge')
        .pop();
    assert.deepEqual(createCall.arg.input, {
        topic: 'parking',
        statement: 'Free parking is available at Lot C.',
        status: 'answer',
        activity_id: 101,
    });
    assert.equal('author_sub' in createCall.arg.input, false);
    assert.ok(events.some((ev) => ev.type === 'conversation-changed'));
    const created = core.assistantKnowledge.find((item) => item.topic === 'parking');
    assert.ok(created);

    await repo.updateKnowledge(CONV_GROUP, String(created.id), {
        topic: 'parking',
        statement: 'Free parking is available at Lot D.',
        status: 'pending',
        activityId: null,
    });
    const patchCall = core.calls
        .filter((c) => c.op === 'updateAssistantKnowledge')
        .pop();
    assert.equal(patchCall.arg.itemId, String(created.id));
    assert.deepEqual(patchCall.arg.input, {
        topic: 'parking',
        statement: 'Free parking is available at Lot D.',
        status: 'pending',
        activity_id: null,
    });
    const replacement = core.assistantKnowledge.find(
        (item) => item.statement === 'Free parking is available at Lot D.',
    );
    assert.ok(replacement);
    assert.notEqual(replacement.id, created.id, 'edit supersedes with a new item id');
    assert.equal(
        core.assistantKnowledge.some((item) => item.id === created.id),
        false,
    );
    const detailAfterEdit = await repo.getGroupDetail(CONV_GROUP);
    const editedItem = detailAfterEdit.knowledge.find(
        (item) => item.id === String(replacement.id),
    );
    assert.ok(editedItem);
    assert.equal(editedItem.topic, 'parking');
    assert.equal(editedItem.status, 'pending');
    assert.equal(editedItem.sourceKind, 'manual');
    assert.equal(editedItem.activityId, undefined);
    assert.equal(
        detailAfterEdit.knowledge.some((item) => item.id === String(created.id)),
        false,
    );

    await repo.removeKnowledge(CONV_GROUP, String(replacement.id));
    const deleteCall = core.calls
        .filter((c) => c.op === 'deleteAssistantKnowledge')
        .pop();
    assert.equal(deleteCall.arg.itemId, String(replacement.id));
    assert.equal(
        core.assistantKnowledge.some((item) => item.id === replacement.id),
        false,
    );

    // Non-leader conversation: GET settings is allowed, but no knowledge/escalation calls.
    const CONV_MEMBER = '77777777-7777-4777-8777-777777777777';
    engine.membersByRoom.set(CONV_MEMBER, [
        {
            principal: 'human:user-alice',
            role: 'member',
            joined_at: '2026-12-15T09:00:00.000000Z',
        },
        {
            principal: 'human:user-bob',
            role: 'member',
            joined_at: '2026-12-15T09:00:00.000000Z',
        },
    ]);
    engine.messagesByRoom.set(CONV_MEMBER, []);
    core.groups.set(CONV_MEMBER, {
        conversation_id: CONV_MEMBER,
        name: 'Watching Group',
        description: 'Members only',
        created_at: '2026-12-15T09:00:00.000000Z',
        caller_role: 'member',
        member_count: 2,
        active_invite: null,
    });

    const memberRoom = await repo.getRoom(CONV_MEMBER);
    assert.equal(memberRoom.conversation.isLeader, false);
    assert.deepEqual(memberRoom.knowledge, []);
    assert.equal(
        core.calls.some(
            (c) =>
                c.op === 'listAssistantKnowledge' &&
                c.arg.conversationId === CONV_MEMBER,
        ),
        false,
        'non-leaders must never call assistant knowledge',
    );
    const memberDetail = await repo.getGroupDetail(CONV_MEMBER);
    assert.deepEqual(memberDetail.knowledge, []);
    assert.deepEqual(memberDetail.openQuestions, []);
    assert.deepEqual(memberDetail.conflicts, []);
    assert.equal(
        core.calls.some(
            (c) =>
                (c.op === 'listAssistantKnowledge' ||
                    c.op === 'listAssistantEscalations') &&
                c.arg.conversationId === CONV_MEMBER,
        ),
        false,
        'non-leaders must never call knowledge or escalations',
    );
    await repo.dispose();
});

test('M2 escalations: separates questions/conflicts, resolves principals, redacts sibling items and dismisses', async () => {
    const { core, engine, repo } = createApiRepoFixture();
    core.principals.set('user-charlie', {
        id: 'user-charlie',
        display_name: 'Charlie Wu',
        avatar_url: null,
        kind: 'human',
        org: 'CESS',
    });
    const QUESTION_MSG_ID = '550e8400-e29b-41d4-a716-446655440010';
    engine.messagesByRoom.get(CONV_GROUP).push(
        {
            id: QUESTION_MSG_ID,
            seq: 2,
            sender: 'human:user-charlie',
            created_at: '2026-12-22T11:00:00.000000Z',
            text: 'Will there be food at the sprint?',
        },
        {
            id: 'msg-local-conflict',
            seq: 3,
            sender: 'human:user-alice',
            created_at: '2026-12-22T11:05:00.000000Z',
            text: 'Room B201',
        },
    );
    core.assistantKnowledge.push(
        makeWireKnowledgeItem({
            id: 4,
            topic: 'venue',
            statement: 'Room B201',
            author_sub: 'user-alice',
            source_message_id: 'msg-local-conflict',
            source_seq: 3,
        }),
    );
    core.assistantEscalationsByGroup.set(CONV_GROUP, {
        questions: [
            {
                id: 10,
                group_id: 'grp-code-sprint',
                kind: 'question',
                status: 'open',
                message_id: QUESTION_MSG_ID,
                message_seq: 2,
                asker_sub: 'user-charlie',
                activity_id: 101,
                topic: 'food',
                closed_reason: null,
                closed_by: null,
                created_at: '2026-12-22T11:00:00Z',
                closed_at: null,
            },
            {
                id: 11,
                group_id: 'grp-code-sprint',
                kind: 'question',
                status: 'open',
                message_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                message_seq: 16,
                asker_sub: 'user-ghost',
                activity_id: 101,
                topic: 'java eligibility',
                closed_reason: null,
                closed_by: null,
                created_at: '2026-12-22T11:01:00Z',
                closed_at: null,
            },
        ],
        conflicts: [
            {
                id: 12,
                group_id: 'grp-code-sprint',
                kind: 'conflict',
                conflict_type: 'leader_vs_leader',
                status: 'open',
                message_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                message_seq: 22,
                activity_id: 101,
                topic: 'venue',
                knowledge_item_ids: [4, 5],
                items: [
                    {
                        id: 4,
                        group_id: 'grp-code-sprint',
                        is_local: true,
                        activity_id: 101,
                        topic: 'venue',
                        statement: 'Room B201',
                        status: 'answer',
                        is_active: true,
                        source_kind: 'chat',
                        source_message_id: 'msg-local-conflict',
                        source_seq: 3,
                        author_sub: 'user-alice',
                        stated_at: '2026-12-22T09:00:00Z',
                    },
                    {
                        id: 5,
                        group_id: 'grp-cess-members',
                        is_local: false,
                        activity_id: 101,
                        topic: 'venue',
                        statement: 'Main Auditorium A101',
                        status: 'answer',
                        is_active: true,
                        source_kind: 'chat',
                        source_message_id: null,
                        source_seq: null,
                        author_sub: 'user-bob',
                        stated_at: '2026-12-22T09:30:00Z',
                    },
                    {
                        id: 6,
                        group_id: 'grp-cess-members',
                        is_local: false,
                        activity_id: 101,
                        topic: 'venue',
                        statement: 'Room C303',
                        status: 'answer',
                        is_active: true,
                        source_kind: 'chat',
                        source_message_id: null,
                        source_seq: null,
                        author_sub: 'user-unknown-foreign',
                        stated_at: '2026-12-22T09:40:00Z',
                    },
                ],
                conflict_details: {
                    summary: 'Room B201 vs Main Auditorium A101',
                    leader_quote: 'Main Auditorium A101',
                    leader_message_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                    leader_name: 'Krishna Roy',
                    core_field: null,
                    core_value: null,
                },
                resolution: null,
                closed_reason: null,
                closed_by: null,
                created_at: '2026-12-22T11:05:00Z',
                closed_at: null,
            },
            {
                id: 13,
                group_id: 'grp-code-sprint',
                kind: 'conflict',
                conflict_type: 'leader_vs_core',
                status: 'open',
                message_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                message_seq: 23,
                activity_id: 101,
                topic: 'venue',
                knowledge_item_ids: [],
                items: [],
                conflict_details: {
                    summary: 'Core says Innovation Hall B201',
                    leader_quote: 'Sports Hall',
                    leader_message_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                    leader_name: 'Krishna Roy',
                    core_field: 'Venue',
                    core_value: 'Innovation Hall B201',
                },
                resolution: null,
                closed_reason: null,
                closed_by: null,
                created_at: '2026-12-22T11:06:00Z',
                closed_at: null,
            },
        ],
    });

    await repo.getRoom(CONV_GROUP);
    const detail = await repo.getGroupDetail(CONV_GROUP);
    assert.equal(detail.knowledge.length, 1);
    assert.equal(detail.knowledge[0].authorName, 'Radha');

    assert.equal(detail.openQuestions.length, 2);
    const foodQuestion = detail.openQuestions.find((item) => item.id === '10');
    assert.ok(foodQuestion);
    assert.equal(foodQuestion.kind, 'question');
    assert.equal(foodQuestion.questionText, 'Will there be food at the sprint?');
    assert.equal(foodQuestion.questionMessageId, QUESTION_MSG_ID);
    assert.equal(foodQuestion.askerName, 'Charlie Wu');
    const fallbackQuestion = detail.openQuestions.find((item) => item.id === '11');
    assert.ok(fallbackQuestion);
    assert.equal(fallbackQuestion.questionText, 'java eligibility');
    assert.equal(fallbackQuestion.askerName, 'Member');
    assert.doesNotMatch(fallbackQuestion.questionText, /[0-9a-f]{8}-[0-9a-f]{4}/i);

    assert.equal(detail.conflicts.length, 2);
    const lvl = detail.conflicts.find((item) => item.id === '12');
    assert.ok(lvl);
    assert.equal(lvl.kind, 'conflict');
    assert.equal(lvl.conflictDetails.kind, 'leader-vs-leader');
    assert.equal(lvl.conflictDetails.topic, 'venue');
    assert.equal(lvl.conflictDetails.summary, 'Room B201 vs Main Auditorium A101');
    const localOption = lvl.conflictDetails.options.find((item) => item.id === '4');
    assert.ok(localOption);
    assert.equal(localOption.label, 'Radha');
    assert.equal(localOption.isLocal, true);
    assert.equal(localOption.isActive, true);
    assert.equal(localOption.messageId, 'msg-local-conflict');
    assert.equal(localOption.sourceKind, 'chat');
    const foreignOption = lvl.conflictDetails.options.find((item) => item.id === '5');
    assert.ok(foreignOption);
    assert.equal(foreignOption.label, 'Krishna Roy');
    assert.equal(foreignOption.isLocal, false);
    assert.equal(foreignOption.isActive, true);
    assert.equal(foreignOption.messageId, undefined);
    assert.equal(foreignOption.value, 'Main Auditorium A101');
    const unknownForeignOption = lvl.conflictDetails.options.find(
        (item) => item.id === '6',
    );
    assert.ok(unknownForeignOption);
    assert.equal(
        unknownForeignOption.label,
        'Organizer',
        'sibling-group items never inherit the local leader fallback name',
    );
    assert.equal(unknownForeignOption.messageId, undefined);

    const lvc = detail.conflicts.find((item) => item.id === '13');
    assert.ok(lvc);
    assert.equal(lvc.conflictDetails.kind, 'leader-vs-core');
    assert.equal(lvc.conflictDetails.coreField, 'Venue');
    assert.equal(lvc.conflictDetails.coreValue, 'Innovation Hall B201');
    assert.equal(lvc.conflictDetails.summary, 'Core says Innovation Hall B201');
    assert.equal(lvc.askerName, 'Krishna Roy');
    assert.ok(
        core.calls.some(
            (c) =>
                c.op === 'resolveMessagingPrincipals' &&
                Array.isArray(c.arg) &&
                c.arg.includes('user-charlie'),
        ),
        'assistant author/asker subs are resolved via the principal batch helper',
    );

    const events = [];
    repo.subscribe((ev) => events.push(ev));
    await repo.dismissOpenQuestion(CONV_GROUP, '10');
    const dismissCall = core.calls
        .filter((c) => c.op === 'dismissAssistantEscalation')
        .pop();
    assert.deepEqual(dismissCall.arg, { conversationId: CONV_GROUP, escalationId: '10' });
    assert.ok(events.some((ev) => ev.type === 'conversation-changed'));
    await repo.dispose();
});

test('M2 1-tap conflict resolve sends strict action bodies, returns ResolveConflictResult and never auto-posts', async () => {
    const { core, engine, repo } = createApiRepoFixture();
    const events = [];
    repo.subscribe((ev) => events.push(ev));
    core.setResolveConflictResponse({
        conflict_id: 11,
        group_id: 'grp-code-sprint',
        status: 'closed',
        closed_reason: 'resolved',
        closed_at: '2026-12-22T12:00:00Z',
        closed_by: 'user-alice',
        resolution: {
            action: 'choose_item',
            winning_item_id: 4,
            superseded_item_ids: [],
            removed_item_ids: [],
            unchanged_foreign_item_ids: [5],
        },
        clarification_suggestion: 'Quick update on venue: Room B201',
        closed_related_conflict_ids: [8],
    });

    const chooseResult = await repo.resolveConflict(CONV_GROUP, '11', {
        action: 'choose_item',
        winningItemId: '4',
    });
    const chooseCall = core.calls
        .filter((c) => c.op === 'resolveAssistantConflict')
        .pop();
    assert.deepEqual(chooseCall.arg.input, { action: 'choose_item', winning_item_id: 4 });
    assert.deepEqual(chooseResult, {
        conflictId: '11',
        clarificationSuggestion: 'Quick update on venue: Room B201',
        unchangedForeignItemIds: ['5'],
        closedRelatedConflictIds: ['8'],
    });

    core.setResolveConflictResponse({
        conflict_id: 13,
        group_id: 'grp-code-sprint',
        status: 'closed',
        closed_reason: 'resolved',
        closed_at: '2026-12-22T12:01:00Z',
        closed_by: 'user-alice',
        resolution: {
            action: 'confirm_core',
            removed_item_ids: [4],
            unchanged_foreign_item_ids: [],
        },
        clarification_suggestion: 'Quick update on venue: Innovation Hall B201',
        closed_related_conflict_ids: [],
    });
    const coreResult = await repo.resolveConflict(CONV_GROUP, '13', {
        action: 'confirm_core',
    });
    const coreCall = core.calls
        .filter((c) => c.op === 'resolveAssistantConflict')
        .pop();
    assert.deepEqual(coreCall.arg.input, { action: 'confirm_core' });
    assert.equal('winning_item_id' in coreCall.arg.input, false);
    assert.equal(coreResult.conflictId, '13');
    assert.equal(
        coreResult.clarificationSuggestion,
        'Quick update on venue: Innovation Hall B201',
    );
    assert.deepEqual(coreResult.unchangedForeignItemIds, []);

    assert.ok(events.some((ev) => ev.type === 'conversation-changed'));
    assert.equal(
        engine.calls.some(
            (call) =>
                call.method === 'POST' &&
                call.url.endsWith(`/v1/conversations/${CONV_GROUP}/messages`),
        ),
        false,
        'conflict resolution must never auto-send a chat message',
    );
    await repo.dispose();
});

test('M2 concurrency 409 error codes propagate cleanly from Core proxy calls', async () => {
    const { core, repo } = createApiRepoFixture();

    core.setAssistantError('resolveAssistantConflict', 409, {
        error: 'conflict_already_closed',
    });
    await assert.rejects(
        () =>
            repo.resolveConflict(CONV_GROUP, '11', {
                action: 'choose_item',
                winningItemId: '4',
            }),
        (error) => {
            assert.equal(error.statusCode, 409);
            assert.equal(error.data.error, 'conflict_already_closed');
            return true;
        },
    );

    core.clearAssistantError();
    core.setAssistantError('resolveAssistantConflict', 409, {
        error: 'winning_item_inactive',
    });
    await assert.rejects(
        () =>
            repo.resolveConflict(CONV_GROUP, '11', {
                action: 'confirm_core',
            }),
        (error) => {
            assert.equal(error.statusCode, 409);
            assert.equal(error.data.error, 'winning_item_inactive');
            return true;
        },
    );

    core.clearAssistantError();
    core.setAssistantError('updateAssistantKnowledge', 409, {
        error: 'knowledge_inactive',
    });
    await assert.rejects(
        () =>
            repo.updateKnowledge(CONV_GROUP, '42', {
                topic: 'parking',
                statement: 'Updated',
                status: 'answer',
            }),
        (error) => {
            assert.equal(error.statusCode, 409);
            assert.equal(error.data.error, 'knowledge_inactive');
            return true;
        },
    );

    core.clearAssistantError();
    core.setAssistantError('deleteAssistantKnowledge', 409, {
        error: 'knowledge_inactive',
    });
    await assert.rejects(
        () => repo.removeKnowledge(CONV_GROUP, '42'),
        (error) => {
            assert.equal(error.statusCode, 409);
            assert.equal(error.data.error, 'knowledge_inactive');
            return true;
        },
    );

    core.clearAssistantError();
    core.setAssistantError('dismissAssistantEscalation', 409, {
        error: 'escalation_already_closed',
    });
    await assert.rejects(
        () => repo.dismissOpenQuestion(CONV_GROUP, '10'),
        (error) => {
            assert.equal(error.statusCode, 409);
            assert.equal(error.data.error, 'escalation_already_closed');
            return true;
        },
    );
    await repo.dispose();
});

test('M2 room assistant refresh is lightweight and read-ACK events are flagged separately', async () => {
    const { core, repo } = createApiRepoFixture();
    await repo.getRoom(CONV_GROUP);
    const events = [];
    repo.subscribe((ev) => events.push(ev));
    await repo.markRead(CONV_GROUP);
    assert.ok(
        events.some(
            (ev) =>
                ev.type === 'conversation-changed' &&
                ev.conversationId === CONV_GROUP &&
                ev.reason === 'read-ack',
        ),
        'read receipt ACKs emit conversation-changed with reason=read-ack',
    );

    core.assistantSettingsByGroup.set(CONV_GROUP, {
        group_id: 'grp-code-sprint',
        mode: 'mention_only',
        paused_until: '2026-12-22T14:00:00Z',
        is_paused: true,
    });
    core.assistantKnowledge.push(
        makeWireKnowledgeItem({
            id: 77,
            topic: 'parking',
            statement: 'Lot C is free.',
            source_message_id: 'msg-1',
            source_seq: 1,
        }),
    );
    const callsBefore = core.calls.length;
    const state = await repo.refreshRoomAssistant(CONV_GROUP);
    assert.equal(state.assistantMode, 'mention_only');
    assert.equal(state.assistantPaused, true);
    assert.equal(state.pausedUntil, '2026-12-22T14:00:00Z');
    assert.equal(state.assistantUnavailable, false);
    assert.equal(state.knowledge.length, 1);
    assert.equal(state.knowledge[0].topic, 'parking');
    assert.equal(state.knowledge[0].sourceMessageId, 'msg-1');
    const refreshOps = core.calls
        .slice(callsBefore)
        .map((call) => call.op)
        .filter((op) => isAssistantCall({ op }));
    assert.deepEqual(refreshOps, ['getAssistantSettings', 'listAssistantKnowledge']);
    assert.equal(
        core.calls.slice(callsBefore).some((call) => call.op === 'getMessagingGroupDetail'),
        false,
        'refreshRoomAssistant must not re-fetch room history or group detail',
    );
    await repo.dispose();
});

test('M2 hung Core assistant reads are time-bounded and never block getRoom', async () => {
    const { core, repo } = createApiRepoFixture({ assistantReadTimeoutMs: 25 });
    core.api.getAssistantSettings = () => new Promise(() => {});
    core.api.listAssistantKnowledge = () => new Promise(() => {});
    const startedAt = Date.now();
    const room = await repo.getRoom(CONV_GROUP);
    const elapsedMs = Date.now() - startedAt;
    assert.equal(room.messages.length > 0, true);
    assert.equal(room.assistantUnavailable, true);
    assert.ok(elapsedMs < 500, `getRoom resolved in ${elapsedMs}ms despite hung assistant reads`);

    const refreshStarted = Date.now();
    const state = await repo.refreshRoomAssistant(CONV_GROUP);
    assert.equal(state.assistantUnavailable, true);
    assert.ok(Date.now() - refreshStarted < 500);
    await repo.dispose();
});

test('M2 principal lookup timeout falls back to role names without marking the assistant unavailable', async () => {
    const { core, repo } = createApiRepoFixture({ assistantReadTimeoutMs: 40 });
    await repo.getRoom(CONV_GROUP);
    core.assistantKnowledge.push(
        makeWireKnowledgeItem({
            id: 91,
            topic: 'parking',
            statement: 'Lot C is free.',
            author_sub: 'user-unknown-author',
        }),
    );
    core.api.resolveMessagingPrincipals = () => new Promise(() => {});
    const startedAt = Date.now();
    const room = await repo.getRoom(CONV_GROUP);
    const elapsedMs = Date.now() - startedAt;
    assert.ok(elapsedMs < 500, `getRoom resolved in ${elapsedMs}ms despite hung principal lookup`);
    assert.equal(room.assistantUnavailable, false);
    assert.equal(room.knowledge.length, 1);
    assert.equal(room.knowledge[0].authorName, 'Organizer');
    await repo.dispose();
});

test('M2 assistant hydration shares one timeout budget across settings and principal lookup', async () => {
    const { core, repo } = createApiRepoFixture({ assistantReadTimeoutMs: 40 });
    await repo.getRoom(CONV_GROUP);
    core.assistantKnowledge.push(
        makeWireKnowledgeItem({
            id: 92,
            topic: 'parking',
            statement: 'Lot C is free.',
            author_sub: 'user-unknown-author',
        }),
    );
    core.api.getAssistantSettings = () => new Promise(() => {});
    core.api.resolveMessagingPrincipals = () => new Promise(() => {});
    const startedAt = Date.now();
    const room = await repo.getRoom(CONV_GROUP);
    const elapsedMs = Date.now() - startedAt;
    assert.ok(elapsedMs < 500, `getRoom resolved in ${elapsedMs}ms despite hung settings`);
    assert.equal(room.assistantUnavailable, true);
    await repo.dispose();
});

test('chat.api wraps all assistant routes and omits data on empty-body DELETE/dismiss', async () => {
    const calls = [];
    const apiHarness = harness({
        '@/app/data/api/http.client': {
            request: async (options) => {
                calls.push(options);
                if (options.method === 'GET') {
                    return { items: [], next_cursor: null, questions: [], conflicts: [] };
                }
                return {};
            },
        },
    });
    const api = apiHarness.load('modules/chat/api/chat.api.ts');

    await api.getAssistantSettings('cid-1');
    await api.updateAssistantSettings('cid-1', { mode: 'mention_only' });
    await api.createAssistantKnowledge('cid-1', {
        topic: 'parking',
        statement: 'Lot C',
        status: 'answer',
        activity_id: 101,
    });
    await api.updateAssistantKnowledge('cid-1', 42, {
        topic: 'parking',
        activity_id: null,
    });
    await api.deleteAssistantKnowledge('cid-1', 42);
    await api.listAssistantKnowledge('cid-1', {
        source_message_id: 'm-1',
        activity_id: 101,
        status: 'answer',
        limit: 200,
        cursor: 42,
    });
    await api.listAssistantEscalations('cid-1');
    await api.dismissAssistantEscalation('cid-1', 7);
    await api.resolveAssistantConflict('cid-1', 11, {
        action: 'choose_item',
        winning_item_id: 4,
    });
    await api.listAssistantEligibleActivities();
    await api.enableGroupAssistant('cid-1', {
        org_id: 12,
        activity_ids: [101],
        mode: 'auto',
    });
    await api.linkGroupActivity('cid-1', { activity_id: 101 });
    await api.unlinkGroupActivity('cid-1', 101);
    await api.getGroupViewerStatuses('cid-1');
    await api.getActivityGroups(101);
    await api.listAssistantLedGroups();
    await api.draftAssistantReply({
        message_text: 'Can we submit in Java?',
        recent_messages: [{ sender_role: 'student', text: 'Hi' }],
        activity_id: 101,
    });

    assert.deepEqual(
        calls.map((c) => `${c.method} ${c.url}`),
        [
            'GET /messaging/groups/cid-1/assistant/settings',
            'PATCH /messaging/groups/cid-1/assistant/settings',
            'POST /messaging/groups/cid-1/assistant/knowledge',
            'PATCH /messaging/groups/cid-1/assistant/knowledge/42',
            'DELETE /messaging/groups/cid-1/assistant/knowledge/42',
            'GET /messaging/groups/cid-1/assistant/knowledge?source_message_id=m-1&activity_id=101&status=answer&limit=200&cursor=42',
            'GET /messaging/groups/cid-1/assistant/escalations',
            'POST /messaging/groups/cid-1/assistant/escalations/7/dismiss',
            'POST /messaging/groups/cid-1/assistant/conflicts/11/resolve',
            'GET /messaging/assistant/eligible-activities',
            'POST /messaging/groups/cid-1/assistant/enable',
            'POST /messaging/groups/cid-1/activities',
            'DELETE /messaging/groups/cid-1/activities/101',
            'GET /messaging/groups/cid-1/viewer-statuses',
            'GET /messaging/activities/101/groups',
            'GET /messaging/assistant/led-groups',
            'POST /messaging/assistant/draft-reply',
        ],
    );
    assert.equal('data' in calls[4], false, 'DELETE knowledge must omit data');
    assert.equal('data' in calls[7], false, 'dismiss escalation must omit data');
    assert.equal('data' in calls[12], false, 'DELETE activity link must omit data');
    assert.deepEqual(calls[1].data, { mode: 'mention_only' });
    assert.deepEqual(calls[8].data, { action: 'choose_item', winning_item_id: 4 });
    assert.deepEqual(calls[10].data, {
        org_id: 12,
        activity_ids: [101],
        mode: 'auto',
    });
    assert.deepEqual(calls[11].data, { activity_id: 101 });
    for (const index of [0, 5, 6, 9, 13, 15]) {
        assert.equal(calls[index].retryOnNetworkError, false);
        assert.equal(typeof calls[index].timeoutMs, 'number');
        assert.ok(calls[index].timeoutMs > 0 && calls[index].timeoutMs <= 5000);
    }
    assert.equal(calls[16].retryOnNetworkError, false);
    assert.equal(calls[16].timeoutMs, 30_000);
    assert.deepEqual(calls[16].data, {
        message_text: 'Can we submit in Java?',
        recent_messages: [{ sender_role: 'student', text: 'Hi' }],
        activity_id: 101,
    });
});

function makeWireLinkedActivity(overrides = {}) {
    return {
        id: 101,
        org_id: 12,
        title: 'Code Sprint 2026',
        status: 'PUBLISHED',
        start_date: '2026-12-26T09:00:00Z',
        end_date: '2026-12-26T17:00:00Z',
        registration_close: '2026-12-24T23:59:00Z',
        venue: 'Engineering Hall B201',
        registration_mode: 'individual',
        ...overrides,
    };
}

test('M3 eligible activities: maps Core eligibility and degrades to [] on 503', async () => {
    const { core, repo } = createApiRepoFixture();
    const activities = await repo.listEditableActivities();
    assert.equal(activities.length, 2);
    assert.deepEqual(activities[0], {
        id: 101,
        orgId: 'org-12',
        title: 'Code Sprint 2026',
        status: 'PUBLISHED',
        description: 'Bring a laptop with Python 3.12+.',
        dateLabel: '26 Dec 2026',
        venue: 'Engineering Hall B201',
        registrationCloseLabel: 'Registration closes 24 Dec',
        publicFacts: ['26 Dec 2026', 'Engineering Hall B201'],
        editableBy: [],
    });
    assert.equal(activities[1].orgId, 'org-13');
    assert.equal(activities[1].dateLabel, '29 Dec 2026');
    assert.equal(activities[1].description, 'Campus debate tournament.');

    core.setAssistantError('listAssistantEligibleActivities', 503, {
        error: 'service_unavailable',
    });
    assert.deepEqual(await repo.listEditableActivities(), []);
    core.clearAssistantError();
    await repo.dispose();
});

test('M3 createGroup forwards activity/assistant fields and omits them for casual groups', async () => {
    const { core, repo } = createApiRepoFixture();
    await repo.createGroup({
        name: 'Casual Study',
        description: 'No assistant',
        activityIds: [],
        enableAssistant: false,
        assistantMode: 'auto',
        clientKey: 'grp-casual-1',
    });
    let createCall = core.calls.filter((c) => c.op === 'createMessagingGroup').pop();
    assert.deepEqual(createCall.arg, {
        name: 'Casual Study',
        description: 'No assistant',
        client_key: 'grp-casual-1',
    });

    const assistantConversation = await repo.createGroup({
        name: 'Code Sprint Chat',
        description: 'Official Q&A',
        activityIds: [101],
        orgId: 12,
        enableAssistant: true,
        assistantMode: 'mention_only',
        clientKey: 'grp-assistant-1',
    });
    createCall = core.calls.filter((c) => c.op === 'createMessagingGroup').pop();
    assert.deepEqual(createCall.arg, {
        name: 'Code Sprint Chat',
        description: 'Official Q&A',
        client_key: 'grp-assistant-1',
        org_id: 12,
        activity_ids: [101],
        enable_assistant: true,
        assistant_mode: 'mention_only',
    });
    assert.equal(assistantConversation.assistantMode, 'mention_only');
    await repo.dispose();
});

test('M3 enableAssistant, linkActivity and unlinkActivity call Core and emit conversation-changed', async () => {
    const { core, repo } = createApiRepoFixture();
    const events = [];
    repo.subscribe((ev) => events.push(ev));

    await repo.enableAssistant(CONV_GROUP, {
        orgId: 12,
        activityIds: [101],
        mode: 'auto',
    });
    const enableCall = core.calls.filter((c) => c.op === 'enableGroupAssistant').pop();
    assert.deepEqual(enableCall.arg, {
        conversationId: CONV_GROUP,
        input: { org_id: 12, activity_ids: [101], mode: 'auto' },
    });
    let detail = await repo.getGroupDetail(CONV_GROUP);
    assert.equal(detail.group.assistantEnabled, true);
    assert.deepEqual(detail.group.activityIds, [101]);
    assert.equal(detail.coveredActivities.length, 1);
    assert.equal(detail.coveredActivities[0].title, 'Code Sprint 2026');

    await repo.linkActivity(CONV_GROUP, 101);
    const linkCall = core.calls.filter((c) => c.op === 'linkGroupActivity').pop();
    assert.deepEqual(linkCall.arg, {
        conversationId: CONV_GROUP,
        input: { activity_id: 101 },
    });

    await repo.unlinkActivity(CONV_GROUP, 101);
    const unlinkCall = core.calls.filter((c) => c.op === 'unlinkGroupActivity').pop();
    assert.deepEqual(unlinkCall.arg, { conversationId: CONV_GROUP, activityId: 101 });
    detail = await repo.getGroupDetail(CONV_GROUP);
    assert.deepEqual(detail.group.activityIds, []);

    const assistantEvents = events.filter(
        (ev) =>
            ev.type === 'conversation-changed' &&
            ev.conversationId === CONV_GROUP &&
            ev.reason === 'assistant',
    );
    assert.ok(assistantEvents.length >= 3);
    await repo.dispose();
});

test('M3 group detail hydrates linked activities, filters linkables to the bound org, and skips assistant calls when disabled', async () => {
    const { core, engine, repo } = createApiRepoFixture();
    core.groups.get(CONV_GROUP).linked_activities = [makeWireLinkedActivity()];

    const detail = await repo.getGroupDetail(CONV_GROUP);
    assert.equal(detail.group.orgNumericId, 12);
    assert.equal(detail.group.orgName, 'CESS');
    assert.equal(detail.group.assistantEnabled, true);
    assert.deepEqual(detail.group.activityIds, [101]);
    assert.equal(detail.coveredActivities.length, 1);
    assert.equal(detail.coveredActivities[0].dateLabel, '26 Dec 2026');
    assert.equal(detail.coveredActivities[0].venue, 'Engineering Hall B201');
    assert.equal(detail.coveredActivities[0].description, '');
    assert.deepEqual(detail.assistantActivityTitles, ['Code Sprint 2026']);
    assert.deepEqual(detail.linkableActivities.map((a) => a.id), [101]);

    const CONV_CASUAL = '88888888-8888-4888-8888-888888888888';
    engine.membersByRoom.set(CONV_CASUAL, [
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
    ]);
    engine.messagesByRoom.set(CONV_CASUAL, []);
    core.groups.set(CONV_CASUAL, {
        conversation_id: CONV_CASUAL,
        name: 'Casual Group',
        description: 'Chat only',
        created_at: '2026-12-15T09:00:00.000000Z',
        caller_role: 'manager',
        member_count: 2,
        active_invite: null,
        org_id: null,
        org_name: null,
        assistant_enabled: false,
        linked_activities: [],
    });
    const assistantCallsBefore = core.assistantCalls.length;
    const casual = await repo.getGroupDetail(CONV_CASUAL);
    assert.equal(casual.group.assistantEnabled, false);
    assert.equal(casual.assistantUnavailable, false);
    assert.deepEqual(casual.knowledge, []);
    assert.deepEqual(casual.openQuestions, []);
    assert.deepEqual(casual.conflicts, []);
    assert.deepEqual(casual.coveredActivities, []);
    assert.deepEqual(casual.linkableActivities.map((a) => a.id), [101, 103]);
    const casualAssistantCalls = core.assistantCalls
        .slice(assistantCallsBefore)
        .filter((call) => call.arg?.conversationId === CONV_CASUAL);
    assert.equal(
        casualAssistantCalls.some((call) =>
            ['getAssistantSettings', 'listAssistantKnowledge', 'listAssistantEscalations'].includes(
                call.op,
            ),
        ),
        false,
        'assistant-disabled groups must not call /assistant/* proxy routes',
    );
    await repo.dispose();
});

test('M3 getRoom hydrates linked activities and private viewer statuses, skips casual assistant calls, and degrades on viewer-statuses 503', async () => {
    const { core, engine, repo } = createApiRepoFixture();
    core.groups.get(CONV_GROUP).linked_activities = [makeWireLinkedActivity()];
    core.viewerStatusesByGroup.set(CONV_GROUP, [
        {
            activity_id: 101,
            title: 'Code Sprint 2026',
            kind: 'checked-in',
            label: 'Checked in',
            detail: 'You checked in.',
        },
        {
            activity_id: 102,
            title: 'Finals',
            kind: 'check-in-open',
            label: 'Check-in open',
            detail: 'Check in now.',
        },
        {
            activity_id: 103,
            title: 'Debate Cup',
            kind: 'registered',
            label: 'Registered',
            detail: 'You are registered.',
        },
        {
            activity_id: 104,
            title: 'Photo Walk',
            kind: 'waitlist',
            label: 'Waitlist #3',
            detail: 'Third on the waitlist.',
        },
        {
            activity_id: 105,
            title: 'Open Day',
            kind: 'not-registered',
            label: 'Not registered',
            detail: 'Not registered.',
        },
    ]);

    const room = await repo.getRoom(CONV_GROUP);
    assert.equal(room.activities.length, 1);
    assert.equal(room.activities[0].title, 'Code Sprint 2026');
    assert.equal(room.activities[0].orgId, 'org-12');
    assert.equal(room.activities[0].description, '');
    assert.deepEqual(room.group.activityIds, [101]);
    assert.equal(room.group.assistantEnabled, true);
    assert.equal(room.group.orgNumericId, 12);
    assert.equal(room.group.orgName, 'CESS');
    assert.deepEqual(
        room.viewerStatuses.map((status) => status.kind),
        ['checked-in', 'check-in-open', 'registered', 'waitlist', 'not-registered'],
    );
    assert.deepEqual(
        room.viewerStatuses.map((status) => status.activityId),
        [101, 102, 103, 104, 105],
    );
    assert.equal(room.viewerStatuses[3].label, 'Waitlist #3');
    assert.ok(
        core.calls.some((call) => call.op === 'getGroupViewerStatuses' && call.arg === CONV_GROUP),
    );

    const CONV_CASUAL = '99999999-9999-4999-8999-999999999999';
    engine.membersByRoom.set(CONV_CASUAL, [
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
    ]);
    engine.messagesByRoom.set(CONV_CASUAL, []);
    core.groups.set(CONV_CASUAL, {
        conversation_id: CONV_CASUAL,
        name: 'Casual Room',
        description: 'Chat only',
        created_at: '2026-12-15T09:00:00.000000Z',
        caller_role: 'manager',
        member_count: 2,
        active_invite: null,
        org_id: null,
        org_name: null,
        assistant_enabled: false,
        linked_activities: [],
    });
    const callsBeforeCasual = core.calls.length;
    const casualRoom = await repo.getRoom(CONV_CASUAL);
    assert.equal(casualRoom.group.assistantEnabled, false);
    assert.equal(casualRoom.conversation.assistantMode, 'off');
    assert.equal(casualRoom.assistantUnavailable, false);
    assert.deepEqual(casualRoom.knowledge, []);
    assert.deepEqual(casualRoom.activities, []);
    const casualAssistantCalls = core.calls
        .slice(callsBeforeCasual)
        .filter((call) => isAssistantCall(call));
    assert.equal(
        casualAssistantCalls.some((call) =>
            ['getAssistantSettings', 'listAssistantKnowledge', 'listAssistantEscalations'].includes(
                call.op,
            ),
        ),
        false,
        'assistant-disabled rooms must not call /assistant/* proxy routes',
    );

    core.setAssistantError('getGroupViewerStatuses', 503, {
        error: 'service_unavailable',
    });
    const degradedRoom = await repo.getRoom(CONV_GROUP);
    assert.equal(degradedRoom.messages.length > 0, true);
    assert.equal(degradedRoom.activities.length, 1);
    assert.deepEqual(degradedRoom.viewerStatuses, []);
    assert.equal(degradedRoom.assistantUnavailable, false);
    core.clearAssistantError();
    await repo.dispose();
});

test('M3 activity group card preview/open maps Core discovery and returns null on empty list or 404', async () => {
    const { core, repo } = createApiRepoFixture();
    const preview = await repo.getActivityGroupPreview(101);
    assert.deepEqual(preview, {
        conversationId: CONV_GROUP,
        title: 'Algorithms Study',
        memberCount: 2,
        activityTitle: 'Code Sprint 2026',
        assistantMode: 'auto',
    });

    const opened = await repo.openActivityGroup(101);
    assert.equal(opened.id, CONV_GROUP);
    assert.equal(opened.kind, 'group');
    assert.equal(opened.title, 'Algorithms Study');
    assert.equal(opened.subtitle, 'Weekly problem sets');
    assert.equal(opened.memberCount, 2);
    assert.equal(opened.assistantMode, 'auto');
    assert.deepEqual(opened.activityTitles, ['Code Sprint 2026']);

    core.activityGroupsByActivity.set(102, {
        activity_id: 102,
        activity_title: 'Empty Activity',
        groups: [],
    });
    assert.equal(await repo.getActivityGroupPreview(102), null);
    assert.equal(await repo.openActivityGroup(102), null);
    assert.equal(await repo.getActivityGroupPreview(999), null);
    assert.equal(await repo.openActivityGroup(999), null);

    core.activityGroupsByActivity.set(103, {
        activity_id: 103,
        activity_title: 'Debate Cup',
        groups: [
            {
                conversation_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                name: 'Debate Chat',
                description: '',
                member_count: 3,
                assistant_enabled: false,
            },
        ],
    });
    const casualPreview = await repo.getActivityGroupPreview(103);
    assert.equal(casualPreview.title, 'Debate Chat');
    assert.equal(casualPreview.assistantMode, 'off');
    const casualOpened = await repo.openActivityGroup(103);
    assert.equal(casualOpened.assistantMode, 'off');
    assert.equal(casualOpened.subtitle, '3 members');
    await repo.dispose();
});

test('M4 led-groups: maps discovery entries and degrades to [] on 503', async () => {
    const { core, repo } = createApiRepoFixture();
    core.ledGroups.splice(0, core.ledGroups.length, {
        group_id: 'grp-alpha',
        conversation_id: CONV_GROUP,
        name: 'Algorithms Study',
        org_id: 12,
        org_name: 'CESS',
        activity_ids: [101, 102],
    });

    const groups = await repo.listLedGroups();
    assert.equal(groups.length, 1);
    assert.equal(groups[0].id, CONV_GROUP);
    assert.equal(groups[0].kind, 'group');
    assert.equal(groups[0].title, 'Algorithms Study');
    assert.equal(groups[0].subtitle, 'CESS');
    assert.equal(groups[0].isLeader, true);
    assert.deepEqual(groups[0].activityIds, [101, 102]);
    assert.ok(
        core.calls.some(
            (call) => call.op === 'listAssistantLedGroups' && call.userId === 'user-alice',
        ),
    );

    core.setAssistantError('listAssistantLedGroups', 503, {
        error: 'service_unavailable',
    });
    assert.deepEqual(await repo.listLedGroups(), []);
    core.clearAssistantError();
    await repo.dispose();
});

test('M4 DM draft reply: shapes cached history, filters recalled turns, caps at 10, maps outcomes and propagates errors', async () => {
    const { core, engine, repo } = createApiRepoFixture();
    const at = (second) => `2026-12-22T10:00:${String(second).padStart(2, '0')}.000000Z`;
    engine.messagesByRoom.set(CONV_DM, [
        {
            id: 'dm-1',
            seq: 1,
            sender: 'human:user-bob',
            created_at: at(1),
            text: 'dropped due to cap',
        },
        {
            id: 'dm-2',
            seq: 2,
            sender: 'human:user-alice',
            created_at: at(2),
            text: 'leader message 1',
        },
        {
            id: 'dm-3',
            seq: 3,
            sender: 'human:user-bob',
            created_at: at(3),
            redacted_at: at(4),
        },
        {
            id: 'dm-4',
            seq: 4,
            sender: 'human:user-alice',
            created_at: at(5),
            text: 'leader message 2',
        },
        {
            id: 'dm-5',
            seq: 5,
            sender: 'human:user-bob',
            created_at: at(6),
            text: 'student message 1',
        },
        {
            id: 'dm-6',
            seq: 6,
            sender: 'human:user-alice',
            created_at: at(7),
            text: 'leader message 3',
        },
        {
            id: 'dm-7',
            seq: 7,
            sender: 'human:user-bob',
            created_at: at(8),
            text: 'student message 2',
        },
        {
            id: 'dm-8',
            seq: 8,
            sender: 'human:user-alice',
            created_at: at(9),
            text: 'leader message 4',
        },
        {
            id: 'dm-9',
            seq: 9,
            sender: 'human:user-bob',
            created_at: at(10),
            text: 'student message 3',
        },
        {
            id: 'dm-10',
            seq: 10,
            sender: 'human:user-alice',
            created_at: at(11),
            text: 'leader message 5',
        },
        {
            id: 'dm-11',
            seq: 11,
            sender: 'human:user-bob',
            created_at: at(12),
            text: 'student message 4',
        },
        {
            id: 'dm-12',
            seq: 12,
            sender: 'human:user-alice',
            created_at: at(13),
            text: 'leader message 6',
        },
        {
            id: 'dm-13',
            seq: 13,
            sender: 'human:user-bob',
            created_at: at(14),
            text: 'student message 5',
        },
        {
            id: 'target-msg',
            seq: 14,
            sender: 'human:user-bob',
            created_at: at(15),
            text: 'Can we submit in Java for Code Sprint?',
        },
    ]);

    await repo.listConversations();
    const room = await repo.getRoom(CONV_DM);
    assert.equal(room.conversation.kind, 'direct');

    const answer = await repo.draftReply(CONV_DM, 'target-msg');
    const draftCall = core.calls.filter((call) => call.op === 'draftAssistantReply').pop();
    assert.deepEqual(draftCall.arg, {
        message_text: 'Can we submit in Java for Code Sprint?',
        recent_messages: [
            { sender_role: 'leader', text: 'leader message 2' },
            { sender_role: 'student', text: 'student message 1' },
            { sender_role: 'leader', text: 'leader message 3' },
            { sender_role: 'student', text: 'student message 2' },
            { sender_role: 'leader', text: 'leader message 4' },
            { sender_role: 'student', text: 'student message 3' },
            { sender_role: 'leader', text: 'leader message 5' },
            { sender_role: 'student', text: 'student message 4' },
            { sender_role: 'leader', text: 'leader message 6' },
            { sender_role: 'student', text: 'student message 5' },
        ],
    });
    assert.equal('org_id' in draftCall.arg, false);
    assert.equal('group_id' in draftCall.arg, false);
    assert.equal('activity_id' in draftCall.arg, false);
    assert.doesNotMatch(JSON.stringify(draftCall.arg), /org_id|group_id/);

    assert.deepEqual(answer, {
        outcome: 'answer',
        text: 'Yes — Java submissions are fine for Code Sprint 2026.',
        note: null,
        sourceLabel: 'Chandra · 13 Dec · Code Sprint 2026',
        sources: [
            {
                kind: 'knowledge',
                label: 'Chandra · 13 Dec · Code Sprint 2026',
                activityId: 101,
                groupId: 'grp-algorithms',
            },
        ],
        topic: 'submission language',
        activityId: 101,
        canSaveToKnowledge: false,
        saveTargets: [
            {
                groupId: 'grp-algorithms',
                conversationId: CONV_GROUP,
                name: 'Algorithms Study',
                orgId: 12,
                orgName: 'CESS',
                activityIds: [101],
            },
        ],
    });

    core.setDraftReplyResponse({
        outcome: 'confirming',
        draft_text: null,
        note: 'Sources conflict on this topic — check the Leader Panel before replying.',
        source_label: '',
        sources: [],
        topic: 'venue',
        activity_id: 101,
        can_save_to_knowledge: false,
        save_targets: core.ledGroups,
    });
    const confirming = await repo.draftReply(CONV_DM, 'target-msg');
    assert.equal(confirming.outcome, 'confirming');
    assert.equal(confirming.text, '');
    assert.match(confirming.note, /Sources conflict/);
    assert.equal(confirming.canSaveToKnowledge, false);
    assert.equal(confirming.saveTargets.length, 1);

    core.setDraftReplyResponse({
        outcome: 'unanswered',
        draft_text: null,
        note: 'No matching activity details or group knowledge found.',
        source_label: '',
        sources: [],
        topic: 'food',
        activity_id: null,
        can_save_to_knowledge: true,
        save_targets: core.ledGroups,
    });
    const unanswered = await repo.draftReply(CONV_DM, 'target-msg');
    assert.equal(unanswered.outcome, 'unanswered');
    assert.equal(unanswered.text, '');
    assert.equal(unanswered.canSaveToKnowledge, true);
    assert.equal(unanswered.activityId, null);
    assert.equal(unanswered.saveTargets.length, 1);
    assert.equal(unanswered.saveTargets[0].conversationId, CONV_GROUP);

    core.setDraftReplyResponse({
        outcome: 'decline',
        draft_text: null,
        note: 'Cannot share another student’s private status or non-public data.',
        source_label: '',
        sources: [],
        topic: 'personal-status',
        activity_id: null,
        can_save_to_knowledge: false,
        save_targets: [],
    });
    const decline = await repo.draftReply(CONV_DM, 'target-msg');
    assert.equal(decline.outcome, 'decline');
    assert.equal(decline.text, '');
    assert.equal(decline.canSaveToKnowledge, false);
    assert.deepEqual(decline.saveTargets, []);

    await assert.rejects(
        () => repo.draftReply(CONV_DM, 'dm-3'),
        /no longer available/i,
    );
    await assert.rejects(() => repo.draftReply(CONV_DM, 'missing-msg'), /Message not found/);

    for (const [status, code] of [
        [403, 'not_a_group_leader'],
        [429, 'rate_limited'],
        [503, 'draft_unavailable'],
    ]) {
        core.setAssistantError('draftAssistantReply', status, { error: code });
        await assert.rejects(
            () => repo.draftReply(CONV_DM, 'target-msg'),
            (error) => {
                assert.equal(error.statusCode, status);
                assert.equal(error.data.error, code);
                return true;
            },
        );
        core.clearAssistantError();
    }
    await repo.dispose();
});

test('M4 post-send save uses manual knowledge endpoint with edited answer, topic and activity_id', async () => {
    const { core, repo } = createApiRepoFixture();
    await repo.addKnowledge(CONV_GROUP, {
        topic: 'submission language',
        statement: 'Edited leader answer',
        status: 'answer',
        activityId: 101,
    });
    const call = core.calls.filter((c) => c.op === 'createAssistantKnowledge').pop();
    assert.deepEqual(call.arg, {
        conversationId: CONV_GROUP,
        input: {
            topic: 'submission language',
            statement: 'Edited leader answer',
            status: 'answer',
            activity_id: 101,
        },
    });
    assert.equal('source_kind' in call.arg.input, false);

    await repo.addKnowledge(CONV_GROUP, {
        statement: 'Bring your own laptop.\nSecond line',
        status: 'answer',
    });
    const second = core.calls.filter((c) => c.op === 'createAssistantKnowledge').pop();
    assert.equal(second.arg.input.topic, 'Bring your own laptop.');
    assert.equal('activity_id' in second.arg.input, false);

    await repo.addKnowledge(CONV_GROUP, {
        topic: 'general note',
        statement: 'This answer applies to the whole group.',
        status: 'answer',
        activityId: null,
    });
    const general = core.calls.filter((c) => c.op === 'createAssistantKnowledge').pop();
    assert.equal('activity_id' in general.arg.input, false);
    await repo.dispose();
});

test('canManageAssistant non-managers fetch knowledge, escalations and eligible activities while staying non-leaders', async () => {
    const { core, engine, repo } = createApiRepoFixture();
    const CONV_GA = '99999999-9999-4999-8999-999999999999';
    engine.membersByRoom.set(CONV_GA, [
        { principal: 'human:user-alice', role: 'member', joined_at: '2026-12-15T09:00:00.000000Z' },
        { principal: 'human:user-bob', role: 'member', joined_at: '2026-12-15T09:00:00.000000Z' },
    ]);
    engine.messagesByRoom.set(CONV_GA, []);
    core.assistantKnowledge.push(makeWireKnowledgeItem({ id: 501, group_id: CONV_GA, topic: 'venue', statement: 'Hall B201' }));
    core.assistantEscalationsByGroup.set(CONV_GA, {
        questions: [{ id: 1, group_id: CONV_GA, kind: 'question', status: 'open', message_id: 'm1', message_seq: 1, asker_sub: 'user-bob', activity_id: null, topic: 'venue', closed_reason: null, closed_by: null, created_at: '2026-12-22T10:00:00Z', closed_at: null }],
        conflicts: [],
    });
    core.groups.set(CONV_GA, {
        conversation_id: CONV_GA,
        name: 'Activity Group',
        description: 'Managed assistant group',
        created_at: '2026-12-15T09:00:00.000000Z',
        caller_role: 'member',
        member_count: 2,
        active_invite: null,
        org_id: 12,
        org_name: 'CESS',
        assistant_enabled: true,
        agent_sub: 'org-12-assistant',
        linked_activities: [],
        can_manage_assistant: true,
    });

    const detail = await repo.getGroupDetail(CONV_GA);
    assert.equal(detail.conversation.isLeader, false);
    assert.equal(detail.conversation.canManageAssistant, true);
    assert.equal(detail.knowledge.length, 1);
    assert.equal(detail.knowledge[0].statement, 'Hall B201');
    assert.equal(detail.openQuestions.length, 1);
    assert.ok(core.calls.some((c) => c.op === 'listAssistantKnowledge' && c.arg.conversationId === CONV_GA));
    assert.ok(core.calls.some((c) => c.op === 'listAssistantEscalations' && c.arg.conversationId === CONV_GA));
    assert.ok(core.calls.some((c) => c.op === 'listAssistantEligibleActivities'));
    assert.deepEqual(detail.linkableActivities.map((a) => a.id), [101]);

    // Disabled assistant still fetches eligible activities so enablement works.
    const CONV_DISABLED = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    engine.membersByRoom.set(CONV_DISABLED, [
        { principal: 'human:user-alice', role: 'member', joined_at: '2026-12-15T09:00:00.000000Z' },
    ]);
    engine.messagesByRoom.set(CONV_DISABLED, []);
    core.groups.set(CONV_DISABLED, {
        conversation_id: CONV_DISABLED,
        name: 'Disabled Assistant Group',
        description: '',
        created_at: '2026-12-15T09:00:00.000000Z',
        caller_role: 'member',
        member_count: 1,
        active_invite: null,
        org_id: 12,
        org_name: 'CESS',
        assistant_enabled: false,
        can_manage_assistant: true,
        linked_activities: [],
    });
    const beforeCalls = core.calls.length;
    const disabledDetail = await repo.getGroupDetail(CONV_DISABLED);
    assert.equal(disabledDetail.conversation.isLeader, false);
    assert.equal(disabledDetail.conversation.canManageAssistant, true);
    assert.ok(disabledDetail.linkableActivities.length > 0);
    const newOps = core.calls.slice(beforeCalls).map((c) => c.op);
    assert.ok(newOps.includes('listAssistantEligibleActivities'));
    assert.equal(newOps.includes('listAssistantKnowledge'), false);
    assert.equal(newOps.includes('listAssistantEscalations'), false);
    await repo.dispose();
});
