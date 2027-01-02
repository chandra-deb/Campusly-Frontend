import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const toasts = [];
const navigations = [];
globalThis.uni = {
    showToast: (options) => toasts.push(options),
    navigateTo: (options) => navigations.push(options),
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

const NOW = '2026-12-26T10:00:00+08:00';
const PA_ID = 'pa-1';
const TURN = 'modules/chat/components/personal-assistant/personal-assistant-turn.vue';
const REPLY = 'modules/chat/components/assistant-reply.vue';

const { load, render } = harness();
const prose = load('modules/chat/utils/personal-proposal-prose.ts');
const assistant = load('modules/chat/data/mock/assistant-engine.ts');
const launchFixtures = load('modules/chat/data/mock/v3-launch-fixtures.ts');
const m2Fixtures = load('modules/chat/data/mock/v3-m2-fixtures.ts');
const s1Fixtures = load('modules/chat/data/mock/v3-s1-fixtures.ts');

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

function pointerFor(proposal, overrides = {}) {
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
        ...overrides,
    };
}

function baseMessage(pointer, overrides = {}) {
    return {
        id: `m-${pointer.proposalId ?? pointer.headline ?? 'msg'}-${pointer.revision ?? 1}`,
        conversationId: 'dm-pa',
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text: 'Assistant message',
        createdAt: '2026-12-26T02:05:00.000Z',
        mentions: [],
        personalAssistant: pointer,
        ...overrides,
    };
}

function turnProps(proposal, overrides = {}) {
    return {
        message: baseMessage(pointerFor(proposal)),
        proposal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
        ...overrides,
    };
}

function proseFor(proposal, overrides = {}) {
    const props = turnProps(proposal, overrides);
    return prose.buildProposalProse({
        message: props.message,
        proposal: props.proposal,
        loading: props.loading,
        error: props.error,
        submitting: props.submitting,
        decisionError: props.decisionError,
        forbidden: props.forbidden,
        hideExecutedFollowUps: props.hideExecutedFollowUps,
    });
}

function labelsOf(view) {
    return view.actions.map((button) => button.label);
}

test('proposal prose renders every lifecycle status and Save Draft & Edit contract', () => {
    const now = new Date(NOW);
    const debate = launchFixtures.buildDebateLaunchProposal(now);
    const pending = proseFor(debate);
    assert.equal(pending.statusLabel, 'Waiting for confirmation');
    assert.equal(pending.statusTone, 'pending');
    assert.equal(pending.isSuperseded, false);
    assert.deepEqual(labelsOf(pending), ['Publish Now', 'Save Draft & Edit ↗', 'Cancel']);
    assert.equal(pending.actions[1].action, 'save-draft-edit');
    assert.equal(pending.actions[1].decision, undefined);
    assert.equal(pending.actions[1].style, 'secondary');
    assert.equal(pending.actions[0].variant, 'publish');
    assert.equal(pending.actions[2].decision, 'cancel');

    const draftOnlyProposal = JSON.parse(JSON.stringify(debate));
    draftOnlyProposal.allowed_variants = ['draft'];
    draftOnlyProposal.preferred_variant = 'draft';
    const draftOnly = proseFor(draftOnlyProposal);
    assert.deepEqual(labelsOf(draftOnly), ['Save Draft & Edit ↗', 'Cancel']);
    assert.equal(draftOnly.actions[0].action, 'save-draft-edit');
    assert.equal(draftOnly.actions[0].style, 'primary');

    const notice = proseFor(m2Fixtures.buildGroupNoticeProposal(now));
    assert.deepEqual(labelsOf(notice), ['Approve & Post Notice', 'Cancel']);
    assert.equal(notice.noticePreview.includes('Venue Update for Code Sprint'), true);
    assert.equal(notice.noticePreview.includes('Innovation Hall B201'), true);

    const inbound = proseFor(m2Fixtures.buildInboundMemberRequestPublishProposal(now));
    assert.equal(inbound.memberRequestNote, 'Request from Krishna Roy');
    assert.deepEqual(labelsOf(inbound), ['Approve & Publish', 'Decline']);
    assert.equal(inbound.actions[0].variant, 'execute');
    assert.ok(inbound.summaryLines.some((line) => /Request reason:/.test(line)));

    const submit = proseFor(m2Fixtures.buildMemberSubmitPresidentRequestProposal(now));
    assert.deepEqual(labelsOf(submit), ['Send Request', 'Cancel']);
    assert.equal(submit.actions[0].variant, 'execute');

    const powersProposal = m2Fixtures.buildUpdateOrgMemberPowersProposal(now);
    assert.deepEqual(labelsOf(proseFor(powersProposal)), ['Update Powers', 'Cancel']);
    const memberRequestPowers = JSON.parse(JSON.stringify(powersProposal));
    memberRequestPowers.origin = 'member_request';
    memberRequestPowers.requested_by_name = 'Krishna Roy';
    assert.deepEqual(labelsOf(proseFor(memberRequestPowers)), ['Grant Permission', 'Decline']);
    const additivePowers = JSON.parse(JSON.stringify(powersProposal));
    additivePowers.actions[0] = {
        type: 'update_org_member_powers',
        student_id: 88,
        mode: 'add',
        powers: ['group_notice.send'],
    };
    assert.equal(labelsOf(proseFor(additivePowers))[0], 'Grant Permission');
    const revokePowers = JSON.parse(JSON.stringify(powersProposal));
    revokePowers.actions[0] = {
        type: 'update_org_member_powers',
        student_id: 88,
        mode: 'revoke',
        powers: ['activity.edit'],
    };
    assert.equal(labelsOf(proseFor(revokePowers))[0], 'Revoke Powers');

    const conflict = proseFor(m2Fixtures.buildResolveConflictProposal(now));
    assert.deepEqual(labelsOf(conflict), ['Confirm', 'Cancel']);
    const answer = proseFor(m2Fixtures.buildAnswerEscalationProposal(now));
    assert.deepEqual(labelsOf(answer), ['Approve', 'Cancel']);

    const schedule = proseFor(s1Fixtures.buildChainedLaunchScheduleProposal(now));
    assert.deepEqual(labelsOf(schedule), ['Schedule 3 Actions', 'Cancel']);
    assert.equal(schedule.actions[0].variant, 'execute');

    // Executed publish receipt.
    const published = JSON.parse(JSON.stringify(debate));
    published.status = 'executed';
    published.decision = { decision: 'approve', variant: 'publish', decided_at: NOW };
    published.execution_result = launchFixtures.emptyLaunchExecutionResult(
        'Published Debate Competition.',
        {
            activity_id: 106,
            activity_status: 'PUBLISHED',
            group_conversation_id: 'g-group-1',
            created_role_activity_ids: [
                { activity_id: 106, role_label: 'Debaters', status: 'PUBLISHED' },
                { activity_id: 107, role_label: 'Audience', status: 'DRAFT' },
            ],
            delivered_groups: [
                {
                    group_id: 'gid-1',
                    conversation_id: 'g-cess',
                    name: 'CESS Members',
                    knowledge_saved: true,
                },
                {
                    group_id: 'gid-2',
                    conversation_id: 'g-tech',
                    name: 'Tech Team',
                    knowledge_saved: false,
                },
            ],
            failed_groups: [
                {
                    group_id: 'gid-3',
                    conversation_id: 'g-fail',
                    name: 'Debate Cup',
                    error_code: 'messaging_unavailable',
                    error: 'Group unavailable — could not deliver notice',
                },
            ],
            applied_overrides: { create_group: false, publish_children: false },
            handed_off_proposal_id: 'handoff-1',
            follow_up_suggestions: ['⏰ Remind groups 24h before close'],
        },
    );
    const publishedView = proseFor(published);
    assert.equal(publishedView.statusLabel, 'Published');
    assert.equal(publishedView.statusTone, 'success');
    assert.equal(publishedView.actions.length, 0);
    assert.match(publishedView.receiptLines.join(' | '), /Published Debate Competition\./);
    assert.match(publishedView.receiptLines.join(' | '), /2 roles created/);
    assert.match(publishedView.receiptLines.join(' | '), /Created roles: Debaters \(Published\), Audience \(Draft\)/);
    assert.match(publishedView.receiptLines.join(' | '), /✓ Group created/);
    assert.match(publishedView.receiptLines.join(' | '), /Delivered 2\/3 groups/);
    assert.match(publishedView.receiptLines.join(' | '), /CESS Members · Knowledge saved/);
    assert.match(publishedView.receiptLines.join(' | '), /Tech Team · Knowledge not saved/);
    assert.match(publishedView.receiptLines.join(' | '), /✕ Debate Cup — Group unavailable/);
    assert.match(publishedView.receiptLines.join(' | '), /Child roles saved as drafts/);
    assert.match(publishedView.receiptLines.join(' | '), /Sent to President for approval/);
    assert.deepEqual(publishedView.followUpSuggestions, ['⏰ Remind groups 24h before close']);

    const savedDraft = JSON.parse(JSON.stringify(debate));
    savedDraft.status = 'executed';
    savedDraft.decision = { decision: 'approve', variant: 'draft', decided_at: NOW };
    savedDraft.execution_result = launchFixtures.emptyLaunchExecutionResult('Saved as draft.', {
        activity_id: 105,
        activity_status: 'DRAFT',
    });
    const savedDraftView = proseFor(savedDraft);
    assert.equal(savedDraftView.statusLabel, 'Saved as draft');
    assert.equal(savedDraftView.statusTone, 'success');

    const approvedGeneric = JSON.parse(JSON.stringify(m2Fixtures.buildMemberSubmitPresidentRequestProposal(now)));
    approvedGeneric.status = 'executed';
    approvedGeneric.decision = { decision: 'approve', variant: 'execute', decided_at: NOW };
    approvedGeneric.execution_result = {
        summary: 'Sent request to Organization President for approval.',
        activity_id: null,
        activity_status: null,
        created_session_ids: [],
        created_window_ids: [],
        assigned_volunteer_student_ids: [],
        group_conversation_id: null,
        handed_off_proposal_id: 'p-2',
    };
    assert.equal(proseFor(approvedGeneric).statusLabel, 'Approved');

    const executing = JSON.parse(JSON.stringify(debate));
    executing.status = 'executing';
    const executingView = proseFor(executing);
    assert.equal(executingView.statusLabel, 'Applying changes…');
    assert.equal(executingView.stateNote, 'Applying your decision…');

    const expired = JSON.parse(JSON.stringify(debate));
    expired.status = 'expired';
    const expiredView = proseFor(expired);
    assert.equal(expiredView.statusLabel, 'Expired');
    assert.equal(expiredView.statusTone, 'muted');
    assert.match(expiredView.stateNote, /Ask the assistant to draft again/);

    const failed = JSON.parse(JSON.stringify(debate));
    failed.status = 'failed';
    failed.error = { code: 'stale_activity', message: 'Activity changed since this proposal was drafted.' };
    const failedView = proseFor(failed);
    assert.equal(failedView.statusLabel, 'Could not apply');
    assert.equal(failedView.statusTone, 'danger');
    assert.equal(failedView.stateNote, 'Activity changed since this proposal was drafted.');
    assert.equal(failedView.actions.length, 0);

    const cancelled = JSON.parse(JSON.stringify(debate));
    cancelled.status = 'cancelled';
    cancelled.decision = { decision: 'cancel', variant: null, decided_at: NOW };
    assert.equal(proseFor(cancelled).statusLabel, 'Cancelled');
    const declinedView = proseFor(m2Fixtures.buildInboundMemberRequestDeclinedProposal(now));
    assert.equal(declinedView.statusLabel, 'Declined');
    assert.equal(declinedView.statusTone, 'muted');
    assert.equal(declinedView.actions.length, 0);

    const supersededByRevision = proseFor(
        debate,
        {
            message: baseMessage(pointerFor(debate, { revision: 1 })),
        },
    );
    assert.equal(supersededByRevision.isSuperseded, false);
    const revised = { ...debate, revision: 2 };
    const stalePointerView = prose.buildProposalProse({
        message: baseMessage(pointerFor(debate, { revision: 1 })),
        proposal: revised,
    });
    assert.equal(stalePointerView.isSuperseded, true);
    assert.equal(stalePointerView.statusLabel, 'Superseded');
    assert.equal(stalePointerView.statusTone, 'muted');
    assert.deepEqual(stalePointerView.actions, []);
    assert.deepEqual(stalePointerView.summaryLines, []);
    assert.deepEqual(stalePointerView.receiptLines, []);

    const supersededDetail = { ...debate, status: 'superseded', revision: 2 };
    const supersededDetailView = proseFor(supersededDetail);
    assert.equal(supersededDetailView.isSuperseded, true);
    assert.equal(supersededDetailView.statusLabel, 'Superseded');

    const loadingView = prose.buildProposalProse({
        message: baseMessage(pointerFor(debate)),
        proposal: null,
        loading: true,
    });
    assert.equal(loadingView.statusLabel, 'Loading…');
    assert.equal(loadingView.stateNote, 'Loading live approval details…');
    assert.equal(loadingView.actions.length, 0);
    const errorView = prose.buildProposalProse({
        message: baseMessage(pointerFor(debate)),
        proposal: null,
        error: 'Could not load live proposal details.',
    });
    assert.equal(errorView.fetchError, 'Could not load live proposal details.');
    assert.equal(errorView.showRetry, true);
    assert.equal(errorView.actions.length, 0);
    const cachedErrorView = proseFor(debate, { error: 'Could not load live proposal details.' });
    assert.equal(cachedErrorView.showRetry, true);
    assert.equal(cachedErrorView.actions.length, 0);
});

test('proposal prose locks approval for forbidden, submitting, missing and eligibility powers', () => {
    const now = new Date(NOW);
    const debate = launchFixtures.buildDebateLaunchProposal(now);

    const forbiddenView = proseFor(debate, { forbidden: true });
    assert.equal(forbiddenView.statusLabel, 'Organizer access inactive');
    assert.equal(forbiddenView.statusTone, 'danger');
    assert.match(forbiddenView.permissionNote, /Organizer access is no longer active/);
    assert.equal(forbiddenView.actions.length, 3);
    assert.equal(forbiddenView.actions.every((button) => button.locked), true);

    const submittingView = proseFor(debate, { submitting: true });
    assert.equal(submittingView.actions.every((button) => button.locked), true);
    assert.equal(submittingView.submitting, true);

    const partial = JSON.parse(JSON.stringify(assistant.buildPersonalWorkshopProposal(now)));
    partial.missing_powers = ['activity.publish'];
    const partialView = proseFor(partial);
    assert.equal(partialView.statusLabel, 'Permission removed');
    assert.match(
        partialView.permissionNote,
        /You no longer have permission to approve this action \(Publish activities\)\. Ask your organization President to update your access\./,
    );
    assert.doesNotMatch(partialView.permissionNote, /activity\.publish/);
    assert.deepEqual(
        partialView.actions.map((button) => ({ label: button.label, locked: button.locked })),
        [
            { label: 'Publish Now', locked: true },
            { label: 'Save Draft & Edit ↗', locked: true },
            { label: 'Cancel', locked: false },
        ],
    );

    const eligibility = JSON.parse(
        JSON.stringify(m2Fixtures.buildMemberSubmitPresidentRequestProposal(now)),
    );
    eligibility.missing_powers = ['already_org_president'];
    const eligibilityView = proseFor(eligibility);
    assert.equal(eligibilityView.statusLabel, 'Eligibility changed');
    assert.match(eligibilityView.permissionNote, /Eligibility changed/);
    assert.match(eligibilityView.permissionNote, /No longer needs a request:/);
    assert.match(
        eligibilityView.permissionNote,
        /Already Organization President \(execute directly\)/,
    );
    assert.doesNotMatch(eligibilityView.permissionNote, /already_org_president/);
    assert.deepEqual(
        eligibilityView.actions.map((button) => ({ label: button.label, locked: button.locked })),
        [
            { label: 'Send Request', locked: true },
            { label: 'Cancel', locked: false },
        ],
    );

    const mixed = JSON.parse(
        JSON.stringify(m2Fixtures.buildMemberSubmitPresidentRequestProposal(now)),
    );
    mixed.missing_powers = ['org.manage_members', 'already_authorized'];
    const mixedView = proseFor(mixed);
    assert.equal(mixedView.statusLabel, 'Permission removed');
    assert.match(mixedView.permissionNote, /Organization team management access/);
    assert.match(mixedView.permissionNote, /Already authorized to execute directly/);
    assert.doesNotMatch(mixedView.permissionNote, /org\.manage_members|already_authorized/);

    const blocked = JSON.parse(JSON.stringify(debate));
    blocked.publish_blockers = [
        'Missing activity.publish permission.',
        'Missing group_notice.send permission.',
    ];
    const blockedView = proseFor(blocked);
    assert.deepEqual(blockedView.blockerLines, [
        'Missing permission: Publish activities.',
        'Missing permission: Publish group notices.',
    ]);
    assert.doesNotMatch(blockedView.blockerLines.join(' '), /activity\.publish|group_notice\.send/);
});

test('disambiguation-only suggestion filter drops tweak chips but keeps true choices', () => {
    assert.deepEqual(
        prose.filterDisambiguationSuggestions({
            kind: 'report',
            headline: 'Attendance report',
            body: 'Code Sprint 2026 · Session 1',
            reportType: 'attendance',
            metrics: [],
            suggestions: [
                { label: 'Extend window 15m', message: 'Extend Window 1 for 15 minutes' },
                { label: "Who hasn't checked in?", message: "Show who hasn't checked in" },
            ],
        }),
        [],
    );
    assert.deepEqual(
        prose.filterDisambiguationSuggestions({
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready.',
            proposalId: 'p-1',
            revision: 1,
            proposalKind: 'create_activity_bundle',
            summary: 'Workshop',
            suggestions: [{ label: 'Change seats to 80', message: 'Change seats to 80' }],
        }),
        [],
    );
    assert.deepEqual(
        prose.filterDisambiguationSuggestions({
            kind: 'reply',
            headline: 'Done',
            body: 'Published Python Workshop.',
            suggestions: [
                { label: 'Change seats to 80', message: 'Change seats to 80' },
                { label: 'Move to 2:30', message: 'Move to 2:30' },
            ],
        }),
        [],
    );

    const krishna = assistant.buildPersonalKrishnaDisambiguation();
    assert.deepEqual(
        prose.filterDisambiguationSuggestions(krishna).map((choice) => choice.label),
        ['Krishna Roy · STU-2023-0012 · CST', 'Krishna Murthi · STU-2022-0104 · AI'],
    );

    const bodyDisambiguation = {
        kind: 'reply',
        headline: 'Pick one',
        body: 'I found two sessions — which session should I open?',
        suggestions: [
            { label: 'Session 1', message: 'Session 1' },
            { label: 'Change seats to 80', message: 'Change seats to 80' },
        ],
    };
    assert.deepEqual(
        prose.filterDisambiguationSuggestions(bodyDisambiguation).map((choice) => choice.label),
        ['Session 1'],
    );

    const entityChoices = {
        kind: 'reply',
        headline: 'Pick a group',
        body: 'Tap a matching group to continue.',
        suggestions: [
            { label: 'Python Workshop Group · 48 members', message: 'Python Workshop Group' },
        ],
    };
    assert.deepEqual(
        prose.filterDisambiguationSuggestions(entityChoices).map((choice) => choice.label),
        ['Python Workshop Group · 48 members'],
    );

    const brainstorm = assistant.buildPersonalDebateBrainstormReply();
    assert.deepEqual(prose.filterDisambiguationSuggestions(brainstorm), []);
});

test('proposal prose never leaks raw ISO timestamps or internal entity ids across fixtures', async () => {
    const now = new Date(NOW);
    const proposals = [
        ...Object.values(m2Fixtures.v3M2SeedProposals(now)),
        ...Object.values(s1Fixtures.v3S1SeedProposals(now)),
        launchFixtures.buildDebateLaunchProposal(now),
        launchFixtures.buildDebateDrafterLaunchProposal(now),
        launchFixtures.buildInboundDebateLaunchRequestProposal(now),
        launchFixtures.buildDebatePartialLaunchProposal(now),
    ];
    const isoPattern = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
    const idPattern = /(?:Activity|Student|Session|Window|Escalation|Conflict|Knowledge) #\d+|Choose item #\d+|rev \d+/i;

    for (const proposal of proposals) {
        const view = proseFor(proposal);
        const text = [
            ...view.summaryLines,
            view.noticePreview,
            ...view.receiptLines,
            view.permissionNote,
            ...view.blockerLines,
            view.stateNote,
            view.memberRequestNote,
        ].join('\n');
        assert.doesNotMatch(text, isoPattern, proposal.proposal_id);
        assert.doesNotMatch(text, idPattern, proposal.proposal_id);

        const html = await render(TURN, turnProps(proposal));
        const renderedText = stripTags(html);
        assert.doesNotMatch(renderedText, isoPattern, proposal.proposal_id);
        assert.doesNotMatch(renderedText, idPattern, proposal.proposal_id);
        assert.doesNotMatch(html, /assistant-card|pa-card|--chat-ai-card-border/, proposal.proposal_id);
    }
});

test('PersonalAssistantTurn renders zero-card states, notice preview, links, retry and superseded', async () => {
    const now = new Date(NOW);
    const debate = launchFixtures.buildDebateLaunchProposal(now);
    const pendingHtml = await render(TURN, turnProps(debate));
    const pendingText = stripTags(pendingHtml);
    assert.match(pendingHtml, /class="assistant-turn"/);
    assert.match(pendingHtml, /class="assistant-heading"/);
    assert.match(pendingHtml, /class="assistant-body"/);
    assert.match(pendingHtml, /class="assistant-bullets"/);
    assert.match(pendingText, /Publish Now/);
    assert.match(pendingText, /Save Draft & Edit ↗/);
    assert.match(pendingText, /Cancel/);
    assert.doesNotMatch(pendingHtml, /assistant-card|pa-card|assistant-actions.*pa-btn--locked/);

    const noticeHtml = await render(TURN, turnProps(m2Fixtures.buildGroupNoticeProposal(now)));
    assert.match(noticeHtml, /class="assistant-notice"/);
    assert.match(noticeHtml, /md-strong/);
    assert.match(stripTags(noticeHtml), /Venue Update for Code Sprint/);
    assert.match(stripTags(noticeHtml), /Innovation Hall B201/);
    assert.match(noticeHtml, /data-role="follow-up-chips"|assistant-confirm/);

    const executedDraft = JSON.parse(JSON.stringify(debate));
    executedDraft.status = 'executed';
    executedDraft.decision = { decision: 'approve', variant: 'draft', decided_at: NOW };
    executedDraft.execution_result = launchFixtures.emptyLaunchExecutionResult('Saved as draft.', {
        activity_id: 105,
        activity_status: 'DRAFT',
        group_conversation_id: 'g-group-1',
    });
    const draftHtml = await render(TURN, turnProps(executedDraft));
    const draftText = stripTags(draftHtml);
    assert.match(draftText, /Saved as draft/);
    assert.match(draftText, /Edit Draft/);
    assert.match(draftText, /Event Group/);
    assert.match(draftHtml, /class="assistant-links"/);
    assert.match(draftHtml, /data-kind="activity"/);
    assert.match(draftHtml, /data-kind="group"/);

    const executedNotice = m2Fixtures.buildGroupNoticeReceiptProposal(now, 'full');
    const receiptHtml = await render(TURN, turnProps(executedNotice));
    assert.match(receiptHtml, /data-role="receipt"/);
    assert.match(receiptHtml, /class="assistant-links"/);
    assert.match(receiptHtml, /data-kind="group"/);
    assert.match(stripTags(receiptHtml), /Python Workshop Group/);
    assert.match(stripTags(receiptHtml), /Published/);

    const superseded = JSON.parse(JSON.stringify(debate));
    superseded.status = 'pending_approval';
    superseded.revision = 2;
    const supersededHtml = await render(
        TURN,
        turnProps(superseded, {
            message: baseMessage(pointerFor(debate, { revision: 1 })),
        }),
    );
    assert.match(stripTags(supersededHtml), /Superseded/);
    assert.doesNotMatch(supersededHtml, /assistant-actions/);
    assert.doesNotMatch(supersededHtml, /assistant-bullets/);

    const errorHtml = await render(
        TURN,
        turnProps(debate, {
            proposal: null,
            error: 'Could not load live proposal details.',
        }),
    );
    assert.match(stripTags(errorHtml), /Could not load live proposal details\./);
    assert.match(errorHtml, /class="assistant-retry"/);
    assert.doesNotMatch(errorHtml, /assistant-actions/);

    const loadingHtml = await render(
        TURN,
        turnProps(debate, { proposal: null, loading: true }),
    );
    assert.match(stripTags(loadingHtml), /Loading…/);
    assert.match(stripTags(loadingHtml), /Loading live approval details…/);
    assert.doesNotMatch(loadingHtml, /assistant-actions/);

    const failed = JSON.parse(JSON.stringify(debate));
    failed.status = 'failed';
    failed.error = { code: 'validation_failed', message: 'Could not apply this proposal.' };
    const failedHtml = await render(TURN, turnProps(failed));
    assert.match(failedHtml, /assistant-state-note--danger/);
    assert.match(stripTags(failedHtml), /Could not apply this proposal\./);
    assert.doesNotMatch(failedHtml, /assistant-actions/);
});

test('PersonalAssistantTurn renders deduplicated compact report metrics, latest-only choices and reply links', async () => {
    const reportPointer = assistant.buildPersonalAttendanceReport();
    const reportHtml = await render(TURN, {
        message: baseMessage(reportPointer, { text: 'Assistant message' }),
    });
    const reportText = stripTags(reportHtml);
    assert.match(reportHtml, /class="assistant-metrics"/);
    assert.match(reportText, /Attendance report/);
    assert.match(reportText, /44 of 60 checked in \(73%\)/);
    assert.match(reportText, /Window 1 is active until 2:30 PM/);
    assert.match(reportText, /Volunteers on shift 2 \/ 3/);
    // Registered, Checked in and Active window are already stated in introText.
    assert.doesNotMatch(reportText, /Registered 60/);
    assert.doesNotMatch(reportText, /Checked in 44 \(73%\)/);
    assert.doesNotMatch(reportText, /Active window Window 1/);
    assert.doesNotMatch(reportHtml, /assistant-metric-label|assistant-metric-value/);
    assert.doesNotMatch(reportHtml, /Extend window 15m/);
    assert.doesNotMatch(reportHtml, /assistant-card|assistant-metric.*background/);
    assert.match(reportHtml, /class="assistant-links"/);
    assert.match(reportHtml, /data-kind="activity"/);
    assert.match(reportHtml, /data-kind="roster"/);

    const customReport = {
        kind: 'report',
        headline: 'Custom report',
        body: 'Session 2 summary.',
        reportType: 'attendance',
        metrics: [
            { label: 'Present', value: '12' },
            { label: 'Absent', value: '3' },
            { label: 'Session 2', value: 'summary' },
        ],
        suggestions: [],
    };
    const customHtml = await render(TURN, {
        message: baseMessage(customReport, { text: 'Assistant message' }),
    });
    const customText = stripTags(customHtml);
    assert.match(customHtml, /class="assistant-metrics"/);
    assert.match(customText, /Present 12 · Absent 3/);
    assert.equal((customText.match(/Session 2 summary/g) ?? []).length, 1);
    assert.doesNotMatch(customText, /Session 2 summary ·/);

    const replyPointer = assistant.buildPersonalKrishnaDisambiguation();
    const latestHtml = await render(TURN, {
        message: baseMessage(replyPointer, { text: 'Assistant message' }),
        isLatestAssistantTurn: true,
    });
    assert.match(stripTags(latestHtml), /Which student\?/);
    assert.match(latestHtml, /class="assistant-choices"/);
    assert.match(latestHtml, /Krishna Roy · STU-2023-0012 · CST/);
    const oldHtml = await render(TURN, {
        message: baseMessage(replyPointer, { text: 'Assistant message' }),
        isLatestAssistantTurn: false,
    });
    assert.doesNotMatch(oldHtml, /class="assistant-choices"/);
    assert.doesNotMatch(stripTags(oldHtml), /Krishna Roy · STU-2023-0012 · CST/);

    const scheduledReply = {
        kind: 'reply',
        headline: 'Scheduled reminder paused',
        body: 'Activity venue or schedule changed — review notice text before sending.',
        scheduledActionId: 'sa-paused-reminder',
        suggestions: [],
    };
    const scheduledHtml = await render(TURN, {
        message: baseMessage(scheduledReply, { text: 'Assistant message' }),
    });
    assert.match(stripTags(scheduledHtml), /Scheduled reminder paused/);
    assert.match(scheduledHtml, /class="assistant-links"/);
    assert.match(scheduledHtml, /data-kind="scheduled"/);
    assert.doesNotMatch(scheduledHtml, /assistant-card|pa-card/);

    const tweakProposal = {
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready.',
        proposalId: 'p-1',
        revision: 1,
        proposalKind: 'create_activity_bundle',
        summary: 'Workshop',
        suggestions: [{ label: 'Change seats to 80', message: 'Change seats to 80' }],
    };
    const tweakHtml = await render(TURN, {
        message: baseMessage(tweakProposal, { text: 'Assistant message' }),
        isLatestAssistantTurn: true,
    });
    assert.doesNotMatch(stripTags(tweakHtml), /Change seats to 80/);
    assert.doesNotMatch(tweakHtml, /assistant-choices/);
});

test('Group Room AssistantReply renders as a normal Maya participant bubble without labels, inline sources or links', async () => {
    const message = {
        id: 'm-answer-1',
        conversationId: 'g-1',
        senderId: 'assistant',
        senderName: 'Assistant',
        senderKind: 'agent',
        text: '**Heads up** — reply',
        createdAt: '2026-12-26T02:05:00.000Z',
        mentions: [],
        assistant: {
            outcome: 'answer',
            headline: 'Answer',
            body: '**Heads up** — reply',
            sources: [
                { label: 'From the activity page', activityId: 7 },
                { label: 'Chandra · 12 Dec', messageId: 'm-2' },
            ],
            suggestions: [{ label: 'Change seats to 80', message: 'Change seats to 80' }],
            topic: 'activity',
        },
    };
    const html = await render(REPLY, { message });
    assert.match(html, /class="message-row"/);
    assert.match(html, /class="chat-avatar chat-avatar--stream"/);
    assert.match(html, /aria-label="Maya"/);
    assert.match(html, /class="message-card message-card--other"/);
    assert.match(html, /class="card-head"/);
    assert.match(html, /class="sender-name"[^>]*>Maya<\/text>/);
    assert.match(html, /class="card-time"[^>]*>10:05 AM<\/text>/);
    assert.match(html, /md-strong/);
    assert.doesNotMatch(
        html,
        /assistant-row|assistant-eyebrow|assistant-mark|assistant-label|assistant-status-dot|assistant-links|assistant-link|assistant-card|assistant-sources|assistant-source|pa-card/,
    );
    assert.doesNotMatch(html, /✦/);
    assert.doesNotMatch(html, /data-kind="(?:activity|message|text)"/);
    assert.doesNotMatch(html, /From the activity page|Chandra · 12 Dec|◆|↗/);
    assert.doesNotMatch(html, /Change seats to 80/);

    const outcomeLabels = [
        'Answer',
        'Passed on',
        'With organizers',
        'Public details',
        'Confirming',
        'Not decided',
        'Your status',
        'Private',
    ];
    for (const outcome of [
        'answer',
        'passed-on',
        'already-escalated',
        'confirming',
        'public-only',
        'undecided',
        'personal-status',
        'decline',
    ]) {
        const outcomeHtml = await render(REPLY, {
            message: {
                ...message,
                id: `m-${outcome}`,
                text: 'Reply text.',
                assistant: {
                    outcome,
                    headline: 'Reply headline',
                    body: 'Reply text.',
                    sources: [{ label: 'From the activity page', activityId: 7 }],
                    suggestions: [],
                    topic: 'activity',
                },
            },
        });
        const outcomeText = stripTags(outcomeHtml);
        for (const label of outcomeLabels) {
            assert.doesNotMatch(
                outcomeText,
                new RegExp(`(?:^|\\s)${label}(?:\\s|$)`),
                `${outcome} must not print the outcome label ${label}`,
            );
        }
        assert.doesNotMatch(outcomeHtml, /assistant-label|assistant-links/);
        assert.match(outcomeText, /Reply text\./);
    }

    const chooseMessage = {
        ...message,
        id: 'm-choose-1',
        assistant: {
            outcome: 'choose-activity',
            headline: 'Which activity?',
            body: 'I cover 2 activities — which one do you mean?',
            sources: [],
            suggestions: [
                { label: 'Code Sprint 2026', message: 'Code Sprint 2026' },
                { label: 'Debate Cup', message: 'Debate Cup' },
            ],
            topic: 'intro',
        },
    };
    const latestHtml = await render(REPLY, {
        message: chooseMessage,
        isLatestAssistantTurn: true,
    });
    assert.match(latestHtml, /class="assistant-choices"/);
    assert.match(latestHtml, /Code Sprint 2026/);
    assert.match(latestHtml, /Debate Cup/);
    const oldHtml = await render(REPLY, {
        message: chooseMessage,
        isLatestAssistantTurn: false,
    });
    assert.doesNotMatch(oldHtml, /class="assistant-choices"/);
    assert.doesNotMatch(oldHtml, /Code Sprint 2026/);

    const question = {
        id: 'm-q',
        conversationId: 'g-1',
        senderId: 'u-1',
        senderName: 'Arjun',
        senderKind: 'human',
        text: 'Do we need laptops?',
        createdAt: '2026-12-26T02:04:00.000Z',
        mentions: [],
    };
    const passedOn = {
        ...message,
        id: 'm-pass',
        senderName: 'Maya',
        text: 'I passed this to the organizers.',
        assistant: {
            outcome: 'passed-on',
            headline: 'Passed on',
            body: 'I passed this to the organizers.',
            sources: [],
            suggestions: [],
            topic: 'lunch',
        },
    };
    const quoted = await render(REPLY, {
        message: passedOn,
        replyTo: question,
        previousId: 'm-answer',
    });
    assert.match(quoted, /class="quoted"/);
    assert.match(quoted, /class="quoted-name"[^>]*>Arjun<\/text>/);
    assert.match(quoted, /class="quoted-text"[^>]*>Do we need laptops\?<\/text>/);
    assert.match(quoted, /role="button"/);
    assert.match(quoted, /tabindex="0"/);
    assert.doesNotMatch(quoted, /assistant-compact-quote|↳|assistant-card|pa-card|✦/);

    const component = harness().load(REPLY, true);
    const events = [];
    const state = component.default.setup(Vue.reactive({ message: chooseMessage }), {
        expose() {},
        emit(event, payload) {
            events.push({ event, payload });
        },
    });
    state.sendSuggestion('  Code Sprint 2026  ');
    state.sendSuggestion('   ');
    assert.deepEqual(events, [{ event: 'suggestion', payload: 'Code Sprint 2026' }]);

    const source = readFileSync(resolve(import.meta.dirname, '../components/assistant-reply.vue'), 'utf8');
    assert.match(source, /@longpress\.stop="emit\('longpress', message\)"/);
});

function makeProposalMessage(revision = 1, proposalId = 'prop-1') {
    return {
        id: `pa-msg-${revision}`,
        conversationId: PA_ID,
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text: 'Review proposal',
        createdAt: '2026-12-26T02:00:00.000Z',
        mentions: [],
        personalAssistant: {
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready.',
            proposalId,
            revision,
            proposalKind: 'create_activity_bundle',
            summary: 'Workshop',
            suggestions: [],
        },
    };
}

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
        expires_at: '2026-12-27T09:00:00Z',
        created_at: '2026-12-26T09:00:00Z',
        updated_at: '2026-12-26T09:00:00Z',
        actions: [
            {
                type: 'create_activity_bundle',
                title: 'Python Workshop',
                max_participants: 60,
                create_group: true,
                sessions: [],
            },
        ],
        decision: null,
        execution_result: null,
        error: null,
        missing_powers: [],
        ...overrides,
    };
}

function createFakeRepo({ messages = [], proposals = {}, decideQueue = [] } = {}) {
    const state = {
        decideCalls: [],
        proposals: { ...proposals },
        decideQueue: [...decideQueue],
    };
    const repo = {
        source: 'mock',
        getViewer() {
            return { id: 'u-lin', name: 'Shiva' };
        },
        async getRoom() {
            return {
                conversation: {
                    id: PA_ID,
                    kind: 'direct',
                    title: 'Personal Assistant',
                    subtitle: 'Create, edit & manage activities',
                    lastMessage: '',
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
        },
        async loadOlderMessages() {
            return [];
        },
        async enterRoom() {},
        async exitRoom() {},
        async markRead() {},
        subscribe() {
            return () => {};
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
            return [];
        },
        async openPersonalAssistantDm() {
            return {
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
                        powers: ['activity.create', 'activity.publish'],
                        can_manage_members: true,
                    },
                ],
            };
        },
        async getProposal(proposalId) {
            return state.proposals[proposalId] ?? null;
        },
        async decideProposal(proposalId, input) {
            state.decideCalls.push({ proposalId, input });
            if (state.decideQueue.length > 0) {
                const next = state.decideQueue.shift();
                if (next instanceof Error) throw next;
                return next;
            }
            return { ...makeProposal(), status: 'executed' };
        },
        async sendMessage(input) {
            return {
                id: 'sent-1',
                conversationId: input.conversationId,
                senderId: 'u-lin',
                senderName: 'Shiva',
                senderKind: 'human',
                text: input.text,
                createdAt: '2026-12-26T02:10:00.000Z',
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

async function flush(times = 8) {
    for (let i = 0; i < times; i += 1) {
        await Promise.resolve();
        await Vue.nextTick();
        await new Promise((resolve) => setImmediate(resolve));
    }
}

async function openPaRoom({ messages = [], proposals = {}, decideQueue = [] } = {}) {
    const { repo, state } = createFakeRepo({ messages, proposals, decideQueue });
    const h = harness({
        '../data/chat.repository': { getChatRepository: () => repo },
        '../data/chat.session': {
            useChatSession: () => ({
                viewer: { value: { id: 'u-lin', name: 'Shiva' } },
                role: { value: 'president' },
            }),
        },
        '../data/chat.config': {
            CHAT_DATA_SOURCE: 'mock',
            CHAT_HINTS_DISMISSED_KEY: 'chat-hints',
        },
    });
    const scope = Vue.effectScope();
    const s = scope.run(() => h.setup('modules/chat/pages/room.vue'));
    h.hooks.onLoad[0]({ conversationId: PA_ID });
    await flush(10);
    return { h, s, state, scope };
}

test('room onProposalDecision returns updated proposal on success and null on early return or error', async () => {
    const proposalMessage = makeProposalMessage(1);
    const executed = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Published Python Workshop.',
            activity_id: 105,
            activity_status: 'PUBLISHED',
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    const ctx = await openPaRoom({
        messages: [proposalMessage],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [executed],
    });
    try {
        const updated = await ctx.s.onProposalDecision(ctx.s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        assert.equal(updated.status, 'executed');
        assert.equal(ctx.s.proposalCache.value['prop-1'].status, 'executed');
        assert.equal(ctx.state.decideCalls.length, 1);

        const early = await ctx.s.onProposalDecision(
            { ...proposalMessage, personalAssistant: undefined },
            { decision: 'approve', variant: 'publish' },
        );
        assert.equal(early, null);
        assert.equal(ctx.state.decideCalls.length, 1);

        ctx.state.decideQueue.push(new Error('network down'));
        const failed = await ctx.s.onProposalDecision(ctx.s.messages.value[0], {
            decision: 'approve',
            variant: 'publish',
        });
        assert.equal(failed, null);
        assert.equal(ctx.s.proposalCache.value['prop-1'].status, 'executed');
        assert.equal(toasts.at(-1).title, 'network down');
    } finally {
        ctx.scope.stop();
    }
});

test('room onProposalSaveDraftAndEdit navigates to the draft only after an executed result', async () => {
    const proposalMessage = makeProposalMessage(1);
    const savedDraft = makeProposal({
        status: 'executed',
        decision: { decision: 'approve', variant: 'draft', decided_at: NOW },
        execution_result: {
            summary: 'Saved draft.',
            activity_id: 105,
            activity_status: 'DRAFT',
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    const ctx = await openPaRoom({
        messages: [proposalMessage],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [savedDraft],
    });
    try {
        navigations.length = 0;
        await ctx.s.onProposalSaveDraftAndEdit(ctx.s.messages.value[0]);
        assert.deepEqual(ctx.state.decideCalls.at(-1), {
            proposalId: 'prop-1',
            input: { revision: 1, decision: 'approve', variant: 'draft' },
        });
        assert.equal(navigations.length, 1);
        assert.equal(
            navigations[0].url,
            '/modules/president/pages/president-activity-detail?activityId=105',
        );
    } finally {
        ctx.scope.stop();
    }

    const errorCtx = await openPaRoom({
        messages: [proposalMessage],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [new Error('save failed')],
    });
    try {
        navigations.length = 0;
        await errorCtx.s.onProposalSaveDraftAndEdit(errorCtx.s.messages.value[0]);
        assert.equal(navigations.length, 0);
        assert.equal(errorCtx.state.decideCalls.length, 1);
    } finally {
        errorCtx.scope.stop();
    }

    const noActivityCtx = await openPaRoom({
        messages: [proposalMessage],
        proposals: { 'prop-1': makeProposal() },
        decideQueue: [
            makeProposal({
                status: 'executed',
                execution_result: {
                    summary: 'Saved draft without an activity id.',
                    activity_id: null,
                    activity_status: null,
                    created_session_ids: [],
                    created_window_ids: [],
                    assigned_volunteer_student_ids: [],
                },
            }),
        ],
    });
    try {
        navigations.length = 0;
        await noActivityCtx.s.onProposalSaveDraftAndEdit(noActivityCtx.s.messages.value[0]);
        assert.equal(navigations.length, 0);
    } finally {
        noActivityCtx.scope.stop();
    }
});

test('room computes latestAssistantMessageId and routes every entrance link kind', async () => {
    const human = {
        id: 'msg-human-1',
        conversationId: PA_ID,
        senderId: 'u-lin',
        senderName: 'Shiva',
        senderKind: 'human',
        text: 'Create a workshop',
        createdAt: '2026-12-26T02:00:00.000Z',
        mentions: [],
    };
    const reply = {
        id: 'msg-reply-1',
        conversationId: PA_ID,
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text: 'Done',
        createdAt: '2026-12-26T02:05:00.000Z',
        mentions: [],
        personalAssistant: {
            kind: 'reply',
            headline: 'Done',
            body: 'Published Python Workshop.',
            activityId: 105,
            suggestions: [],
        },
    };
    const ctx = await openPaRoom({
        messages: [human, makeProposalMessage(1), reply, { ...human, id: 'msg-human-2' }],
        proposals: { 'prop-1': makeProposal() },
    });
    try {
        assert.equal(ctx.s.latestAssistantMessageId.value, 'msg-reply-1');
        navigations.length = 0;
        ctx.s.onOpenEntranceLink({ key: 'activity:105', kind: 'activity', label: 'Activity', activityId: 105 });
        ctx.s.onOpenEntranceLink({ key: 'registrations:105', kind: 'registrations', label: 'Registrations', activityId: 105 });
        ctx.s.onOpenEntranceLink({ key: 'roster:105', kind: 'roster', label: 'Attendance', activityId: 105 });
        ctx.s.onOpenEntranceLink({ key: 'session:105:501', kind: 'session', label: 'Session', activityId: 105, sessionId: 501 });
        ctx.s.onOpenEntranceLink({ key: 'group:g-1', kind: 'group', label: 'Event Group', conversationId: 'g-1' });
        ctx.s.onOpenEntranceLink({ key: 'group_info:g-2', kind: 'group_info', label: 'Group Info', conversationId: 'g-2' });
        ctx.s.onOpenEntranceLink({ key: 'scheduled:sa-1', kind: 'scheduled', label: 'Scheduled', scheduledActionId: 'sa-1' });
        ctx.s.onOpenEntranceLink({ key: 'scheduled:list', kind: 'scheduled', label: 'Scheduled' });
        ctx.s.onOpenEntranceLink({ key: 'org_team', kind: 'org_team', label: 'Org Team' });
        assert.deepEqual(
            navigations.map((item) => item.url),
            [
                '/modules/president/pages/president-activity-detail?activityId=105',
                '/modules/president/pages/president-registrations?activityId=105',
                '/modules/president/pages/president-roster?activityId=105',
                '/modules/president/pages/president-session-detail?activityId=105&sessionId=501',
                '/modules/chat/pages/room?conversationId=g-1',
                '/modules/chat/pages/group-info?conversationId=g-2&panel=leader',
                '/modules/chat/pages/scheduled?highlight=sa-1',
                '/modules/chat/pages/scheduled',
                '/modules/president/pages/org-team',
            ],
        );

        const before = navigations.length;
        ctx.s.onOpenEntranceLink({ key: 'group:pa-1', kind: 'group', label: 'Current Room', conversationId: PA_ID });
        assert.equal(navigations.length, before);
    } finally {
        ctx.scope.stop();
    }
});

test('room.vue uses PersonalAssistantTurn with latest-turn gating and removes card copy', () => {
    const source = readFileSync(resolve(import.meta.dirname, '../pages/room.vue'), 'utf8');
    assert.match(source, /<PersonalAssistantTurn/);
    assert.match(source, /:is-latest-assistant-turn="item\.message\.id === latestAssistantMessageId"/);
    assert.match(source, /@save-draft-edit="onProposalSaveDraftAndEdit\(item\.message\)"/);
    assert.match(source, /@entrance-link="onOpenEntranceLink"/);
    assert.match(source, /:is-latest-assistant-turn="item\.message\.id === latestAssistantMessageId"/);
    assert.doesNotMatch(source, /approve the card/i);
    assert.doesNotMatch(source, /PersonalProposalCard|PersonalReportCard|PersonalReply/);
});
