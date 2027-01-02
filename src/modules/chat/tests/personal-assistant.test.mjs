import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const NOW = '2026-12-23T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';
const { load, render } = harness();
const { MockChatRepository } = load('modules/chat/data/mock/chat.mock.ts');
const seed = load('modules/chat/data/mock/seed.ts');
const assistant = load('modules/chat/data/mock/assistant-engine.ts');

function makeRepo() {
    return new MockChatRepository({
        now: () => new Date(NOW),
        assistantDelayMs: 0,
        persist: false,
    });
}

async function send(repo, text, conversationId = PA_ID) {
    await repo.sendMessage({ conversationId, text });
    await repo.settle();
    const room = await repo.getRoom(conversationId);
    return room.messages[room.messages.length - 1];
}

function proposalOf(message) {
    assert.equal(message.personalAssistant?.kind, 'proposal');
    return message.personalAssistant;
}

function reportOf(message) {
    assert.equal(message.personalAssistant?.kind, 'report');
    return message.personalAssistant;
}

test('Personal Assistant DM is gated to the president role and starts empty', async () => {
    const repo = makeRepo();

    const studentInfo = await repo.openPersonalAssistantDm();
    assert.equal(studentInfo.eligible, false);
    assert.equal(studentInfo.conversationId, null);
    assert.deepEqual(studentInfo.organizations, []);
    assert.equal(
        (await repo.listConversations()).some((item) => item.isPersonalAssistant),
        false,
    );

    await repo.setViewerRole('leader');
    assert.equal((await repo.openPersonalAssistantDm()).eligible, false);
    assert.equal(
        (await repo.listConversations()).some((item) => item.isPersonalAssistant),
        false,
    );
    await assert.rejects(() => repo.getRoom(PA_ID), /private/i);

    await repo.setViewerRole('president');
    const info = await repo.openPersonalAssistantDm();
    assert.deepEqual(info, {
        eligible: true,
        conversationId: PA_ID,
        agentSub: 'pa-u-lin',
        assistantName: 'Campusly Assistant',
        defaultTimezone: 'Asia/Shanghai',
        organizations: [
            {
                orgId: 12,
                name: 'CESS',
                role: 'PRESIDENT',
                isActing: false,
                displayTitle: null,
                powers: [
                    'activity.create',
                    'activity.edit',
                    'activity.publish',
                    'activity.read_internal',
                    'attendance.manage',
                    'attendance.read_stats',
                    'group_assistant.manage',
                    'group_notice.send',
                    'personal_assistant.use',
                    'registration.read',
                    'registration.review',
                    'volunteer.manage',
                ],
                can_manage_members: true,
                can_manage_acting_presidents: true,
                canManageMembers: true,
                canManageActingPresidents: true,
            },
        ],
    });

    const conversation = (await repo.listConversations()).find(
        (item) => item.id === PA_ID,
    );
    assert.ok(conversation);
    assert.equal(conversation.kind, 'direct');
    assert.equal(conversation.title, 'Personal Assistant');
    assert.equal(conversation.subtitle, 'Create, edit & manage activities');
    assert.equal(conversation.isPersonalAssistant, true);
    assert.equal(conversation.isLeader, false);

    const room = await repo.getRoom(PA_ID);
    assert.equal(room.conversation.isPersonalAssistant, true);
    assert.equal(room.messages.length, 0);
    assert.equal(room.group, null);
});

test('create workshop r1 stays pending through side questions then r2 supersedes with a diff', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');

    const r1Message = await send(repo, 'Create a workshop for Python next week');
    const r1Pointer = proposalOf(r1Message);
    assert.equal(r1Pointer.proposalId, 'mock-prop-create-1');
    assert.equal(r1Pointer.revision, 1);
    assert.equal(r1Pointer.proposalKind, 'create_activity_bundle');

    const r1 = await repo.getProposal('mock-prop-create-1');
    assert.equal(r1.revision, 1);
    assert.equal(r1.status, 'pending_approval');
    assert.deepEqual(r1.allowed_variants, ['publish', 'draft']);
    assert.equal(r1.preferred_variant, 'draft');
    assert.equal(r1.actions.length, 1);
    assert.equal(r1.actions[0].entry_mode, 'REGISTERED');
    assert.equal(r1.actions[0].max_participants, 60);
    assert.equal(r1.actions[0].create_group, true);
    assert.equal(r1.actions[0].sessions.length, 1);

    const sideReport = await send(repo, 'how many attended');
    assert.equal(reportOf(sideReport).reportType, 'attendance');
    const sideWalkIn = await send(repo, 'can walk-in');
    assert.equal(sideWalkIn.personalAssistant.kind, 'reply');

    const stillR1 = await repo.getProposal('mock-prop-create-1');
    assert.equal(stillR1.revision, 1);
    assert.equal(stillR1.status, 'pending_approval');
    assert.deepEqual(stillR1.changes_from_previous, []);

    const r2Message = await send(repo, 'change seats to 80 and add questions');
    const r2Pointer = proposalOf(r2Message);
    assert.equal(r2Pointer.proposalId, 'mock-prop-create-1');
    assert.equal(r2Pointer.revision, 2);

    const r2 = await repo.getProposal('mock-prop-create-1');
    assert.equal(r2.revision, 2);
    assert.equal(r2.status, 'pending_approval');
    assert.deepEqual(r2.allowed_variants, ['publish', 'draft']);
    assert.equal(r2.actions[0].max_participants, 80);
    const questions = r2.actions[0].questionnaire_questions;
    assert.equal(questions.length, 2);
    assert.equal(questions[0].label, 'Why do you want to join this workshop?');
    assert.equal(questions[0].type, 'text');
    assert.equal(questions[0].required, true);
    assert.deepEqual(questions[1].options, ['Web', 'AI', 'Systems']);
    assert.ok(r2.changes_from_previous.some((line) => line.includes('60 → 80')));

    const room = await repo.getRoom(PA_ID);
    const proposalMessages = room.messages.filter(
        (item) => item.personalAssistant?.kind === 'proposal',
    );
    assert.equal(proposalMessages.length, 2);
    assert.equal(proposalMessages[0].personalAssistant.revision, 1);
    assert.equal(proposalMessages[1].personalAssistant.revision, 2);
    assert.equal(
        proposalMessages[0].personalAssistant.proposalId,
        proposalMessages[1].personalAssistant.proposalId,
    );
});

test('approving Create & Publish or Save as Draft executes with exact variant and Done receipt', async () => {
    for (const variant of ['publish', 'draft']) {
        const repo = makeRepo();
        await repo.setViewerRole('president');
        await send(repo, 'Create a workshop');
        const decision = await repo.decideProposal('mock-prop-create-1', {
            revision: 1,
            decision: 'approve',
            variant,
        });
        assert.equal(decision.status, 'executed');
        assert.equal(decision.decision.decision, 'approve');
        assert.equal(decision.decision.variant, variant);
        assert.equal(decision.execution_result.activity_id, 105);
        assert.equal(
            decision.execution_result.activity_status,
            variant === 'publish' ? 'PUBLISHED' : 'DRAFT',
        );
        if (variant === 'publish') {
            assert.match(decision.execution_result.summary, /published/i);
            assert.ok(decision.execution_result.group_conversation_id);
        } else {
            assert.match(decision.execution_result.summary, /draft/i);
            assert.equal(decision.execution_result.group_conversation_id, null);
        }

        const room = await repo.getRoom(PA_ID);
        const done = room.messages[room.messages.length - 1];
        assert.equal(done.personalAssistant.kind, 'reply');
        assert.equal(done.personalAssistant.headline, 'Done');
        assert.equal(done.personalAssistant.proposalId, 'mock-prop-create-1');
        assert.equal(done.personalAssistant.activityId, 105);
    }
});

test('cancelling a proposal records cancelled without a variant and rejects stale revisions', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    await send(repo, 'Create a workshop');

    await assert.rejects(
        () =>
            repo.decideProposal('mock-prop-create-1', {
                revision: 1,
                decision: 'approve',
                variant: 'execute',
            }),
        (error) => error.statusCode === 409 && error.code === 'invalid_variant',
    );

    const cancelled = await repo.decideProposal('mock-prop-create-1', {
        revision: 1,
        decision: 'cancel',
    });
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.decision.variant, null);
    assert.equal(cancelled.execution_result, null);

    await assert.rejects(
        () =>
            repo.decideProposal('mock-prop-create-1', {
                revision: 1,
                decision: 'approve',
                variant: 'draft',
            }),
        (error) => error.statusCode === 409 && error.code === 'proposal_already_decided',
    );
});

test('fuzzy clone posts a create_activity_bundle with cloned_from and overridden fields', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const message = await send(repo, 'Create a new activity like last semester Code Sprint');
    const pointer = proposalOf(message);
    assert.equal(pointer.proposalKind, 'create_activity_bundle');

    const proposal = await repo.getProposal(pointer.proposalId);
    assert.deepEqual(proposal.cloned_from, {
        activity_id: 101,
        title: 'Code Sprint 2025',
    });
    assert.equal(proposal.kind, 'create_activity_bundle');
    assert.equal(proposal.actions[0].max_participants, 120);
    assert.deepEqual(proposal.actions[0].priority_departments, ['CST', 'AI']);
    assert.ok(proposal.actions[0].overridden_fields.includes('max_participants'));
    assert.ok(proposal.actions[0].overridden_fields.includes('sessions'));
    assert.equal(proposal.actions[0].sessions[0].location, 'Innovation Hall B201');
});

test('attendance report returns four metric tiles and follow-up chips', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const message = await send(repo, "Today's attendance report");
    const report = reportOf(message);
    assert.equal(report.headline, 'Attendance report');
    assert.equal(report.reportType, 'attendance');
    assert.equal(report.activityId, 101);
    assert.deepEqual(
        report.metrics.map((metric) => metric.label),
        ['Registered', 'Checked in', 'Active window', 'Volunteers on shift'],
    );
    assert.equal(report.metrics[0].value, '60');
    assert.equal(report.metrics[1].value, '44 (73%)');
    assert.deepEqual(
        report.suggestions.map((item) => item.label),
        ['Extend window 15m', "Who hasn't checked in?"],
    );
});

test('ambiguous Krishna disambiguates first, then a chip tap builds a bundled volunteer window', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');

    const disambiguation = await send(
        repo,
        'Create an attendance window from 2:00 to 2:30 and make Krishna and Sita volunteers',
    );
    const reply = disambiguation.personalAssistant;
    assert.equal(reply.kind, 'reply');
    assert.equal(reply.headline, 'Which student?');
    assert.deepEqual(
        reply.suggestions.map((item) => item.label),
        [
            'Krishna Roy · STU-2023-0012 · CST',
            'Krishna Murthi · STU-2022-0104 · AI',
        ],
    );

    const bundledMessage = await send(repo, reply.suggestions[0].message);
    const pointer = proposalOf(bundledMessage);
    const proposal = await repo.getProposal(pointer.proposalId);
    assert.equal(proposal.kind, 'create_attendance_window');
    assert.deepEqual(
        proposal.actions.map((action) => action.type),
        ['create_attendance_window', 'assign_session_volunteers'],
    );
    assert.equal(proposal.actions[0].attendance_mode, 'VOLUNTEER');
    assert.equal(proposal.actions[0].is_live, true);
    assert.equal(proposal.actions[0].duration_minutes, 30);
    assert.deepEqual(proposal.actions[1].student_ids, [88, 90]);
    assert.deepEqual(Object.keys(proposal.actions[0]).sort(), [
        'activity_id',
        'attendance_mode',
        'duration_minutes',
        'is_live',
        'session_id',
        'type',
    ]);
    assert.deepEqual(Object.keys(proposal.actions[1]).sort(), [
        'activity_id',
        'session_id',
        'student_ids',
        'type',
    ]);
    assert.deepEqual(
        proposal.hydrated_entities.students.map(
            (student) => `${student.name} · ${student.university_id} · ${student.department}`,
        ),
        ['Krishna Roy · STU-2023-0012 · CST', 'Sita · STU-2023-0041 · CST'],
    );
    assert.deepEqual(proposal.allowed_variants, ['execute']);

    const executed = await repo.decideProposal(pointer.proposalId, {
        revision: 1,
        decision: 'approve',
        variant: 'execute',
    });
    assert.equal(executed.status, 'executed');
    assert.equal(executed.execution_result.activity_id, 101);
    assert.deepEqual(executed.execution_result.created_window_ids, [701]);
    assert.deepEqual(executed.execution_result.assigned_volunteer_student_ids, [88, 90]);
});

test('edge fixtures cover superseded, cancelled, expired, failed, draft-only and 403 states', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');

    assert.equal((await repo.getProposal('mock-prop-superseded')).status, 'superseded');
    assert.equal((await repo.getProposal('mock-prop-superseded')).revision, 2);
    assert.equal((await repo.getProposal('mock-prop-cancelled')).status, 'cancelled');
    assert.equal((await repo.getProposal('mock-prop-expired')).status, 'expired');
    const failed = await repo.getProposal('mock-prop-failed');
    assert.equal(failed.status, 'failed');
    assert.equal(failed.error.code, 'stale_activity');
    const draftOnly = await repo.getProposal('mock-prop-draft-only');
    assert.deepEqual(draftOnly.allowed_variants, ['draft']);
    assert.ok(draftOnly.publish_blockers.length > 0);
    assert.equal(await repo.getProposal('unknown'), null);

    const savedDraft = await repo.decideProposal('mock-prop-draft-only', {
        revision: 1,
        decision: 'approve',
        variant: 'draft',
    });
    assert.equal(savedDraft.status, 'executed');
    assert.equal(savedDraft.execution_result.activity_status, 'DRAFT');

    await assert.rejects(
        () =>
            repo.decideProposal('mock-prop-forbidden', {
                revision: 1,
                decision: 'approve',
                variant: 'execute',
            }),
        (error) =>
            error.statusCode === 403 &&
            error.code === 'permission_denied' &&
            /Organizer access is no longer active/.test(error.message),
    );

    await send(repo, 'show edge cases');
    const room = await repo.getRoom(PA_ID);
    const ids = room.messages
        .filter((item) => item.personalAssistant?.kind === 'proposal')
        .map((item) => item.personalAssistant.proposalId);
    assert.deepEqual(ids, [
        'mock-prop-superseded',
        'mock-prop-cancelled',
        'mock-prop-expired',
        'mock-prop-failed',
        'mock-prop-draft-only',
    ]);

    await send(repo, 'show permission denied fixture');
    const forbiddenMessage = (await repo.getRoom(PA_ID)).messages.at(-1);
    assert.equal(forbiddenMessage.personalAssistant.proposalId, 'mock-prop-forbidden');
});

test('mock scenario builders are pure and exported for fixtures', () => {
    const proposal = assistant.buildPersonalWorkshopProposal(new Date(NOW));
    assert.equal(proposal.proposal_id, 'mock-prop-create-1');
    assert.equal(proposal.revision, 1);
    assert.equal(proposal.preferred_variant, 'draft');
    assert.equal(seed.PERSONAL_ASSISTANT_CONVERSATION_ID, PA_ID);

    const bothKrishnas = assistant.collectVolunteerStudents(
        'Assign Krishna Roy and Krishna Murthi as volunteers',
    );
    assert.deepEqual(
        bothKrishnas.map((student) => student.studentId),
        [88, 89],
    );
});

function renderCard(props) {
    return render('modules/chat/components/personal-assistant/personal-assistant-turn.vue', props);
}

function baseMessage(pointer) {
    return {
        id: 'm-pa-1',
        conversationId: PA_ID,
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text: 'Assistant message',
        createdAt: '2026-12-23T02:05:00.000Z',
        mentions: [],
        personalAssistant: pointer,
    };
}

test('proposal turn renders actionable r2 details, diff, questionnaire and zero-card buttons', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    await send(repo, 'Create a workshop');
    await send(repo, 'change seats to 80 and add questions');
    const room = await repo.getRoom(PA_ID);
    const r2Message = room.messages[room.messages.length - 1];
    const pointer = r2Message.personalAssistant;
    const proposal = await repo.getProposal(pointer.proposalId);
    const html = await renderCard({
        message: baseMessage(pointer),
        proposal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });

    assert.match(html, /Updated from version 1/);
    assert.match(html, /60 → 80/);
    assert.match(html, /Questionnaire preview/);
    assert.match(html, /Why do you want to join this workshop\?/);
    assert.match(html, /Web/);
    assert.match(html, /Publish Now/);
    assert.match(html, /Save Draft &amp; Edit ↗/);
    assert.match(html, /Cancel/);
    assert.match(html, /Questionnaire|Python Workshop/);
    assert.match(html, /class="assistant-turn"/);
    assert.doesNotMatch(html, /assistant-card|pa-card/);
    assert.doesNotMatch(html, /2026-12-23T02:05:00Z/);
    assert.doesNotMatch(html, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
});

test('proposal turn surfaces refresh errors with retry and hides actions over cached detail', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    await send(repo, 'Create a workshop');
    const message = (await repo.getRoom(PA_ID)).messages.at(-1);
    const pointer = message.personalAssistant;
    const proposal = await repo.getProposal(pointer.proposalId);
    const html = await renderCard({
        message: baseMessage(pointer),
        proposal,
        loading: false,
        error: 'Could not load live proposal details.',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });

    assert.match(html, /Could not load live proposal details\./);
    assert.match(html, /Retry/);
    assert.doesNotMatch(html, /assistant-actions/);
    assert.doesNotMatch(html, />Publish Now</);
    assert.doesNotMatch(html, />Save Draft/);
    assert.doesNotMatch(html, />Cancel</);
});

test('proposal turn collapses superseded revisions without buttons and renders executed entrance links', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    await send(repo, 'Create a workshop');
    const r1Message = (await repo.getRoom(PA_ID)).messages.at(-1);
    const r1Pointer = r1Message.personalAssistant;
    await send(repo, 'change seats to 80');
    const latest = await repo.getProposal(r1Pointer.proposalId);

    const supersededHtml = await renderCard({
        message: baseMessage(r1Pointer),
        proposal: latest,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(supersededHtml, /Superseded/);
    assert.doesNotMatch(supersededHtml, /assistant-actions/);
    assert.doesNotMatch(supersededHtml, /assistant-bullets/);
    assert.doesNotMatch(supersededHtml, />Publish Now</);
    assert.doesNotMatch(supersededHtml, />Approve</);
    assert.doesNotMatch(supersededHtml, />Cancel</);

    const executed = await repo.decideProposal(r1Pointer.proposalId, {
        revision: 2,
        decision: 'approve',
        variant: 'publish',
    });
    const r2Pointer = { ...r1Pointer, revision: 2 };
    const executedHtml = await renderCard({
        message: baseMessage(r2Pointer),
        proposal: executed,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(executedHtml, /Published/);
    assert.match(executedHtml, /class="assistant-links"/);
    assert.match(executedHtml, /data-kind="activity"/);
    assert.match(executedHtml, /data-kind="group"/);
    assert.match(executedHtml, /Event Group/);
    assert.match(executedHtml, /Created and published Python Workshop/);
});

test('proposal turn renders loading placeholder, edge statuses, blockers and volunteer rows', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const pointer = {
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready soon.',
        proposalId: 'mock-prop-create-1',
        revision: 1,
        proposalKind: 'create_activity_bundle',
        summary: '1 session · 60 seats',
        suggestions: [],
    };
    const loadingHtml = await renderCard({
        message: baseMessage(pointer),
        proposal: null,
        loading: true,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(loadingHtml, /Review proposal/);
    assert.match(loadingHtml, /1 session · 60 seats/);
    assert.match(loadingHtml, /Loading…/);
    assert.match(loadingHtml, /Loading live approval details/);
    assert.doesNotMatch(loadingHtml, /Publish Now/);

    const draftOnly = await repo.getProposal('mock-prop-draft-only');
    const draftHtml = await renderCard({
        message: baseMessage({ ...pointer, proposalId: draftOnly.proposal_id }),
        proposal: draftOnly,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(draftHtml, /Before publishing/);
    assert.match(draftHtml, /Add at least one session to publish this activity/);
    assert.doesNotMatch(draftHtml, /activity\.publish/);
    assert.match(draftHtml, /Save Draft &amp; Edit ↗/);
    assert.doesNotMatch(draftHtml, /Publish Now/);

    const submittingHtml = await renderCard({
        message: baseMessage({ ...pointer, proposalId: draftOnly.proposal_id }),
        proposal: draftOnly,
        loading: false,
        error: '',
        submitting: true,
        decisionError: '',
        forbidden: false,
    });
    assert.match(submittingHtml, /pa-btn--locked/);
    assert.match(submittingHtml, /Submitting your decision/);
    assert.doesNotMatch(submittingHtml, /Loading live approval details/);

    const forbiddenHtml = await renderCard({
        message: baseMessage({ ...pointer, proposalId: draftOnly.proposal_id }),
        proposal: draftOnly,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: true,
    });
    assert.match(forbiddenHtml, /pa-btn--locked/);
    assert.match(forbiddenHtml, /Organizer access is no longer active/);

    const expired = await repo.getProposal('mock-prop-expired');
    const expiredHtml = await renderCard({
        message: baseMessage({ ...pointer, proposalId: expired.proposal_id }),
        proposal: expired,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(expiredHtml, /Expired/);
    assert.match(expiredHtml, /Ask the assistant to draft again/);

    const failed = await repo.getProposal('mock-prop-failed');
    const failedHtml = await renderCard({
        message: baseMessage({ ...pointer, proposalId: failed.proposal_id }),
        proposal: failed,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(failedHtml, /Could not apply/);
    assert.match(failedHtml, /Activity changed since this proposal was drafted/);

    const cancelled = await repo.getProposal('mock-prop-cancelled');
    const cancelledHtml = await renderCard({
        message: baseMessage({ ...pointer, proposalId: cancelled.proposal_id }),
        proposal: cancelled,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(cancelledHtml, /Cancelled/);

    const bundle = assistant.buildPersonalVolunteerBundleProposal(
        new Date(NOW),
        [assistant.MOCK_VOLUNTEER_STUDENTS.krishnaRoy, assistant.MOCK_VOLUNTEER_STUDENTS.sita],
    );
    const bundleHtml = await renderCard({
        message: baseMessage({ ...pointer, proposalId: bundle.proposal_id, revision: 1 }),
        proposal: bundle,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(bundleHtml, /Volunteer QR/);
    assert.match(bundleHtml, /Live · 30 min/);
    assert.match(bundleHtml, /Code Sprint 2026 · Session 1/);
    assert.match(bundleHtml, /Krishna Roy · STU-2023-0012 · CST/);
    assert.match(bundleHtml, /Sita · STU-2023-0041 · CST/);
    assert.equal((bundleHtml.match(/Krishna Roy · STU-2023-0012 · CST/g) ?? []).length, 1);
    assert.equal((bundleHtml.match(/Sita · STU-2023-0041 · CST/g) ?? []).length, 1);
    assert.doesNotMatch(bundleHtml, /Student #88/);
    assert.match(bundleHtml, /Approve/);
});

test('proposal turn hydrates volunteer identities from detail hydrated_entities', async () => {
    const base = assistant.buildPersonalVolunteerBundleProposal(new Date(NOW), [
        assistant.MOCK_VOLUNTEER_STUDENTS.krishnaRoy,
    ]);
    const proposal = {
        ...base,
        hydrated_entities: {
            ...base.hydrated_entities,
            students: [
                {
                    student_id: 88,
                    university_id: 'STU-2023-0012',
                    name: 'Krishna Roy',
                    department: 'CST',
                    year: 3,
                },
            ],
        },
    };
    const pointer = {
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready.',
        proposalId: proposal.proposal_id,
        revision: 1,
        proposalKind: proposal.kind,
        summary: proposal.summary,
        suggestions: [],
    };
    const html = await renderCard({
        message: baseMessage(pointer),
        proposal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });

    assert.match(html, /Krishna Roy · STU-2023-0012 · CST/);
    assert.doesNotMatch(html, /Student #88/);
});

test('canonical volunteer bundle and remove-session-volunteer render hydrated labels without duplicates', async () => {
    const bundle = assistant.buildPersonalVolunteerBundleProposal(new Date(NOW), [
        assistant.MOCK_VOLUNTEER_STUDENTS.krishnaRoy,
        assistant.MOCK_VOLUNTEER_STUDENTS.sita,
    ]);
    assert.equal('volunteers' in bundle.actions[1], false);
    assert.equal('students' in bundle.actions[1], false);
    assert.equal('activity_title' in bundle.actions[0], false);
    assert.equal('session_number' in bundle.actions[0], false);
    assert.equal(bundle.hydrated_entities.activities[0].title, 'Code Sprint 2026');
    assert.equal(bundle.hydrated_entities.sessions[0].session_number, 1);

    const bundleHtml = await renderCard({
        message: baseMessage({
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready.',
            proposalId: bundle.proposal_id,
            revision: 1,
            proposalKind: bundle.kind,
            summary: bundle.summary,
            suggestions: [],
        }),
        proposal: bundle,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(bundleHtml, /Code Sprint 2026 · Session 1/);
    assert.match(bundleHtml, /Krishna Roy · STU-2023-0012 · CST/);
    assert.match(bundleHtml, /Sita · STU-2023-0041 · CST/);
    assert.equal((bundleHtml.match(/Krishna Roy · STU-2023-0012 · CST/g) ?? []).length, 1);
    assert.equal((bundleHtml.match(/Sita · STU-2023-0041 · CST/g) ?? []).length, 1);

    const removal = assistant.buildPersonalRemoveVolunteerProposal(
        new Date(NOW),
        assistant.MOCK_VOLUNTEER_STUDENTS.krishnaRoy,
    );
    assert.deepEqual(Object.keys(removal.actions[0]).sort(), [
        'activity_id',
        'session_id',
        'student_id',
        'type',
    ]);
    assert.equal(removal.hydrated_entities.activities[0].title, 'Code Sprint 2026');
    assert.equal(removal.hydrated_entities.sessions[0].session_number, 1);
    const removalHtml = await renderCard({
        message: baseMessage({
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready.',
            proposalId: removal.proposal_id,
            revision: 1,
            proposalKind: removal.kind,
            summary: removal.summary,
            suggestions: [],
        }),
        proposal: removal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(removalHtml, /Remove session volunteer/);
    assert.match(removalHtml, /Krishna Roy · STU-2023-0012 · CST/);
    assert.match(removalHtml, /Code Sprint 2026 · Session 1/);
    assert.doesNotMatch(removalHtml, /Student #88/);
    assert.doesNotMatch(removalHtml, /Session #501/);
});

test('proposal turn falls back cleanly when hydrated_entities is missing or empty', async () => {
    const bundle = assistant.buildPersonalVolunteerBundleProposal(new Date(NOW), [
        assistant.MOCK_VOLUNTEER_STUDENTS.krishnaRoy,
    ]);
    const includeRemoval = assistant.buildPersonalRemoveVolunteerProposal(
        new Date(NOW),
        assistant.MOCK_VOLUNTEER_STUDENTS.krishnaRoy,
    );
    const pointerFor = (proposal) => ({
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready.',
        proposalId: proposal.proposal_id,
        revision: 1,
        proposalKind: proposal.kind,
        summary: proposal.summary,
        suggestions: [],
    });
    const variants = [null, undefined, { activities: [], sessions: [], students: [] }];
    for (const hydrated of variants) {
        const bundleHtml = await renderCard({
            message: baseMessage(pointerFor(bundle)),
            proposal: { ...bundle, hydrated_entities: hydrated },
            loading: false,
            error: '',
            submitting: false,
            decisionError: '',
            forbidden: false,
        });
        assert.match(bundleHtml, /Linked activity · Session/);
        assert.match(bundleHtml, /Student/);
        assert.doesNotMatch(bundleHtml, /Krishna Roy/);
        assert.doesNotMatch(bundleHtml, /#101|#501|#88/);

        const removalHtml = await renderCard({
            message: baseMessage(pointerFor(includeRemoval)),
            proposal: { ...includeRemoval, hydrated_entities: hydrated },
            loading: false,
            error: '',
            submitting: false,
            decisionError: '',
            forbidden: false,
        });
        assert.match(removalHtml, /Student/);
        assert.match(removalHtml, /Session/);
        assert.doesNotMatch(removalHtml, /Krishna Roy · STU-2023-0012/);
        assert.doesNotMatch(removalHtml, /Code Sprint 2026/);
        assert.doesNotMatch(removalHtml, /#88|#501/);
    }
});

test('proposal turn uses hydrated activity and session labels on other actions', async () => {
    const proposal = {
        ...assistant.buildPersonalVolunteerBundleProposal(new Date(NOW), [
            assistant.MOCK_VOLUNTEER_STUDENTS.krishnaRoy,
        ]),
        proposal_id: 'mock-prop-hydrated-actions',
        kind: 'update_activity',
        title: 'Update Code Sprint 2026',
        summary: 'Update details',
        actions: [
            {
                type: 'update_activity',
                activity_id: 101,
                expected_version: 'act-1',
                patch: { max_participants: 80 },
            },
            {
                type: 'update_session',
                activity_id: 101,
                session_id: 501,
                expected_version: 'act-1',
                session: {
                    session_date: '2026-12-23',
                    start_time: '2026-12-23T06:00:00Z',
                    end_time: '2026-12-23T09:00:00Z',
                    location: 'Engineering Hall B201',
                },
            },
            {
                type: 'extend_attendance_window',
                activity_id: 101,
                window_id: 701,
                additional_minutes: 15,
            },
        ],
        hydrated_entities: {
            activities: [{ id: 101, title: 'Code Sprint 2026', status: 'PUBLISHED' }],
            sessions: [
                {
                    id: 501,
                    activity_id: 101,
                    session_number: 1,
                    session_date: '2026-12-23',
                    start_time: '2026-12-23T06:00:00Z',
                    end_time: '2026-12-23T09:00:00Z',
                    location: 'Engineering Hall B201',
                },
            ],
            students: [],
        },
    };
    const html = await renderCard({
        message: baseMessage({
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready.',
            proposalId: proposal.proposal_id,
            revision: 1,
            proposalKind: proposal.kind,
            summary: proposal.summary,
            suggestions: [],
        }),
        proposal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(html, /Edit Code Sprint 2026/);
    assert.match(html, /Update Session 1/);
    assert.match(html, /Code Sprint 2026/);
    assert.match(html, /Attendance window/);
    assert.doesNotMatch(html, /Window #701/);
});

test('clone proposal turn shows Based on line; reports drop tweak chips and replies keep disambiguation choices', async () => {
    const clone = assistant.buildPersonalCloneProposal(new Date(NOW));
    const clonePointer = {
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Clone ready.',
        proposalId: clone.proposal_id,
        revision: 1,
        proposalKind: 'create_activity_bundle',
        summary: clone.summary,
        suggestions: [],
    };
    const html = await renderCard({
        message: baseMessage(clonePointer),
        proposal: clone,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(html, /Based on Code Sprint 2025/);
    assert.match(html, /class="assistant-bullets"/);
    assert.doesNotMatch(html, /assistant-card|pa-card/);
    assert.match(html, /HackerRank/);
    assert.match(html, /120 seats/);

    const reportPointer = assistant.buildPersonalAttendanceReport();
    const reportHtml = await render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        {
            message: {
                ...baseMessage(reportPointer),
                personalAssistant: reportPointer,
            },
        },
    );
    assert.match(reportHtml, /Attendance report/);
    assert.match(reportHtml, /class="assistant-metrics"/);
    assert.match(reportHtml, /44 of 60 checked in \(73%\)/);
    assert.match(reportHtml, /Window 1 is active until 2:30 PM/);
    assert.match(reportHtml, /Volunteers on shift 2 \/ 3/);
    assert.doesNotMatch(reportHtml, /Registered 60|Checked in 44 \(73%\)|Active window Window 1/);
    assert.doesNotMatch(reportHtml, /Extend window 15m/);
    assert.doesNotMatch(reportHtml, /Who hasn't checked in\?/);
    assert.match(reportHtml, /class="assistant-links"/);
    assert.match(reportHtml, /data-kind="activity"/);
    assert.match(reportHtml, /data-kind="roster"/);

    const replyPointer = assistant.buildPersonalKrishnaDisambiguation();
    const replyHtml = await render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        {
            message: {
                ...baseMessage(replyPointer),
                personalAssistant: replyPointer,
            },
        },
    );
    assert.match(replyHtml, /Which student\?/);
    assert.match(replyHtml, /Krishna Roy · STU-2023-0012 · CST/);
    assert.match(replyHtml, /Krishna Murthi · STU-2022-0104 · AI/);
    assert.match(replyHtml, /class="assistant-choices"/);
});

test('proposal turn shows partial power revocation note with locked approval but enabled Cancel', async () => {
    const partial = {
        ...assistant.buildPersonalWorkshopProposal(new Date(NOW)),
        missing_powers: ['activity.publish'],
    };
    const message = baseMessage({
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready.',
        proposalId: partial.proposal_id,
        revision: partial.revision,
        proposalKind: partial.kind,
        summary: partial.summary,
        suggestions: [],
    });
    const html = await renderCard({
        message,
        proposal: partial,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
    assert.match(html, /Permission removed/);
    assert.match(html, /You no longer have permission to approve this action \(Publish activities\)\. Ask your organization President to update your access\./);
    assert.doesNotMatch(html, /Organizer access is no longer active/);
    assert.equal((html.match(/pa-btn--locked/g) ?? []).length, 2, 'Publish Now and Save Draft & Edit are locked; Cancel stays enabled');
    assert.match(html, /Cancel/);
    assert.match(html, /assistant-action--tertiary/);
});

test('proposal turn full DM revocation keeps all buttons disabled', async () => {
    const full = assistant.buildPersonalWorkshopProposal(new Date(NOW));
    const message = baseMessage({
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready.',
        proposalId: full.proposal_id,
        revision: full.revision,
        proposalKind: full.kind,
        summary: full.summary,
        suggestions: [],
    });
    const html = await renderCard({
        message,
        proposal: full,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: true,
    });
    assert.match(html, /Organizer access is no longer active/);
    assert.equal((html.match(/pa-btn--locked/g) ?? []).length, 3);
    assert.match(html, /Buttons are disabled for this proposal\./);
});

test('member_drafter persona gets a scoped Personal Assistant DM with draft-only and partial-revocation fixtures', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('member_drafter');
    const info = await repo.openPersonalAssistantDm();
    assert.equal(info.eligible, true);
    assert.equal(info.conversationId, seed.PERSONAL_ASSISTANT_DRAFTER_CONVERSATION_ID);
    assert.equal(info.agentSub, 'pa-u-krishna');
    assert.equal(info.organizations.length, 1);
    assert.equal(info.organizations[0].role, 'MEMBER');
    assert.equal(info.organizations[0].displayTitle, 'Activity Drafter');
    assert.ok(info.organizations[0].powers.includes('activity.create'));
    assert.equal(info.organizations[0].powers.includes('activity.publish'), false);

    const conversations = await repo.listConversations();
    assert.ok(conversations.some((item) => item.id === info.conversationId && item.isPersonalAssistant));

    const emptyRoom = await repo.getRoom(info.conversationId);
    assert.equal(emptyRoom.messages.length, 0, 'starter chips render on the empty Personal Assistant DM');

    await send(repo, 'partial revocation', info.conversationId);
    const partialRoom = await repo.getRoom(info.conversationId);
    assert.equal(partialRoom.messages.at(-1)?.personalAssistant?.proposalId, 'mock-prop-partial-revoked');

    const draftOnly = await repo.getProposal('mock-prop-drafter-draft');
    assert.deepEqual(draftOnly.allowed_variants, ['draft']);
    assert.equal(draftOnly.preferred_variant, 'draft');
    assert.ok(draftOnly.publish_blockers.includes('Missing activity.publish permission.'));

    const partial = await repo.getProposal('mock-prop-partial-revoked');
    assert.deepEqual(partial.missing_powers, ['activity.publish']);
    await assert.rejects(
        () => repo.decideProposal('mock-prop-partial-revoked', { revision: 1, decision: 'approve', variant: 'execute' }),
        (error) => error.statusCode === 403 && error.code === 'permission_denied',
    );
    const cancelledPartial = await repo.decideProposal('mock-prop-partial-revoked', { revision: 1, decision: 'cancel' });
    assert.equal(cancelledPartial.status, 'cancelled');

    const createMessage = await send(repo, 'Create a workshop for next week', info.conversationId);
    assert.equal(createMessage.personalAssistant?.kind, 'proposal');
    const scopedProposal = await repo.getProposal(createMessage.personalAssistant.proposalId);
    assert.deepEqual(scopedProposal.allowed_variants, ['draft']);
    assert.equal(scopedProposal.preferred_variant, 'draft');
    assert.ok(scopedProposal.publish_blockers.includes('Missing activity.publish permission.'));

    const attendanceReply = await send(repo, "Today's attendance report", info.conversationId);
    assert.equal(attendanceReply.personalAssistant?.kind, 'reply');
    assert.match(attendanceReply.personalAssistant.body, /attendance\.read_stats/i);
});

test('member_ops persona gets attendance and volunteer starter data and cannot draft activities', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('member_ops');
    const info = await repo.openPersonalAssistantDm();
    assert.equal(info.eligible, true);
    assert.equal(info.conversationId, seed.PERSONAL_ASSISTANT_OPS_CONVERSATION_ID);
    assert.equal(info.organizations[0].role, 'MEMBER');
    assert.equal(info.organizations[0].displayTitle, 'Event Ops');
    assert.ok(info.organizations[0].powers.includes('attendance.manage'));
    assert.ok(info.organizations[0].powers.includes('volunteer.manage'));
    assert.ok(info.organizations[0].powers.includes('attendance.read_stats'));
    assert.equal(info.organizations[0].powers.includes('activity.create'), false);

    const reply = await send(repo, 'Create a workshop', info.conversationId);
    assert.equal(reply.personalAssistant?.kind, 'reply');
    assert.match(reply.personalAssistant.body, /activity\.create/i);

    const attendance = await send(repo, "Today's attendance report", info.conversationId);
    assert.equal(attendance.personalAssistant?.kind, 'report');
    const report = attendance.personalAssistant;
    assert.equal(report.reportType, 'attendance');
});

test('group_assistant persona manages the Assistant tab data without Messaging manager powers', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('group_assistant');
    const info = await repo.openPersonalAssistantDm();
    assert.equal(info.eligible, true);
    assert.equal(info.organizations[0].role, 'MEMBER');
    assert.ok(info.organizations[0].powers.includes('group_assistant.manage'));

    const detail = await repo.getGroupDetail('g-code-sprint');
    assert.equal(detail.conversation.isLeader, false);
    assert.equal(detail.conversation.isAdmin, false);
    assert.equal(detail.conversation.canManageAssistant, true);
    assert.ok(detail.knowledge.length > 0);
    assert.ok(detail.openQuestions.length > 0);
    assert.ok(detail.linkableActivities.length > 0);

    await repo.updateAssistantSettings('g-code-sprint', { mode: 'mention_only' });
    const afterSettings = await repo.getRoom('g-code-sprint');
    assert.equal(afterSettings.group?.assistant.mode, 'mention_only');

    await repo.addKnowledge('g-code-sprint', { topic: 'venue', statement: 'Hall B201', status: 'answer' });
    await repo.enableAssistant('g-tech', { activityIds: [101], mode: 'auto' });
    const tech = await repo.getGroupDetail('g-tech');
    assert.deepEqual(tech.group.activityIds, [101]);

    await assert.rejects(() => repo.regenerateInvite('g-code-sprint'), /Only group leaders/);
    await assert.rejects(() => repo.deleteGroup('g-code-sprint'), /Only group leaders/);
});
