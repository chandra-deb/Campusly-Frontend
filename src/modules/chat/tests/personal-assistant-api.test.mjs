import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const PROPOSAL = {
    proposal_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    conversation_id: 'dm-pa',
    org_id: 12,
    org_name: 'CESS',
    revision: 2,
    status: 'pending_approval',
    kind: 'create_activity_bundle',
    title: 'Create Python Workshop',
    summary: '1 session · 60 seats',
    cloned_from: null,
    changes_from_previous: ['Max participants: 50 → 60'],
    allowed_variants: ['publish', 'draft'],
    preferred_variant: 'publish',
    publish_blockers: [],
    warnings: [],
    expires_at: '2026-12-24T09:00:00Z',
    created_at: '2026-12-23T09:00:00Z',
    updated_at: '2026-12-23T09:02:00Z',
    actions: [],
    decision: null,
    execution_result: null,
    error: null,
};

test('parsePersonalAssistantMetadata validates metadata v2 union and ignores v1/unknown data', () => {
    const { parsePersonalAssistantMetadata } = harness().load(
        'modules/chat/data/api/chat.repository.api.ts',
    );

    assert.deepEqual(
        parsePersonalAssistantMetadata(
            {
                v: 2,
                kind: 'proposal',
                headline: 'Review proposal',
                body: 'Ready to create Python Workshop.',
                proposalId: 'prop-1',
                revision: 2,
                proposalKind: 'create_activity_bundle',
                summary: '1 session · 60 seats',
                suggestions: [
                    { label: 'Change capacity', message: 'Change max participants to 80' },
                    { label: '', message: 'ignored' },
                ],
            },
            'fallback',
        ),
        {
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready to create Python Workshop.',
            proposalId: 'prop-1',
            revision: 2,
            proposalKind: 'create_activity_bundle',
            summary: '1 session · 60 seats',
            suggestions: [
                { label: 'Change capacity', message: 'Change max participants to 80' },
            ],
        },
    );

    assert.deepEqual(
        parsePersonalAssistantMetadata(
            {
                v: 2,
                kind: 'report',
                headline: 'Attendance report',
                body: '',
                reportType: 'attendance',
                activityId: 101,
                metrics: [
                    { label: 'Registered', value: '60' },
                    { label: 'Checked in', value: 44 },
                    { label: '', value: 'ignored' },
                ],
                suggestions: [{ label: 'Extend window 15m', message: 'Extend Window 1' }],
            },
            'Plain fallback body',
        ),
        {
            kind: 'report',
            headline: 'Attendance report',
            body: 'Plain fallback body',
            reportType: 'attendance',
            metrics: [{ label: 'Registered', value: '60' }],
            activityId: 101,
            suggestions: [{ label: 'Extend window 15m', message: 'Extend Window 1' }],
        },
    );

    assert.deepEqual(
        parsePersonalAssistantMetadata(
            {
                v: 2,
                kind: 'reply',
                headline: 'Which student?',
                body: 'Tap one.',
                activityId: 101,
                proposalId: 'prop-1',
                suggestions: [{ label: 'Rahim Ahmed · STU-2023-0012 · CST', message: 'Use Rahim Ahmed' }],
            },
            'fallback',
        ),
        {
            kind: 'reply',
            headline: 'Which student?',
            body: 'Tap one.',
            activityId: 101,
            proposalId: 'prop-1',
            suggestions: [{ label: 'Rahim Ahmed · STU-2023-0012 · CST', message: 'Use Rahim Ahmed' }],
        },
    );

    // Metadata v1 belongs to the group assistant parser and must not leak into v2.
    assert.equal(
        parsePersonalAssistantMetadata(
            { v: 1, outcome: 'answer', headline: 'Answer', body: 'Hi' },
            'fallback',
        ),
        undefined,
    );
    assert.equal(parsePersonalAssistantMetadata(null, 'fallback'), undefined);
    assert.equal(
        parsePersonalAssistantMetadata({ v: 2, kind: 'proposal', proposalId: 'x' }, 'fallback'),
        undefined,
    );
    assert.equal(parsePersonalAssistantMetadata({ v: 2, kind: 'other' }, 'fallback'), undefined);

    const manyMetrics = Array.from({ length: 12 }, (_, i) => ({
        label: `Metric ${i}`,
        value: String(i),
    }));
    const capped = parsePersonalAssistantMetadata(
        { v: 2, kind: 'report', headline: 'Report', body: 'Body', metrics: manyMetrics },
        'fallback',
    );
    assert.equal(capped.metrics.length, 8);
    assert.equal(capped.reportType, 'attendance');
});

test('chat.api wraps Personal Assistant DM, proposal read and decision routes with exact payloads and timeout', async () => {
    const calls = [];
    const apiHarness = harness({
        '@/app/data/api/http.client': {
            request: async (options) => {
                calls.push(options);
                return {};
            },
        },
    });
    const api = apiHarness.load('modules/chat/api/chat.api.ts');

    await api.openPersonalAssistantDm();
    await api.getProposal('prop-1');
    await api.decideProposal('prop-1', {
        revision: 2,
        decision: 'approve',
        variant: 'publish',
    });
    await api.decideProposal('prop-1', {
        revision: 2,
        decision: 'cancel',
        variant: 'publish',
    });

    assert.deepEqual(
        calls.map((call) => `${call.method} ${call.url}`),
        [
            'POST /messaging/assistant/personal-dm',
            'GET /messaging/assistant/proposals/prop-1',
            'POST /messaging/assistant/proposals/prop-1/decisions',
            'POST /messaging/assistant/proposals/prop-1/decisions',
        ],
    );
    assert.deepEqual(calls[0].data, {});
    assert.equal(calls[1].data, undefined);
    assert.equal(calls[0].retryOnNetworkError, false);
    assert.equal(calls[1].retryOnNetworkError, false);
    assert.deepEqual(calls[2].data, {
        revision: 2,
        decision: 'approve',
        variant: 'publish',
    });
    assert.equal(calls[2].timeoutMs, 20_000);
    assert.equal(calls[2].retryOnNetworkError, false);
    assert.deepEqual(calls[3].data, { revision: 2, decision: 'cancel' });
    assert.equal('variant' in calls[3].data, false);
    assert.equal(calls[3].timeoutMs, 20_000);
    assert.equal(calls[3].retryOnNetworkError, false);
});

test('ApiChatRepository maps personal DM responses, returns null on proposal 404 and sanitizes cancel payloads', async () => {
    const { ApiChatRepository } = harness().load(
        'modules/chat/data/api/chat.repository.api.ts',
    );
    const calls = [];
    let personalRaw = {
        eligible: true,
        conversation_id: 'dm-pa',
        agent_sub: 'pa-u-pres-1',
        assistant_name: 'Campusly Assistant',
        default_timezone: 'Asia/Shanghai',
        organizations: [{ org_id: 12, name: 'CESS', role: 'PRESIDENT', is_acting: false }],
    };
    const coreApi = {
        async openPersonalAssistantDm() {
            calls.push(['openPersonalAssistantDm']);
            return personalRaw;
        },
        async getProposal(proposalId) {
            calls.push(['getProposal', proposalId]);
            if (proposalId === 'missing') {
                const error = new Error('Proposal not found');
                error.statusCode = 404;
                throw error;
            }
            return PROPOSAL;
        },
        async decideProposal(proposalId, input) {
            calls.push(['decideProposal', proposalId, input]);
            return { ...PROPOSAL, status: 'cancelled' };
        },
    };
    const repo = new ApiChatRepository({
        coreApi,
        getViewer: () => ({ id: 'u-pres-1', name: 'Lin Wei' }),
        getAccessToken: () => 'core-token',
        refreshCoreAccessToken: async () => 'core-token',
        onSessionInvalid: () => {},
        subscribeAuthSessionChange: () => () => {},
        getCurrentAuthEpoch: () => 1,
    });

    const info = await repo.openPersonalAssistantDm();
    assert.deepEqual(info, {
        eligible: true,
        conversationId: 'dm-pa',
        agentSub: 'pa-u-pres-1',
        assistantName: 'Campusly Assistant',
        defaultTimezone: 'Asia/Shanghai',
        organizations: [
            { orgId: 12, name: 'CESS', role: 'PRESIDENT', isActing: false, displayTitle: null, powers: [] },
        ],
    });

    personalRaw = {
        eligible: false,
        conversation_id: null,
        agent_sub: null,
        assistant_name: null,
        default_timezone: 'Asia/Shanghai',
        organizations: [],
    };
    const ineligible = await repo.openPersonalAssistantDm();
    assert.equal(ineligible.eligible, false);
    assert.equal(ineligible.conversationId, null);

    const detail = await repo.getProposal('prop-1');
    assert.equal(detail.proposal_id, PROPOSAL.proposal_id);
    assert.equal(await repo.getProposal('missing'), null);

    await repo.decideProposal('prop-1', {
        revision: 2,
        decision: 'cancel',
        variant: 'draft',
    });
    assert.deepEqual(calls.at(-1), [
        'decideProposal',
        'prop-1',
        { revision: 2, decision: 'cancel' },
    ]);

    await repo.decideProposal('prop-1', {
        revision: 2,
        decision: 'approve',
        variant: 'draft',
    });
    assert.deepEqual(calls.at(-1), [
        'decideProposal',
        'prop-1',
        { revision: 2, decision: 'approve', variant: 'draft' },
    ]);

    await repo.dispose();
});

test('mapPersonalDmResponse widens roles and preserves display title and powers for scoped members', () => {
    const { mapPersonalDmResponse } = harness().load(
        'modules/chat/data/api/chat.repository.api.ts',
    );
    const mapped = mapPersonalDmResponse({
        eligible: true,
        conversation_id: 'dm-pa',
        agent_sub: 'pa-u-rahim',
        assistant_name: 'Campusly Assistant',
        default_timezone: 'Asia/Shanghai',
        organizations: [
            {
                org_id: 12,
                name: 'CESS',
                role: 'MEMBER',
                is_acting: false,
                display_title: 'Event Ops Lead',
                powers: ['activity.read_internal', 'attendance.manage', 'personal_assistant.use'],
            },
            {
                org_id: 19,
                name: 'Admin Org',
                role: 'ADMIN',
                is_acting: false,
                powers: ['activity.read_internal'],
            },
        ],
    });
    assert.deepEqual(mapped.organizations, [
        {
            orgId: 12,
            name: 'CESS',
            role: 'MEMBER',
            isActing: false,
            displayTitle: 'Event Ops Lead',
            powers: ['activity.read_internal', 'attendance.manage', 'personal_assistant.use'],
        },
        {
            orgId: 19,
            name: 'Admin Org',
            role: 'ADMIN',
            isActing: false,
            displayTitle: null,
            powers: ['activity.read_internal'],
        },
    ]);
});

test('getProposal and decideProposal expose missing_powers and missingPowers defaults', async () => {
    const { ApiChatRepository } = harness().load(
        'modules/chat/data/api/chat.repository.api.ts',
    );
    const coreApi = {
        async getProposal() {
            return { ...PROPOSAL, missing_powers: ['activity.publish'] };
        },
        async decideProposal() {
            return { ...PROPOSAL, status: 'pending_approval', missing_powers: ['activity.publish'] };
        },
    };
    const repo = new ApiChatRepository({
        coreApi,
        getViewer: () => ({ id: 'u-pres-1', name: 'Lin Wei' }),
        getAccessToken: () => 'core-token',
        refreshCoreAccessToken: async () => 'core-token',
        onSessionInvalid: () => {},
        subscribeAuthSessionChange: () => () => {},
        getCurrentAuthEpoch: () => 1,
    });
    const proposal = await repo.getProposal('prop-1');
    assert.deepEqual(proposal.missing_powers, ['activity.publish']);
    assert.deepEqual(proposal.missingPowers, ['activity.publish']);
    const decided = await repo.decideProposal('prop-1', { revision: 2, decision: 'cancel' });
    assert.deepEqual(decided.missingPowers, ['activity.publish']);
    await repo.dispose();
});
