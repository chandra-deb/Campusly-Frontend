import test from 'node:test';
import assert from 'node:assert/strict';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const toasts = [];
globalThis.uni = {
    showToast: (opts) => toasts.push(opts),
    navigateTo() {},
    navigateBack() {},
    reLaunch() {},
    getStorageSync() {
        return '';
    },
    setStorageSync() {},
    setClipboardData() {},
    getSystemInfoSync() {
        return {};
    },
};

function makeMessage(overrides = {}) {
    return {
        id: 'm-1',
        conversationId: 'dm-1',
        senderId: 'u2',
        senderName: 'Krishna Roy',
        senderKind: 'human',
        text: 'Question?',
        createdAt: '2026-12-23T01:00:00Z',
        seq: 1,
        mentions: [],
        ...overrides,
    };
}

function makeRoom(conversationId, messages) {
    return {
        conversation: {
            id: conversationId,
            kind: 'direct',
            title: 'Krishna Roy',
            subtitle: 'Direct message',
            lastMessage: messages[messages.length - 1]?.text ?? '',
            lastMessageAt: null,
            lastMessageSenderId: null,
            unreadCount: 0,
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: true,
            isAdmin: false,
            memberCount: 2,
            activityTitles: [],
            peerId: 'u2',
            openQuestionCount: 0,
        },
        group: null,
        messages,
        activities: [],
        knowledge: [],
        viewerStatuses: [],
        viewer: { id: 'u1', name: 'Parvati' },
    };
}

function makeLedGroup() {
    return {
        id: 'grp-1',
        kind: 'group',
        title: 'Campus Tech Meetup 2026',
        subtitle: 'Campus Tech Club',
        lastMessage: '',
        lastMessageAt: null,
        lastMessageSenderId: null,
        unreadCount: 0,
        assistantMode: 'off',
        assistantPaused: false,
        isLeader: true,
        isAdmin: false,
        memberCount: 0,
        activityTitles: [],
        activityIds: [101],
        peerId: null,
        openQuestionCount: 0,
    };
}

function createFakeRepo({
    rooms = { 'dm-1': makeRoom('dm-1', [makeMessage()]) },
    ledGroups = [makeLedGroup()],
    ledGroupsFailures = 0,
} = {}) {
    const state = {
        ledGroups,
        ledGroupsFailures,
        listLedGroupsCalls: 0,
        drafts: [],
        sends: [],
        knowledgeCalls: [],
    };
    const repo = {
        source: 'api',
        async getRoom(conversationId) {
            const room = rooms[conversationId];
            if (!room) throw new Error('Conversation not found.');
            return room;
        },
        async listLedGroups() {
            state.listLedGroupsCalls += 1;
            if (state.ledGroupsFailures > 0) {
                state.ledGroupsFailures -= 1;
                throw new Error('Network request failed');
            }
            return state.ledGroups;
        },
        subscribe() {
            return () => {};
        },
        async enterRoom() {},
        async exitRoom() {},
        async markRead() {},
        draftReply(conversationId, messageId) {
            let resolve;
            let reject;
            const promise = new Promise((res, rej) => {
                resolve = res;
                reject = rej;
            });
            state.drafts.push({ conversationId, messageId, resolve, reject, promise });
            return promise;
        },
        async sendMessage(input) {
            state.sends.push(input);
            return makeMessage({
                id: 'sent-1',
                conversationId: input.conversationId,
                senderId: 'u1',
                senderName: 'Parvati',
                text: input.text,
                seq: 3,
            });
        },
        async addKnowledge(conversationId, input) {
            state.knowledgeCalls.push({ conversationId, input });
        },
    };
    return { repo, state, rooms };
}

function setupRoom(repo, source = 'api') {
    const h = harness({
        '../data/chat.repository': { getChatRepository: () => repo },
        '../data/chat.session': {
            useChatSession: () => ({
                viewer: { value: { id: 'u1', name: 'Parvati' } },
                role: { value: 'leader' },
            }),
        },
        '../data/chat.config': {
            CHAT_DATA_SOURCE: source,
            CHAT_HINTS_DISMISSED_KEY: 'chat-hints',
        },
    });
    const scope = Vue.effectScope();
    const s = scope.run(() => h.setup('modules/chat/pages/room.vue'));
    return { h, s, scope };
}

async function flush(times = 4) {
    for (let i = 0; i < times; i += 1) {
        await Promise.resolve();
        await Vue.nextTick();
        await new Promise((resolve) => setImmediate(resolve));
    }
}

async function waitFor(predicate, timeoutMs = 1500) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (predicate()) return true;
        await flush(1);
    }
    return false;
}

async function openRoom(h, cid = 'dm-1') {
    h.hooks.onLoad[0]({ conversationId: cid });
    await flush(10);
}

test('stale Draft reply response is ignored after the leader sends a manual answer', async () => {
    toasts.length = 0;
    const { repo, state, rooms } = createFakeRepo();
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(await waitFor(() => s.canDraftReply.value), true);
        const msg = rooms['dm-1'].messages[0];

        void s.createDraftReply(msg);
        await waitFor(() => state.drafts.length === 1 && s.draftState.value === 'drafting');
        assert.equal(s.draftLoading.value, true);

        s.draft.value = 'Manual answer from the leader';
        s.send();
        await flush();
        assert.equal(state.sends.length, 1);
        assert.equal(s.draft.value, '');
        assert.equal(s.draftState.value, 'idle');

        state.drafts[0].resolve({
            outcome: 'answer',
            text: 'Late assistant draft',
            sourceLabel: 'Campus Tech Meetup 2026',
            canSaveToKnowledge: false,
            saveTargets: [],
        });
        await flush();
        assert.equal(s.draft.value, '');
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.draftSource.value, '');
        assert.equal(s.draftNote.value, '');
        assert.equal(s.replyTo.value, null);
    } finally {
        scope.stop();
    }
});

test('stale Draft reply responses and errors are ignored after selecting Reply', async () => {
    toasts.length = 0;
    const { repo, state, rooms } = createFakeRepo({
        rooms: {
            'dm-1': makeRoom('dm-1', [
                makeMessage({ id: 'm-1', seq: 1, text: 'First question' }),
                makeMessage({ id: 'm-2', seq: 2, text: 'Second question' }),
            ]),
        },
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(await waitFor(() => s.canDraftReply.value), true);
        const [first, second] = rooms['dm-1'].messages;

        void s.createDraftReply(first);
        await waitFor(() => state.drafts.length === 1 && s.draftState.value === 'drafting');
        s.actionMessage.value = second;
        s.selectAction('reply');
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.replyTo.value.id, 'm-2');

        state.drafts[0].resolve({
            outcome: 'answer',
            text: 'Stale reply draft',
            sourceLabel: 'Campus Tech Meetup 2026',
            canSaveToKnowledge: false,
            saveTargets: [],
        });
        await flush();
        assert.equal(s.draft.value, '');
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.draftSource.value, '');
        assert.equal(s.replyTo.value.id, 'm-2');

        void s.createDraftReply(second);
        await waitFor(() => state.drafts.length === 2 && s.draftState.value === 'drafting');
        s.actionMessage.value = first;
        s.selectAction('reply');
        state.drafts[1].reject(new Error('Upstream timeout'));
        await flush();
        assert.equal(toasts.length, 0);
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.replyTo.value.id, 'm-1');
    } finally {
        scope.stop();
    }
});

test('stale Draft reply response is ignored after switching rooms', async () => {
    const { repo, state, rooms } = createFakeRepo({
        rooms: {
            'dm-1': makeRoom('dm-1', [makeMessage()]),
            'dm-2': makeRoom('dm-2', [
                makeMessage({ id: 'm-other', conversationId: 'dm-2', text: 'Other room' }),
            ]),
        },
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(await waitFor(() => s.canDraftReply.value), true);
        const firstRoomMessage = rooms['dm-1'].messages[0];
        void s.createDraftReply(firstRoomMessage);
        await waitFor(() => state.drafts.length === 1 && s.draftState.value === 'drafting');

        s.conversationId.value = 'dm-2';
        await flush(10);
        assert.equal(s.room.value.conversation.id, 'dm-2');
        assert.equal(s.draftState.value, 'idle');

        state.drafts[0].resolve({
            outcome: 'answer',
            text: 'Draft from the previous room',
            sourceLabel: 'Campus Tech Meetup 2026',
            canSaveToKnowledge: false,
            saveTargets: [],
        });
        await flush();
        assert.equal(s.draft.value, '');
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.draftSource.value, '');
        assert.equal(s.draftNote.value, '');
        assert.equal(s.room.value.conversation.id, 'dm-2');
    } finally {
        scope.stop();
    }
});

test('Draft reply result is discarded if its target message is recalled while in flight', async () => {
    const { repo, state, rooms } = createFakeRepo();
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(await waitFor(() => s.canDraftReply.value), true);
        const msg = rooms['dm-1'].messages[0];
        void s.createDraftReply(msg);
        await waitFor(() => state.drafts.length === 1 && s.draftState.value === 'drafting');

        s.applyRecall({
            ...msg,
            text: '',
            recalled: true,
            redactedAt: '2026-12-23T01:00:02Z',
        });
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.replyTo.value, null);

        state.drafts[0].resolve({
            outcome: 'answer',
            text: 'Draft for a recalled message',
            sourceLabel: 'Campus Tech Meetup 2026',
            canSaveToKnowledge: false,
            saveTargets: [],
        });
        await flush();
        assert.equal(s.draft.value, '');
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.draftNote.value, '');
    } finally {
        scope.stop();
    }
});

test('led-groups discovery retries after a transient failure on a later onShow', async () => {
    const { repo, state } = createFakeRepo({ ledGroupsFailures: 1 });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(state.listLedGroupsCalls, 1);
        assert.equal(s.ledGroups.value.length, 0);
        assert.equal(s.canDraftReply.value, false);

        h.hooks.onShow[0]();
        assert.equal(await waitFor(() => state.listLedGroupsCalls === 2), true);
        await flush();
        assert.equal(s.ledGroups.value.length, 1);
        assert.equal(s.canDraftReply.value, true);
    } finally {
        scope.stop();
    }
});

test('save-to-knowledge forwards an explicit null activity for the General selection', async () => {
    toasts.length = 0;
    const { repo, state } = createFakeRepo();
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        s.postSendPrompt.value = {
            text: 'This answer applies to the whole group.',
            topic: 'general',
            activityId: null,
            targets: [],
        };
        s.saveTargets.value = [
            {
                groupId: 'grp-1',
                conversationId: 'grp-1',
                name: 'Campus Tech Meetup 2026',
                orgId: 1,
                orgName: 'Campus Tech Club',
                activityIds: [101],
            },
        ];
        s.selectedSaveTargetId.value = 'grp-1';
        s.saveActivityId.value = null;
        s.saveTopic.value = 'general';

        await s.saveToGroup();
        assert.equal(state.knowledgeCalls.length, 1);
        assert.equal(state.knowledgeCalls[0].conversationId, 'grp-1');
        assert.equal('activityId' in state.knowledgeCalls[0].input, true);
        assert.equal(state.knowledgeCalls[0].input.activityId, null);
        assert.equal(state.knowledgeCalls[0].input.statement, 'This answer applies to the whole group.');
        assert.equal(s.postSendPrompt.value, null);
    } finally {
        scope.stop();
    }
});

test('Draft reply stores structured sources and Discard can be undone', async () => {
    const { repo, state, rooms } = createFakeRepo();
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(await waitFor(() => s.canDraftReply.value), true);
        const msg = rooms['dm-1'].messages[0];
        void s.createDraftReply(msg);
        await waitFor(() => state.drafts.length === 1 && s.draftState.value === 'drafting');

        state.drafts[0].resolve({
            outcome: 'answer',
            text: 'Bring a laptop with Python 3.12 installed.',
            sourceLabel: 'From Campus Tech Meetup 2026 · Shiva · 25 Dec · Campus Tech Meetup 2026',
            sources: [
                {
                    kind: 'activity',
                    label: 'From Campus Tech Meetup 2026',
                    activityId: 101,
                },
                {
                    kind: 'knowledge',
                    label: 'Shiva · 25 Dec · Campus Tech Meetup 2026',
                    groupId: 'grp-1',
                },
            ],
            canSaveToKnowledge: false,
            saveTargets: [],
        });
        await flush();

        assert.equal(s.draftState.value, 'ready');
        assert.equal(s.draft.value, 'Bring a laptop with Python 3.12 installed.');
        assert.deepEqual(
            s.draftSourceChips.value.map((chip) => [chip.kindLabel, chip.label]),
            [
                ['Activity', 'Campus Tech Meetup 2026'],
                ['Knowledge', 'Shiva · 25 Dec'],
            ],
        );

        s.discardDraft();
        assert.equal(s.draftState.value, 'idle');
        assert.equal(s.draft.value, '');
        assert.equal(s.replyTo.value, null);
        assert.equal(s.draftSources.value.length, 0);
        assert.equal(s.discardedDraft.value?.draft, 'Bring a laptop with Python 3.12 installed.');

        s.restoreDiscardedDraft();
        assert.equal(s.draftState.value, 'ready');
        assert.equal(s.draft.value, 'Bring a laptop with Python 3.12 installed.');
        assert.equal(s.replyTo.value.id, msg.id);
        assert.equal(s.draftSources.value.length, 2);
        s.clearDiscardedDraft();
    } finally {
        scope.stop();
    }
});

test('group sections keep non-adjacent question targets so compact assistant cards can quote them', async () => {
    const room = makeRoom('grp-q', [
        makeMessage({
            id: 'q-1',
            conversationId: 'grp-q',
            senderId: 'u2',
            senderName: 'Arjun',
            seq: 1,
            text: 'Do we need to bring our own laptops?',
        }),
        makeMessage({
            id: 'q-2',
            conversationId: 'grp-q',
            senderId: 'u2',
            senderName: 'Arjun',
            seq: 2,
            text: 'Is lunch provided during the bootcamp?',
        }),
        makeMessage({
            id: 'a-1',
            conversationId: 'grp-q',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            seq: 3,
            text: 'Yes — bring a laptop with Python 3.12 installed.',
            replyToId: 'q-1',
            assistant: {
                outcome: 'answer',
                headline: 'Laptop requirement',
                body: 'Yes — bring a laptop with Python 3.12 installed.',
                sources: [{ label: 'From the activity page', activityId: 101 }],
                suggestions: [],
                topic: 'laptop',
            },
        }),
        makeMessage({
            id: 'a-2',
            conversationId: 'grp-q',
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            seq: 4,
            text: 'I’ve passed this to the organizers.',
            replyToId: 'q-2',
            assistant: {
                outcome: 'passed-on',
                headline: 'Passed to the organizers',
                body: 'I’ve passed this to the organizers.',
                sources: [],
                suggestions: [],
                topic: 'lunch',
            },
        }),
    ]);
    room.conversation.kind = 'group';
    room.conversation.title = 'Code Sprint 2026';
    room.conversation.assistantMode = 'auto';
    room.conversation.isLeader = false;
    room.conversation.peerId = null;
    room.group = {
        id: 'grp-q',
        orgId: 'org-1',
        name: 'Code Sprint 2026',
        description: 'Questions and updates for Code Sprint 2026.',
        memberCount: 3,
        members: [
            { id: 'u1', name: 'Parvati', role: 'leader', joinedAt: '2026-12-23T00:00:00Z' },
            { id: 'u2', name: 'Arjun', role: 'member', joinedAt: '2026-12-23T00:00:00Z' },
            {
                id: 'agent-assistant',
                name: 'Assistant',
                isAgent: true,
                role: 'member',
                joinedAt: '2026-12-23T00:00:00Z',
            },
        ],
        leaderIds: ['u1'],
        adminIds: ['u1'],
        activityIds: [101],
        assistant: { mode: 'auto', pausedUntil: null },
        assistantEnabled: true,
        inviteToken: 'invite-test',
        createdAt: '2026-12-23T00:00:00Z',
    };
    const { repo } = createFakeRepo({ rooms: { 'grp-q': room } });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h, 'grp-q');
        const items = s.sections.value[0].items;
        assert.deepEqual(items.map((item) => item.message.id), ['q-1', 'q-2', 'a-1', 'a-2']);
        assert.equal(items[0].replyTo, null);
        assert.equal(items[1].replyTo, null);
        assert.equal(items[2].replyTo.id, 'q-1');
        assert.equal(items[2].previousId, 'q-2');
        assert.equal(items[3].replyTo.id, 'q-2');
        assert.equal(items[3].previousId, 'a-1');
        assert.notEqual(items[3].replyTo.id, items[3].previousId);
    } finally {
        scope.stop();
    }
});

test('long-pressing Maya lists assistant sources beneath Reply and Copy and routes each source action', async () => {
    const room = makeRoom('grp-src', [
        makeMessage({
            id: 'm-source',
            conversationId: 'grp-src',
            senderId: 'u2',
            senderName: 'Arjun',
            seq: 1,
            text: 'The deadline is Friday 23:59.',
        }),
        makeMessage({
            id: 'a-src',
            conversationId: 'grp-src',
            senderId: 'agent-assistant',
            senderName: 'Maya',
            senderKind: 'agent',
            seq: 2,
            text: 'The organizers are confirming this.',
            assistant: {
                outcome: 'confirming',
                headline: 'Organizers confirming',
                body: 'The organizers are confirming this.',
                sources: [
                    { label: 'From the activity page', activityId: 101 },
                    { label: 'Arjun · 12 Dec', messageId: 'm-source' },
                    { label: 'Organizer note' },
                ],
                suggestions: [],
                topic: 'deadline',
            },
        }),
    ]);
    room.conversation.kind = 'group';
    room.conversation.title = 'Code Sprint 2026';
    room.conversation.assistantMode = 'auto';
    room.conversation.isLeader = false;
    room.conversation.peerId = null;
    room.activities = [
        {
            id: 101,
            orgId: 'org-1',
            title: 'Code Sprint 2026',
            status: 'PUBLISHED',
            description: 'Code sprint',
            dateLabel: '18–20 Dec 2026',
            venue: 'Innovation Hall B201',
            publicFacts: [],
            requirements: [],
            editableBy: [],
        },
    ];
    room.group = {
        id: 'grp-src',
        orgId: 'org-1',
        name: 'Code Sprint 2026',
        description: 'Questions and updates for Code Sprint 2026.',
        memberCount: 3,
        members: [
            { id: 'u1', name: 'Parvati', role: 'leader', joinedAt: '2026-12-23T00:00:00Z' },
            { id: 'u2', name: 'Arjun', role: 'member', joinedAt: '2026-12-23T00:00:00Z' },
            {
                id: 'agent-assistant',
                name: 'Maya',
                isAgent: true,
                role: 'member',
                joinedAt: '2026-12-23T00:00:00Z',
            },
        ],
        leaderIds: ['u1'],
        adminIds: ['u1'],
        activityIds: [101],
        assistant: { mode: 'auto', pausedUntil: null },
        assistantEnabled: true,
        inviteToken: 'invite-test',
        createdAt: '2026-12-23T00:00:00Z',
    };
    const { repo } = createFakeRepo({ rooms: { 'grp-src': room } });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h, 'grp-src');
        toasts.length = 0;
        const agentMessage = room.messages.find((message) => message.id === 'a-src');
        s.handleLongPress(agentMessage);
        assert.equal(s.showActions.value, true);
        assert.equal(s.actionTitle.value, 'Maya');
        assert.deepEqual(
            s.messageActions.value.map((action) => action.key),
            ['reply', 'copy', 'source:0', 'source:1', 'source:2'],
        );
        assert.deepEqual(
            s.messageActions.value.slice(2).map(({ label, description, icon }) => ({
                label,
                description,
                icon,
            })),
            [
                {
                    label: 'From the activity page',
                    description: 'Open linked activity',
                    icon: 'bookmark',
                },
                {
                    label: 'Arjun · 12 Dec',
                    description: 'Jump to source message',
                    icon: 'arrow-up',
                },
                {
                    label: 'Organizer note',
                    description: 'Source',
                    icon: 'arrow-up',
                },
            ],
        );

        s.selectAction('source:0');
        assert.equal(s.activitySheetId.value, 101);

        s.selectAction('source:1');
        await flush(3);
        assert.equal(s.scrollTarget.value, 'msg-m-source');

        s.selectAction('source:2');
        assert.equal(toasts.at(-1).title, 'Organizer note');
    } finally {
        scope.stop();
    }
});

test('group rooms never show the Personal Assistant typing indicator', async () => {
    const room = makeRoom('grp-1', [
        makeMessage({
            id: 'm-1',
            conversationId: 'grp-1',
            senderId: 'u2',
            senderName: 'Krishna Roy',
            seq: 1,
        }),
    ]);
    room.conversation.kind = 'group';
    room.conversation.title = 'Code Sprint 2026';
    room.conversation.assistantMode = 'auto';
    room.conversation.isLeader = false;
    room.conversation.peerId = null;
    room.group = {
        id: 'grp-1',
        orgId: 'org-1',
        name: 'Code Sprint 2026',
        description: 'Official Q&A chat',
        memberCount: 3,
        members: [
            { id: 'u1', name: 'Parvati', role: 'leader', joinedAt: '2026-12-23T00:00:00Z' },
            { id: 'u2', name: 'Krishna Roy', role: 'member', joinedAt: '2026-12-23T00:00:00Z' },
            {
                id: 'agent-assistant',
                name: 'Assistant',
                isAgent: true,
                role: 'member',
                joinedAt: '2026-12-23T00:00:00Z',
            },
        ],
        leaderIds: ['u1'],
        adminIds: ['u1'],
        activityIds: [101],
        assistant: { mode: 'auto', pausedUntil: null },
        assistantEnabled: true,
        inviteToken: 'invite-test',
        createdAt: '2026-12-23T00:00:00Z',
    };
    const { repo, state } = createFakeRepo({ rooms: { 'grp-1': room } });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h, 'grp-1');
        s.draft.value = 'Do we need a laptop?';
        s.send();
        await flush(6);
        assert.equal(state.sends.length, 1);
        assert.equal(s.isPersonalAssistant.value, false);
        assert.equal(s.assistantTyping.value, false);
    } finally {
        scope.stop();
    }
});

test('save picker metadata keeps organization names and drops member-count subtitles', async () => {
    const { repo } = createFakeRepo();
    const { h, s, scope } = setupRoom(repo, 'mock');
    try {
        await openRoom(h);
        const apiTarget = s.conversationToSaveTarget({
            ...makeLedGroup(),
            subtitle: 'CESS',
            activityIds: [101, 102],
        });
        assert.equal(apiTarget.orgName, 'CESS');
        assert.equal(s.saveTargetMeta(apiTarget), 'CESS · 2 linked activities');

        const mockTarget = s.conversationToSaveTarget({
            ...makeLedGroup(),
            subtitle: '42 members · Code Sprint 2026',
            activityIds: [101],
        });
        assert.equal(mockTarget.orgName, '');
        assert.equal(s.saveTargetMeta(mockTarget), '1 linked activity');
    } finally {
        scope.stop();
    }
});
