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

test('mock scheduled actions seed all Slice 1 scenarios with deterministic statuses and labels', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const list = await repo.listScheduledActions({ limit: 50 });
    assert.equal(list.total, 5);
    assert.equal(list.items.length, 5);

    const byId = Object.fromEntries(list.items.map((item) => [item.id, item]));
    assert.equal(byId['sa-pending-publish'].status, 'pending');
    assert.equal(byId['sa-pending-publish'].run_at_local_label, 'Mon 28 Dec, 10:00');
    assert.equal(byId['sa-waiting-notice'].status, 'waiting_parent');
    assert.equal(byId['sa-waiting-notice'].run_at, null);
    assert.equal(byId['sa-waiting-notice'].run_at_local_label, null);
    assert.equal(
        byId['sa-waiting-notice'].depends_on_schedule_id,
        'sa-pending-publish',
    );
    assert.equal(byId['sa-waiting-notice'].depends_on_title, 'Publish Python Workshop');
    assert.equal(byId['sa-waiting-notice'].action_payload.include_parent_created_group, true);

    assert.equal(byId['sa-paused-reminder'].status, 'paused_stale');
    assert.equal(byId['sa-paused-reminder'].pause_reason, 'activity_facts_changed');
    assert.equal(byId['sa-paused-reminder'].run_at_local_label, 'Sun 27 Dec, 14:00');
    assert.equal(byId['sa-paused-reminder'].relative_anchor, 'activity_start');
    assert.equal(byId['sa-paused-reminder'].offset_minutes, -1440);

    assert.equal(byId['sa-succeeded-notice'].status, 'succeeded');
    assert.equal(byId['sa-succeeded-notice'].execution_result.delivered_groups.length, 2);
    assert.equal(byId['sa-succeeded-notice'].execution_result.failed_groups.length, 1);
    assert.equal(byId['sa-failed-publish'].status, 'failed');
    assert.equal(byId['sa-failed-publish'].error_code, 'permission_denied');
    assert.match(byId['sa-failed-publish'].error_message, /permission/i);

    const pendingOnly = await repo.listScheduledActions({ status: 'pending' });
    assert.deepEqual(
        pendingOnly.items.map((item) => item.id),
        ['sa-pending-publish'],
    );
    const orgScoped = await repo.listScheduledActions({ org_id: 99 });
    assert.equal(orgScoped.items.length, 0);
    assert.equal(orgScoped.total, 0);
    const byActivity = await repo.listScheduledActions({ activity_id: 101 });
    assert.deepEqual(
        byActivity.items.map((item) => item.id),
        ['sa-paused-reminder'],
    );
    const limited = await repo.listScheduledActions({ limit: 2 });
    assert.equal(limited.items.length, 2);
    assert.equal(limited.total, 5);

    assert.equal((await repo.getScheduledAction('sa-pending-publish')).id, 'sa-pending-publish');
    assert.equal(await repo.getScheduledAction('missing'), null);
});

test('mock scheduled action mutations enforce expected_edit_rev, pause rules, chaining and cascade cancel', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');

    // Stale edit revision is rejected with the contract conflict code.
    await assert.rejects(
        () =>
            repo.patchScheduledAction('sa-pending-publish', {
                expected_edit_rev: 2,
                trigger: { type: 'at_time', run_at: '2026-12-29T02:00:00.000Z' },
            }),
        (error) => error.statusCode === 409 && error.code === 'stale_scheduled_action',
    );

    // Pending reschedule updates run_at + increments edit_rev.
    const rescheduled = await repo.patchScheduledAction('sa-pending-publish', {
        expected_edit_rev: 3,
        trigger: { type: 'at_time', run_at: '2026-12-29T02:00:00.000Z' },
    });
    assert.equal(rescheduled.edit_rev, 4);
    assert.equal(rescheduled.run_at, '2026-12-29T02:00:00.000Z');
    assert.equal(rescheduled.run_at_local_label, 'Tue 29 Dec, 10:00');
    assert.equal(rescheduled.trigger_type, 'at_time');

    // Waiting chained rows can edit delay + notice text, but never detach or take a trigger.
    const waitingEdited = await repo.patchScheduledAction('sa-waiting-notice', {
        expected_edit_rev: 1,
        delay_minutes: 5,
        updated_notice_title: 'Python Workshop update',
        updated_notice_text: 'Join us in Innovation Hall B201.',
    });
    assert.equal(waitingEdited.edit_rev, 2);
    assert.equal(waitingEdited.delay_minutes, 5);
    assert.equal(waitingEdited.trigger_type, 'after_schedule');
    assert.equal(waitingEdited.status, 'waiting_parent');
    assert.equal(waitingEdited.run_at, null);
    assert.equal(waitingEdited.depends_on_schedule_id, 'sa-pending-publish');
    assert.equal(waitingEdited.action_payload.title, 'Python Workshop update');
    assert.equal(waitingEdited.action_payload.text, 'Join us in Innovation Hall B201.');
    await assert.rejects(
        () =>
            repo.patchScheduledAction('sa-waiting-notice', {
                expected_edit_rev: 2,
                trigger: { type: 'at_time', run_at: '2026-12-29T02:00:00.000Z' },
            }),
        (error) => error.statusCode === 422 && error.code === 'validation_failed',
    );

    // Paused rows reject direct PATCH and Run Now with schedule_paused_stale.
    await assert.rejects(
        () =>
            repo.patchScheduledAction('sa-paused-reminder', {
                expected_edit_rev: 2,
                updated_notice_text: 'Changed',
            }),
        (error) => error.statusCode === 409 && error.code === 'schedule_paused_stale',
    );
    await assert.rejects(
        () =>
            repo.runScheduledActionNow('sa-paused-reminder', {
                expected_edit_rev: 2,
            }),
        (error) => error.statusCode === 409 && error.code === 'schedule_paused_stale',
    );

    // Resume resets attempts, clears pause_reason and increments edit_rev.
    const resumed = await repo.resumeScheduledAction('sa-paused-reminder', {
        expected_edit_rev: 2,
        updated_notice_text: 'Fresh venue text',
    });
    assert.equal(resumed.status, 'pending');
    assert.equal(resumed.pause_reason, null);
    assert.equal(resumed.attempts, 0);
    assert.equal(resumed.edit_rev, 3);
    assert.equal(resumed.action_payload.text, 'Fresh venue text');

    // A paused row whose pause reason requires a new time cannot resume without a trigger.
    const state = repo.state;
    state.scheduledActions['sa-paused-reminder'].status = 'paused_stale';
    state.scheduledActions['sa-paused-reminder'].pause_reason = 'trigger_time_passed';
    state.scheduledActions['sa-paused-reminder'].edit_rev = 4;
    await assert.rejects(
        () =>
            repo.resumeScheduledAction('sa-paused-reminder', {
                expected_edit_rev: 4,
            }),
        (error) => error.statusCode === 422 && error.code === 'validation_failed',
    );
    const resumedWithTime = await repo.resumeScheduledAction('sa-paused-reminder', {
        expected_edit_rev: 4,
        trigger: { type: 'at_time', run_at: '2026-12-30T02:00:00.000Z' },
    });
    assert.equal(resumedWithTime.status, 'pending');
    assert.equal(resumedWithTime.run_at, '2026-12-30T02:00:00.000Z');
    assert.equal(resumedWithTime.edit_rev, 5);

    // Run Now is allowed only while pending.
    const queued = await repo.runScheduledActionNow('sa-pending-publish', {
        expected_edit_rev: 4,
    });
    assert.equal(queued.status, 'pending');
    assert.equal(queued.edit_rev, 4);
    await assert.rejects(
        () =>
            repo.runScheduledActionNow('sa-waiting-notice', {
                expected_edit_rev: 2,
            }),
        (error) => error.statusCode === 409 && error.code === 'scheduled_action_not_runnable',
    );

    // Cancelling a parent cascades to waiting_parent children; terminal rows cannot cancel.
    const cancelled = await repo.cancelScheduledAction('sa-pending-publish', {
        expected_edit_rev: 4,
    });
    assert.equal(cancelled.status, 'cancelled');
    assert.ok(cancelled.cancelled_at);
    assert.equal(cancelled.edit_rev, 5);
    const childAfterCancel = await repo.getScheduledAction('sa-waiting-notice');
    assert.equal(childAfterCancel.status, 'cancelled');
    assert.equal(childAfterCancel.edit_rev, 3);
    assert.ok(childAfterCancel.cancelled_at);
    const idempotent = await repo.cancelScheduledAction('sa-pending-publish', {
        expected_edit_rev: 999,
    });
    assert.equal(idempotent.status, 'cancelled');
    await assert.rejects(
        () =>
            repo.cancelScheduledAction('sa-succeeded-notice', {
                expected_edit_rev: 1,
            }),
        (error) => error.statusCode === 409 && error.code === 'invalid_scheduled_action_state',
    );
});

test('mock chained launch proposal, DM scheduled alert and scheduled org_notice scenarios work end to end', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');

    const launchProposal = await repo.getProposal('mock-prop-schedule-launch-1');
    assert.equal(launchProposal.actions.length, 3);
    assert.deepEqual(
        launchProposal.actions.map((action) => action.type),
        ['schedule_action', 'schedule_action', 'schedule_action'],
    );
    assert.equal(launchProposal.actions[0].action.type, 'publish_activity');
    assert.equal(launchProposal.actions[0].action.create_group, true);
    assert.equal(launchProposal.actions[1].action.type, 'post_group_notice');
    assert.equal(launchProposal.actions[1].action.include_parent_created_group, true);
    assert.equal(launchProposal.actions[1].trigger.type, 'after_schedule');
    assert.equal(
        launchProposal.actions[1].trigger.depends_on_ref,
        launchProposal.actions[0].step_ref,
    );
    assert.equal(launchProposal.actions[2].trigger.type, 'relative_to_event');
    assert.equal(launchProposal.actions[2].trigger.anchor, 'session_start');
    assert.equal(launchProposal.actions[2].trigger.offset_minutes, -1440);

    await repo.sendMessage({ conversationId: PA_ID, text: 'Schedule a group notice' });
    await repo.settle();
    let room = await repo.getRoom(PA_ID);
    let last = room.messages[room.messages.length - 1];
    assert.equal(last.personalAssistant.kind, 'proposal');
    assert.equal(last.personalAssistant.proposalId, 'mock-prop-schedule-launch-1');

    const decided = await repo.decideProposal('mock-prop-schedule-launch-1', {
        revision: 1,
        decision: 'approve',
        variant: 'execute',
    });
    assert.equal(decided.status, 'executed');
    assert.equal(decided.execution_result.scheduled_action_ids.length, 3);
    room = await repo.getRoom(PA_ID);
    last = room.messages[room.messages.length - 1];
    assert.equal(last.personalAssistant.kind, 'reply');
    assert.equal(
        last.personalAssistant.scheduledActionId,
        decided.execution_result.scheduled_action_ids[0],
    );

    const afterDecision = await repo.listScheduledActions({ limit: 50 });
    assert.equal(afterDecision.total, 8);
    const scheduledIds = decided.execution_result.scheduled_action_ids;
    const created = scheduledIds.map((id) => afterDecision.items.find((item) => item.id === id));
    assert.ok(created.every(Boolean));
    assert.equal(created[0].status, 'pending');
    assert.equal(created[1].status, 'waiting_parent');
    assert.equal(created[1].depends_on_schedule_id, created[0].id);
    assert.equal(created[2].status, 'pending');
    assert.equal(created[2].trigger_type, 'relative_to_event');
    assert.equal(created[2].relative_anchor, 'session_start');
    assert.equal(created[2].offset_minutes, -1440);

    // DM alert with scheduledActionId.
    await repo.sendMessage({ conversationId: PA_ID, text: 'Show my scheduled actions' });
    await repo.settle();
    room = await repo.getRoom(PA_ID);
    last = room.messages[room.messages.length - 1];
    assert.equal(last.personalAssistant.kind, 'reply');
    assert.equal(last.personalAssistant.scheduledActionId, 'sa-paused-reminder');
    assert.match(last.personalAssistant.headline, /Scheduled reminder paused/);

    // Group official notice carries scheduledActionId while the legacy notice stays unchanged.
    const groupRoom = await repo.getRoom('g-code-sprint');
    const scheduledNotice = groupRoom.messages.find(
        (message) => message.id === 'm-cs-scheduled-notice',
    );
    assert.ok(scheduledNotice);
    assert.deepEqual(scheduledNotice.orgNotice, {
        orgId: 12,
        orgName: 'CESS',
        title: 'Code Sprint Venue Reminder',
        scheduledActionId: 'sa-succeeded-notice',
    });
    const legacyNotice = groupRoom.messages.find((message) => message.id === 'm-cs-notice');
    assert.equal('scheduledActionId' in legacyNotice.orgNotice, false);

    // Fixture builders for management + member request proposals are available and deterministic.
    assert.equal(
        fixtures.buildRescheduleScheduledActionProposal(new Date(NOW)).actions[0].type,
        'reschedule_scheduled_action',
    );
    assert.equal(
        fixtures.buildCancelScheduledActionProposal(new Date(NOW)).actions[0].type,
        'cancel_scheduled_action',
    );
    assert.equal(
        fixtures.buildResumeScheduledActionProposal(new Date(NOW)).actions[0].type,
        'resume_scheduled_action',
    );
    assert.equal(
        fixtures.buildMemberScheduleRequestProposal(new Date(NOW)).actions[0].requested_action
            .type,
        'schedule_action',
    );
});
