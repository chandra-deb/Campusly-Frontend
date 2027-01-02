import test from 'node:test';
import assert from 'node:assert/strict';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const NOW = '2026-12-26T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';
const DRAFTER_PA_ID = 'dm-personal-assistant-drafter';

const { load, render } = harness();
const launchFixtures = load('modules/chat/data/mock/v3-launch-fixtures.ts');
const launchView = load('modules/chat/utils/launch-proposal-view.ts');
const preview = load('modules/chat/utils/personal-proposal-preview.ts');
const prose = load('modules/chat/utils/personal-proposal-prose.ts');
const { MockChatRepository } = load('modules/chat/data/mock/chat.mock.ts');
const TURN_PATH = 'modules/chat/components/personal-assistant/personal-assistant-turn.vue';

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
            conversationId: proposal.conversation_id || PA_ID,
            senderId: 'pa-u-lin',
            senderName: 'Campusly Assistant',
            senderKind: 'agent',
            text: 'Assistant message',
            createdAt: '2026-12-26T02:05:00.000Z',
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

function setupCardWithEvents(proposal, overrides = {}) {
    const cardHarness = harness();
    const component = cardHarness.load(TURN_PATH, true);
    const events = [];
    const props = Vue.reactive(cardProps(proposal, overrides));
    const state = component.default.setup(props, {
        expose() {},
        emit(event, payload) {
            events.push({ event, payload });
        },
    });
    return { state, props, events };
}

function turnProps(proposal, overrides = {}) {
    return cardProps(proposal, overrides);
}

function proseView(proposal, overrides = {}) {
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

test('launch view model parses team and multi-role fields, notice groups and skipped groups', () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const view = launchView.buildLaunchCardView(proposal);
    assert.ok(view);
    assert.equal(view.kind, 'launch_announce');
    assert.equal(view.badgeLabel, 'Launch & Announce');
    assert.equal(view.isRichLaunchCard, true);
    assert.deepEqual(view.rolePills, [
        'Debaters · 8×4 Teams',
        'Audience · 60 + 20 WL',
    ]);
    assert.equal(view.roleCount, 2);
    assert.equal(view.roles[0].modeLabel, 'TEAM');
    assert.equal(view.roles[0].teamSizeMin, 4);
    assert.equal(view.roles[0].teamSizeMax, 4);
    assert.equal(view.roles[0].maxTeams, 8);
    assert.equal(view.roles[0].maxWaitlistedTeams, 2);
    assert.equal(view.roles[0].teamGraceLabel, '15 min grace for incomplete teams');
    assert.equal(view.roles[1].modeLabel, 'INDIVIDUAL');
    assert.equal(view.roles[1].maxParticipants, 60);
    assert.equal(view.roles[1].waitlistMax, 20);
    assert.deepEqual(view.roles[1].sessionPills, ['Session 1', 'Session 2']);
    assert.match(view.metaLine, /2 sessions/);
    assert.match(view.metaLine, /Student Center Auditorium/);
    assert.ok(view.notice);
    assert.equal(view.notice.totalEligibleCount, 5);
    assert.equal(view.notice.orgGroups.length, 2);
    assert.equal(view.notice.activityGroups.length, 3);
    assert.equal(view.notice.skippedGroups.length, 1);
    assert.equal(view.notice.skippedGroups[0].name, 'Debate Society');
    assert.equal(
        view.notice.skippedGroups[0].ineligibleLabel,
        'Only group leaders can post notices',
    );
    assert.equal(view.notice.eligibleGroups.every((group) => group.canPostNotice), true);
    assert.equal(view.notice.skippedGroups[0].canPostNotice, false);

    const state = launchView.createLaunchState(view);
    assert.equal(state.sendNotice, true);
    assert.equal(state.selectedNoticeIds.length, 5);
    assert.equal(state.saveAsKnowledge, true);
    assert.equal(state.createGroup, true);
    assert.equal(state.publishChildren, true);
    assert.equal(launchView.announcementPillLabel(view, state), '📢 5 groups');
    assert.equal(launchView.launchPublishButtonLabel(view, state), 'Publish & Notify (5)');
    assert.equal(launchView.defaultSectionExpanded(view, 'event'), false);
    assert.equal(launchView.defaultSectionExpanded(view, 'roles'), false);
    assert.equal(launchView.defaultSectionExpanded(view, 'notice'), false);
    assert.equal(launchView.buildLaunchDecisionOverrides(view, state), null);
});

test('launch view model derives Multi-Role, Team and publish_activity notice variants', () => {
    const base = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const multiRole = JSON.parse(JSON.stringify(base));
    delete multiRole.actions[0].post_publish_notice;
    const multiRoleView = launchView.buildLaunchCardView(multiRole);
    assert.equal(multiRoleView.badgeLabel, 'Multi-Role Event');
    assert.equal(multiRoleView.kind, 'multi_role');
    assert.equal(multiRoleView.hasNotice, false);

    const teamOnly = JSON.parse(JSON.stringify(base));
    delete teamOnly.actions[0].post_publish_notice;
    delete teamOnly.actions[0].related_roles;
    const teamView = launchView.buildLaunchCardView(teamOnly);
    assert.equal(teamView.badgeLabel, 'Team Activity');
    assert.equal(teamView.kind, 'team');
    assert.deepEqual(teamView.rolePills, ['Debaters · 8×4 Teams']);

    const publishNotice = JSON.parse(JSON.stringify(base));
    publishNotice.kind = 'publish_activity';
    publishNotice.title = 'Publish Debate Competition';
    publishNotice.actions = [
        {
            type: 'publish_activity',
            activity_id: 106,
            create_group: false,
            post_publish_notice: base.actions[0].post_publish_notice,
        },
    ];
    const publishView = launchView.buildLaunchCardView(publishNotice);
    assert.equal(publishView.badgeLabel, 'Launch & Announce');
    assert.equal(publishView.isPublishActivity, true);
    assert.equal(publishView.isCreateBundle, false);
    const state = launchView.createLaunchState(publishView);
    assert.equal(launchView.launchPublishButtonLabel(publishView, state), 'Publish & Notify (5)');
    assert.equal(
        launchView.launchPublishButtonLabel(publishView, { ...state, sendNotice: false }),
        'Publish Only',
    );
});

test('hydrated group parser preserves enriched launch group metadata and infers kind', () => {
    const [group] = preview.parseHydratedGroups([
        {
            group_id: 'gid',
            conversation_id: 'cid',
            name: 'Debate Cup',
            activity_id: 103,
            activity_title: 'Debate Cup',
            is_recent_activity_group: true,
            can_post_notice: true,
            assistant_enabled: true,
            member_count: 36,
            created_at: '2026-12-26T08:00:00Z',
        },
    ]);
    assert.equal(group.group_kind, 'activity');
    assert.equal(group.activity_title, 'Debate Cup');
    assert.equal(group.is_recent_activity_group, true);
    assert.equal(group.can_post_notice, true);
    assert.equal(group.created_at, '2026-12-26T08:00:00Z');
    const [org] = preview.parseHydratedGroups([
        {
            group_id: 'gid-2',
            conversation_id: 'cid-2',
            name: 'Debate Society',
            activity_id: null,
            ineligible_reason: 'not_group_leader',
            assistant_enabled: false,
            member_count: null,
        },
    ]);
    assert.equal(org.group_kind, 'org');
    assert.equal(org.can_post_notice, false);
    assert.equal(org.ineligible_reason, 'not_group_leader');
    assert.equal(org.created_at, null);
});

test('launch turn renders zero-card summary and emits publish, save-draft and cancel actions', async () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const html = await render(TURN_PATH, cardProps(proposal));
    const text = stripTags(html);
    assert.match(text, /Launch & Announce/);
    assert.match(text, /Debaters · 8×4 Teams/);
    assert.match(text, /Audience · 60 \+ 20 WL/);
    assert.match(text, /Notice to 5 groups: CESS Members, Tech Team, Code Sprint 2026, Code Sprint Finals, Debate Cup/);
    assert.match(text, /5 groups · ~341 members/);
    assert.match(text, /New activity group \(created on publish\)/);
    assert.match(text, /Save to assistant knowledge: On \(Topic: Debate Competition\)/);
    assert.match(text, /Publish child roles together/);
    assert.match(text, /Publish Now/);
    assert.match(text, /Save Draft & Edit ↗/);
    assert.match(html, /class="assistant-turn"/);
    assert.match(html, /class="assistant-bullets"/);
    assert.doesNotMatch(html, /assistant-card|pa-card/);
    assert.doesNotMatch(html, /data-toggle=|data-section=|aria-expanded=/);

    const view = proseView(proposal);
    assert.deepEqual(
        view.actions.map((button) => button.label),
        ['Publish Now', 'Save Draft & Edit ↗', 'Cancel'],
    );
    assert.deepEqual(
        view.actions.map((button) => ({ decision: button.decision, variant: button.variant, action: button.action })),
        [
            { decision: 'approve', variant: 'publish', action: undefined },
            { decision: undefined, variant: undefined, action: 'save-draft-edit' },
            { decision: 'cancel', variant: undefined, action: undefined },
        ],
    );

    const { state, events } = setupCardWithEvents(proposal);
    const actions = state.proposalView.value.actions;
    state.onActionClick(actions[0]);
    assert.deepEqual(events[0], {
        event: 'decision',
        payload: { revision: 1, decision: 'approve', variant: 'publish' },
    });
    assert.equal('overrides' in events[0].payload, false);
    state.onActionClick(actions[1]);
    assert.equal(events[1].event, 'save-draft-edit');
    state.onActionClick(actions[2]);
    assert.deepEqual(events[2], {
        event: 'decision',
        payload: { revision: 1, decision: 'cancel' },
    });
});

test('pure launch overrides keep new-group notice target and skip when create group is off', () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const view = launchView.buildLaunchCardView(proposal);
    const initial = launchView.createLaunchState(view);
    const none = { ...initial, selectedNoticeIds: [] };
    assert.equal(launchView.announcementPillLabel(view, none), '📢 Off');
    assert.equal(launchView.launchPublishButtonLabel(view, none), 'Create & Publish');
    assert.deepEqual(launchView.buildLaunchDecisionOverrides(view, none), {
        selected_notice_conversation_ids: [],
    });
    const noGroup = { ...none, createGroup: false };
    assert.deepEqual(launchView.buildLaunchDecisionOverrides(view, noGroup), {
        send_notice: false,
        create_group: false,
    });
});

test('Save Draft & Edit emits its dedicated action with no narrowing overrides', async () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const html = await render(TURN_PATH, cardProps(proposal));
    assert.match(html, /Save Draft &amp; Edit ↗/);
    const { state, events } = setupCardWithEvents(proposal);
    const draft = state.proposalView.value.actions.find(
        (button) => button.action === 'save-draft-edit',
    );
    assert.ok(draft);
    assert.equal(draft.label, 'Save Draft & Edit ↗');
    state.onActionClick(draft);
    assert.equal(events.length, 1);
    assert.equal(events[0].event, 'save-draft-edit');
    assert.equal(events[0].payload, undefined);
});

test('member drafter launch turn shows translated blockers, draft edit and President handoff', async () => {
    const proposal = launchFixtures.buildDebateDrafterLaunchProposal(new Date(NOW));
    const html = await render(TURN_PATH, cardProps(proposal));
    const text = stripTags(html);
    assert.match(text, /Save Draft & Edit ↗/);
    assert.match(text, /Request President to Publish & Announce/);
    assert.match(text, /Before publishing/);
    assert.match(text, /Missing permission: Publish activities\./);
    assert.match(text, /Missing permission: Publish group notices\./);
    assert.doesNotMatch(text, /activity\.publish|group_notice\.send/);
    assert.match(text, /Launch & Announce/);
    assert.match(text, /Notice to 5 groups/);
    assert.doesNotMatch(text, /Publish Now/);
    assert.doesNotMatch(html, /data-toggle=|data-section=|assistant-card|pa-card/);

    const { state, events } = setupCardWithEvents(proposal);
    assert.deepEqual(
        state.proposalView.value.actions.map((button) => button.label),
        [
            'Save Draft & Edit ↗',
            'Request President to Publish & Announce',
            'Cancel',
        ],
    );
    const handoff = state.proposalView.value.actions.find(
        (button) => button.variant === 'execute',
    );
    assert.ok(handoff);
    state.onActionClick(handoff);
    assert.deepEqual(events[0], {
        event: 'decision',
        payload: { revision: 1, decision: 'approve', variant: 'execute' },
    });
    assert.equal('overrides' in events[0].payload, false);

    const repo = makeRepo();
    await repo.setViewerRole('member_drafter');
    const message = await send(
        repo,
        'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
        DRAFTER_PA_ID,
    );
    assert.equal(message.personalAssistant.kind, 'proposal');
    assert.equal(message.personalAssistant.proposalId, 'mock-prop-drafter-debate-launch-1');
    const drafterProposal = await repo.getProposal('mock-prop-drafter-debate-launch-1');
    assert.equal(drafterProposal.conversation_id, DRAFTER_PA_ID);
    assert.deepEqual(drafterProposal.allowed_variants, ['draft', 'execute']);
    assert.equal(drafterProposal.preferred_variant, 'draft');
    assert.ok(drafterProposal.publish_blockers.includes('Missing activity.publish permission.'));
    assert.ok(drafterProposal.publish_blockers.includes('Missing group_notice.send permission.'));

    const handedOff = await repo.decideProposal('mock-prop-drafter-debate-launch-1', {
        revision: 1,
        decision: 'approve',
        variant: 'execute',
    });
    assert.equal(handedOff.status, 'executed');
    assert.match(handedOff.execution_result.summary, /publish & announce Debate Competition/i);
    const inboundId = handedOff.execution_result.handed_off_proposal_id;
    assert.ok(inboundId);
    const inbound = await repo.getProposal(inboundId);
    assert.equal(inbound.origin, 'member_request');
    assert.equal(inbound.requested_by_name, 'Krishna Roy');
    assert.equal(inbound.conversation_id, PA_ID);
    assert.deepEqual(inbound.allowed_variants, ['publish', 'draft']);
    assert.ok(inbound.actions[0].post_publish_notice);
});

test('brainstorm-first reply stays conversational with chips and no premature card', async () => {
    const cardHarness = harness();
    const assistant = cardHarness.load('modules/chat/data/mock/assistant-engine.ts');
    const reply = assistant.buildPersonalDebateBrainstormReply();
    assert.equal(reply.kind, 'reply');
    assert.match(reply.headline, /Brainstorm · Debate Competition/);
    assert.match(reply.body, /Format/);
    assert.match(reply.body, /Audience/);
    assert.match(reply.body, /Nothing is created yet/);
    assert.deepEqual(
        reply.suggestions.map((item) => item.label),
        ['✨ Build Launch Card', '👥 Add 60-seat Audience role', '📢 Draft org notice too'],
    );

    const repo = makeRepo();
    await repo.setViewerRole('president');
    const message = await send(repo, "Let's brainstorm a debate competition");
    assert.equal(message.personalAssistant.kind, 'reply');
    assert.deepEqual(
        message.personalAssistant.suggestions.map((item) => item.label),
        ['✨ Build Launch Card', '👥 Add 60-seat Audience role', '📢 Draft org notice too'],
    );
    const room = await repo.getRoom(PA_ID);
    assert.equal(
        room.messages.some((item) => item.personalAssistant?.kind === 'proposal'),
        false,
    );
});

test('debate launch prompt, r1→r2 tweak, overrides and post-publish follow-up chips work end to end', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const launchMessage = await send(
        repo,
        'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
    );
    assert.equal(launchMessage.personalAssistant.kind, 'proposal');
    assert.equal(launchMessage.personalAssistant.proposalId, 'mock-prop-debate-launch-1');
    assert.equal(launchMessage.personalAssistant.revision, 1);

    const r1 = await repo.getProposal('mock-prop-debate-launch-1');
    assert.equal(r1.actions[0].registration_mode, 'TEAM');
    assert.equal(r1.actions[0].role_label, 'Debaters');
    assert.equal(r1.actions[0].related_roles.length, 1);
    assert.equal(r1.actions[0].related_roles[0].role_label, 'Audience');
    assert.equal(r1.actions[0].related_roles[0].max_participants, 60);
    assert.equal(r1.actions[0].related_roles[0].waitlist_max, 20);
    assert.equal(r1.actions[0].post_publish_notice.conversation_ids.length, 5);
    assert.equal(r1.hydrated_entities.groups.length, 6);

    const tweakMessage = await send(repo, 'change audience to 80 seats');
    assert.equal(tweakMessage.personalAssistant.kind, 'proposal');
    assert.equal(tweakMessage.personalAssistant.proposalId, 'mock-prop-debate-launch-1');
    assert.equal(tweakMessage.personalAssistant.revision, 2);
    const r2 = await repo.getProposal('mock-prop-debate-launch-1');
    assert.equal(r2.revision, 2);
    assert.equal(r2.actions[0].related_roles[0].max_participants, 80);
    assert.ok(r2.changes_from_previous.includes('Audience capacity: 60 → 80 seats'));
    const r2Html = await render(TURN_PATH, cardProps(r2));
    assert.match(stripTags(r2Html), /60 → 80 seats/);
    assert.match(stripTags(r2Html), /Updated from version 1/);
    assert.match(stripTags(r2Html), /Audience · 80 \+ 20 WL/);
    assert.match(r2Html, /class="assistant-bullets"/);
    assert.doesNotMatch(r2Html, /assistant-card|pa-card/);

    const noticeTweakMessage = await send(repo, 'remove Tech Team from notice');
    assert.equal(noticeTweakMessage.personalAssistant.revision, 3);
    const r3 = await repo.getProposal('mock-prop-debate-launch-1');
    assert.equal(r3.actions[0].post_publish_notice.conversation_ids.includes('g-tech'), false);
    assert.ok(r3.changes_from_previous.includes('Notice groups: Tech Team removed'));

    const decided = await repo.decideProposal('mock-prop-debate-launch-1', {
        revision: 3,
        decision: 'approve',
        variant: 'publish',
        overrides: {
            selected_notice_conversation_ids: ['g-cess', 'g-code-sprint', 'g-finals'],
            save_as_knowledge: false,
            create_group: false,
            publish_children: false,
        },
    });
    assert.equal(decided.status, 'executed');
    assert.equal(decided.execution_result.activity_id, 106);
    assert.equal(decided.execution_result.group_conversation_id, null);
    assert.deepEqual(
        decided.execution_result.created_role_activity_ids.map((role) => ({
            role_label: role.role_label,
            status: role.status,
        })),
        [
            { role_label: 'Debaters', status: 'PUBLISHED' },
            { role_label: 'Audience', status: 'DRAFT' },
        ],
    );
    assert.equal(decided.execution_result.delivered_groups.length, 3);
    assert.equal(decided.execution_result.failed_groups.length, 0);
    assert.equal(
        decided.execution_result.delivered_groups.every((item) => item.knowledge_saved === null),
        true,
    );
    assert.deepEqual(decided.execution_result.applied_overrides, {
        selected_notice_conversation_ids: ['g-cess', 'g-code-sprint', 'g-finals'],
        save_as_knowledge: false,
        create_group: false,
        publish_children: false,
    });
    assert.ok(decided.execution_result.follow_up_suggestions.includes('⏰ Remind groups 24h before close'));
    assert.ok(decided.execution_result.follow_up_suggestions.includes('📋 Open check-in 15m before start'));
    assert.match(decided.execution_result.summary, /child roles saved as drafts/i);
    assert.match(decided.execution_result.summary, /Delivered to 3\/3 groups/);

    const decidedHtml = await render(TURN_PATH, cardProps(decided));
    const decidedText = stripTags(decidedHtml);
    assert.match(decidedText, /Published/);
    assert.match(decidedText, /Created roles/);
    assert.match(decidedText, /2 roles created/);
    assert.match(decidedText, /Audience/);
    assert.match(decidedText, /Draft/);
    assert.match(decidedText, /Delivered 3\/3 groups/);
    assert.match(decidedText, /Child roles saved as drafts/);
    assert.match(decidedText, /⏰ Remind groups 24h before close/);
    assert.match(decidedText, /📋 Open check-in 15m before start/);
    assert.match(decidedHtml, /data-role="receipt"/);
    assert.match(decidedHtml, /data-role="follow-up-chips"/);
    assert.doesNotMatch(decidedHtml, /assistant-card|pa-card/);
});

test('full launch publish returns 2 published roles, group receipt and V3-S1 follow-up chips', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    await send(
        repo,
        'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
    );
    const decided = await repo.decideProposal('mock-prop-debate-launch-1', {
        revision: 1,
        decision: 'approve',
        variant: 'publish',
    });
    assert.equal(decided.execution_result.delivered_groups.length, 5);
    assert.equal(decided.execution_result.failed_groups.length, 0);
    assert.equal(decided.execution_result.applied_overrides, null);
    assert.ok(decided.execution_result.group_conversation_id);
    assert.deepEqual(
        decided.execution_result.created_role_activity_ids.map((role) => role.status),
        ['PUBLISHED', 'PUBLISHED'],
    );
    const html = await render(TURN_PATH, cardProps(decided));
    const text = stripTags(html);
    assert.match(text, /✓ Group created/);
    assert.match(text, /2 roles created/);
    assert.match(text, /Delivered 5\/5 groups/);
    assert.match(html, /data-role="receipt"/);
    assert.match(html, /class="assistant-links"/);
    assert.match(html, /data-kind="activity"/);
    assert.match(html, /data-kind="group"/);
    assert.match(text, /⏰ Remind groups 24h before close/);
});

test('partial notice delivery scenario publishes both roles, delivers 4/5 and shows retry chip', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const message = await send(repo, 'test launch partial notice');
    assert.equal(message.personalAssistant.kind, 'proposal');
    assert.equal(message.personalAssistant.proposalId, 'mock-prop-debate-launch-partial-1');
    const decided = await repo.decideProposal('mock-prop-debate-launch-partial-1', {
        revision: 1,
        decision: 'approve',
        variant: 'publish',
    });
    assert.equal(decided.execution_result.delivered_groups.length, 4);
    assert.equal(decided.execution_result.failed_groups.length, 1);
    assert.equal(decided.execution_result.failed_groups[0].name, 'Debate Cup');
    assert.equal(decided.execution_result.created_role_activity_ids.length, 2);
    assert.ok(decided.execution_result.follow_up_suggestions.includes('🔁 Retry failed notice delivery'));
    assert.ok(decided.execution_result.follow_up_suggestions.includes('⏰ Remind groups 24h before close'));
    const html = await render(TURN_PATH, cardProps(decided));
    const text = stripTags(html);
    assert.match(text, /Delivered to 4\/5 groups · 1 failed/);
    assert.match(text, /Delivered 4\/5 groups/);
    assert.match(text, /✕ Debate Cup — Group unavailable — could not deliver notice/);
    assert.match(text, /🔁 Retry failed notice delivery/);
    assert.match(text, /⏰ Remind groups 24h before close/);
});

test('launch override validation rejects non-subset notice groups and leaves proposal pending', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    await send(
        repo,
        'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
    );
    await assert.rejects(
        () =>
            repo.decideProposal('mock-prop-debate-launch-1', {
                revision: 1,
                decision: 'approve',
                variant: 'publish',
                overrides: { selected_notice_conversation_ids: ['g-unknown'] },
            }),
        (error) => error.statusCode === 422 && error.code === 'validation_failed',
    );
    const stillPending = await repo.getProposal('mock-prop-debate-launch-1');
    assert.equal(stillPending.status, 'pending_approval');
});

test('zero-card launch turn shows created-group note only when create group is on and no inline toggles', async () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const view = launchView.buildLaunchCardView(proposal);
    const initial = launchView.createLaunchState(view);

    const htmlOn = await render(TURN_PATH, cardProps(proposal));
    assert.match(stripTags(htmlOn), /New activity group \(created on publish\)/);
    assert.match(stripTags(htmlOn), /Notice to 5 groups/);
    assert.doesNotMatch(htmlOn, /data-toggle=|data-section=|aria-expanded=/);

    const offProposal = JSON.parse(JSON.stringify(proposal));
    offProposal.actions[0].create_group = false;
    const htmlOff = await render(TURN_PATH, cardProps(offProposal));
    assert.doesNotMatch(stripTags(htmlOff), /New activity group \(created on publish\)/);
    assert.match(stripTags(htmlOff), /No activity group/);

    const zeroNoGroup = { ...initial, selectedNoticeIds: [], createGroup: false };
    assert.equal(launchView.launchNoticeEffectiveSend(view, zeroNoGroup), false);
    assert.equal(launchView.announcementPillLabel(view, zeroNoGroup), '📢 Off');
    const zeroWithCreated = { ...initial, selectedNoticeIds: [], createGroup: true };
    assert.equal(launchView.launchNoticeEffectiveSend(view, zeroWithCreated), true);
    assert.deepEqual(launchView.buildLaunchDecisionOverrides(view, { ...initial, sendNotice: false }), {
        send_notice: false,
    });
    assert.deepEqual(launchView.buildLaunchDecisionOverrides(view, { ...initial, saveAsKnowledge: false }), {
        save_as_knowledge: false,
    });
});

test('save to group knowledge can be opted in from false via pure launch overrides and renders Off copy', async () => {
    const proposal = JSON.parse(JSON.stringify(launchFixtures.buildDebateLaunchProposal(new Date(NOW))));
    const notice = proposal.actions[0].post_publish_notice;
    notice.save_as_knowledge = false;
    delete notice.knowledge_topic;
    delete notice.knowledge_statement;
    const view = launchView.buildLaunchCardView(proposal);
    assert.equal(view.notice.hasKnowledgeDetails, false);
    assert.equal(view.notice.knowledgeTopic, '');
    assert.equal(view.notice.saveAsKnowledge, false);

    const html = await render(TURN_PATH, cardProps(proposal));
    const text = stripTags(html);
    assert.match(text, /Save to assistant knowledge: Off/);
    assert.match(text, /Uses notice title & text/);
    assert.doesNotMatch(html, /data-toggle=/);
    assert.doesNotMatch(html, /assistant-card|pa-card/);

    const state = launchView.createLaunchState(view);
    assert.equal(
        launchView.buildLaunchDecisionOverrides(view, { ...state, saveAsKnowledge: true }).save_as_knowledge,
        true,
    );
    const second = { ...state, saveAsKnowledge: true, sendNotice: false };
    const secondOverrides = launchView.buildLaunchDecisionOverrides(view, second);
    assert.deepEqual(secondOverrides, { send_notice: false });
    assert.equal('save_as_knowledge' in secondOverrides, false);
});

test('publish_activity launch turn renders clean hydrated copy without capacity noise', async () => {
    const base = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const createView = launchView.buildLaunchCardView(base);
    assert.equal(createView.publishChildren, true);
    assert.equal(createView.createGroup, true);

    const publishProposal = JSON.parse(JSON.stringify(base));
    publishProposal.kind = 'publish_activity';
    publishProposal.title = 'Publish Debate Competition';
    publishProposal.actions = [
        {
            type: 'publish_activity',
            activity_id: 106,
            post_publish_notice: base.actions[0].post_publish_notice,
        },
    ];
    const view = launchView.buildLaunchCardView(publishProposal);
    assert.ok(view);
    assert.equal(view.isPublishActivity, true);
    assert.equal(view.isCreateBundle, false);
    assert.equal(view.createGroup, true);
    assert.equal(view.publishChildren, false);
    assert.equal(view.canTogglePublishChildren, false);
    assert.deepEqual(view.roles, []);
    assert.deepEqual(view.rolePills, []);
    assert.equal(view.hostRole.roleLabel, 'Participant');
    assert.match(view.eventSummary, /Debate Competition/);
    assert.match(view.eventSummary, /Draft/);
    assert.doesNotMatch(view.eventSummary, /No schedule details yet/);
    assert.doesNotMatch(view.metaLine, /Open capacity/);

    const html = await render(TURN_PATH, cardProps(publishProposal));
    const text = stripTags(html);
    assert.match(text, /Debate Competition · Draft/);
    assert.match(text, /Create activity group/);
    assert.doesNotMatch(text, /Open capacity/);
    assert.doesNotMatch(text, /No schedule details yet/);
    assert.doesNotMatch(text, /Roles & Capacity/);
    assert.doesNotMatch(text, /Publish child roles together/);
    assert.match(text, /Approve & Publish/);
    assert.match(text, /Cancel/);

    const omittedRoleLabel = JSON.parse(JSON.stringify(base));
    delete omittedRoleLabel.actions[0].role_label;
    const omittedRoleView = launchView.buildLaunchCardView(omittedRoleLabel);
    assert.equal(omittedRoleView.hostRole.roleLabel, 'Participant');
    assert.equal(omittedRoleView.rolePills[0].startsWith('Participant · '), true);

    const overridden = JSON.parse(JSON.stringify(publishProposal));
    overridden.actions[0].create_group = false;
    overridden.actions[0].publish_children = true;
    const overriddenView = launchView.buildLaunchCardView(overridden);
    assert.equal(overriddenView.createGroup, false);
    assert.equal(overriddenView.publishChildren, true);
    assert.equal(overriddenView.canTogglePublishChildren, true);
    const overriddenState = launchView.createLaunchState(overriddenView);
    assert.equal(overriddenState.createGroup, false);
    assert.equal(overriddenState.publishChildren, true);

    const overriddenHtml = await render(TURN_PATH, cardProps(overridden));
    const overriddenText = stripTags(overriddenHtml);
    assert.match(overriddenText, /Publish child roles together/);
    assert.match(overriddenText, /No activity group/);
    assert.doesNotMatch(overriddenHtml, /assistant-card|pa-card/);

    const toggled = { ...overriddenState, createGroup: true, publishChildren: false };
    assert.deepEqual(launchView.buildLaunchDecisionOverrides(overriddenView, toggled), {
        create_group: true,
        publish_children: false,
    });
});

test('proposal turn suppresses execution follow-up chips when hideExecutedFollowUps is set', async () => {
    const proposal = JSON.parse(JSON.stringify(launchFixtures.buildDebateLaunchProposal(new Date(NOW))));
    proposal.status = 'executed';
    proposal.decision = {
        decision: 'approve',
        variant: 'publish',
        decided_at: NOW,
    };
    proposal.execution_result = launchFixtures.emptyLaunchExecutionResult(
        'Published Debate Competition.',
        {
            follow_up_suggestions: [
                '⏰ Remind groups 24h before close',
                '📋 Open check-in 15m before start',
            ],
        },
    );

    const visibleHtml = await render(TURN_PATH, cardProps(proposal));
    assert.match(visibleHtml, /data-role="follow-up-chips"/);
    assert.match(stripTags(visibleHtml), /⏰ Remind groups 24h before close/);
    assert.equal(proseView(proposal).followUpSuggestions.length, 2);
    assert.equal(
        setupCardWithEvents(proposal).state.proposalView.value.followUpSuggestions.length,
        2,
    );

    const hiddenHtml = await render(
        TURN_PATH,
        cardProps(proposal, { hideExecutedFollowUps: true }),
    );
    assert.doesNotMatch(hiddenHtml, /data-role="follow-up-chips"/);
    assert.doesNotMatch(stripTags(hiddenHtml), /⏰ Remind groups 24h before close/);
    assert.deepEqual(proseView(proposal, { hideExecutedFollowUps: true }).followUpSuggestions, []);
    assert.deepEqual(
        setupCardWithEvents(proposal, { hideExecutedFollowUps: true }).state.proposalView.value
            .followUpSuggestions,
        [],
    );
});

test('proposal prose collapses superseded revisions and rebuilds summary for the current revision', () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const messageFor = (target, pointerRevision) => ({
        ...cardProps(target).message,
        personalAssistant: { ...pointerFor(target), revision: pointerRevision },
    });
    const current = prose.buildProposalProse({
        message: messageFor(proposal, 1),
        proposal,
    });
    assert.equal(current.isSuperseded, false);
    assert.ok(current.summaryLines.length > 0);
    assert.equal(current.actions.length, 3);

    const revised = launchFixtures.buildDebateLaunchRevision(
        new Date(NOW),
        proposal,
        'change audience to 80 seats',
    );
    const oldPointer = prose.buildProposalProse({
        message: messageFor(revised, 1),
        proposal: revised,
    });
    assert.equal(oldPointer.isSuperseded, true);
    assert.equal(oldPointer.statusLabel, 'Superseded');
    assert.equal(oldPointer.actions.length, 0);
    assert.equal(oldPointer.summaryLines.length, 0);

    const nextPointer = prose.buildProposalProse({
        message: messageFor(revised, 2),
        proposal: revised,
    });
    assert.equal(nextPointer.isSuperseded, false);
    assert.ok(nextPointer.summaryLines.some((line) => line.includes('60 → 80 seats')));
    assert.equal(nextPointer.actions.length, 3);
});

test('4-step debate scheduler bundle renders every step inline as zero-card text', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const message = await send(repo, 'schedule debate launch and reminders');
    assert.equal(message.personalAssistant.kind, 'proposal');
    assert.equal(message.personalAssistant.proposalId, 'mock-prop-schedule-debate-1');
    const proposal = await repo.getProposal('mock-prop-schedule-debate-1');
    assert.equal(proposal.actions.length, 4);
    assert.deepEqual(
        proposal.actions.map((action) => action.action.type),
        ['publish_activity', 'post_group_notice', 'post_group_notice', 'create_attendance_window'],
    );
    assert.equal(proposal.actions[2].trigger.anchor, 'registration_close');
    assert.equal(proposal.actions[2].trigger.offset_minutes, -1440);
    assert.equal(proposal.actions[3].trigger.anchor, 'session_start');
    assert.equal(proposal.actions[3].trigger.offset_minutes, -15);

    const html = await render(TURN_PATH, cardProps(proposal));
    const text = stripTags(html);
    assert.match(text, /Step 1 of 4/);
    assert.match(text, /Step 4 of 4/);
    assert.match(text, /Remind groups 24h before close/);
    assert.match(text, /Open check-in 15m before start/);
    assert.match(text, /Static QR/);
    assert.match(text, /Schedule 4 Actions/);
    assert.match(text, /Cancel/);
    assert.match(html, /class="assistant-bullets"/);
    assert.doesNotMatch(html, /Expand all|Collapse all|data-role="multistep-toolbar"|data-action="toggle-steps"/);
    assert.doesNotMatch(html, /assistant-card|pa-card/);

    const view = proseView(proposal);
    const stepLines = view.summaryLines.filter((line) => /^Step \d of 4$/.test(line));
    assert.deepEqual(stepLines, ['Step 1 of 4', 'Step 2 of 4', 'Step 3 of 4', 'Step 4 of 4']);
    assert.deepEqual(
        view.actions.map((button) => button.label),
        ['Schedule 4 Actions', 'Cancel'],
    );
    assert.deepEqual(
        view.actions.map((button) => ({ decision: button.decision, variant: button.variant })),
        [
            { decision: 'approve', variant: 'execute' },
            { decision: 'cancel', variant: undefined },
        ],
    );
});

test('decideProposal API wrapper and repository forward overrides only on approve', async () => {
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
    const overrides = {
        send_notice: true,
        selected_notice_conversation_ids: ['g-cess', 'g-code-sprint'],
        save_as_knowledge: false,
        create_group: false,
        publish_children: true,
    };
    await api.decideProposal('prop-1', {
        revision: 2,
        decision: 'approve',
        variant: 'publish',
        overrides,
    });
    await api.decideProposal('prop-1', {
        revision: 2,
        decision: 'cancel',
        overrides,
    });
    assert.deepEqual(calls[0].data, {
        revision: 2,
        decision: 'approve',
        variant: 'publish',
        overrides,
    });
    assert.deepEqual(calls[1].data, { revision: 2, decision: 'cancel' });

    const { ApiChatRepository } = harness().load(
        'modules/chat/data/api/chat.repository.api.ts',
    );
    const repoCalls = [];
    const coreApi = {
        async decideProposal(proposalId, input) {
            repoCalls.push([proposalId, input]);
            return {
                proposal_id: proposalId,
                conversation_id: 'dm-pa',
                org_id: 12,
                org_name: 'CESS',
                revision: 2,
                status: 'executed',
                kind: 'create_activity_bundle',
                title: 'Create Debate Competition',
                summary: '',
                cloned_from: null,
                changes_from_previous: [],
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
        },
    };
    const repo = new ApiChatRepository({
        coreApi,
        getViewer: () => ({ id: 'u-pres-1', name: 'Shiva' }),
        getAccessToken: () => 'core-token',
        refreshCoreAccessToken: async () => 'core-token',
        onSessionInvalid: () => {},
        subscribeAuthSessionChange: () => () => {},
        getCurrentAuthEpoch: () => 1,
    });
    await repo.decideProposal('prop-1', {
        revision: 2,
        decision: 'approve',
        variant: 'publish',
        overrides: { send_notice: false, selected_notice_conversation_ids: ['g-cess'] },
    });
    await repo.decideProposal('prop-1', {
        revision: 2,
        decision: 'cancel',
        overrides: { send_notice: false },
    });
    assert.deepEqual(repoCalls[0][1], {
        revision: 2,
        decision: 'approve',
        variant: 'publish',
        overrides: { send_notice: false, selected_notice_conversation_ids: ['g-cess'] },
    });
    assert.deepEqual(repoCalls[1][1], { revision: 2, decision: 'cancel' });
    await repo.dispose();
});
