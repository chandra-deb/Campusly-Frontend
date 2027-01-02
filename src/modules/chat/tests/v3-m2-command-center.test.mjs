import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const NOW = '2026-12-26T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';

const { load, render, setup } = harness();
const fixtures = load('modules/chat/data/mock/v3-m2-fixtures.ts');
const preview = load('modules/chat/utils/personal-proposal-preview.ts');
const {
    parseOrgNoticeMetadata,
    parsePersonalAssistantMetadata,
    mapPersonalDmResponse,
} = load('modules/chat/data/api/chat.repository.api.ts');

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

function baseMessage(pointer, overrides = {}) {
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
        ...overrides,
    };
}

function cardProps(proposal, pointer, overrides = {}) {
    return {
        message: baseMessage(pointer ?? pointerFor(proposal)),
        proposal,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
        ...overrides,
    };
}

function renderCard(proposal, pointer, overrides = {}) {
    return render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(proposal, pointer, overrides),
    );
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

test('parseOrgNoticeMetadata accepts strict org_notice metadata and rejects invalid shapes', () => {
    assert.deepEqual(
        parseOrgNoticeMetadata({
            v: 1,
            kind: 'org_notice',
            skipKnowledgeExtraction: true,
            orgId: 12,
            orgName: '  CESS  ',
            title: '  Venue Change  ',
            proposalId: '  7c9e6679-7425-40de-944b-e07fc1f90ae7  ',
        }),
        {
            orgId: 12,
            orgName: 'CESS',
            title: 'Venue Change',
            proposalId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        },
    );
    assert.deepEqual(
        parseOrgNoticeMetadata({ kind: 'org_notice', orgId: 12, orgName: 'CESS' }),
        { orgId: 12, orgName: 'CESS' },
    );
    assert.equal(parseOrgNoticeMetadata(null), undefined);
    assert.equal(parseOrgNoticeMetadata([]), undefined);
    assert.equal(parseOrgNoticeMetadata({ kind: 'org_notice', orgId: 12, orgName: ' ' }), undefined);
    assert.equal(parseOrgNoticeMetadata({ kind: 'other', orgId: 12, orgName: 'CESS' }), undefined);
    assert.equal(parseOrgNoticeMetadata({ kind: 'org_notice', orgId: 0, orgName: 'CESS' }), undefined);
    assert.equal(parseOrgNoticeMetadata({ kind: 'org_notice', orgId: -4, orgName: 'CESS' }), undefined);
    assert.equal(parseOrgNoticeMetadata({ kind: 'org_notice', orgId: 1.5, orgName: 'CESS' }), undefined);
    assert.equal(parseOrgNoticeMetadata({ kind: 'org_notice', orgId: '12', orgName: 'CESS' }), undefined);
});

test('parsePersonalAssistantMetadata carries member_request origin and requester name', () => {
    const parsed = parsePersonalAssistantMetadata(
        {
            v: 2,
            kind: 'proposal',
            headline: 'Request from Krishna Roy',
            body: 'Approve publishing Photography Walk.',
            proposalId: 'p-2',
            revision: 1,
            proposalKind: 'publish_activity',
            summary: 'Photography Walk',
            origin: 'member_request',
            requestedByName: '  Krishna Roy  ',
            suggestions: [],
        },
        'fallback',
    );
    assert.deepEqual(parsed, {
        kind: 'proposal',
        headline: 'Request from Krishna Roy',
        body: 'Approve publishing Photography Walk.',
        proposalId: 'p-2',
        revision: 1,
        proposalKind: 'publish_activity',
        summary: 'Photography Walk',
        suggestions: [],
        origin: 'member_request',
        requestedByName: 'Krishna Roy',
    });

    const self = parsePersonalAssistantMetadata(
        {
            v: 2,
            kind: 'proposal',
            headline: 'Review proposal',
            body: 'Ready.',
            proposalId: 'p-3',
            revision: 1,
            proposalKind: 'post_group_notice',
            origin: 'self',
            requestedByName: '   ',
        },
        'fallback',
    );
    assert.equal(self.origin, 'self');
    assert.equal('requestedByName' in self, false);

    const ignoredOrigin = parsePersonalAssistantMetadata(
        {
            v: 2,
            kind: 'proposal',
            proposalId: 'p-4',
            revision: 1,
            origin: 'admin',
        },
        'fallback',
    );
    assert.equal('origin' in ignoredOrigin, false);
});

test('mapPersonalDmResponse keeps legacy payloads unchanged and exposes governance flags when present', () => {
    const legacy = mapPersonalDmResponse({
        eligible: true,
        conversation_id: 'dm-pa',
        agent_sub: 'pa-u-lin',
        assistant_name: 'Campusly Assistant',
        default_timezone: 'Asia/Shanghai',
        organizations: [{ org_id: 12, name: 'CESS', role: 'PRESIDENT', is_acting: false }],
    });
    assert.deepEqual(legacy.organizations[0], {
        orgId: 12,
        name: 'CESS',
        role: 'PRESIDENT',
        isActing: false,
        displayTitle: null,
        powers: [],
    });

    const mapped = mapPersonalDmResponse({
        eligible: true,
        conversation_id: 'dm-pa',
        agent_sub: 'pa-u-lin',
        assistant_name: 'Campusly Assistant',
        default_timezone: 'Asia/Shanghai',
        organizations: [
            {
                org_id: 12,
                name: 'CESS',
                role: 'PRESIDENT',
                is_acting: false,
                powers: ['group_notice.send'],
                can_manage_members: true,
                can_manage_acting_presidents: true,
            },
        ],
    });
    assert.equal(mapped.organizations[0].can_manage_members, true);
    assert.equal(mapped.organizations[0].can_manage_acting_presidents, true);
    assert.equal(mapped.organizations[0].canManageMembers, true);
    assert.equal(mapped.organizations[0].canManageActingPresidents, true);
});

test('hydrated group parsing preserves distinct group_id vs conversation_id and nullable member_count', () => {
    const groups = preview.parseHydratedGroups([
        {
            group_id: '11111111-2222-4333-8444-555555555555',
            conversation_id: '550e8400-e29b-41d4-a716-446655440000',
            name: ' Python Workshop Group ',
            activity_id: 101,
            assistant_enabled: true,
            member_count: 48,
        },
        {
            group_id: '22222222-3333-4444-8555-666666666666',
            conversation_id: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
            name: 'Private Group',
            assistant_enabled: false,
            member_count: null,
        },
        { name: 'ignored without ids' },
        null,
    ]);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].group_id, '11111111-2222-4333-8444-555555555555');
    assert.equal(groups[0].conversation_id, '550e8400-e29b-41d4-a716-446655440000');
    assert.notEqual(groups[0].group_id, groups[0].conversation_id);
    assert.equal(groups[0].name, 'Python Workshop Group');
    assert.equal(groups[0].member_count, 48);
    assert.equal(groups[1].member_count, null);
    assert.equal(groups[1].activity_id, null);

    assert.equal(
        preview.findHydratedGroup(groups, '11111111-2222-4333-8444-555555555555')?.name,
        'Python Workshop Group',
    );
    assert.equal(
        preview.findHydratedGroup(groups, '550e8400-e29b-41d4-a716-446655440000')?.name,
        'Python Workshop Group',
    );
    assert.equal(
        preview.hydratedGroupNameFor(groups, '22222222-3333-4444-8555-666666666666'),
        'Private Group',
    );
    assert.equal(
        preview.hydratedGroupNameFor(groups, 'unknown-group-id-12345'),
        'Group unknown-…',
    );
});

test('power diff calculator handles preset replace, additive, revoke, revoke-without-baseline and fallback presets', () => {
    const presets = fixtures.V3_M2_PRESETS;
    const krishnaBaseline = {
        directPowers: fixtures.V3_M2_MEMBER_KRISHNA.direct_powers,
        effectivePowers: fixtures.V3_M2_MEMBER_KRISHNA.effective_powers,
    };

    const replace = preview.computePowerDiff({
        mode: 'replace',
        presetId: 'event_ops',
        presets,
        baseline: krishnaBaseline,
    });
    assert.equal(replace.modeLabel, 'Replace powers');
    assert.equal(replace.presetLabel, 'Event Ops');
    assert.equal(replace.hasBaseline, true);
    assert.deepEqual(replace.added, [
        'attendance.manage',
        'attendance.read_stats',
        'registration.read',
        'volunteer.manage',
    ]);
    assert.deepEqual(replace.removed, ['activity.create', 'activity.edit']);
    assert.deepEqual(replace.direct, []);

    const additive = preview.computePowerDiff({
        mode: 'add',
        powers: ['group_notice.send', 'activity.create'],
        presets,
        baseline: krishnaBaseline,
    });
    assert.equal(additive.modeLabel, 'Add powers');
    assert.deepEqual(additive.added, ['group_notice.send']);
    assert.deepEqual(additive.removed, []);

    const revoke = preview.computePowerDiff({
        mode: 'revoke',
        powers: ['activity.edit', 'group_notice.send'],
        presets,
        baseline: krishnaBaseline,
    });
    assert.equal(revoke.modeLabel, 'Revoke powers');
    assert.deepEqual(revoke.added, []);
    assert.deepEqual(revoke.removed, ['activity.edit']);

    const revokeNoBaseline = preview.computePowerDiff({
        mode: 'revoke',
        powers: ['group_notice.send'],
        presets,
        baseline: null,
    });
    assert.equal(revokeNoBaseline.hasBaseline, false);
    assert.deepEqual(revokeNoBaseline.removed, ['group_notice.send']);

    const noBaseline = preview.computePowerDiff({
        mode: 'replace',
        presetId: 'event_manager',
        presets,
        baseline: null,
    });
    assert.equal(noBaseline.hasBaseline, false);
    assert.ok(noBaseline.direct.includes('group_notice.send'));
    assert.equal(noBaseline.direct.includes('personal_assistant.use'), false);
    assert.deepEqual(noBaseline.added, []);
    assert.deepEqual(noBaseline.removed, []);

    const fallback = preview.computePowerDiff({
        mode: 'replace',
        presetId: 'legacy_custom_preset',
        presets,
        baseline: null,
    });
    assert.equal(fallback.presetLabel, 'legacy_custom_preset');
    assert.equal(preview.normalizePowerMode(undefined), 'replace');
    assert.equal(preview.powerModeLabel('replace'), 'Replace powers');
});

test('delivered and failed group parsers preserve true/false/null knowledge states', () => {
    const delivered = preview.parseDeliveredGroups([
        {
            group_id: 'g-1',
            conversation_id: 'c-1',
            name: 'Saved Group',
            message_id: 'm-1',
            seq: 4,
            knowledge_saved: true,
            knowledge_item_id: 55,
        },
        {
            group_id: 'g-2',
            conversation_id: 'c-2',
            name: 'Warning Group',
            knowledge_saved: false,
            knowledge_error: 'sync failed',
        },
        {
            group_id: 'g-3',
            conversation_id: 'c-3',
            name: 'Neutral Group',
            knowledge_saved: null,
        },
    ]);
    assert.equal(delivered.length, 3);
    assert.equal(delivered[0].knowledge_saved, true);
    assert.equal(delivered[0].knowledge_item_id, 55);
    assert.equal(delivered[1].knowledge_saved, false);
    assert.equal(delivered[1].knowledge_error, 'sync failed');
    assert.equal(delivered[2].knowledge_saved, null);

    const failed = preview.parseFailedGroups([
        {
            group_id: 'g-4',
            conversation_id: 'c-4',
            name: 'Robotics Group',
            error_code: 'messaging_unavailable',
            error: 'Group unavailable',
        },
        { name: '' },
    ]);
    assert.deepEqual(failed, [
        {
            group_id: 'g-4',
            conversation_id: 'c-4',
            name: 'Robotics Group',
            error_code: 'messaging_unavailable',
            error: 'Group unavailable',
        },
    ]);

    assert.equal(preview.missingPowerLabel('org.manage_members'), 'Organization team management access');
    assert.equal(preview.missingPowerLabel('org.real_president'), 'Real Organization President role');
    assert.equal(preview.missingPowerLabel('activity.publish'), 'Publish activities');
});

test('power diff excludes derived personal_assistant.use and expands explicit Core implication edges', () => {
    const baseline = {
        directPowers: ['activity.create', 'activity.edit', 'group_assistant.manage'],
        effectivePowers: [
            'activity.create',
            'activity.edit',
            'activity.read_internal',
            'group_assistant.manage',
            'personal_assistant.use',
        ],
    };
    const explicitReplace = preview.computePowerDiff({
        mode: 'replace',
        powers: ['activity.create', 'group_assistant.manage', 'group_notice.send'],
        presets: fixtures.V3_M2_PRESETS,
        baseline,
    });
    assert.equal(explicitReplace.hasBaseline, true);
    assert.deepEqual(explicitReplace.added, ['group_notice.send']);
    assert.deepEqual(explicitReplace.removed, ['activity.edit']);
    assert.equal(explicitReplace.added.includes('personal_assistant.use'), false);
    assert.equal(explicitReplace.removed.includes('personal_assistant.use'), false);
    assert.equal(explicitReplace.added.includes('activity.read_internal'), false);
    assert.equal(explicitReplace.removed.includes('activity.read_internal'), false);

    const presetWithDerived = fixtures.V3_M2_PRESETS.map((preset) =>
        preset.id === 'event_ops'
            ? {
                  ...preset,
                  effective_powers: [...preset.effective_powers, 'personal_assistant.use'],
              }
            : preset,
    );
    const replaceWithDerived = preview.computePowerDiff({
        mode: 'replace',
        presetId: 'event_ops',
        presets: presetWithDerived,
        baseline: {
            directPowers: [...fixtures.V3_M2_MEMBER_KRISHNA.direct_powers, 'personal_assistant.use'],
            effectivePowers: [
                ...fixtures.V3_M2_MEMBER_KRISHNA.effective_powers,
                'personal_assistant.use',
            ],
        },
    });
    assert.deepEqual(replaceWithDerived.added, [
        'attendance.manage',
        'attendance.read_stats',
        'registration.read',
        'volunteer.manage',
    ]);
    assert.deepEqual(replaceWithDerived.removed, ['activity.create', 'activity.edit']);
    assert.equal(replaceWithDerived.added.includes('personal_assistant.use'), false);
    assert.equal(replaceWithDerived.removed.includes('personal_assistant.use'), false);

    const volunteerReplace = preview.computePowerDiff({
        mode: 'replace',
        powers: ['volunteer.manage'],
        presets: fixtures.V3_M2_PRESETS,
        baseline: {
            directPowers: ['attendance.manage'],
            effectivePowers: [
                'activity.read_internal',
                'attendance.manage',
                'attendance.read_stats',
                'personal_assistant.use',
            ],
        },
    });
    assert.deepEqual(volunteerReplace.added, ['volunteer.manage']);
    assert.deepEqual(volunteerReplace.removed, ['attendance.manage']);

    const reviewAdd = preview.computePowerDiff({
        mode: 'add',
        powers: ['registration.review'],
        presets: fixtures.V3_M2_PRESETS,
        baseline: {
            directPowers: [],
            effectivePowers: ['activity.read_internal', 'personal_assistant.use'],
        },
    });
    assert.deepEqual(reviewAdd.added, ['registration.review', 'registration.read']);
    assert.deepEqual(reviewAdd.removed, []);

    const revokeDerivedOnly = preview.computePowerDiff({
        mode: 'revoke',
        powers: ['personal_assistant.use'],
        presets: fixtures.V3_M2_PRESETS,
        baseline,
    });
    assert.deepEqual(revokeDerivedOnly.removed, []);
});

test('missingPowerLabel translates every governance, eligibility and operational power into plain English', () => {
    assert.equal(preview.missingPowerLabel('org.manage_members'), 'Organization team management access');
    assert.equal(preview.missingPowerLabel('org.real_president'), 'Real Organization President role');
    assert.equal(
        preview.missingPowerLabel('already_org_president'),
        'Already Organization President (execute directly)',
    );
    assert.equal(
        preview.missingPowerLabel('already_authorized'),
        'Already authorized to execute directly',
    );
    assert.equal(preview.missingPowerLabel('group_notice.send'), 'Publish group notices');
    assert.equal(preview.missingPowerLabel('group_assistant.manage'), 'Manage group assistant');
    assert.equal(preview.missingPowerLabel('personal_assistant.use'), 'Use Personal Assistant');
    assert.equal(preview.missingPowerLabel('activity.publish'), 'Publish activities');
    assert.equal(preview.missingPowerLabel('activity.create'), 'Create draft activities');
    assert.equal(preview.missingPowerLabel('activity.edit'), 'Edit activities & sessions');
    assert.equal(preview.missingPowerLabel('activity.read_internal'), 'View internal activities');
    assert.equal(preview.missingPowerLabel('attendance.manage'), 'Manage attendance windows');
    assert.equal(preview.missingPowerLabel('attendance.read_stats'), 'View attendance stats');
    assert.equal(preview.missingPowerLabel('volunteer.manage'), 'Manage session volunteers');
    assert.equal(preview.missingPowerLabel('registration.read'), 'View applications & roster');
    assert.equal(preview.missingPowerLabel('registration.review'), 'Review applications');
    assert.equal(preview.isEligibilityPowerSentinel('already_org_president'), true);
    assert.equal(preview.isEligibilityPowerSentinel('already_authorized'), true);
    assert.equal(preview.isEligibilityPowerSentinel('org.manage_members'), false);

    for (const power of [
        'org.manage_members',
        'org.real_president',
        'already_org_president',
        'already_authorized',
        'group_notice.send',
        'group_assistant.manage',
        'personal_assistant.use',
        'activity.publish',
    ]) {
        assert.doesNotMatch(preview.missingPowerLabel(power), /[._]/);
    }
});

test('message-bubble renders the subtle Official Notice badge once without duplicating the markdown title', async () => {
    const message = {
        id: 'm-notice-1',
        conversationId: 'g-code-sprint',
        senderId: 'u-lin',
        senderName: 'Shiva',
        senderKind: 'human',
        text: '**Venue Change**\n\nMeet in Innovation Hall B201.',
        createdAt: '2026-12-26T09:00:00Z',
        mentions: [],
        orgNotice: { orgId: 12, orgName: 'CESS', title: 'Venue Change' },
    };
    const html = await render('modules/chat/components/message-bubble.vue', {
        message,
        mine: false,
    });
    assert.match(html, /✦ Official Notice · CESS/);
    assert.equal((html.match(/✦ Official Notice/g) ?? []).length, 1);
    assert.equal((html.match(/Venue Change/g) ?? []).length, 1);
    assert.match(html, /md-strong/);

    const plainHtml = await render('modules/chat/components/message-bubble.vue', {
        message: { ...message, orgNotice: undefined },
        mine: false,
    });
    assert.doesNotMatch(plainHtml, /Official Notice/);

    const recalledHtml = await render('modules/chat/components/message-bubble.vue', {
        message: { ...message, recalled: true, text: '' },
        mine: false,
    });
    assert.match(recalledHtml, /Message recalled/);
    assert.doesNotMatch(recalledHtml, /Official Notice/);
});

test('post_group_notice turn renders groups, reach total, zero-card notice preview and knowledge label', async () => {
    const proposal = fixtures.buildGroupNoticeProposal(new Date(NOW));
    const html = await renderCard(proposal);
    const text = stripTags(html);
    assert.match(text, /Group notice/);
    assert.match(text, /Python Workshop Group/);
    assert.match(text, /Robotics Group/);
    assert.match(text, /Design Collective/);
    assert.match(text, /3 groups · ~140 members/);
    assert.match(text, /Venue Update for Code Sprint/);
    assert.match(text, /Innovation Hall B201/);
    assert.match(text, /Save to assistant knowledge: On \(Topic: Venue\)/);
    assert.doesNotMatch(text, /Show more/);
    assert.match(text, /Approve & Post Notice/);
    assert.match(text, /Decline|Cancel/);
    assert.doesNotMatch(text, /Group notice.*Group notice/i);

    const offProposal = JSON.parse(JSON.stringify(proposal));
    offProposal.actions[0].save_as_knowledge = false;
    delete offProposal.actions[0].knowledge_topic;
    delete offProposal.actions[0].knowledge_statement;
    const offHtml = stripTags(await renderCard(offProposal));
    assert.match(offHtml, /Save to assistant knowledge: Off/);

    const noReachProposal = JSON.parse(JSON.stringify(proposal));
    noReachProposal.summary = '3 groups · Save to assistant knowledge';
    noReachProposal.hydrated_entities.groups = noReachProposal.hydrated_entities.groups.map(
        (group) => ({ ...group, member_count: null }),
    );
    const noReachHtml = stripTags(await renderCard(noReachProposal));
    assert.doesNotMatch(noReachHtml, /~\d+ members/);
});

test('group escalation, conflict and knowledge action cards render hydrated labels and previews', async () => {
    const now = new Date(NOW);

    const answerHtml = stripTags(await renderCard(fixtures.buildAnswerEscalationProposal(now)));
    assert.match(answerHtml, /Answer group question/);
    assert.match(answerHtml, /Python Workshop Group/);
    assert.match(answerHtml, /Do we need to bring laptops to the Python workshop\?/);
    assert.match(answerHtml, /Yes — please bring a laptop with Python 3\.12 installed/);
    assert.match(answerHtml, /Post in group/);
    assert.match(answerHtml, /Save to knowledge/);

    const conflictHtml = stripTags(await renderCard(fixtures.buildResolveConflictProposal(now)));
    assert.match(conflictHtml, /Resolve group conflict/);
    assert.match(conflictHtml, /Robotics Group/);
    assert.match(conflictHtml, /Chandra said Sports Hall; the activity page says Innovation Hall B201\./);
    assert.match(conflictHtml, /Keep the selected leader answer/);
    assert.doesNotMatch(conflictHtml, /Choose item #201/);
    assert.match(conflictHtml, /The official venue for the Robotics session is Innovation Hall B201/);
    assert.match(conflictHtml, /Post clarification to group/);

    const dismissHtml = stripTags(await renderCard(fixtures.buildDismissEscalationProposal(now)));
    assert.match(dismissHtml, /Dismiss group escalation/);
    assert.match(dismissHtml, /Python Workshop Group/);
    assert.match(dismissHtml, /Do we need to bring laptops to the Python workshop\?/);

    const addKbHtml = stripTags(await renderCard(fixtures.buildAddGroupKnowledgeProposal(now)));
    assert.match(addKbHtml, /Add group knowledge/);
    assert.match(addKbHtml, /Python Workshop Group/);
    assert.match(addKbHtml, /Robotics Group/);
    assert.match(addKbHtml, /Laptops/);
    assert.match(addKbHtml, /Bring a laptop with Python 3\.12 installed/);

    const updateKbHtml = stripTags(await renderCard(fixtures.buildUpdateGroupKnowledgeProposal(now)));
    assert.match(updateKbHtml, /Update group knowledge/);
    assert.match(updateKbHtml, /Python Workshop Group/);
    assert.match(updateKbHtml, /Venue/);
    assert.match(updateKbHtml, /Python Workshop meets in Innovation Hall B201\./);
    assert.match(updateKbHtml, /Cleared/);

    const removeKbHtml = stripTags(await renderCard(fixtures.buildRemoveGroupKnowledgeProposal(now)));
    assert.match(removeKbHtml, /Remove group knowledge/);
    assert.match(removeKbHtml, /Python Workshop Group/);
    assert.match(removeKbHtml, /Remove item: Venue/);
});

test('org delegation cards render student rows, presets, power diffs, expiry, titles and warnings', async () => {
    const now = new Date(NOW);

    const addHtml = stripTags(await renderCard(fixtures.buildAddOrgMemberProposal(now)));
    assert.match(addHtml, /Add organization member/);
    assert.match(addHtml, /Sita · STU-2023-0041 · CST/);
    assert.match(addHtml, /Workshop Coordinator/);
    assert.match(addHtml, /Preset: Activity Drafter/);
    assert.match(addHtml, /Create draft activities/);
    assert.match(addHtml, /Edit activities & sessions/);
    assert.match(addHtml, /Expires Feb 28, 2027, 23:59 \(Asia\/Shanghai\)/);
    assert.match(addHtml, /Approve/);

    const powersProposal = fixtures.buildUpdateOrgMemberPowersProposal(now);
    const powersHtml = await renderCard(powersProposal);
    const powersText = stripTags(powersHtml);
    assert.match(powersText, /Update member powers/);
    assert.match(powersText, /Krishna Roy · STU-2023-0012 · CST/);
    assert.match(powersText, /Replace powers/);
    assert.match(powersText, /Preset: Event Ops/);
    assert.match(powersText, /\+ Added/);
    assert.match(powersText, /− Removed/);
    assert.match(powersText, /Expires Jan 31, 2027, 23:59 \(Asia\/Shanghai\)/);
    assert.match(powersText, /Update Powers/);
    assert.doesNotMatch(powersText, /Grant Permission/);
    assert.doesNotMatch(powersText, /attendance\.manage|activity\.create|activity\.edit/);
    assert.match(powersHtml, /class="assistant-links"/);
    assert.match(powersHtml, /data-kind="org_team"/);
    // Added effective powers contain event_ops gains; removed contain drafter powers.
    const addedPart = powersText.split('+ Added')[1]?.split('− Removed')[0] ?? '';
    const removedPart = powersText.split('− Removed')[1] ?? '';
    assert.match(addedPart, /Manage attendance windows/);
    assert.match(addedPart, /Manage session volunteers/);
    assert.doesNotMatch(addedPart, /Create draft activities/);
    assert.match(removedPart, /Create draft activities/);
    assert.match(removedPart, /Edit activities & sessions/);

    const additive = JSON.parse(JSON.stringify(powersProposal));
    additive.actions[0] = {
        type: 'update_org_member_powers',
        student_id: 88,
        mode: 'add',
        powers: ['group_notice.send', 'activity.create'],
    };
    const additiveHtml = await renderCard(additive);
    const additiveText = stripTags(additiveHtml);
    assert.match(additiveText, /Add powers/);
    assert.match(additiveText, /\+ Added/);
    assert.match(additiveText, /Grant Permission/);
    assert.doesNotMatch(additiveText, /− Removed/);
    assert.match(additiveText, /Publish group notices/);
    assert.doesNotMatch(additiveText, /group_notice\.send/);
    assert.doesNotMatch(additiveText, /Create draft activities/);

    const revoke = JSON.parse(JSON.stringify(powersProposal));
    revoke.actions[0] = {
        type: 'update_org_member_powers',
        student_id: 88,
        mode: 'revoke',
        powers: ['activity.edit'],
    };
    const revokeText = stripTags(await renderCard(revoke));
    assert.match(revokeText, /Revoke powers/);
    assert.match(revokeText, /Revoke Powers/);
    assert.match(revokeText, /− Removed/);
    assert.match(revokeText, /Edit activities & sessions/);
    assert.doesNotMatch(revokeText, /\+ Added/);

    const memberRequestPowers = JSON.parse(JSON.stringify(powersProposal));
    memberRequestPowers.origin = 'member_request';
    memberRequestPowers.requested_by_name = 'Krishna Roy';
    const memberRequestText = stripTags(await renderCard(memberRequestPowers));
    assert.match(memberRequestText, /Grant Permission/);
    assert.doesNotMatch(memberRequestText, /Update Powers/);

    const noBaseline = JSON.parse(JSON.stringify(powersProposal));
    noBaseline.hydrated_entities.org_members = [];
    const noBaselineText = stripTags(await renderCard(noBaseline));
    assert.match(noBaselineText, /Target powers/);
    assert.match(noBaselineText, /Manage attendance windows/);
    assert.equal((noBaselineText.match(/Manage attendance windows/g) ?? []).length, 1);
    assert.doesNotMatch(noBaselineText, /\+ Added/);
    assert.doesNotMatch(noBaselineText, /− Removed/);

    const titleText = stripTags(await renderCard(fixtures.buildUpdateOrgMemberTitleProposal(now)));
    assert.match(titleText, /Update member title/);
    assert.match(titleText, /Sita · STU-2023-0041 · CST/);
    assert.match(titleText, /Media Lead/);

    const cleared = JSON.parse(JSON.stringify(fixtures.buildUpdateOrgMemberTitleProposal(now)));
    cleared.actions[0].display_title = null;
    const clearedText = stripTags(await renderCard(cleared));
    assert.match(clearedText, /Cleared/);

    const removeText = stripTags(await renderCard(fixtures.buildRemoveOrgMemberProposal(now)));
    assert.match(removeText, /Remove organization member/);
    assert.match(removeText, /Sita · STU-2023-0041 · CST/);
    assert.match(removeText, /Revokes org membership and all delegated powers/);

    const assignText = stripTags(await renderCard(fixtures.buildAssignActingPresidentProposal(now)));
    assert.match(assignText, /Assign acting president/);
    assert.match(assignText, /Saraswati · STU-2023-0025 · AI/);
    assert.match(assignText, /Grants all current and future operational organization powers/);
    assert.match((await renderCard(fixtures.buildAssignActingPresidentProposal(now))), /assistant-bullet--warning/);

    const revokeActingText = stripTags(
        await renderCard(fixtures.buildRevokeActingPresidentProposal(now)),
    );
    assert.match(revokeActingText, /Revoke acting president/);
    assert.match(revokeActingText, /Saraswati · STU-2023-0025 · AI/);
    assert.match(revokeActingText, /Revokes temporary acting president access/);

    const leaderText = stripTags(await renderCard(fixtures.buildAddOrgGroupLeaderProposal(now)));
    assert.match(leaderText, /Add group leader/);
    assert.match(leaderText, /Sita · STU-2023-0041 · CST/);
    assert.match(leaderText, /Python Workshop Group/);
    assert.match(leaderText, /Robotics Group/);
    assert.match(leaderText, /Add\/promote as Messaging group leader/);
    assert.match(leaderText, /Add as Group Leader/);
});

test('submit_president_request renders Send Request and all four allowlisted inner action previews', async () => {
    const now = new Date(NOW);
    const pending = fixtures.buildMemberSubmitPresidentRequestProposal(now);
    const pendingHtml = await renderCard(pending);
    const pendingText = stripTags(pendingHtml);
    assert.match(pendingText, /Send request to Organization President/);
    assert.match(pendingText, /Publish Photography Walk/);
    assert.match(
        pendingText,
        /Reason: Photography Walk is ready — I need your approval to publish it to students before registration closes\./,
    );
    assert.match(pendingText, /Send Request/);

    const executed = fixtures.buildMemberSubmitPresidentRequestProposal(now, { executed: true });
    const executedText = stripTags(await renderCard(executed));
    assert.match(executedText, /Sent to President for approval/);
    assert.match(executedText, /Sent request to Organization President for approval\./);

    const base = fixtures.buildMemberSubmitPresidentRequestProposal(now);
    const grant = JSON.parse(JSON.stringify(base));
    grant.hydrated_entities.presets = fixtures.V3_M2_PRESETS;
    grant.actions[0].reason = 'Please grant me group_notice.send.';
    grant.actions[0].requested_action = {
        type: 'grant_org_member_powers',
        preset_id: 'event_manager',
        expires_at: '2027-01-31T15:59:59Z',
    };
    const grantText = stripTags(await renderCard(grant));
    assert.match(grantText, /Request powers:/);
    assert.match(grantText, /Preset: Event Manager/);
    assert.match(grantText, /Publish group notices/);
    assert.match(grantText, /Expires Jan 31, 2027, 23:59 \(Asia\/Shanghai\)/);

    const leader = JSON.parse(JSON.stringify(base));
    leader.hydrated_entities.groups = fixtures.V3_M2_GROUPS;
    leader.actions[0].reason = 'Need leader access for Robotics.';
    leader.actions[0].requested_action = {
        type: 'add_org_group_leader',
        conversation_ids: [fixtures.V3_M2_GROUP_ROBOTICS.conversation_id],
    };
    const leaderText = stripTags(await renderCard(leader));
    assert.match(leaderText, /Request leader access/);
    assert.match(leaderText, /Robotics Group/);

    const notice = JSON.parse(JSON.stringify(base));
    notice.hydrated_entities.groups = fixtures.V3_M2_GROUPS;
    notice.actions[0].reason = 'Please post this venue update.';
    notice.actions[0].requested_action = {
        type: 'post_group_notice',
        conversation_ids: [
            fixtures.V3_M2_GROUP_PYTHON.conversation_id,
            fixtures.V3_M2_GROUP_ROBOTICS.conversation_id,
        ],
        title: 'Venue Update',
        text: 'Meet in Innovation Hall B201.',
        save_as_knowledge: true,
        knowledge_topic: 'Venue',
    };
    const noticeText = stripTags(await renderCard(notice));
    assert.match(noticeText, /Request notice broadcast/);
    assert.match(noticeText, /Python Workshop Group/);
    assert.match(noticeText, /Robotics Group/);
    assert.match(noticeText, /Venue Update/);
    assert.match(noticeText, /Meet in Innovation Hall B201\./);
    assert.match(noticeText, /Save to assistant knowledge: On \(Topic: Venue\)/);
});

test('member_request cards render Request from banner, reason, Decline labels and Declined status', async () => {
    const now = new Date(NOW);
    const pending = fixtures.buildInboundMemberRequestPublishProposal(now);
    const html = await renderCard(pending);
    const text = stripTags(html);
    assert.match(text, /Request from Krishna Roy/);
    assert.match(text, /Request reason/);
    assert.match(
        text,
        /Photography Walk is ready — I need your approval to publish it to students before registration closes\./,
    );
    assert.match(text, /Approve & Publish/);
    assert.match(text, /Decline/);
    assert.doesNotMatch(text, />Cancel</);
    assert.match(text, /Waiting for confirmation/);

    const declined = fixtures.buildInboundMemberRequestDeclinedProposal(now);
    const declinedHtml = await renderCard(declined);
    const declinedText = stripTags(declinedHtml);
    assert.match(declinedText, /Request from Krishna Roy/);
    assert.match(declinedText, /Request reason/);
    assert.match(declinedText, /Please grant me group_notice\.send/);
    assert.match(declinedText, /Declined/);
    assert.doesNotMatch(declinedText, /Cancelled/);
    assert.doesNotMatch(declinedHtml, /assistant-actions/);
    assert.doesNotMatch(declinedHtml, /Approve &amp;|Decline<\/text>/);

    const leader = fixtures.buildInboundMemberRequestLeaderProposal(now);
    const leaderText = stripTags(await renderCard(leader));
    assert.match(leaderText, /Request from Krishna Roy/);
    assert.match(leaderText, /Add as Group Leader/);

    // Placeholder hydration shows the requester name even before details load.
    const placeholder = stripTags(
        await render(
            'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
            cardProps(null, {
                ...pointerFor(pending),
                origin: 'member_request',
                requestedByName: 'Krishna Roy',
            }, { loading: true }),
        ),
    );
    assert.match(placeholder, /Request from Krishna Roy/);
    assert.match(placeholder, /Loading live approval details/);
});

test('member_request action buttons keep approve/cancel wire decisions with action-specific labels', () => {
    const now = new Date(NOW);
    const pending = fixtures.buildInboundMemberRequestPublishProposal(now);
    const card = setup(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(pending, pointerFor(pending)),
    );
    assert.deepEqual(
        card.proposalView.value.actions.map((button) => ({
            label: button.label,
            decision: button.decision,
            variant: button.variant,
        })),
        [
            { label: 'Approve & Publish', decision: 'approve', variant: 'execute' },
            { label: 'Decline', decision: 'cancel', variant: undefined },
        ],
    );

    const submit = fixtures.buildMemberSubmitPresidentRequestProposal(now);
    const submitCard = setup(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        cardProps(submit, pointerFor(submit)),
    );
    assert.deepEqual(
        submitCard.proposalView.value.actions.map((button) => ({
            label: button.label,
            decision: button.decision,
            variant: button.variant,
        })),
        [
            { label: 'Send Request', decision: 'approve', variant: 'execute' },
            { label: 'Cancel', decision: 'cancel', variant: undefined },
        ],
    );
});

test('missing_powers governance sentinels are translated alongside operational power IDs', async () => {
    const proposal = JSON.parse(
        JSON.stringify(fixtures.buildGroupNoticeProposal(new Date(NOW))),
    );
    proposal.missing_powers = ['org.manage_members', 'org.real_president', 'group_notice.send'];
    const html = await renderCard(proposal);
    const text = stripTags(html);
    assert.match(text, /Permission removed/);
    assert.match(text, /Organization team management access/);
    assert.match(text, /Real Organization President role/);
    assert.match(text, /Publish group notices/);
    assert.doesNotMatch(text, /group_notice\.send/);
    assert.doesNotMatch(text, /org\.manage_members/);
    assert.doesNotMatch(text, /org\.real_president/);
    assert.match(html, /pa-btn--locked/);
});

test('eligibility-only missing_powers render Eligibility changed banner and keep Cancel enabled', async () => {
    const now = new Date(NOW);
    for (const sentinel of ['already_org_president', 'already_authorized']) {
        const proposal = JSON.parse(
            JSON.stringify(fixtures.buildMemberSubmitPresidentRequestProposal(now)),
        );
        proposal.missing_powers = [sentinel];
        const html = await renderCard(proposal);
        const text = stripTags(html);
        assert.match(text, /Eligibility changed/);
        assert.match(text, /No longer needs a request:/);
        assert.match(
            text,
            sentinel === 'already_org_president'
                ? /Already Organization President \(execute directly\)/
                : /Already authorized to execute directly/,
        );
        assert.doesNotMatch(text, /Permission removed/);
        assert.doesNotMatch(text, /already_org_president|already_authorized/);
        assert.match(text, /Send Request/);
        assert.match(text, /Cancel/);
        assert.equal((html.match(/pa-btn--locked/g) ?? []).length, 1);
    }

    const combined = JSON.parse(
        JSON.stringify(fixtures.buildMemberSubmitPresidentRequestProposal(now)),
    );
    combined.missing_powers = ['already_org_president', 'already_authorized'];
    const combinedText = stripTags(await renderCard(combined));
    assert.match(combinedText, /Eligibility changed/);
    assert.match(combinedText, /Already Organization President \(execute directly\)/);
    assert.match(combinedText, /Already authorized to execute directly/);
    assert.equal((combinedText.match(/Permission removed/g) ?? []).length, 0);

    const mixed = JSON.parse(
        JSON.stringify(fixtures.buildMemberSubmitPresidentRequestProposal(now)),
    );
    mixed.missing_powers = ['org.manage_members', 'already_authorized'];
    const mixedText = stripTags(await renderCard(mixed));
    assert.match(mixedText, /Permission removed/);
    assert.match(mixedText, /Organization team management access/);
    assert.match(mixedText, /Already authorized to execute directly/);
    assert.doesNotMatch(mixedText, /Eligibility changed/);
});

test('explicit replace power diff card shows only real added and removed powers', async () => {
    const proposal = JSON.parse(
        JSON.stringify(fixtures.buildUpdateOrgMemberPowersProposal(new Date(NOW))),
    );
    proposal.hydrated_entities.org_members[0] = {
        student_id: 88,
        display_title: 'Activity Drafter',
        is_acting_president: false,
        direct_powers: ['activity.create', 'activity.edit', 'group_assistant.manage'],
        effective_powers: [
            'activity.create',
            'activity.edit',
            'activity.read_internal',
            'group_assistant.manage',
            'personal_assistant.use',
        ],
    };
    proposal.actions[0] = {
        type: 'update_org_member_powers',
        student_id: 88,
        mode: 'replace',
        powers: ['activity.create', 'group_assistant.manage', 'group_notice.send'],
    };
    const html = await renderCard(proposal);
    const text = stripTags(html);
    const addedPart = text.split('+ Added')[1]?.split('− Removed')[0] ?? '';
    const removedPart = text.split('− Removed')[1] ?? '';
    assert.match(addedPart, /Publish group notices/);
    assert.doesNotMatch(addedPart, /View internal activities/);
    assert.doesNotMatch(addedPart, /Use Personal Assistant/);
    assert.match(removedPart, /Edit activities & sessions/);
    assert.doesNotMatch(removedPart, /View internal activities/);
    assert.doesNotMatch(removedPart, /Use Personal Assistant/);
    assert.match(text, /Update Powers/);
});

test('executed receipts render delivered groups, three knowledge states, partial failures and handoff badge', async () => {
    const now = new Date(NOW);
    const fullHtml = await renderCard(fixtures.buildGroupNoticeReceiptProposal(now, 'full'));
    const fullText = stripTags(fullHtml);
    assert.match(fullText, /Delivered to 3\/3 groups\./);
    assert.match(fullText, /Python Workshop Group/);
    assert.match(fullText, /Robotics Group/);
    assert.match(fullText, /Design Collective/);
    assert.match(fullText, /Knowledge saved/);
    assert.match(fullText, /Knowledge not saved/);
    assert.equal((fullText.match(/· Knowledge saved/g) ?? []).length, 1);
    assert.equal((fullText.match(/· Knowledge not saved/g) ?? []).length, 1);
    assert.match(fullText, /Python Workshop Group · Knowledge saved/);
    assert.match(fullText, /Robotics Group · Knowledge not saved/);
    // The null-state third row (Design Collective) carries no knowledge tag.
    assert.match(fullText, /✓ Design Collective(?! · Knowledge)/);

    const partialText = stripTags(
        await renderCard(fixtures.buildGroupNoticeReceiptProposal(now, 'partial')),
    );
    assert.match(partialText, /Delivered to 2\/3 groups · 1 failed\./);
    assert.match(partialText, /✕ Robotics Group — Group unavailable — could not deliver notice/);
    assert.match(partialText, /✓? ?Python Workshop Group/);
    assert.match(partialText, /Design Collective/);

    const handedOffText = stripTags(
        await renderCard(fixtures.buildMemberSubmitPresidentRequestProposal(now, { executed: true })),
    );
    assert.match(handedOffText, /Sent to President for approval/);
});

test('member_request cards and self drafts coexist per proposalId without marking each other superseded', async () => {
    const now = new Date(NOW);
    const memberPending = fixtures.buildInboundMemberRequestPublishProposal(now);
    const memberLeader = fixtures.buildInboundMemberRequestLeaderProposal(now);
    const selfDraft = fixtures.buildMemberSubmitPresidentRequestProposal(now);

    const memberHtml = await renderCard(memberPending);
    const leaderHtml = await renderCard(memberLeader);
    const selfHtml = await renderCard(selfDraft);

    assert.doesNotMatch(stripTags(memberHtml), /Superseded/);
    assert.doesNotMatch(stripTags(leaderHtml), /Superseded/);
    assert.doesNotMatch(stripTags(selfHtml), /Superseded/);

    assert.doesNotMatch(stripTags(memberHtml), /Create &amp; Publish|Save as Draft/);
    assert.match(stripTags(selfHtml), /Send Request/);

    // Old revision pointer for one proposal stays superseded only by that same proposal.
    const selfPointer = pointerFor(selfDraft);
    const revisedSelf = {
        ...selfDraft,
        revision: 2,
        status: 'pending_approval',
        changes_from_previous: ['Changed reason'],
    };
    const supersededHtml = await renderCard(revisedSelf, { ...selfPointer, revision: 1 });
    const supersededSelf = stripTags(supersededHtml);
    assert.match(supersededSelf, /Superseded/);
    assert.doesNotMatch(supersededHtml, /assistant-actions/);
    const unrelatedMemberHtml = await renderCard(memberPending);
    assert.doesNotMatch(stripTags(unrelatedMemberHtml), /Superseded/);
    assert.match(unrelatedMemberHtml, /class="assistant-actions"/);
});

test('all 15 V3-M2 fixtures are seeded with execute-only variants and pure fixture builders stay deterministic', () => {
    const now = new Date(NOW);
    const seeded = fixtures.v3M2SeedProposals(now);
    assert.ok(Object.keys(seeded).length >= 15);
    for (const proposal of Object.values(seeded)) {
        assert.deepEqual(proposal.allowed_variants, ['execute'], proposal.proposal_id);
        assert.equal(proposal.preferred_variant, 'execute', proposal.proposal_id);
        assert.equal(proposal.actions.length, 1, proposal.proposal_id);
    }
    const actionTypes = new Set();
    for (const proposal of Object.values(seeded)) {
        const action = proposal.actions[0];
        if (action.type === 'submit_president_request') continue;
        actionTypes.add(action.type);
    }
    for (const expected of [
        'post_group_notice',
        'answer_group_escalation',
        'resolve_group_conflict',
        'dismiss_group_escalation',
        'add_group_knowledge',
        'update_group_knowledge',
        'remove_group_knowledge',
        'add_org_member',
        'update_org_member_powers',
        'update_org_member_title',
        'remove_org_member',
        'assign_acting_president',
        'revoke_acting_president',
        'add_org_group_leader',
    ]) {
        assert.ok(actionTypes.has(expected), `seeded fixture for ${expected}`);
    }
    assert.ok(seeded['mock-prop-member-request-publish-1'].actions[0].type === 'submit_president_request');

    // Deterministic execution results for the V3-M2 fixtures.
    const noticeResult = fixtures.buildV3M2ExecutionResult(
        fixtures.buildGroupNoticeProposal(now),
        'execute',
    );
    assert.equal(noticeResult.delivered_groups.length, 3);
    assert.equal(fixtures.buildV3M2ExecutionResult(
        fixtures.buildMemberSubmitPresidentRequestProposal(now),
        'execute',
    ).handed_off_proposal_id, 'mock-prop-member-req-from-mock-prop-member-request-publish-1');
});

test('personal starter chips accept snake_case can_manage_members organizations as well', async () => {
    const repo = {
        source: 'mock',
        getViewer: () => ({ id: 'u-lin', name: 'Shiva' }),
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
                messages: [],
                activities: [],
                knowledge: [],
                viewerStatuses: [],
                viewer: { id: 'u-lin', name: 'Shiva' },
            };
        },
        async loadOlderMessages() { return []; },
        async enterRoom() {},
        async exitRoom() {},
        async markRead() {},
        subscribe() { return () => {}; },
        async listLeaderNotifications() { return []; },
        async refreshRoomAssistant() {
            return { assistantMode: 'off', assistantPaused: false, pausedUntil: null, knowledge: [], assistantUnavailable: false };
        },
        async listLedGroups() { return []; },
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
                        powers: [],
                        can_manage_members: true,
                    },
                ],
            };
        },
        async getProposal() { return null; },
        async decideProposal() { return {}; },
        async sendMessage() { return {}; },
        async getActivity() { return null; },
        async addKnowledge() {},
        async removeKnowledge() {},
        async draftReply() { return {}; },
    };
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
    const { effectScope } = await import('vue');
    const scope = effectScope();
    const state = scope.run(() => h.setup('modules/chat/pages/room.vue'));
    try {
        h.hooks.onLoad[0]({ conversationId: PA_ID });
        for (let i = 0; i < 10; i += 1) {
            await Promise.resolve();
            await new Promise((resolve) => setImmediate(resolve));
        }
        assert.deepEqual(state.personalStarterChips.value, ['Show my org team & powers']);
    } finally {
        scope.stop();
    }
});
