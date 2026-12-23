import test from 'node:test';
import assert from 'node:assert/strict';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const stopPullDownCalls = [];
globalThis.uni = {
    showToast() {},
    navigateTo() {},
    navigateBack() {},
    reLaunch() {},
    stopPullDownRefresh() {
        stopPullDownCalls.push(true);
    },
    getStorageSync() {
        return '';
    },
    setStorageSync() {},
    setClipboardData() {},
    getSystemInfoSync() {
        return {};
    },
    showModal() {},
};

function conversation(overrides = {}) {
    return {
        id: 'dm-1',
        kind: 'direct',
        title: 'Dana',
        subtitle: 'Direct message',
        lastMessage: 'Hello',
        lastMessageAt: '2026-12-23T09:00:00Z',
        lastMessageSenderId: 'u-dana',
        unreadCount: 0,
        assistantMode: 'off',
        assistantPaused: false,
        isLeader: false,
        isAdmin: false,
        memberCount: 2,
        activityTitles: [],
        peerId: 'u-dana',
        openQuestionCount: 0,
        ...overrides,
    };
}

function personalAssistantConversation() {
    return conversation({
        id: 'dm-personal-assistant',
        title: 'Personal Assistant',
        subtitle: 'Create, edit & manage activities',
        lastMessage: 'Ready',
        peerId: 'pa-u-lin',
        isPersonalAssistant: true,
    });
}

function createFakeRepo() {
    const state = {
        conversations: [conversation(), personalAssistantConversation()],
        personalDmCalls: 0,
        personalDmQueue: [],
        listener: null,
    };
    const repo = {
        source: 'mock',
        getViewer() {
            return { id: 'u-lin', name: 'Lin Wei' };
        },
        async listConversations() {
            return state.conversations.map((item) => ({ ...item }));
        },
        async listLeaderNotifications() {
            return [];
        },
        async openPersonalAssistantDm() {
            state.personalDmCalls += 1;
            const next = state.personalDmQueue.shift();
            if (next instanceof Error) throw next;
            if (typeof next === 'function') return next();
            return next;
        },
        subscribe(listener) {
            state.listener = listener;
            return () => {
                if (state.listener === listener) state.listener = null;
            };
        },
    };
    return { repo, state };
}

function setupInbox(repo) {
    const session = {
        role: Vue.ref('president'),
        meta: Vue.ref({ label: 'President' }),
        viewer: Vue.ref({ id: 'u-lin', name: 'Lin Wei' }),
    };
    const h = harness({
        '../data/chat.repository': { getChatRepository: () => repo },
        '../data/chat.session': { useChatSession: () => session },
        '../data/chat.config': {
            CHAT_DATA_SOURCE: 'mock',
            CHAT_HINTS_DISMISSED_KEY: 'chat-hints',
        },
    });
    const scope = Vue.effectScope();
    const s = scope.run(() => h.setup('modules/chat/pages/inbox.vue'));
    return { h, s, scope };
}

async function flush(times = 6) {
    for (let i = 0; i < times; i += 1) {
        await Promise.resolve();
        await Vue.nextTick();
        await new Promise((resolve) => setImmediate(resolve));
    }
}

test('failed Personal Assistant eligibility lookup retries on show and pull-to-refresh', async () => {
    const { repo, state } = createFakeRepo();
    const eligible = {
        eligible: true,
        conversationId: 'dm-personal-assistant',
        agentSub: 'pa-u-lin',
        assistantName: 'Campusly Assistant',
        defaultTimezone: 'Asia/Shanghai',
        organizations: [],
    };
    state.personalDmQueue.push(new Error('503 unavailable'), eligible);
    const { h, s, scope } = setupInbox(repo);
    try {
        h.hooks.onShow[0]();
        await flush();
        assert.equal(state.personalDmCalls, 1);
        assert.equal(s.personalDm.value, null);

        h.hooks.onShow[0]();
        await flush();
        assert.equal(state.personalDmCalls, 2);
        assert.equal(s.personalDm.value.eligible, true);

        state.personalDmQueue.push({ ...eligible, eligible: false, conversationId: null });
        h.hooks.onPullDownRefresh[0]();
        await flush();
        assert.equal(state.personalDmCalls, 3);
        assert.equal(s.personalDm.value.eligible, false);
        assert.ok(stopPullDownCalls.length > 0);
    } finally {
        scope.stop();
    }
});

test('inbox search ignores the pinned Personal Assistant conversation row', async () => {
    const { repo } = createFakeRepo();
    const { h, s, scope } = setupInbox(repo);
    try {
        h.hooks.onShow[0]();
        await flush();
        assert.equal(s.filtered.value.length, 1);
        assert.equal(s.isEmpty.value, false);

        s.search.value = 'personal assistant';
        await flush(2);
        assert.equal(s.filtered.value.length, 0);
        assert.equal(s.noResults.value, true);

        s.conversations.value = [personalAssistantConversation()];
        await flush(2);
        assert.equal(s.isEmpty.value, true);
    } finally {
        scope.stop();
    }
});
