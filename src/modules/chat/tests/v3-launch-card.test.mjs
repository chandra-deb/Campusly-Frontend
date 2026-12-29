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
    const component = cardHarness.load(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        true,
    );
    const events = [];
    const state = component.default.setup(Vue.reactive(cardProps(proposal, overrides)), {
        expose() {},
        emit(event, payload) {
            events.push({ event, payload });
        },
    });
    return { state, events };
}

function setupCardWithReactiveProps(proposal, overrides = {}) {
    const cardHarness = harness();
    const component = cardHarness.load(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        true,
    );
    const props = Vue.reactive(cardProps(proposal, overrides));
    const events = [];
    const state = component.default.setup(props, {
        expose() {},
        emit(event, payload) {
            events.push({ event, payload });
        },
    });
    return { state, props, events };
}

function setupLaunchSections(view, state, overrides = {}) {
    const sectionHarness = harness();
    const component = sectionHarness.load(
        'modules/chat/components/personal-assistant/launch-card-sections.vue',
        true,
    );
    const events = [];
    const props = Vue.reactive({
        view,
        state,
        interactive: true,
        lockNote: '',
        ...overrides,
    });
    const setupState = component.default.setup(props, {
        expose() {},
        emit(event, payload) {
            events.push({ event, payload });
        },
    });
    return { state: setupState, props, events };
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

test('launch card renders collapsed summary, toggles group subset, updates CTA and emits overrides', async () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(proposal),
    );
    const text = stripTags(html);
    assert.match(text, /Launch & Announce/);
    assert.match(text, /Debaters · 8×4 Teams/);
    assert.match(text, /Audience · 60 \+ 20 WL/);
    assert.match(text, /📢 5 groups/);
    assert.match(text, /Event & Schedule/);
    assert.match(text, /Roles & Capacity \(2\)/);
    assert.match(text, /Launch Announcement/);
    assert.match(text, /Publish & Notify \(5\)/);
    assert.match(html, /data-role="card-badge"/);
    assert.match(html, /data-role="summary-header"/);
    assert.match(html, /data-section="event"/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /style="display:none;"/);

    const { state, events } = setupCardWithEvents(proposal);
    assert.equal(state.actionButtons.value.map((button) => button.label)[0], 'Publish & Notify (5)');
    assert.equal(state.isLaunchSectionExpanded('notice'), false);

    state.toggleLaunchSection('notice');
    assert.equal(state.isLaunchSectionExpanded('notice'), true);

    state.toggleNoticeGroup('g-tech');
    assert.equal(state.launchState.value.selectedNoticeIds.includes('g-tech'), false);
    assert.equal(state.announcementPillText.value, '📢 4 groups');
    assert.equal(state.actionButtons.value[0].label, 'Publish & Notify (4)');

    const publishButton = state.actionButtons.value[0];
    state.choose(publishButton);
    assert.equal(events.length, 1);
    assert.equal(events[0].event, 'decision');
    assert.deepEqual(events[0].payload, {
        revision: 1,
        decision: 'approve',
        variant: 'publish',
        overrides: {
            selected_notice_conversation_ids: [
                'g-cess',
                'g-code-sprint',
                'g-finals',
                'g-debate-cup',
            ],
        },
    });

    state.toggleSaveKnowledge();
    state.toggleSendNotice();
    assert.equal(state.actionButtons.value[0].label, 'Create & Publish');
    assert.equal(state.announcementPillText.value, '📢 Off');
    // Group chips are disabled while the announcement master switch is off.
    state.toggleNoticeGroup('g-cess');
    assert.equal(state.launchState.value.selectedNoticeIds.includes('g-cess'), true);

    state.toggleCreateGroup();
    state.togglePublishChildren();
    state.choose(state.actionButtons.value[0]);
    assert.deepEqual(events[1].payload, {
        revision: 1,
        decision: 'approve',
        variant: 'publish',
        overrides: {
            send_notice: false,
            save_as_knowledge: false,
            create_group: false,
            publish_children: false,
        },
    });

    state.toggleSendNotice();
    assert.equal(state.actionButtons.value[0].label, 'Publish & Notify (4)');
    state.choose(state.actionButtons.value[0]);
    assert.deepEqual(events[2].payload.overrides, {
        selected_notice_conversation_ids: [
            'g-cess',
            'g-code-sprint',
            'g-finals',
            'g-debate-cup',
        ],
        save_as_knowledge: false,
        create_group: false,
        publish_children: false,
    });

    // Cancel emits revision with no overrides.
    const cancelButton = state.actionButtons.value.find((button) => button.decision === 'cancel');
    state.choose(cancelButton);
    assert.deepEqual(events[3].payload, { revision: 1, decision: 'cancel' });
});

test('deselecting every notice group keeps new-group notice target and skips when create group is off', () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const { state, events } = setupCardWithEvents(proposal);
    for (const id of ['g-cess', 'g-tech', 'g-code-sprint', 'g-finals', 'g-debate-cup']) {
        state.toggleNoticeGroup(id);
    }
    assert.equal(state.announcementPillText.value, '📢 Off');
    assert.equal(state.actionButtons.value[0].label, 'Create & Publish');
    state.choose(state.actionButtons.value[0]);
    assert.deepEqual(events[0].payload.overrides, {
        selected_notice_conversation_ids: [],
    });

    state.toggleCreateGroup();
    assert.equal(state.launchState.value.createGroup, false);
    state.choose(state.actionButtons.value[0]);
    assert.deepEqual(events[1].payload.overrides, {
        send_notice: false,
        create_group: false,
    });
});

test('draft choice does not emit narrowing overrides', () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const { state, events } = setupCardWithEvents(proposal);
    state.toggleNoticeGroup('g-tech');
    const draft = state.actionButtons.value.find((button) => button.variant === 'draft');
    state.choose(draft);
    assert.deepEqual(events[0].payload, {
        revision: 1,
        decision: 'approve',
        variant: 'draft',
    });
});

test('member drafter launch card shows read-only notice preview and 1-tap President handoff', async () => {
    const proposal = launchFixtures.buildDebateDrafterLaunchProposal(new Date(NOW));
    const html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(proposal),
    );
    const text = stripTags(html);
    assert.match(text, /Save as Draft/);
    assert.match(text, /Request President to Publish & Announce/);
    assert.match(text, /Direct publish and announcement need President approval|Notice preview is read-only|Requires President approval/i);
    assert.match(text, /Launch Announcement/);

    const { state } = setupCardWithEvents(proposal);
    assert.deepEqual(
        state.actionButtons.value.map((button) => button.label),
        ['Request President to Publish & Announce', 'Save as Draft', 'Cancel'],
    );
    assert.equal(state.canToggleLaunch.value, false);
    state.toggleSendNotice();
    state.toggleNoticeGroup('g-tech');
    assert.equal(state.launchState.value.sendNotice, true);
    assert.equal(state.launchState.value.selectedNoticeIds.length, 5);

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
    const r2Html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(r2),
    );
    assert.match(stripTags(r2Html), /60 → 80 seats/);
    assert.match(r2Html, /pa-bullet-row--emphasis/);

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

    const decidedHtml = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(decided),
    );
    const decidedText = stripTags(decidedHtml);
    assert.match(decidedText, /Created roles/);
    assert.match(decidedText, /Audience/);
    assert.match(decidedText, /Draft/);
    assert.match(decidedText, /Delivered 3\/3 groups/);
    assert.match(decidedText, /Child roles saved as drafts/);
    assert.match(decidedText, /⏰ Remind groups 24h before close/);
    assert.match(decidedText, /📋 Open check-in 15m before start/);
    assert.match(decidedHtml, /data-role="follow-up-chips"/);
    assert.match(decidedHtml, /data-role="applied-overrides"/);
});

test('full launch publish returns 2 published roles, group badge and V3-S1 follow-up chips', async () => {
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
    const html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(decided),
    );
    const text = stripTags(html);
    assert.match(text, /✓ Group created/);
    assert.match(text, /2 roles created/);
    assert.match(text, /Delivered 5\/5 groups/);
    assert.match(html, /data-role="group-created-badge"/);
    assert.match(html, /data-role="receipt-roles"/);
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
    const html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(decided),
    );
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

test('launch sections hide created-group note when create group is off and show Off summary at 0 selected', async () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const view = launchView.buildLaunchCardView(proposal);
    const initial = launchView.createLaunchState(view);

    const htmlOn = await render(
        'modules/chat/components/personal-assistant/launch-card-sections.vue',
        { view, state: initial, interactive: true },
    );
    assert.match(stripTags(htmlOn), /New activity group \(created on publish\)/);

    const htmlOff = await render(
        'modules/chat/components/personal-assistant/launch-card-sections.vue',
        { view, state: { ...initial, createGroup: false }, interactive: true },
    );
    assert.doesNotMatch(stripTags(htmlOff), /New activity group \(created on publish\)/);

    const zeroNoGroup = setupLaunchSections(view, {
        ...initial,
        selectedNoticeIds: [],
        createGroup: false,
    });
    assert.equal(zeroNoGroup.state.effectiveSend.value, false);
    assert.match(zeroNoGroup.state.noticeSectionSummary.value, /📢 Off/);
    assert.match(zeroNoGroup.state.noticeSectionSummary.value, /skipped/i);
    assert.doesNotMatch(zeroNoGroup.state.noticeSectionSummary.value, /0\/5/);

    const zeroWithCreated = setupLaunchSections(view, {
        ...initial,
        selectedNoticeIds: [],
        createGroup: true,
    });
    assert.equal(zeroWithCreated.state.effectiveSend.value, true);
    assert.match(zeroWithCreated.state.noticeSectionSummary.value, /New activity group/);
    assert.doesNotMatch(zeroWithCreated.state.noticeSectionSummary.value, /0\/5/);

    const disabledSections = setupLaunchSections(view, { ...initial, sendNotice: false });
    assert.equal(disabledSections.state.effectiveSend.value, false);
    disabledSections.state.onToggleSaveKnowledge();
    assert.equal(disabledSections.events.length, 0);

    const enabledSections = setupLaunchSections(view, initial);
    enabledSections.state.onToggleSaveKnowledge();
    assert.equal(enabledSections.events.length, 1);
    assert.equal(enabledSections.events[0].event, 'toggle-save-knowledge');
});

test('save to group knowledge can be opted in from false without proposed knowledge details', async () => {
    const proposal = JSON.parse(JSON.stringify(launchFixtures.buildDebateLaunchProposal(new Date(NOW))));
    const notice = proposal.actions[0].post_publish_notice;
    notice.save_as_knowledge = false;
    delete notice.knowledge_topic;
    delete notice.knowledge_statement;
    const view = launchView.buildLaunchCardView(proposal);
    assert.equal(view.notice.hasKnowledgeDetails, false);
    assert.equal(view.notice.knowledgeTopic, '');
    assert.equal(view.notice.saveAsKnowledge, false);

    const html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(proposal),
    );
    const text = stripTags(html);
    assert.match(text, /Save to group knowledge/);
    assert.match(text, /Uses notice title & text/);
    assert.match(html, /data-toggle="save-knowledge"/);

    const { state, events } = setupCardWithEvents(proposal);
    state.toggleSaveKnowledge();
    assert.equal(state.launchState.value.saveAsKnowledge, true);
    state.choose(state.actionButtons.value[0]);
    assert.deepEqual(events[0].payload.overrides, { save_as_knowledge: true });

    const second = setupCardWithEvents(proposal);
    second.state.toggleSaveKnowledge();
    assert.equal(second.state.launchState.value.saveAsKnowledge, true);
    second.state.toggleSendNotice();
    second.state.toggleSaveKnowledge();
    assert.equal(second.state.launchState.value.saveAsKnowledge, true);
    second.state.choose(second.state.actionButtons.value[0]);
    assert.deepEqual(second.events[0].payload.overrides, { send_notice: false });
    assert.equal('save_as_knowledge' in second.events[0].payload.overrides, false);
});

test('publish_activity launch card exposes create_group and publish_children controls with clean hydrated copy', async () => {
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

    const html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(publishProposal),
    );
    const text = stripTags(html);
    assert.match(text, /Debate Competition · Draft/);
    assert.match(text, /Create activity group/);
    assert.doesNotMatch(text, /Open capacity/);
    assert.doesNotMatch(text, /No schedule details yet/);
    assert.doesNotMatch(text, /Roles & Capacity/);
    assert.doesNotMatch(text, /Publish child roles together/);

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

    const overriddenHtml = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(overridden),
    );
    const overriddenText = stripTags(overriddenHtml);
    assert.match(overriddenText, /Roles & Publishing/);
    assert.match(overriddenText, /Publish child roles together/);
    assert.match(overriddenText, /Create activity group/);

    const { state, events } = setupCardWithEvents(overridden);
    state.toggleCreateGroup();
    state.togglePublishChildren();
    assert.equal(state.launchState.value.createGroup, true);
    assert.equal(state.launchState.value.publishChildren, false);
    state.choose(state.actionButtons.value[0]);
    assert.deepEqual(events[0].payload.overrides, {
        create_group: true,
        publish_children: false,
    });
});

test('proposal card suppresses execution follow-up chips when hideExecutedFollowUps is set', async () => {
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

    const visibleHtml = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(proposal),
    );
    assert.match(visibleHtml, /data-role="follow-up-chips"/);
    assert.match(stripTags(visibleHtml), /⏰ Remind groups 24h before close/);
    const visibleState = setupCardWithEvents(proposal).state;
    assert.equal(visibleState.followUpSuggestions.value.length, 2);

    const hiddenHtml = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(proposal, { hideExecutedFollowUps: true }),
    );
    assert.doesNotMatch(hiddenHtml, /data-role="follow-up-chips"/);
    assert.doesNotMatch(stripTags(hiddenHtml), /⏰ Remind groups 24h before close/);
    const hiddenState = setupCardWithEvents(proposal, { hideExecutedFollowUps: true }).state;
    assert.deepEqual(hiddenState.followUpSuggestions.value, []);
});

test('expanded preview keys reset when proposal revision changes', async () => {
    const proposal = launchFixtures.buildDebateLaunchProposal(new Date(NOW));
    const { state, props } = setupCardWithReactiveProps(proposal);
    state.togglePreviewExpanded('v3-preview-key');
    assert.equal(state.isPreviewExpanded('v3-preview-key'), true);
    props.proposal = { ...proposal, revision: proposal.revision + 1 };
    await Vue.nextTick();
    assert.equal(state.isPreviewExpanded('v3-preview-key'), false);
    assert.deepEqual(state.expandedPreviewKeys.value, {});
});

test('4-step debate scheduler bundle renders collapsible multi-work card with expand/collapse all', async () => {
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

    const html = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        cardProps(proposal),
    );
    const text = stripTags(html);
    assert.match(text, /Multi-Step Bundle/);
    assert.match(text, /4 scheduled steps/);
    assert.match(text, /Expand all/);
    assert.match(text, /Step 1 of 4/);
    assert.match(text, /Step 4 of 4/);
    assert.match(text, /Remind groups 24h before close/);
    assert.match(text, /Open check-in 15m before start/);
    assert.match(text, /Static QR/);
    assert.match(html, /data-role="multistep-toolbar"/);

    const { state } = setupCardWithEvents(proposal);
    const cards = state.v3ActionCards.value;
    assert.equal(cards.length, 4);
    assert.equal(state.isStepExpanded(cards[0].key, 0), true);
    assert.equal(state.isStepExpanded(cards[1].key, 1), true);
    assert.equal(state.isStepExpanded(cards[2].key, 2), false);
    assert.equal(state.isStepExpanded(cards[3].key, 3), false);
    assert.equal(state.allStepsExpanded.value, false);

    state.toggleAllSteps();
    assert.equal(state.allStepsExpanded.value, true);
    assert.equal(state.isStepExpanded(cards[3].key, 3), true);
    state.toggleAllSteps();
    assert.equal(state.allStepsExpanded.value, false);
    assert.equal(state.isStepExpanded(cards[0].key, 0), false);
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
