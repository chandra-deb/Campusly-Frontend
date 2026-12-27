import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const NOW = '2026-12-26T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';

const { load } = harness();
const fixtures = load('modules/chat/data/mock/v3-s1-fixtures.ts');
const { MockChatRepository } = load('modules/chat/data/mock/chat.mock.ts');

function makeRepo() {
    return new MockChatRepository({
        now: () => new Date(NOW),
        assistantDelayMs: 0,
        persist: false,
    });
}

test('scheduled action endpoints and mutating requests match the frozen Core contract', async () => {
    const constants = load('app/core/constants/api.constants.ts');
    assert.equal(
        constants.MESSAGING_ENDPOINTS.SCHEDULED_ACTIONS,
        '/messaging/assistant/scheduled-actions',
    );
    assert.equal(
        constants.MESSAGING_ENDPOINTS.SCHEDULED_ACTION_DETAIL('sa-1'),
        '/messaging/assistant/scheduled-actions/sa-1',
    );
    assert.equal(
        constants.MESSAGING_ENDPOINTS.SCHEDULED_ACTION_RESUME('sa-1'),
        '/messaging/assistant/scheduled-actions/sa-1/resume',
    );
    assert.equal(
        constants.MESSAGING_ENDPOINTS.SCHEDULED_ACTION_CANCEL('sa-1'),
        '/messaging/assistant/scheduled-actions/sa-1/cancel',
    );
    assert.equal(
        constants.MESSAGING_ENDPOINTS.SCHEDULED_ACTION_RUN_NOW('sa-1'),
        '/messaging/assistant/scheduled-actions/sa-1/run-now',
    );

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

    await api.listScheduledActions();
    await api.listScheduledActions({
        org_id: 12,
        status: 'pending',
        activity_id: 105,
        limit: 10,
    });
    await api.getScheduledAction('sa-1');
    await api.patchScheduledAction('sa-1', {
        expected_edit_rev: 3,
        trigger: { type: 'at_time', run_at: '2026-12-28T02:00:00.000Z' },
    });
    await api.resumeScheduledAction('sa-1', {
        expected_edit_rev: 4,
        updated_notice_text: 'Updated text',
    });
    await api.cancelScheduledAction('sa-1', { expected_edit_rev: 5, ignored: true });
    await api.runScheduledActionNow('sa-1', { expected_edit_rev: 6, ignored: true });

    assert.deepEqual(
        calls.map((call) => `${call.method} ${call.url}`),
        [
            'GET /messaging/assistant/scheduled-actions?limit=50',
            'GET /messaging/assistant/scheduled-actions?org_id=12&status=pending&activity_id=105&limit=10',
            'GET /messaging/assistant/scheduled-actions/sa-1',
            'PATCH /messaging/assistant/scheduled-actions/sa-1',
            'POST /messaging/assistant/scheduled-actions/sa-1/resume',
            'POST /messaging/assistant/scheduled-actions/sa-1/cancel',
            'POST /messaging/assistant/scheduled-actions/sa-1/run-now',
        ],
    );

    const listCall = calls[0];
    assert.equal(listCall.retryOnNetworkError, false);
    assert.equal(calls[1].retryOnNetworkError, false);
    assert.equal(calls[2].retryOnNetworkError, false);

    for (const mutation of calls.slice(3)) {
        assert.equal(mutation.timeoutMs, 20_000);
        assert.equal(mutation.retryOnNetworkError, false);
    }
    assert.deepEqual(calls[3].data, {
        expected_edit_rev: 3,
        trigger: { type: 'at_time', run_at: '2026-12-28T02:00:00.000Z' },
    });
    assert.deepEqual(calls[4].data, {
        expected_edit_rev: 4,
        updated_notice_text: 'Updated text',
    });
    assert.deepEqual(calls[5].data, { expected_edit_rev: 5 });
    assert.deepEqual(calls[6].data, { expected_edit_rev: 6 });
});

test('parsePersonalAssistantMetadata and parseOrgNoticeMetadata parse optional scheduledActionId', () => {
    const {
        parseOrgNoticeMetadata,
        parsePersonalAssistantMetadata,
    } = load('modules/chat/data/api/chat.repository.api.ts');

    const reply = parsePersonalAssistantMetadata(
        {
            v: 2,
            kind: 'reply',
            headline: 'Reminder paused',
            body: 'Review notice text.',
            scheduledActionId: '  sa-paused-reminder  ',
            suggestions: [],
        },
        'fallback',
    );
    assert.equal(reply.scheduledActionId, 'sa-paused-reminder');

    const noId = parsePersonalAssistantMetadata(
        {
            v: 2,
            kind: 'reply',
            headline: 'Done',
            body: 'Sent.',
            scheduledActionId: '   ',
            suggestions: [],
        },
        'fallback',
    );
    assert.equal('scheduledActionId' in noId, false);

    const notice = parseOrgNoticeMetadata({
        kind: 'org_notice',
        orgId: 12,
        orgName: '  CESS  ',
        title: 'Venue reminder',
        scheduledActionId: '  sa-succeeded-notice  ',
    });
    assert.deepEqual(notice, {
        orgId: 12,
        orgName: 'CESS',
        title: 'Venue reminder',
        scheduledActionId: 'sa-succeeded-notice',
    });
    assert.equal(
        parseOrgNoticeMetadata({
            kind: 'org_notice',
            orgId: 12,
            orgName: 'CESS',
            scheduledActionId: ' ',
        }).scheduledActionId,
        undefined,
    );
    assert.equal(
        parseOrgNoticeMetadata({
            kind: 'org_notice',
            orgId: 0,
            orgName: 'CESS',
            scheduledActionId: 'sa-1',
        }),
        undefined,
    );
    assert.equal(
        parseOrgNoticeMetadata({
            kind: 'org_notice',
            orgId: 12,
            orgName: ' ',
            scheduledActionId: 'sa-1',
        }),
        undefined,
    );
});

test('parseHydratedScheduledActions keeps valid previews and ignores malformed rows', () => {
    const preview = load('modules/chat/utils/personal-proposal-preview.ts');
    const parsed = preview.parseHydratedScheduledActions([
        {
            id: 'sa-1',
            title: ' Publish Python Workshop ',
            edit_rev: 3,
            action_type: 'publish_activity',
            status: 'paused_stale',
            trigger_type: 'relative_to_event',
            run_at: '2026-12-27T06:00:00Z',
            run_at_local_label: 'Sun 27 Dec, 14:00',
            linked_activity_id: 101,
            pause_reason: 'activity_facts_changed',
        },
        { id: '', title: 'missing id' },
        {
            id: 'sa-2',
            title: 'bad status',
            edit_rev: 1,
            action_type: 'post_group_notice',
            status: 'unknown',
            trigger_type: 'at_time',
        },
        {
            id: 'sa-3',
            title: 'bad trigger',
            edit_rev: 1,
            action_type: 'post_group_notice',
            status: 'pending',
            trigger_type: 'cron',
        },
        null,
    ]);
    assert.deepEqual(parsed, [
        {
            id: 'sa-1',
            title: 'Publish Python Workshop',
            edit_rev: 3,
            action_type: 'publish_activity',
            status: 'paused_stale',
            trigger_type: 'relative_to_event',
            run_at: '2026-12-27T06:00:00Z',
            run_at_local_label: 'Sun 27 Dec, 14:00',
            linked_activity_id: 101,
            pause_reason: 'activity_facts_changed',
        },
    ]);
});

test('ApiChatRepository proxies scheduled-action methods and returns null for unknown detail', async () => {
    const { ApiChatRepository } = load(
        'modules/chat/data/api/chat.repository.api.ts',
    );
    const calls = [];
    const coreApi = {
        async listScheduledActions(query) {
            calls.push(['list', query]);
            return {
                items: [{ id: 'sa-1', title: 'Publish' }],
                total: 4,
            };
        },
        async getScheduledAction(id) {
            calls.push(['get', id]);
            if (id === 'missing') {
                const error = new Error('Scheduled action not found');
                error.statusCode = 404;
                throw error;
            }
            return { id, title: 'Publish' };
        },
        async patchScheduledAction(id, input) {
            calls.push(['patch', id, input]);
            return { id, edit_rev: input.expected_edit_rev + 1 };
        },
        async resumeScheduledAction(id, input) {
            calls.push(['resume', id, input]);
            return { id, status: 'pending' };
        },
        async cancelScheduledAction(id, input) {
            calls.push(['cancel', id, input]);
            return { id, status: 'cancelled' };
        },
        async runScheduledActionNow(id, input) {
            calls.push(['run-now', id, input]);
            return { id, status: 'pending' };
        },
    };
    const repo = new ApiChatRepository({
        coreApi,
        getViewer: () => ({ id: 'u-lin', name: 'Lin Wei' }),
        getAccessToken: () => 'core-token',
        refreshCoreAccessToken: async () => 'core-token',
        onSessionInvalid: () => {},
        subscribeAuthSessionChange: () => () => {},
        getCurrentAuthEpoch: () => 1,
    });

    const list = await repo.listScheduledActions({ status: 'pending' });
    assert.equal(list.total, 4);
    assert.equal(list.items.length, 1);
    assert.equal((await repo.getScheduledAction(' sa-1 ')).id, 'sa-1');
    assert.equal(await repo.getScheduledAction('missing'), null);

    await repo.patchScheduledAction(' sa-1 ', {
        expected_edit_rev: 3,
        delay_minutes: 5,
    });
    await repo.resumeScheduledAction('sa-1', { expected_edit_rev: 4 });
    await repo.cancelScheduledAction('sa-1', { expected_edit_rev: 5 });
    await repo.runScheduledActionNow('sa-1', { expected_edit_rev: 6 });

    assert.deepEqual(calls, [
        ['list', { status: 'pending' }],
        ['get', 'sa-1'],
        ['get', 'missing'],
        ['patch', 'sa-1', { expected_edit_rev: 3, delay_minutes: 5 }],
        ['resume', 'sa-1', { expected_edit_rev: 4 }],
        ['cancel', 'sa-1', { expected_edit_rev: 5 }],
        ['run-now', 'sa-1', { expected_edit_rev: 6 }],
    ]);
    await repo.dispose();
});
