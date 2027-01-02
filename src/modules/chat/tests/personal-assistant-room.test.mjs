import test from 'node:test';
import assert from 'node:assert/strict';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const toasts = [];
const navigations = [];
globalThis.uni = {
    showToast: (opts) => toasts.push(opts),
    navigateTo: (opts) => navigations.push(opts),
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

const PA_ID = 'pa-1';

function makeProposal(overrides = {}) {
    return {
        proposal_id: 'prop-1',
        conversation_id: PA_ID,
        org_id: 12,
        org_name: 'CESS',
        revision: 1,
        status: 'pending_approval',
        kind: 'create_activity_bundle',
        title: 'Create Python Workshop',
        summary: '1 session · 60 seats',
        cloned_from: null,
        changes_from_previous: [],
        allowed_variants: ['publish', 'draft'],
        preferred_variant: 'publish',
        publish_blockers: [],
        warnings: [],
        expires_at: '2026-12-24T09:00:00Z',
        created_at: '2026-12-23T09:00:00Z',
        updated_at: '2026-12-23T09:00:00Z',
        actions: [
            {
                type: 'create_activity_bundle',
                title: 'Python Workshop',
                activity_type: 'WORKSHOP',
                category: 'Technology',
                entry_mode: 'REGISTERED',
                max_participants: 60,
                has_waitlist: true,
                waitlist_max: 20,
                questionnaire_questions: [],
                reviewer_emails: [],
                create_group: true,
                sessions: [],
            },
        ],
        decision: null,
        execution_result: null,
        error: null,
        ...overrides,
    };
}

function makeProposalMessage(revision = 1, proposalId = 'prop-1') {
    return {
        id: `pa-msg-${revision}`,
        conversationId: PA_ID,
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text: 'Review proposal',
        createdAt: `2026-12-23T09:0${revision}:00Z`,
        mentions: [],
        personalAssistant: {
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready.',
            proposalId,
            revision,
            proposalKind: 'create_activity_bundle',
            summary: '1 session · 60 seats',
            suggestions: [],
        },
    };
}

function makeReplyMessage(id, createdAt, suggestions, proposalId = 'prop-1') {
    return {
        id,
        conversationId: PA_ID,
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text: 'Done',
        createdAt,
        mentions: [],
        personalAssistant: {
            kind: 'reply',
            headline: 'Done',
            body: 'Published Python Workshop.',
            proposalId,
            suggestions,
        },
    };
}

function makeRoom(messages = []) {
    return {
        conversation: {
            id: PA_ID,
            kind: 'direct',
            title: 'Personal Assistant',
            subtitle: 'Create, edit & manage activities',
            lastMessage: messages[messages.length - 1]?.text ?? 'No messages yet',
            lastMessageAt: null,
            lastMessageSenderId: null,
            unreadCount: 0,
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: true,
            isAdmin: false,
            memberCount: 2,
            activityTitles: [],
            peerId: 'pa-u-lin',
            openQuestionCount: 0,
            isPersonalAssistant: true,
        },
        group: null,
        messages,
        activities: [],
        knowledge: [],
        viewerStatuses: [],
        viewer: { id: 'u-lin', name: 'Shiva' },
    };
}

function createFakeRepo({
    messages = [],
    olderMessages = [],
    proposals = {},
    decideQueue = [],
} = {}) {
    const state = {
        listener: null,
        getProposalCalls: [],
        decideCalls: [],
        sends: [],
        proposals: { ...proposals },
        olderMessages: [...olderMessages],
        decideQueue: [...decideQueue],
    };
    let releaseRoom = null;
    const repo = {
        source: 'mock',
        getViewer() {
            return { id: 'u-lin', name: 'Shiva' };
        },
        async getRoom() {
            return makeRoom(messages);
        },
        async loadOlderMessages() {
            return [...state.olderMessages];
        },
        async enterRoom() {},
        async exitRoom() {},
        async markRead() {},
        subscribe(listener) {
            state.listener = listener;
            return () => {
                if (state.listener === listener) state.listener = null;
            };
        },
        async listLeaderNotifications() {
            return [];
        },
        async refreshRoomAssistant() {
            return {
                assistantMode: 'off',
                assistantPaused: false,
                pausedUntil: null,
                knowledge: [],
                assistantUnavailable: false,
            };
        },
        async listLedGroups() {
            return [
                {
                    id: 'g-1',
                    kind: 'group',
                    title: 'Code Sprint',
                    subtitle: '',
                    lastMessage: '',
                    lastMessageAt: null,
                    lastMessageSenderId: null,
                    unreadCount: 0,
                    assistantMode: 'auto',
                    assistantPaused: false,
                    isLeader: true,
                    isAdmin: false,
                    memberCount: 2,
                    activityTitles: [],
                    peerId: null,
                    openQuestionCount: 0,
                },
            ];
        },
        async getProposal(proposalId) {
            state.getProposalCalls.push(proposalId);
            return state.proposals[proposalId] ?? null;
        },
        async decideProposal(proposalId, input) {
            state.decideCalls.push({ proposalId, input });
            if (state.decideQueue.length > 0) {
                const next = state.decideQueue.shift();
                if (next instanceof Error) throw next;
                if (typeof next === 'function') return next(proposalId, input);
                return next;
            }
            return { ...makeProposal(), status: 'executed' };
        },
        async sendMessage(input) {
            state.sends.push(input);
            return {
                id: 'sent-1',
                conversationId: input.conversationId,
                senderId: 'u-lin',
                senderName: 'Shiva',
                senderKind: 'human',
                text: input.text,
                createdAt: '2026-12-23T09:10:00Z',
                mentions: [],
            };
        },
        async getActivity() {
            return null;
        },
        async addKnowledge() {},
        async removeKnowledge() {},
        async draftReply() {
            throw new Error('Draft reply must not be called in the Personal Assistant DM');
        },
    };
    return { repo, state };
}

function setupRoom(repo, source = 'mock') {
    const h = harness({
        '../data/chat.repository': { getChatRepository: () => repo },
        '../data/chat.session': {
            useChatSession: () => ({
                viewer: { value: { id: 'u-lin', name: 'Shiva' } },
                role: { value: 'president' },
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

async function flush(times = 6) {
    for (let i = 0; i < times; i += 1) {
        await Promise.resolve();
        await Vue.nextTick();
        await new Promise((resolve) => setImmediate(resolve));
    }
}

async function openRoom(h, cid = PA_ID) {
    h.hooks.onLoad[0]({ conversationId: cid });
    await flush(10);
}

function apiError(statusCode, code, message, extra = {}) {
    const error = new Error(message);
    error.statusCode = statusCode;
    error.code = code;
    error.data = { error: code, message, ...extra };
    return error;
}

test('Personal Assistant room shows starter chips, hides Draft reply and preloads proposal state', async () => {
    const p1 = makeProposal();
    const { repo, state } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': p1 },
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(s.isPersonalAssistant.value, true);
        assert.equal(s.isLeader.value, true);
        assert.equal(s.canDraftReply.value, false);
        assert.match(s.composerPlaceholder.value, /Personal Assistant/);
        assert.deepEqual(s.PERSONAL_STARTER_CHIPS, [
            'Create a workshop',
            'Clone a past activity',
            "Today's attendance report",
            "Assign volunteers for today's session",
        ]);
        assert.equal(state.getProposalCalls.includes('prop-1'), true);
        assert.equal(s.proposalCache.value['prop-1'].revision, 1);
    } finally {
        scope.stop();
    }
});

test('loading earlier messages hydrates proposal cards from scrollback', async () => {
    const latestMessage = { ...makeProposalMessage(1, 'prop-latest'), seq: 10 };
    const olderMessage = {
        ...makeProposalMessage(1, 'prop-old'),
        id: 'pa-msg-old',
        seq: 2,
    };
    const { repo, state } = createFakeRepo({
        messages: [latestMessage],
        olderMessages: [olderMessage],
        proposals: {
            'prop-latest': makeProposal(),
            'prop-old': makeProposal({
                proposal_id: 'prop-old',
                title: 'Create Older Workshop',
            }),
        },
    });
    const { h, s, scope } = setupRoom(repo, 'api');
    try {
        await openRoom(h);
        assert.deepEqual(state.getProposalCalls, ['prop-latest']);
        await s.loadEarlier();
        await flush(6);
        assert.deepEqual(state.getProposalCalls.sort(), ['prop-latest', 'prop-old']);
        assert.equal(s.proposalCache.value['prop-old'].title, 'Create Older Workshop');
    } finally {
        scope.stop();
    }
});

test('room refresh skips cached terminal proposals while refreshing pending ones', async () => {
    const terminalMessage = {
        ...makeProposalMessage(1, 'prop-terminal'),
        id: 'pa-msg-terminal',
        seq: 2,
    };
    const pendingMessage = {
        ...makeProposalMessage(1, 'prop-pending'),
        id: 'pa-msg-pending',
        seq: 3,
    };
    const terminal = makeProposal({
        proposal_id: 'prop-terminal',
        status: 'executed',
        decision: {
            decision: 'approve',
            variant: 'publish',
            decided_at: '2026-12-23T09:06:00Z',
        },
    });
    const pending = makeProposal({ proposal_id: 'prop-pending' });
    const { repo, state } = createFakeRepo({
        messages: [terminalMessage, pendingMessage],
        proposals: {
            'prop-terminal': terminal,
            'prop-pending': pending,
        },
    });
    const { h, s, scope } = setupRoom(repo, 'api');
    try {
        await openRoom(h);
        const callsFor = (proposalId) =>
            state.getProposalCalls.filter((id) => id === proposalId).length;
        assert.equal(callsFor('prop-terminal'), 1);
        assert.equal(callsFor('prop-pending'), 1);

        await s.load(true);
        await flush(6);
        assert.equal(callsFor('prop-terminal'), 1);
        assert.equal(callsFor('prop-pending'), 2);

        await s.reloadRoomMetadata();
        await flush(6);
        assert.equal(callsFor('prop-terminal'), 1);
        assert.equal(callsFor('prop-pending'), 3);

        await s.refreshProposal('prop-terminal', true);
        await flush(2);
        assert.equal(callsFor('prop-terminal'), 2);
    } finally {
        scope.stop();
    }
});

test('a 404 proposal refresh clears stale cached detail and shows unavailable error', async () => {
    const { repo, state } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': makeProposal() },
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(s.proposalCache.value['prop-1'].title, 'Create Python Workshop');
        delete state.proposals['prop-1'];

        await s.refreshProposal('prop-1', true);
        await flush(2);
        assert.equal(s.proposalCache.value['prop-1'], undefined);
        assert.equal(s.proposalErrors.value['prop-1'], 'Proposal details are unavailable.');
    } finally {
        scope.stop();
    }
});

test('new proposal revision or receipt message refreshes the shared proposal cache', async () => {
    const p1 = makeProposal();
    const p2 = makeProposal({ revision: 2, changes_from_previous: ['Max participants: 60 → 80'] });
    const { repo, state } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': p1 },
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(s.proposalCache.value['prop-1'].revision, 1);
        const callsBefore = state.getProposalCalls.length;

        state.proposals['prop-1'] = p2;
        state.listener({
            type: 'message',
            conversationId: PA_ID,
            message: makeProposalMessage(2),
        });
        await flush(10);
        assert.ok(state.getProposalCalls.length > callsBefore);
        assert.equal(s.proposalCache.value['prop-1'].revision, 2);
        assert.deepEqual(s.proposalCache.value['prop-1'].changes_from_previous, [
            'Max participants: 60 → 80',
        ]);

        // A Done receipt reply carrying proposalId also refreshes the cache.
        const done = {
            id: 'pa-done',
            conversationId: PA_ID,
            senderId: 'pa-u-lin',
            senderName: 'Campusly Assistant',
            senderKind: 'agent',
            text: 'Done',
            createdAt: '2026-12-23T09:05:00Z',
            mentions: [],
            personalAssistant: {
                kind: 'reply',
                headline: 'Done',
                body: 'Created and published Python Workshop.',
                activityId: 105,
                proposalId: 'prop-1',
                suggestions: [],
            },
        };
        const executed = makeProposal({
            revision: 2,
            status: 'executed',
            decision: { decision: 'approve', variant: 'publish', decided_at: '2026-12-23T09:06:00Z' },
            execution_result: {
                summary: 'Created and published Python Workshop (1 session).',
                activity_id: 105,
                activity_status: 'PUBLISHED',
                created_session_ids: [601],
                created_window_ids: [],
                assigned_volunteer_student_ids: [],
                group_conversation_id: null,
            },
        });
        const beforeDone = state.getProposalCalls.length;
        state.proposals['prop-1'] = executed;
        state.listener({ type: 'message', conversationId: PA_ID, message: done });
        await flush(10);
        assert.ok(state.getProposalCalls.length > beforeDone);
        assert.equal(s.proposalCache.value['prop-1'].status, 'executed');
    } finally {
        scope.stop();
    }
});

test('proposal decision error mapping handles 403, 409 superseded, stale current_proposal, 422 inline and 503', async () => {
    const toastsCount = () => toasts.length;
    const makeSetup = (decideQueue) => {
        const p1 = makeProposal();
        const fake = createFakeRepo({
            messages: [makeProposalMessage(1)],
            proposals: { 'prop-1': p1 },
            decideQueue,
        });
        const ctx = setupRoom(fake.repo);
        return { ...fake, ...ctx };
    };

    // 403 permission_denied with a 403 proposal refresh (full DM revocation) disables the card.
    {
        toasts.length = 0;
        const { repo, s, h, scope } = makeSetup([
            apiError(403, 'permission_denied', 'Organizer access is no longer active'),
        ]);
        try {
            await openRoom(h);
            repo.getProposal = async () => {
                throw apiError(403, 'permission_denied', 'Organizer access is no longer active');
            };
            await s.onProposalDecision(s.messages.value[0], {
                decision: 'approve',
                variant: 'publish',
            });
            await flush(4);
            assert.equal(s.proposalForbidden.value['prop-1'], true);
            assert.equal(toasts.at(-1).title, 'Organizer access is no longer active');
            assert.deepEqual(s.proposalDecidingKeys.value, {});
        } finally {
            scope.stop();
        }
    }

    // 409 proposal_superseded re-fetches and toasts.
    {
        toasts.length = 0;
        const updated = makeProposal({ revision: 2, status: 'superseded' });
        const { repo, state, s, h, scope } = makeSetup([
            apiError(409, 'proposal_superseded', 'A newer revision is available.'),
        ]);
        state.proposals['prop-1'] = makeProposal();
        try {
            await openRoom(h);
            state.proposals['prop-1'] = updated;
            const callsBefore = state.getProposalCalls.length;
            await s.onProposalDecision(s.messages.value[0], {
                decision: 'approve',
                variant: 'publish',
            });
            await flush(6);
            assert.ok(state.getProposalCalls.length > callsBefore);
            assert.equal(s.proposalCache.value['prop-1'].revision, 2);
            assert.equal(toasts.at(-1).title, 'A newer revision is below');
        } finally {
            scope.stop();
        }
    }

    // 409 stale_activity applies current_proposal and shows server message.
    {
        toasts.length = 0;
        const current = makeProposal({
            status: 'failed',
            error: { code: 'stale_activity', message: 'Activity changed since this proposal was drafted.' },
        });
        const { s, h, scope } = makeSetup([
            apiError(409, 'stale_activity', 'Activity changed since this proposal was drafted.', {
                current_proposal: current,
            }),
        ]);
        try {
            await openRoom(h);
            await s.onProposalDecision(s.messages.value[0], {
                decision: 'approve',
                variant: 'publish',
            });
            await flush(4);
            assert.equal(s.proposalCache.value['prop-1'].status, 'failed');
            assert.equal(toasts.at(-1).title, 'Activity changed since this proposal was drafted.');
        } finally {
            scope.stop();
        }
    }

    // 422 validation_failed stays inline on the card, no toast.
    {
        toasts.length = 0;
        const before = toastsCount();
        const { s, h, scope } = makeSetup([
            apiError(422, 'validation_failed', 'Max participants must be positive.'),
        ]);
        try {
            await openRoom(h);
            await s.onProposalDecision(s.messages.value[0], {
                decision: 'approve',
                variant: 'publish',
            });
            await flush(4);
            assert.equal(
                s.proposalDecisionErrors.value['prop-1:1'],
                'Max participants must be positive.',
            );
            assert.equal(toasts.length, before);
            assert.deepEqual(s.proposalDecidingKeys.value, {});
        } finally {
            scope.stop();
        }
    }

    // 503 assistant_unavailable shows the exact retry toast and re-enables buttons.
    {
        toasts.length = 0;
        const { s, h, scope } = makeSetup([
            apiError(503, 'assistant_unavailable', 'Unavailable'),
        ]);
        try {
            await openRoom(h);
            await s.onProposalDecision(s.messages.value[0], {
                decision: 'approve',
                variant: 'publish',
            });
            await flush(4);
            assert.equal(
                toasts.at(-1).title,
                'Assistant temporarily unavailable — please try again',
            );
            assert.equal(s.proposalForbidden.value['prop-1'], undefined);
            assert.deepEqual(s.proposalDecidingKeys.value, {});
        } finally {
            scope.stop();
        }
    }
});

test('422 decision error with terminal current_proposal updates cache and removes pending buttons', async () => {
    const failed = makeProposal({
        status: 'failed',
        error: { code: 'validation_failed', message: 'Could not apply this proposal.' },
    });
    const { repo } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [
            apiError(422, 'validation_failed', 'Could not apply this proposal.', {
                current_proposal: failed,
            }),
        ],
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        await s.onProposalDecision(s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        await flush(4);
        assert.equal(s.proposalCache.value['prop-1'].status, 'failed');
        assert.equal(s.proposalDecisionErrors.value['prop-1:1'], undefined);
        assert.equal(s.proposalDecisionErrorForMessage(s.messages.value[0]), '');
        assert.deepEqual(s.proposalDecidingKeys.value, {});

        const html = await harness().render(
            'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
            {
                message: s.messages.value[0],
                proposal: s.proposalCache.value['prop-1'],
                loading: false,
                error: '',
                submitting: false,
                decisionError: s.proposalDecisionErrorForMessage(s.messages.value[0]),
                forbidden: false,
            },
        );
        assert.match(html, /assistant-state-note--danger/);
        assert.match(html, /Could not apply this proposal\./);
        assert.doesNotMatch(html, /assistant-actions/);
        assert.doesNotMatch(html, /Approve &amp; Publish|Save Draft &amp; Edit|Save as Draft/);
    } finally {
        scope.stop();
    }
});

test('422 decision error with pending current_proposal updates cache and keeps inline error', async () => {
    const pendingUpdated = makeProposal({ missing_powers: ['activity.publish'] });
    const { repo } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [
            apiError(422, 'validation_failed', 'Publish permission missing.', {
                current_proposal: pendingUpdated,
            }),
        ],
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        await s.onProposalDecision(s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        await flush(4);
        assert.equal(s.proposalCache.value['prop-1'].status, 'pending_approval');
        assert.deepEqual(s.proposalCache.value['prop-1'].missing_powers, ['activity.publish']);
        assert.equal(s.proposalDecisionErrors.value['prop-1:1'], 'Publish permission missing.');
        assert.deepEqual(s.proposalDecidingKeys.value, {});
    } finally {
        scope.stop();
    }
});

test('403 decision error with current_proposal still updates cache when proposal refresh fails', async () => {
    const failed = makeProposal({
        status: 'failed',
        error: { code: 'not_group_leader', message: 'Only group leaders can post.' },
    });
    const { repo } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [
            apiError(403, 'not_group_leader', 'Only group leaders can post.', {
                current_proposal: failed,
            }),
        ],
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        repo.getProposal = async () => {
            throw new Error('Proposal refresh failed');
        };
        await s.onProposalDecision(s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        await flush(4);
        assert.equal(s.proposalCache.value['prop-1'].status, 'failed');
        assert.equal(s.proposalDecisionErrors.value['prop-1:1'], undefined);
        assert.deepEqual(s.proposalDecidingKeys.value, {});
    } finally {
        scope.stop();
    }
});

test('Cancel omits variant from the decision payload and quick replies send suggestions', async () => {
    const { repo, state } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': makeProposal() },
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        await s.onProposalDecision(s.messages.value[0], { decision: 'cancel' });
        assert.deepEqual(state.decideCalls.at(-1), {
            proposalId: 'prop-1',
            input: { revision: 1, decision: 'cancel' },
        });
        assert.equal('variant' in state.decideCalls.at(-1).input, false);

        s.onSuggestion('Change seats to 80');
        await flush(6);
        assert.deepEqual(state.sends.at(-1), {
            conversationId: PA_ID,
            text: 'Change seats to 80',
            replyToId: undefined,
        });
    } finally {
        scope.stop();
    }
});

test('duplicate decision taps are ignored while the first request is in flight', async () => {
    let resolveDecision;
    const pendingDecision = new Promise((resolve) => {
        resolveDecision = resolve;
    });
    const { repo, state } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [pendingDecision],
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        const first = s.onProposalDecision(s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        const second = s.onProposalDecision(s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        assert.equal(state.decideCalls.length, 1);
        assert.equal(s.proposalDecidingKeys.value['prop-1:1'], true);
        assert.equal(s.proposalSubmittingForMessage(s.messages.value[0]), true);
        resolveDecision({ ...makeProposal(), status: 'executed' });
        await Promise.all([first, second]);
        await flush(4);
        assert.equal(state.decideCalls.length, 1);
        assert.deepEqual(s.proposalDecidingKeys.value, {});
        assert.equal(s.proposalCache.value['prop-1'].status, 'executed');
    } finally {
        scope.stop();
    }
});

test('decisions on different proposals do not block each other or stay locked', async () => {
    let resolveFirst;
    let resolveSecond;
    const firstDecision = new Promise((resolve) => {
        resolveFirst = resolve;
    });
    const secondDecision = new Promise((resolve) => {
        resolveSecond = resolve;
    });
    const messageOne = makeProposalMessage(1, 'prop-1');
    const messageTwo = {
        ...makeProposalMessage(1, 'prop-2'),
        id: 'pa-msg-prop-2',
    };
    const { repo, state } = createFakeRepo({
        messages: [messageOne, messageTwo],
        proposals: {
            'prop-1': makeProposal(),
            'prop-2': makeProposal({ proposal_id: 'prop-2' }),
        },
        decideQueue: [firstDecision, secondDecision],
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        const first = s.onProposalDecision(s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        const second = s.onProposalDecision(s.messages.value[1], {
            decision: 'approve',
            variant: 'publish',
        });
        assert.equal(state.decideCalls.length, 2);
        assert.equal(s.proposalDecidingKeys.value['prop-1:1'], true);
        assert.equal(s.proposalDecidingKeys.value['prop-2:1'], true);
        assert.equal(s.proposalSubmittingForMessage(s.messages.value[0]), true);
        assert.equal(s.proposalSubmittingForMessage(s.messages.value[1]), true);

        resolveFirst({ ...makeProposal(), status: 'executed' });
        await first;
        assert.equal(s.proposalDecidingKeys.value['prop-1:1'], undefined);
        assert.equal(s.proposalDecidingKeys.value['prop-2:1'], true);

        resolveSecond({
            ...makeProposal({ proposal_id: 'prop-2' }),
            status: 'executed',
        });
        await second;
        assert.deepEqual(s.proposalDecidingKeys.value, {});
    } finally {
        scope.stop();
    }
});

test('Open Activity navigates to the president activity detail route', async () => {
    navigations.length = 0;
    const { repo } = createFakeRepo({ messages: [makeProposalMessage(1)] });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        s.openPresidentActivity(105);
        assert.equal(navigations.length, 1);
        assert.match(
            navigations[0].url,
            /modules\/president\/pages\/president-activity-detail\?activityId=105$/,
        );
    } finally {
        scope.stop();
    }
});

test('Personal Assistant typing row renders animated dots while working', async () => {
    const html = await harness().render(
        'modules/chat/components/personal-assistant/personal-typing.vue',
    );
    assert.match(html, /Campusly Assistant/);
    assert.match(html, /Working on it/);
    assert.match(html, /typing-dot--3/);
});

test('sending a Personal Assistant message shows typing until the agent replies', async () => {
    const { repo, state } = createFakeRepo();
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        s.draft.value = 'Create a workshop';
        s.send();
        await flush(8);
        assert.equal(state.sends.length, 1);
        assert.equal(s.assistantTyping.value, true);

        state.listener({
            type: 'message',
            conversationId: PA_ID,
            message: makeProposalMessage(1),
        });
        await flush(6);
        assert.equal(s.assistantTyping.value, false);
    } finally {
        scope.stop();
    }
});

test('Personal Assistant typing indicator clears if no reply arrives', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { repo } = createFakeRepo();
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        s.draft.value = 'Hello';
        s.send();
        await flush(8);
        assert.equal(s.assistantTyping.value, true);

        t.mock.timers.tick(20000);
        assert.equal(s.assistantTyping.value, false);
    } finally {
        scope.stop();
    }
});

function personalDmFixture(organizations) {
    return {
        eligible: organizations.length > 0,
        conversationId: organizations.length > 0 ? PA_ID : null,
        agentSub: organizations.length > 0 ? 'pa-u-krishna' : null,
        assistantName: 'Campusly Assistant',
        defaultTimezone: 'Asia/Shanghai',
        organizations,
    };
}

function attachPersonalDm(repo, organizations) {
    const state = { calls: 0, info: personalDmFixture(organizations) };
    repo.openPersonalAssistantDm = async () => {
        state.calls += 1;
        return { ...state.info };
    };
    return state;
}

test('Personal Assistant starter chips are power-aware and capped at four', async () => {
    const cases = [
        {
            name: 'drafter',
            powers: ['activity.create', 'activity.edit', 'activity.read_internal', 'personal_assistant.use'],
            expected: ['Create a workshop', 'Clone a past activity'],
        },
        {
            name: 'ops',
            powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'personal_assistant.use', 'registration.read', 'volunteer.manage'],
            expected: ["Today's attendance report", 'Open a check-in window', "Assign volunteers for today's session"],
        },
        {
            name: 'fallback read-only',
            powers: ['activity.read_internal', 'registration.read', 'personal_assistant.use'],
            expected: ['Show our upcoming activities', "Check this week's schedule"],
        },
        {
            name: 'group assistant',
            powers: ['activity.read_internal', 'group_assistant.manage', 'personal_assistant.use'],
            expected: ['Check open group questions & conflicts'],
        },
        {
            name: 'notice and org team manager',
            powers: ['activity.read_internal', 'group_notice.send', 'personal_assistant.use'],
            canManageMembers: true,
            expected: [
                'Publish a group notice',
                'Schedule a group notice',
                'Show my scheduled actions',
                'Show my org team & powers',
            ],
        },
        {
            name: 'president capped at four',
            powers: ['activity.create', 'activity.edit', 'activity.publish', 'activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'group_assistant.manage', 'group_notice.send', 'personal_assistant.use', 'registration.read', 'registration.review', 'volunteer.manage'],
            canManageMembers: true,
            expected: [
                'Publish a group notice',
                'Schedule a group notice',
                'Show my scheduled actions',
                'Check open group questions & conflicts',
            ],
        },
    ];
    for (const testCase of cases) {
        const { repo } = createFakeRepo();
        attachPersonalDm(repo, [
            {
                orgId: 12,
                name: 'CESS',
                role: 'MEMBER',
                isActing: false,
                displayTitle: 'Role',
                powers: testCase.powers,
                ...(testCase.canManageMembers ? { canManageMembers: true } : {}),
            },
        ]);
        const { h, s, scope } = setupRoom(repo);
        try {
            await openRoom(h);
            assert.deepEqual(s.personalStarterChips.value, testCase.expected, testCase.name);
            assert.ok(s.personalStarterChips.value.length <= 4);
        } finally {
            scope.stop();
        }
    }
});

test('Personal Assistant starter chips union powers across organizations', async () => {
    const { repo } = createFakeRepo();
    attachPersonalDm(repo, [
        { orgId: 12, name: 'CESS', role: 'MEMBER', isActing: false, displayTitle: null, powers: ['activity.create', 'activity.read_internal'] },
        { orgId: 19, name: 'Robotics', role: 'MEMBER', isActing: false, displayTitle: null, powers: ['attendance.manage', 'attendance.read_stats'] },
    ]);
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.deepEqual(s.personalStarterChips.value, [
            'Create a workshop',
            'Clone a past activity',
            "Today's attendance report",
            'Open a check-in window',
        ]);
    } finally {
        scope.stop();
    }
});

test('decision 403 with a 200 proposal refresh handles partial revocation in place without sticky forbidden', async () => {
    const p1 = makeProposal();
    const { repo, state } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': p1 },
        decideQueue: [apiError(403, 'permission_denied', 'Missing activity.publish permission.')],
    });
    const dm = attachPersonalDm(repo, []);
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        dm.calls = 0;
        toasts.length = 0;
        state.proposals['prop-1'] = makeProposal({ missing_powers: ['activity.publish'] });
        await s.onProposalDecision(s.messages.value[0], { decision: 'approve', variant: 'publish' });
        await flush(4);
        assert.equal(s.proposalForbidden.value['prop-1'], undefined);
        assert.deepEqual(s.proposalCache.value['prop-1'].missing_powers, ['activity.publish']);
        assert.equal(toasts.at(-1).title, 'Missing activity.publish permission.');
        assert.equal(dm.calls, 0);
    } finally {
        scope.stop();
    }
});

test('decision 403 followed by a 403 proposal refresh sets sticky forbidden and refreshes personal DM eligibility', async () => {
    const p1 = makeProposal();
    const { repo } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': p1 },
        decideQueue: [apiError(403, 'permission_denied', 'Organizer access is no longer active')],
    });
    const dm = attachPersonalDm(repo, []);
    const originalGet = repo.getProposal.bind(repo);
    let getCalls = 0;
    repo.getProposal = async (proposalId) => {
        getCalls += 1;
        if (getCalls > 1) throw apiError(403, 'permission_denied', 'Organizer access is no longer active');
        return originalGet(proposalId);
    };
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        dm.calls = 0;
        toasts.length = 0;
        await s.onProposalDecision(s.messages.value[0], { decision: 'approve', variant: 'publish' });
        await flush(4);
        assert.equal(s.proposalForbidden.value['prop-1'], true);
        assert.equal(toasts.at(-1).title, 'Organizer access is no longer active');
        assert.ok(dm.calls >= 1);
    } finally {
        scope.stop();
    }
});

test('decision plumbing forwards narrowing overrides on approve only', async () => {
    const proposal = makeProposal();
    const overrides = {
        send_notice: true,
        selected_notice_conversation_ids: ['g-cess', 'g-code-sprint'],
        save_as_knowledge: false,
        create_group: false,
        publish_children: false,
    };
    const { repo, state } = createFakeRepo({
        messages: [makeProposalMessage(1)],
        proposals: { 'prop-1': proposal },
    });
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        await s.onProposalDecision(s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
            overrides,
        });
        assert.deepEqual(state.decideCalls.at(-1), {
            proposalId: 'prop-1',
            input: {
                revision: 1,
                decision: 'approve',
                variant: 'publish',
                overrides,
            },
        });
        await s.onProposalDecision(s.messages.value[0], {
            decision: 'cancel',
            overrides,
        });
        assert.deepEqual(state.decideCalls.at(-1), {
            proposalId: 'prop-1',
            input: { revision: 1, decision: 'cancel' },
        });
        assert.equal('overrides' in state.decideCalls.at(-1).input, false);
    } finally {
        scope.stop();
    }
});

test('live confirmation reply hides duplicated proposal follow-up chips', async () => {
    const executed = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Published Python Workshop.',
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            follow_up_suggestions: [
                '⏰ Remind groups 24h before close',
                '📋 Open check-in 15m before start',
            ],
        },
    });
    const proposalMessage = makeProposalMessage(1);
    const confirmation = makeReplyMessage(
        'pa-msg-confirm',
        '2026-12-23T09:02:00Z',
        [
            {
                label: '  ⏰ remind groups 24h before close ',
                message: '⏰ Remind groups 24h before close',
            },
        ],
    );
    const { repo } = createFakeRepo({
        messages: [proposalMessage, confirmation],
        proposals: { 'prop-1': executed },
    });
    const { h, s, scope } = setupRoom(repo, 'api');
    try {
        await openRoom(h);
        assert.equal(s.messages.value.length, 2);
        assert.equal(s.hiddenExecutedFollowUpMessageIds.value[proposalMessage.id], true);
        assert.equal(s.shouldHideExecutedFollowUps(s.messages.value[0]), true);
        assert.equal(s.shouldHideExecutedFollowUps(s.messages.value[1]), false);
    } finally {
        scope.stop();
    }
});

test('live confirmation reply with empty suggestions keeps proposal follow-up chips', async () => {
    const executed = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Published Python Workshop.',
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            follow_up_suggestions: ['⏰ Remind groups 24h before close'],
        },
    });
    const proposalMessage = makeProposalMessage(1);
    const confirmation = makeReplyMessage('pa-msg-confirm', '2026-12-23T09:02:00Z', []);
    const { repo } = createFakeRepo({
        messages: [proposalMessage, confirmation],
        proposals: { 'prop-1': executed },
    });
    const { h, s, scope } = setupRoom(repo, 'api');
    try {
        await openRoom(h);
        assert.equal(s.hiddenExecutedFollowUpMessageIds.value[proposalMessage.id], undefined);
        assert.equal(s.shouldHideExecutedFollowUps(s.messages.value[0]), false);
    } finally {
        scope.stop();
    }
});

test('initial proposal GET 403 sets forbidden and refreshes personal DM eligibility', async () => {
    const { repo } = createFakeRepo({ messages: [makeProposalMessage(1)] });
    repo.getProposal = async () => {
        throw apiError(403, 'permission_denied', 'Organizer access is no longer active');
    };
    const dm = attachPersonalDm(repo, []);
    const { h, s, scope } = setupRoom(repo);
    try {
        await openRoom(h);
        assert.equal(s.proposalForbidden.value['prop-1'], true);
        assert.ok(dm.calls >= 1);
    } finally {
        scope.stop();
    }
});
