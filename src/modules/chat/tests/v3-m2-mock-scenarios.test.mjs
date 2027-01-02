import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const NOW = '2026-12-26T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';
const DRAFTER_PA_ID = 'dm-personal-assistant-drafter';

const { load, render } = harness();
const fixtures = load('modules/chat/data/mock/v3-m2-fixtures.ts');
const { MockChatRepository } = load('modules/chat/data/mock/chat.mock.ts');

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

function baseMessage(pointer) {
    return {
        id: `m-${pointer.proposalId}-${pointer.revision}`,
        conversationId: PA_ID,
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text: 'Assistant message',
        createdAt: '2026-12-26T02:05:00.000Z',
        mentions: [],
        personalAssistant: pointer,
    };
}

function renderCard(proposal) {
    return render('modules/chat/components/personal-assistant/personal-assistant-turn.vue', {
        message: baseMessage(pointerFor(proposal)),
        proposal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
    });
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

test('mock gateways cover official notice badge, notice delivery receipts, zero-hop ops, org delegation and handoff', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const info = await repo.openPersonalAssistantDm();
    assert.equal(info.organizations[0].can_manage_members, true);
    assert.equal(info.organizations[0].can_manage_acting_presidents, true);
    assert.ok(info.organizations[0].powers.includes('group_notice.send'));

    // Official notice message inside a group room is parsed into domain metadata.
    const groupRoom = await repo.getRoom('g-code-sprint');
    const notice = groupRoom.messages.find((message) => message.orgNotice);
    assert.ok(notice);
    assert.deepEqual(notice.orgNotice, {
        orgId: 12,
        orgName: 'CESS',
        title: 'Venue Change for Code Sprint 2026',
        proposalId: 'mock-prop-notice-1',
    });
    assert.match(notice.text, /^\*\*Venue Change for Code Sprint 2026\*\*/);
    const noticeHtml = await render('modules/chat/components/message-bubble.vue', {
        message: notice,
        mine: false,
    });
    assert.match(noticeHtml, /✦ Official Notice · CESS/);
    assert.equal((noticeHtml.match(/Venue Change for Code Sprint 2026/g) ?? []).length, 1);

    // Pillar 1: pending multi-group notice + full and partial delivery scenarios.
    const noticeMessage = await send(repo, 'Publish a group notice');
    assert.equal(noticeMessage.personalAssistant.proposalId, 'mock-prop-notice-1');
    const noticeProposal = await repo.getProposal('mock-prop-notice-1');
    assert.equal(noticeProposal.actions[0].type, 'post_group_notice');
    assert.equal(noticeProposal.actions[0].save_as_knowledge, true);
    const noticeCard = stripTags(await renderCard(noticeProposal));
    assert.match(noticeCard, /3 groups · ~140 members/);
    assert.match(noticeCard, /Approve & Post Notice/);

    const decidedNotice = await repo.decideProposal('mock-prop-notice-1', {
        revision: 1,
        decision: 'approve',
        variant: 'execute',
    });
    assert.equal(decidedNotice.status, 'executed');
    assert.equal(decidedNotice.execution_result.delivered_groups.length, 3);
    assert.equal(decidedNotice.execution_result.failed_groups.length, 0);

    const partialMessage = await send(repo, 'simulate partial notice');
    assert.equal(partialMessage.personalAssistant.proposalId, 'mock-prop-notice-partial-1');
    const partialDecided = await repo.decideProposal('mock-prop-notice-partial-1', {
        revision: 1,
        decision: 'approve',
        variant: 'execute',
    });
    assert.equal(partialDecided.execution_result.delivered_groups.length, 2);
    assert.equal(partialDecided.execution_result.failed_groups.length, 1);
    const partialCard = stripTags(await renderCard(partialDecided));
    assert.match(partialCard, /Delivered to 2\/3 groups · 1 failed\./);
    assert.match(partialCard, /✕ Robotics Group/);

    await send(repo, 'show notice receipts');
    const receiptRoom = await repo.getRoom(PA_ID);
    const receiptPointers = receiptRoom.messages
        .filter((message) => message.personalAssistant?.kind === 'proposal')
        .map((message) => message.personalAssistant.proposalId);
    assert.ok(receiptPointers.includes('mock-prop-notice-receipt-full'));
    assert.ok(receiptPointers.includes('mock-prop-notice-receipt-partial'));

    // Pillar 2: zero-hop group question/conflict resolution with distinct IDs.
    await repo.setViewerRole('group_assistant');
    await send(repo, 'Check open group questions & conflicts', 'dm-personal-assistant-ga');
    const opsRoom = await repo.getRoom('dm-personal-assistant-ga');
    assert.ok(
        opsRoom.messages.some(
            (message) =>
                message.personalAssistant?.kind === 'report' &&
                /Open group questions & conflicts/.test(message.personalAssistant.headline),
        ),
    );
    const opsIds = opsRoom.messages
        .filter((message) => message.personalAssistant?.kind === 'proposal')
        .map((message) => message.personalAssistant.proposalId);
    assert.ok(opsIds.includes('mock-prop-escalation-answer-1'));
    assert.ok(opsIds.includes('mock-prop-conflict-resolve-1'));
    const answerProposal = await repo.getProposal('mock-prop-escalation-answer-1');
    const conflictProposal = await repo.getProposal('mock-prop-conflict-resolve-1');
    const answerGroup = answerProposal.hydrated_entities.groups[0];
    assert.notEqual(answerGroup.group_id, answerGroup.conversation_id);
    assert.equal(answerProposal.actions[0].group_id, answerGroup.group_id);
    const answerCard = stripTags(await renderCard(answerProposal));
    assert.match(answerCard, /Python Workshop Group/);
    const conflictCard = stripTags(await renderCard(conflictProposal));
    assert.match(conflictCard, /Robotics Group/);
    assert.match(conflictCard, /Keep the selected leader answer/);
    assert.doesNotMatch(conflictCard, /Choose item #201/);
    const answered = await repo.decideProposal('mock-prop-escalation-answer-1', {
        revision: 1,
        decision: 'approve',
        variant: 'execute',
    });
    assert.deepEqual(answered.execution_result.closed_escalation_ids, [19]);

    // Pillar 3: org delegation power diff + acting president warning.
    await repo.setViewerRole('president');
    await send(repo, 'Show my org team & powers');
    const orgRoom = await repo.getRoom(PA_ID);
    const orgPointers = orgRoom.messages
        .filter((message) => message.personalAssistant?.kind === 'proposal')
        .map((message) => message.personalAssistant.proposalId);
    assert.ok(orgPointers.includes('mock-prop-org-powers-1'));
    assert.ok(orgPointers.includes('mock-prop-org-acting-1'));
    const powersProposal = await repo.getProposal('mock-prop-org-powers-1');
    const powersCard = stripTags(await renderCard(powersProposal));
    assert.match(powersCard, /\+ Added/);
    assert.match(powersCard, /− Removed/);
    const actingCard = stripTags(
        await renderCard(await repo.getProposal('mock-prop-org-acting-1')),
    );
    assert.match(actingCard, /Grants all current and future operational organization powers/);

    // Pillar 4: member side submit -> executed handoff -> President inbound cards.
    await repo.setViewerRole('member_drafter');
    const requestMessage = await send(
        repo,
        'Ask the president to publish my Photography Walk draft',
        DRAFTER_PA_ID,
    );
    assert.equal(requestMessage.personalAssistant.proposalId, 'mock-prop-member-request-publish-1');
    const requestProposal = await repo.getProposal('mock-prop-member-request-publish-1');
    assert.equal(requestProposal.actions[0].type, 'submit_president_request');
    const requestCard = stripTags(await renderCard(requestProposal));
    assert.match(requestCard, /Send Request/);
    assert.match(requestCard, /Send request to Organization President/);
    const sent = await repo.decideProposal('mock-prop-member-request-publish-1', {
        revision: 1,
        decision: 'approve',
        variant: 'execute',
    });
    assert.equal(sent.status, 'executed');
    assert.ok(sent.execution_result.handed_off_proposal_id);
    const sentCard = stripTags(await renderCard(sent));
    assert.match(sentCard, /Sent to President for approval/);

    await repo.setViewerRole('president');
    const presidentRoom = await repo.getRoom(PA_ID);
    const inboundPointer = presidentRoom.messages
        .map((message) => message.personalAssistant)
        .find(
            (pointer) =>
                pointer?.kind === 'proposal' &&
                pointer.origin === 'member_request' &&
                pointer.requestedByName === 'Krishna Roy',
        );
    assert.ok(inboundPointer);
    const inboundProposal = await repo.getProposal(inboundPointer.proposalId);
    assert.equal(inboundProposal.origin, 'member_request');
    assert.equal(inboundProposal.requested_by_name, 'Krishna Roy');
    const inboundCard = stripTags(await renderCard(inboundProposal));
    assert.match(inboundCard, /Request from Krishna Roy/);
    assert.match(inboundCard, /Approve & Publish/);
    assert.match(inboundCard, /Decline/);

    // President's own self draft coexists and is never superseded by member requests.
    const selfMessage = await send(repo, 'Create a workshop');
    const selfId = selfMessage.personalAssistant.proposalId;
    const memberStillPending = await repo.getProposal(inboundPointer.proposalId);
    const selfPending = await repo.getProposal(selfId);
    assert.equal(memberStillPending.status, 'pending_approval');
    assert.equal(selfPending.status, 'pending_approval');
    const selfCard = stripTags(await renderCard(selfPending));
    assert.doesNotMatch(selfCard, /Superseded/);
    const memberCardStill = stripTags(await renderCard(memberStillPending));
    assert.doesNotMatch(memberCardStill, /Superseded/);

    // Declining an inbound member request transitions only that card to Declined.
    const declined = await repo.decideProposal(inboundPointer.proposalId, {
        revision: 1,
        decision: 'cancel',
    });
    assert.equal(declined.status, 'cancelled');
    const declinedCard = stripTags(await renderCard(declined));
    assert.match(declinedCard, /Declined/);
    const selfAfterDecline = await repo.getProposal(selfId);
    assert.equal(selfAfterDecline.status, 'pending_approval');
    assert.doesNotMatch(stripTags(await renderCard(selfAfterDecline)), /Superseded/);
});
