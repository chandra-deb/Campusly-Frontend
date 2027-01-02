import test from 'node:test';
import assert from 'node:assert/strict';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const toasts = [];
const modals = [];
const navigations = [];
const stopPullDownCalls = [];

globalThis.uni = {
    showToast: (options) => toasts.push(options),
    showModal: (options) => modals.push(options),
    navigateTo: (options) => navigations.push(options),
    navigateBack() {},
    stopPullDownRefresh() {
        stopPullDownCalls.push(true);
    },
    getStorageSync() {
        return '';
    },
    setStorageSync() {},
    getClipboardData() {},
    setClipboardData() {},
    getSystemInfoSync() {
        return {};
    },
};

const FIXED_NOW = '2026-12-26T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';
const util = harness().load('modules/chat/utils/scheduled-actions.ts');

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function stripTags(html) {
    return html
        .replace(/<[^>]*>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();
}

function apiError(statusCode, code, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    error.code = code;
    error.data = { error: code, message };
    return error;
}

async function flush(times = 8) {
    for (let i = 0; i < times; i += 1) {
        await Promise.resolve();
        await Vue.nextTick();
        await new Promise((resolve) => setImmediate(resolve));
    }
}

function makePageItem(overrides = {}) {
    const now = Date.now();
    return {
        id: 'sa-1',
        org_id: 12,
        org_name: 'CESS',
        title: 'Publish Python Workshop',
        edit_rev: 3,
        action_type: 'publish_activity',
        action_payload: {
            type: 'publish_activity',
            activity_id: 105,
            expected_version: 'act-1234567890abcdef',
            create_group: true,
        },
        trigger_type: 'at_time',
        run_at: new Date(now + 2 * 3_600_000).toISOString(),
        run_at_local_label: 'Mon 28 Dec, 10:00',
        display_timezone: 'Asia/Shanghai',
        linked_activity_id: 105,
        linked_activity_title: 'Python Workshop',
        linked_session_id: null,
        relative_anchor: null,
        offset_minutes: null,
        depends_on_schedule_id: null,
        depends_on_title: null,
        delay_minutes: 0,
        stale_policy: 'pause_on_change',
        status: 'pending',
        pause_reason: null,
        attempts: 0,
        max_attempts: 4,
        execution_result: null,
        error_code: null,
        error_message: null,
        executed_at: null,
        cancelled_at: null,
        created_at: new Date(now - 3_600_000).toISOString(),
        events: [],
        ...overrides,
    };
}

function createScheduledFakeRepo(initialItems) {
    const state = {
        items: clone(initialItems),
        listCalls: [],
        patchCalls: [],
        resumeCalls: [],
        cancelCalls: [],
        runNowCalls: [],
        errors: {},
        listError: null,
    };
    const findItem = (id) => state.items.find((item) => item.id === id);
    const repo = {
        source: 'mock',
        async listScheduledActions(query) {
            state.listCalls.push(query);
            if (state.listError) {
                const error = state.listError;
                state.listError = null;
                throw error;
            }
            return { items: clone(state.items), total: state.items.length };
        },
        async getScheduledAction(id) {
            const item = findItem(id);
            return item ? clone(item) : null;
        },
        async patchScheduledAction(id, input) {
            state.patchCalls.push({ id, input: clone(input) });
            if (state.errors.patch) {
                const error = state.errors.patch;
                delete state.errors.patch;
                throw error;
            }
            const item = findItem(id);
            if (!item) throw new Error('missing item');
            item.edit_rev = input.expected_edit_rev + 1;
            if (input.trigger) {
                item.trigger_type = 'at_time';
                item.run_at = input.trigger.run_at;
                item.run_at_local_label = 'Rescheduled';
            }
            if (input.delay_minutes !== undefined) item.delay_minutes = input.delay_minutes;
            if (input.updated_notice_title !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    title: input.updated_notice_title,
                };
            }
            if (input.updated_notice_text !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    text: input.updated_notice_text,
                };
            }
            return clone(item);
        },
        async resumeScheduledAction(id, input) {
            state.resumeCalls.push({ id, input: clone(input) });
            if (state.errors.resume) {
                const error = state.errors.resume;
                delete state.errors.resume;
                throw error;
            }
            const item = findItem(id);
            if (!item) throw new Error('missing item');
            item.status = 'pending';
            item.pause_reason = null;
            item.edit_rev = input.expected_edit_rev + 1;
            if (input.trigger) {
                item.trigger_type = 'at_time';
                item.run_at = input.trigger.run_at;
            }
            if (input.updated_notice_title !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    title: input.updated_notice_title,
                };
            }
            if (input.updated_notice_text !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    text: input.updated_notice_text,
                };
            }
            return clone(item);
        },
        async cancelScheduledAction(id, input) {
            state.cancelCalls.push({ id, input: clone(input) });
            if (state.errors.cancel) {
                const error = state.errors.cancel;
                delete state.errors.cancel;
                throw error;
            }
            const item = findItem(id);
            if (item) {
                item.status = 'cancelled';
                item.edit_rev = input.expected_edit_rev + 1;
                item.cancelled_at = new Date().toISOString();
            }
            return clone(item);
        },
        async runScheduledActionNow(id, input) {
            state.runNowCalls.push({ id, input: clone(input) });
            if (state.errors.runNow) {
                const error = state.errors.runNow;
                delete state.errors.runNow;
                throw error;
            }
            return clone(findItem(id));
        },
    };
    return { repo, state };
}

function setupScheduledPage(repo) {
    const h = harness({
        '../data/chat.repository': { getChatRepository: () => repo },
    });
    const scope = Vue.effectScope();
    const state = scope.run(() => h.setup('modules/chat/pages/scheduled.vue'));
    return { h, state, scope };
}

async function openScheduledPage(h, query = {}) {
    h.hooks.onLoad[0](query);
    await flush(10);
}

function pointerFor(proposal) {
    return {
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready to apply.',
        proposalId: proposal.proposal_id,
        revision: proposal.revision,
        proposalKind: proposal.kind,
        summary: proposal.summary,
        suggestions: [],
        ...(proposal.origin === 'member_request'
            ? { origin: 'member_request', requestedByName: proposal.requested_by_name }
            : {}),
    };
}

function cardProps(proposal, overrides = {}) {
    return {
        message: {
            id: `m-${proposal.proposal_id}`,
            conversationId: PA_ID,
            senderId: 'pa-u-lin',
            senderName: 'Campusly Assistant',
            senderKind: 'agent',
            text: 'Assistant message',
            createdAt: new Date(FIXED_NOW).toISOString(),
            mentions: [],
            personalAssistant: pointerFor(proposal),
        },
        proposal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
        ...overrides,
    };
}

test('PersonalAssistantTurn renders the 3-step chained launch schedule lines', async () => {
    const cardHarness = harness();
    const fixtures = cardHarness.load('modules/chat/data/mock/v3-s1-fixtures.ts');
    const proposal = fixtures.buildChainedLaunchScheduleProposal(new Date(FIXED_NOW));
    const html = await cardHarness.render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(proposal),
    );
    const text = stripTags(html);
    assert.match(text, /Step 1 of 3/);
    assert.match(text, /Scheduled · Mon 28 Dec, 10:00/);
    assert.match(text, /Publish activity/);
    assert.match(text, /Python Workshop/);
    assert.match(text, /Creates activity group/);
    assert.match(text, /Step 2 of 3/);
    assert.match(text, /After Step 1: Publish Python Workshop/);
    assert.match(text, /CESS Members/);
    assert.match(text, /\+ New activity group \(created on publish\)/);
    assert.match(text, /Save to assistant knowledge: On \(Topic: Python Workshop\)/);
    assert.match(text, /Step 3 of 3/);
    assert.match(text, /24h before Session 1 starts · Sun 27 Dec, 14:00/);
    assert.match(text, /Save to assistant knowledge: Off/);
    assert.match(html, /class="assistant-bullets"/);
    assert.match(html, /class="assistant-turn"/);
    assert.doesNotMatch(html, /pa-card|assistant-card/);
    assert.match(text, /Schedule 3 Actions/);
    assert.match(text, /Cancel/);

    const card = cardHarness.setup(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(proposal),
    );
    assert.deepEqual(
        card.proposalView.value.actions.map((button) => ({
            label: button.label,
            decision: button.decision,
            variant: button.variant,
        })),
        [
            { label: 'Schedule 3 Actions', decision: 'approve', variant: 'execute' },
            { label: 'Cancel', decision: 'cancel', variant: undefined },
        ],
    );

    const single = clone(proposal);
    single.actions = [single.actions[0]];
    single.summary = '1 scheduled action';
    const singleHtml = await cardHarness.render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(single),
    );
    const singleText = stripTags(singleHtml);
    assert.match(singleText, /Schedule Action/);
    assert.doesNotMatch(singleText, /Schedule 1 Action/);
    assert.doesNotMatch(singleText, /Step 1 of/);
});

test('PersonalAssistantTurn renders reschedule, cancel and resume management previews', async () => {
    const cardHarness = harness();
    const fixtures = cardHarness.load('modules/chat/data/mock/v3-s1-fixtures.ts');
    const renderCard = (proposal) =>
        cardHarness.render(
            'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
            cardProps(proposal),
        );
    const labelsFor = (proposal) =>
        cardHarness
            .setup(
                'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
                cardProps(proposal),
            )
            .proposalView.value.actions.map((button) => button.label);

    const reschedule = fixtures.buildRescheduleScheduledActionProposal(new Date(FIXED_NOW));
    const rescheduleText = stripTags(await renderCard(reschedule));
    assert.match(rescheduleText, /Reschedule Publish Python Workshop/);
    assert.match(rescheduleText, /Mon 28 Dec, 10:00/);
    assert.match(rescheduleText, /→/);
    assert.match(rescheduleText, /Tue 29 Dec, 11:30/);
    assert.deepEqual(labelsFor(reschedule), ['Reschedule Action', 'Cancel']);

    const cancel = fixtures.buildCancelScheduledActionProposal(new Date(FIXED_NOW));
    const cancelText = stripTags(await renderCard(cancel));
    assert.match(cancelText, /Cancel Publish Python Workshop/);
    assert.match(cancelText, /Waiting steps cancel too/);
    assert.match(cancelText, /Waiting chained steps will also cancel\./);
    assert.deepEqual(labelsFor(cancel), ['Cancel Scheduled Action', 'Cancel']);

    const resume = fixtures.buildResumeScheduledActionProposal(new Date(FIXED_NOW));
    const resumeText = stripTags(await renderCard(resume));
    assert.match(resumeText, /Resume Remind CESS Members about Code Sprint/);
    assert.match(resumeText, /Refreshes activity version/);
    assert.match(resumeText, /Activity venue or schedule changed — review notice text before sending\./);
    assert.match(resumeText, /Updated notice/);
    assert.match(resumeText, /Code Sprint venue reminder \(updated\)/);
    assert.match(resumeText, /→/);
    assert.deepEqual(labelsFor(resume), ['Resume Action', 'Cancel']);
});

test('PersonalAssistantTurn renders the 5th member-request schedule inner variant for publish and notice', async () => {
    const cardHarness = harness();
    const fixtures = cardHarness.load('modules/chat/data/mock/v3-s1-fixtures.ts');
    const renderCard = (proposal) =>
        cardHarness.render(
            'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
            cardProps(proposal),
        );

    const publishProp = fixtures.buildMemberScheduleRequestProposal(new Date(FIXED_NOW), {
        inner: 'publish_activity',
    });
    const publishText = stripTags(await renderCard(publishProp));
    assert.match(publishText, /Request from Krishna Roy|Send request to Organization President/);
    assert.match(publishText, /Request scheduled publish/);
    assert.match(publishText, /Scheduled · Mon 28 Dec, 10:00/);
    assert.match(publishText, /Publish Python Workshop/);
    assert.match(publishText, /Reason: Please schedule publishing Python Workshop/);
    assert.match(publishText, /Send Request/);

    const noticeProp = fixtures.buildMemberScheduleRequestProposal(new Date(FIXED_NOW), {
        inner: 'post_group_notice',
    });
    const noticeText = stripTags(await renderCard(noticeProp));
    assert.match(noticeText, /Request scheduled notice/);
    assert.match(noticeText, /CESS Members/);
    assert.match(noticeText, /\+ New activity group \(created on publish\)/);
    assert.match(noticeText, /Python Workshop is open/);
    assert.match(noticeText, /Save to assistant knowledge: On/);
    assert.match(noticeText, /Send Request/);

    const card = cardHarness.setup(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(noticeProp),
    );
    assert.equal(card.proposalView.value.actions[0].label, 'Send Request');
    assert.equal(card.proposalView.value.actions[0].decision, 'approve');
    assert.equal(card.proposalView.value.actions[0].variant, 'execute');
});

test('PersonalAssistantTurn executed schedule proposal shows the quiet Scheduled entrance link', async () => {
    const cardHarness = harness();
    const fixtures = cardHarness.load('modules/chat/data/mock/v3-s1-fixtures.ts');
    const proposal = fixtures.buildChainedLaunchScheduleProposal(new Date(FIXED_NOW));
    proposal.status = 'executed';
    proposal.decision = {
        decision: 'approve',
        variant: 'execute',
        decided_at: new Date(FIXED_NOW).toISOString(),
    };
    proposal.execution_result = {
        summary: 'Scheduled 3 actions. Review them in Scheduled.',
        activity_id: null,
        activity_status: null,
        created_session_ids: [],
        created_window_ids: [],
        assigned_volunteer_student_ids: [],
        group_conversation_id: null,
        scheduled_action_ids: ['sa-1', 'sa-2', 'sa-3'],
    };
    const html = await cardHarness.render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(proposal),
    );
    const text = stripTags(html);
    assert.match(text, /Scheduled 3 actions\. Review them in Scheduled\./);
    assert.match(text, /Scheduled/);
    assert.match(html, /class="assistant-links"/);
    assert.match(html, /class="assistant-link"/);
    assert.match(html, /data-kind="scheduled"/);
    assert.doesNotMatch(html, /pa-deeplink--schedule|assistant-card/);
});

test('PersonalAssistantTurn reply and MessageBubble surface quiet Scheduled entrance links for scheduledActionId', async () => {
    const uiHarness = harness();
    const replyHtml = await uiHarness.render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        {
            message: {
                id: 'pa-alert-1',
                conversationId: PA_ID,
                senderId: 'pa-u-lin',
                senderName: 'Campusly Assistant',
                senderKind: 'agent',
                text: 'Activity venue or schedule changed.',
                createdAt: new Date(FIXED_NOW).toISOString(),
                mentions: [],
                personalAssistant: {
                    kind: 'reply',
                    headline: 'Scheduled reminder paused',
                    body: 'Activity venue or schedule changed — review notice text before sending.',
                    scheduledActionId: 'sa-paused-reminder',
                    suggestions: [],
                },
            },
        },
    );
    const replyText = stripTags(replyHtml);
    assert.match(replyText, /Scheduled reminder paused/);
    assert.match(replyText, /Scheduled/);
    assert.match(replyHtml, /class="assistant-links"/);
    assert.match(replyHtml, /data-kind="scheduled"/);
    assert.equal(replyHtml.includes('pa-row--compact'), false);
    assert.equal(replyHtml.includes('assistant-card'), false);

    const noticeHtml = await uiHarness.render('modules/chat/components/message-bubble.vue', {
        message: {
            id: 'm-notice-scheduled',
            conversationId: 'g-code-sprint',
            senderId: 'u-lin',
            senderName: 'Shiva',
            senderKind: 'human',
            text: '**Code Sprint Venue Reminder**\n\nMeet at Innovation Hall B201.',
            createdAt: new Date(FIXED_NOW).toISOString(),
            mentions: [],
            orgNotice: {
                orgId: 12,
                orgName: 'CESS',
                title: 'Code Sprint Venue Reminder',
                scheduledActionId: 'sa-succeeded-notice',
            },
        },
        mine: false,
    });
    const noticeText = stripTags(noticeHtml);
    assert.match(noticeText, /✦ Official Notice · CESS/);
    assert.match(noticeText, /View Scheduled/);
    assert.match(noticeHtml, /data-action="open-scheduled"/);
});
