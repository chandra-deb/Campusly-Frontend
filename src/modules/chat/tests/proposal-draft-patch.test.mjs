import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const NOW = '2026-12-23T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';

const { load } = harness();
const { MockChatRepository } = load('modules/chat/data/mock/chat.mock.ts');
const { normalizeProposalDetail } = load('modules/chat/models/chat.models.ts');
const { ApiChatRepository } = load('modules/chat/data/api/chat.repository.api.ts');

const ALL_ACTION_TYPES = [
    'activate_attendance_window',
    'add_group_knowledge',
    'add_org_group_leader',
    'add_org_member',
    'add_session',
    'answer_group_escalation',
    'assign_acting_president',
    'assign_session_volunteers',
    'cancel_scheduled_action',
    'create_activity_bundle',
    'create_attendance_window',
    'deactivate_attendance_window',
    'delete_session',
    'dismiss_group_escalation',
    'extend_attendance_window',
    'post_group_notice',
    'publish_activity',
    'remove_group_knowledge',
    'remove_org_member',
    'remove_session_volunteer',
    'reschedule_scheduled_action',
    'resolve_group_conflict',
    'resume_scheduled_action',
    'revoke_acting_president',
    'schedule_action',
    'submit_president_request',
    'update_activity',
    'update_group_knowledge',
    'update_org_member_powers',
    'update_org_member_title',
    'update_session',
].sort();

const VALID_FIELD_EDITORS = new Set([
    'text',
    'longtext',
    'capacity',
    'datetime',
    'offset',
    'choice',
    'toggle',
    'entities',
]);

function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
}

function makeRepo(now = () => new Date(NOW)) {
    return new MockChatRepository({
        now,
        assistantDelayMs: 0,
        persist: false,
    });
}

async function createWorkshopProposal(repo) {
    await repo.setViewerRole('president');
    await repo.sendMessage({ conversationId: PA_ID, text: 'Create a workshop' });
    await repo.settle();
    return 'mock-prop-create-1';
}

async function expectReject(target, statusCode, code) {
    let caught = null;
    try {
        await (typeof target === 'function' ? target() : target);
    } catch (error) {
        caught = error;
    }
    assert.ok(caught, `expected rejection ${statusCode} ${code}`);
    assert.equal(caught.statusCode, statusCode);
    assert.equal(caught.code, code);
    return caught;
}

async function expectValidationError(promise, statusCode = 422, code = 'validation_failed') {
    const caught = await expectReject(promise, statusCode, code);
    assert.ok(caught.data && typeof caught.data === 'object');
    return caught;
}

// ------------------------------------------------------------------
// normalizeProposalDetail + edit_meta
// ------------------------------------------------------------------

test('normalizeProposalDetail keeps missing_powers normalization and defaults edit_meta deterministically', () => {
    const normalized = normalizeProposalDetail({
        revision: 3,
        missing_powers: [' activity.publish ', 'activity.publish', 42, 'activity.create'],
    });
    assert.deepEqual(normalized.missing_powers, ['activity.publish', 'activity.create']);
    assert.deepEqual(normalized.missingPowers, ['activity.publish', 'activity.create']);
    assert.deepEqual(normalized.edit_meta, {
        edit_source: 'ai',
        ai_baseline_revision: 3,
        user_edited_paths: [],
    });

    const fromMissingPowersAlias = normalizeProposalDetail({
        revision: 4,
        missingPowers: ['activity.publish'],
        edit_meta: null,
    });
    assert.deepEqual(fromMissingPowersAlias.missing_powers, ['activity.publish']);
    assert.deepEqual(fromMissingPowersAlias.missingPowers, ['activity.publish']);
    assert.deepEqual(fromMissingPowersAlias.edit_meta, {
        edit_source: 'ai',
        ai_baseline_revision: 4,
        user_edited_paths: [],
    });

    const explicit = normalizeProposalDetail({
        revision: 5,
        edit_meta: {
            edit_source: 'user_patch',
            ai_baseline_revision: 2,
            user_edited_paths: [
                ' actions[0].title ',
                '',
                7,
                'actions[0].title',
                'actions[0].related_roles[0].waitlist_max',
            ],
        },
    });
    assert.deepEqual(explicit.edit_meta, {
        edit_source: 'user_patch',
        ai_baseline_revision: 2,
        user_edited_paths: [
            'actions[0].title',
            'actions[0].related_roles[0].waitlist_max',
        ],
    });

    const invalidMeta = normalizeProposalDetail({
        revision: 6,
        edit_meta: {
            edit_source: 'something-else',
            ai_baseline_revision: 0,
            user_edited_paths: 'not-a-list',
        },
    });
    assert.deepEqual(invalidMeta.edit_meta, {
        edit_source: 'ai',
        ai_baseline_revision: 6,
        user_edited_paths: [],
    });
});

// ------------------------------------------------------------------
// chat.api.ts + ApiChatRepository
// ------------------------------------------------------------------

test('chat.api exposes getActionSchema and strict patchProposalDraft routes/payloads', async () => {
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

    await api.getActionSchema();
    const action = {
        type: 'update_activity',
        activity_id: 101,
        expected_version: 'act-1',
        patch: { max_participants: 50 },
    };
    await api.patchProposalDraft('prop-1', {
        expected_revision: 2,
        actions: [action],
        preferred_variant: 'publish',
    });
    await api.patchProposalDraft('prop-1', {
        expected_revision: 3,
        actions: [action],
    });
    await api.patchProposalDraft('prop-1', {
        expected_revision: 4,
        reset_to_ai_baseline: true,
    });

    assert.deepEqual(
        calls.map((call) => `${call.method} ${call.url}`),
        [
            'GET /messaging/assistant/action-schema',
            'PATCH /messaging/assistant/proposals/prop-1/draft',
            'PATCH /messaging/assistant/proposals/prop-1/draft',
            'PATCH /messaging/assistant/proposals/prop-1/draft',
        ],
    );
    assert.equal(calls[0].data, undefined);
    assert.equal(calls[0].retryOnNetworkError, false);

    assert.deepEqual(calls[1].data, {
        expected_revision: 2,
        actions: [action],
        preferred_variant: 'publish',
    });
    assert.equal(calls[1].timeoutMs, 20_000);
    assert.equal(calls[1].retryOnNetworkError, false);

    assert.deepEqual(calls[2].data, {
        expected_revision: 3,
        actions: [action],
    });
    assert.equal('preferred_variant' in calls[2].data, false);

    assert.deepEqual(calls[3].data, {
        expected_revision: 4,
        reset_to_ai_baseline: true,
    });
    assert.equal('actions' in calls[3].data, false);
    assert.equal('preferred_variant' in calls[3].data, false);
});

test('ApiChatRepository implements getActionSchema and patchProposalDraft with strict payloads and error propagation', async () => {
    const RAW_PROPOSAL = {
        proposal_id: 'prop-1',
        conversation_id: PA_ID,
        org_id: 12,
        org_name: 'CESS',
        revision: 2,
        status: 'pending_approval',
        kind: 'create_activity_bundle',
        title: 'Create Python Workshop',
        summary: '1 session · 50 seats',
        changes_from_previous: [],
        allowed_variants: ['publish', 'draft'],
        preferred_variant: 'publish',
        publish_blockers: [],
        warnings: [],
        expires_at: '2026-12-24T09:00:00Z',
        created_at: '2026-12-23T09:00:00Z',
        updated_at: '2026-12-23T09:02:00Z',
        actions: [],
        missing_powers: ['activity.publish'],
        edit_meta: {
            edit_source: 'user_patch',
            ai_baseline_revision: 1,
            user_edited_paths: [' actions[0].max_participants '],
        },
    };
    const calls = [];
    let nextError = null;
    const coreApi = {
        async getActionSchema() {
            calls.push(['getActionSchema']);
            return {
                schema_version: '2027-01-01.1',
                actions: {},
                defs: {},
            };
        },
        async patchProposalDraft(proposalId, input) {
            calls.push(['patchProposalDraft', proposalId, input]);
            if (nextError) throw nextError;
            return RAW_PROPOSAL;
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

    const schema = await repo.getActionSchema();
    assert.equal(schema.schema_version, '2027-01-01.1');
    assert.deepEqual(calls[0], ['getActionSchema']);

    const action = {
        type: 'update_activity',
        activity_id: 101,
        expected_version: 'act-1',
        patch: { max_participants: 50 },
    };
    const patched = await repo.patchProposalDraft('  prop-1  ', {
        expected_revision: 1,
        actions: [action],
        preferred_variant: null,
    });
    assert.deepEqual(calls.at(-1), [
        'patchProposalDraft',
        'prop-1',
        { expected_revision: 1, actions: [action] },
    ]);
    assert.deepEqual(patched.edit_meta, {
        edit_source: 'user_patch',
        ai_baseline_revision: 1,
        user_edited_paths: ['actions[0].max_participants'],
    });
    assert.deepEqual(patched.missingPowers, ['activity.publish']);
    assert.deepEqual(patched.missing_powers, ['activity.publish']);

    await repo.patchProposalDraft('prop-1', {
        expected_revision: 2,
        reset_to_ai_baseline: true,
    });
    assert.deepEqual(calls.at(-1), [
        'patchProposalDraft',
        'prop-1',
        { expected_revision: 2, reset_to_ai_baseline: true },
    ]);

    for (const statusCode of [403, 404, 409, 422]) {
        const error = Object.assign(new Error(`failure-${statusCode}`), {
            statusCode,
            code: `code-${statusCode}`,
        });
        nextError = error;
        await assert.rejects(
            () =>
                repo.patchProposalDraft('prop-1', {
                    expected_revision: 2,
                    actions: [action],
                }),
            (caught) => caught === error,
        );
    }
    nextError = null;
    await repo.dispose();
});

test('ApiChatRepository verifies auth context and disposal for action schema and draft patch', async () => {
    let epoch = 1;
    let triggerEpochBump = false;
    const coreApi = {
        async getActionSchema() {
            if (triggerEpochBump) epoch = 2;
            return { schema_version: '2027-01-01.1', actions: {}, defs: {} };
        },
        async patchProposalDraft() {
            if (triggerEpochBump) epoch = 2;
            return {
                proposal_id: 'prop-1',
                revision: 1,
                missing_powers: [],
                edit_meta: null,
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
        getCurrentAuthEpoch: () => epoch,
    });

    triggerEpochBump = true;
    await assert.rejects(() => repo.getActionSchema(), /Chat session was reset/);
    epoch = 1;
    await assert.rejects(
        () =>
            repo.patchProposalDraft('prop-1', {
                expected_revision: 1,
                reset_to_ai_baseline: true,
            }),
        /Chat session was reset/,
    );
    await assert.rejects(
        () => repo.patchProposalDraft('   ', { expected_revision: 1, reset_to_ai_baseline: true }),
        /Proposal id is required/,
    );
    await repo.dispose();

    const anonymousRepo = new ApiChatRepository({
        coreApi,
        getViewer: () => ({ id: null, name: null }),
        getAccessToken: () => null,
        refreshCoreAccessToken: async () => 'core-token',
        onSessionInvalid: () => {},
        subscribeAuthSessionChange: () => () => {},
        getCurrentAuthEpoch: () => 1,
    });
    await assert.rejects(() => anonymousRepo.getActionSchema(), /Sign in to access messages/);
    await anonymousRepo.dispose();
});

// ------------------------------------------------------------------
// MockChatRepository.getActionSchema
// ------------------------------------------------------------------

test('MockChatRepository.getActionSchema returns the complete 31-action schema catalog', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const schema = await repo.getActionSchema();
    assert.equal(schema.schema_version, '2027-01-01.1');
    assert.deepEqual(Object.keys(schema.actions).sort(), ALL_ACTION_TYPES);
    assert.equal(Object.keys(schema.actions).length, 31);
    assert.ok(schema.defs && typeof schema.defs === 'object');
    assert.ok(Object.keys(schema.defs).length > 0);

    for (const type of ALL_ACTION_TYPES) {
        const entry = schema.actions[type];
        assert.equal(entry.type, type);
        assert.ok(entry.schema && typeof entry.schema === 'object');
        assert.ok(entry.ui_hints && typeof entry.ui_hints === 'object');
        assert.ok(entry.ui_hints.family);
        assert.ok(Array.isArray(entry.ui_hints.tabs) && entry.ui_hints.tabs.length > 0);
        assert.ok(Array.isArray(entry.ui_hints.fields) && entry.ui_hints.fields.length > 0);
        const tabIds = new Set(entry.ui_hints.tabs.map((tab) => tab.id));
        for (const field of entry.ui_hints.fields) {
            assert.equal(typeof field.path, 'string');
            assert.equal(typeof field.label, 'string');
            assert.ok(VALID_FIELD_EDITORS.has(field.editor), `${type}.${field.path}`);
            assert.ok(tabIds.has(field.tab), `${type}.${field.path} tab`);
            assert.equal(typeof field.order, 'number');
        }
    }

    const createFields = schema.actions.create_activity_bundle.ui_hints.fields;
    const maxParticipants = createFields.find((field) => field.path === 'max_participants');
    assert.ok(maxParticipants);
    assert.equal(maxParticipants.editor, 'capacity');
    assert.deepEqual(maxParticipants.presets, [20, 40, 60, 100]);
    assert.deepEqual(maxParticipants.visible_when, {
        path: 'registration_mode',
        equals: 'INDIVIDUAL',
    });

    schema.actions.create_activity_bundle.ui_hints.title = 'MUTATED';
    const fresh = await repo.getActionSchema();
    assert.notEqual(fresh.actions.create_activity_bundle.ui_hints.title, 'MUTATED');
});

// ------------------------------------------------------------------
// MockChatRepository.patchProposalDraft — append-only revisions & edit_meta
// ------------------------------------------------------------------

test('mock draft patch appends revisions, computes user_edited_paths, preserves expires_at/origin, and clones no-ops', async () => {
    const repo = makeRepo();
    const proposalId = await createWorkshopProposal(repo);
    const r1 = await repo.getProposal(proposalId);
    assert.equal(r1.revision, 1);
    assert.equal(r1.status, 'pending_approval');
    assert.equal(r1.origin, undefined);
    assert.equal(r1.actions[0].max_participants, 60);
    const expiresAt = r1.expires_at;
    const originalActions = cloneJson(r1.actions);

    // No-op edit short-circuit: same actions + same resolved preferred_variant.
    const noop = await repo.patchProposalDraft(proposalId, {
        expected_revision: 1,
        actions: cloneJson(originalActions),
    });
    assert.equal(noop.revision, 1);
    assert.deepEqual(noop.actions, originalActions);
    assert.equal(noop.edit_meta.edit_source, 'ai');
    assert.equal(noop.edit_meta.ai_baseline_revision, 1);
    assert.deepEqual(noop.edit_meta.user_edited_paths, []);

    // First real edit: 60 -> 50 seats.
    const edited = cloneJson(originalActions);
    edited[0].max_participants = 50;
    const r2 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 1,
        actions: edited,
    });
    assert.equal(r2.revision, 2);
    assert.equal(r2.actions[0].max_participants, 50);
    assert.equal(r2.expires_at, expiresAt);
    assert.equal(r2.origin, 'self');
    assert.deepEqual(r2.edit_meta, {
        edit_source: 'user_patch',
        ai_baseline_revision: 1,
        user_edited_paths: ['actions[0].max_participants'],
    });

    // No-op after patch: same actions and preferred_variant stays r2.
    const noopAfterEdit = await repo.patchProposalDraft(proposalId, {
        expected_revision: 2,
        actions: cloneJson(edited),
    });
    assert.equal(noopAfterEdit.revision, 2);
    assert.deepEqual(noopAfterEdit.actions, edited);

    // Changing only the preferred variant also appends a revision.
    const r3 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 2,
        actions: cloneJson(edited),
        preferred_variant: 'publish',
    });
    assert.equal(r3.revision, 3);
    assert.equal(r3.preferred_variant, 'publish');
    assert.deepEqual(r3.edit_meta.user_edited_paths, ['actions[0].max_participants']);
    const noopSamePreferred = await repo.patchProposalDraft(proposalId, {
        expected_revision: 3,
        actions: cloneJson(edited),
        preferred_variant: 'publish',
    });
    assert.equal(noopSamePreferred.revision, 3);

    // Manual revert clears user_edited_paths (diff against AI baseline is empty).
    const r4 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 3,
        actions: cloneJson(originalActions),
        preferred_variant: 'publish',
    });
    assert.equal(r4.revision, 4);
    assert.equal(r4.actions[0].max_participants, 60);
    assert.deepEqual(r4.edit_meta, {
        edit_source: 'user_patch',
        ai_baseline_revision: 1,
        user_edited_paths: [],
    });
    assert.equal(r4.expires_at, expiresAt);
    assert.equal(r4.origin, 'self');
});

test('mock draft patch tracks nested related_roles paths and allows adding/removing related_roles', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const r1 = await repo.getProposal('mock-prop-debate-launch-1');
    assert.equal(r1.revision, 1);
    assert.ok(Array.isArray(r1.actions[0].related_roles));
    assert.equal(r1.actions[0].related_roles.length, 1);

    const edited = cloneJson(r1.actions);
    edited[0].max_participants = 40;
    edited[0].related_roles[0].waitlist_max = 25;
    const r2 = await repo.patchProposalDraft('mock-prop-debate-launch-1', {
        expected_revision: 1,
        actions: edited,
    });
    assert.equal(r2.revision, 2);
    assert.ok(r2.edit_meta.user_edited_paths.includes('actions[0].max_participants'));
    assert.ok(
        r2.edit_meta.user_edited_paths.includes(
            'actions[0].related_roles[0].waitlist_max',
        ),
    );

    // Remove related_roles within create_activity_bundle: allowed by the top-level type lock.
    const withoutRoles = cloneJson(r2.actions);
    delete withoutRoles[0].related_roles;
    const r3 = await repo.patchProposalDraft('mock-prop-debate-launch-1', {
        expected_revision: 2,
        actions: withoutRoles,
    });
    assert.equal(r3.revision, 3);
    assert.equal(r3.actions[0].related_roles, undefined);

    // Add related_roles back.
    const withRole = cloneJson(r3.actions);
    withRole[0].related_roles = [
        {
            role_label: 'Audience',
            max_participants: 60,
            has_waitlist: true,
            waitlist_max: 20,
        },
    ];
    const r4 = await repo.patchProposalDraft('mock-prop-debate-launch-1', {
        expected_revision: 3,
        actions: withRole,
    });
    assert.equal(r4.revision, 4);
    assert.equal(r4.actions[0].related_roles.length, 1);
    assert.equal(r4.actions[0].related_roles[0].role_label, 'Audience');
});

test('mock draft patch resets to AI baseline, clamps variant, and short-circuits reset at baseline', async () => {
    const repo = makeRepo();
    const proposalId = await createWorkshopProposal(repo);
    const r1 = await repo.getProposal(proposalId);
    const baselineActions = cloneJson(r1.actions);

    // Reset when already at baseline: 200 no-op without incrementing revision.
    const resetAtBaseline = await repo.patchProposalDraft(proposalId, {
        expected_revision: 1,
        reset_to_ai_baseline: true,
    });
    assert.equal(resetAtBaseline.revision, 1);
    assert.deepEqual(resetAtBaseline.actions, baselineActions);

    const edited = cloneJson(baselineActions);
    edited[0].max_participants = 45;
    const r2 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 1,
        actions: edited,
        preferred_variant: 'publish',
    });
    assert.equal(r2.revision, 2);
    assert.equal(r2.preferred_variant, 'publish');
    assert.equal(r2.actions[0].max_participants, 45);

    const reset = await repo.patchProposalDraft(proposalId, {
        expected_revision: 2,
        reset_to_ai_baseline: true,
    });
    assert.equal(reset.revision, 3);
    assert.equal(reset.actions[0].max_participants, 60);
    assert.equal(reset.preferred_variant, 'draft');
    assert.equal(reset.expires_at, r1.expires_at);
    assert.equal(reset.origin, 'self');
    assert.deepEqual(reset.edit_meta, {
        edit_source: 'user_patch',
        ai_baseline_revision: 1,
        user_edited_paths: [],
    });

    // Reset again when actions already match baseline -> no-op 200 (same revision).
    const resetNoop = await repo.patchProposalDraft(proposalId, {
        expected_revision: 3,
        reset_to_ai_baseline: true,
    });
    assert.equal(resetNoop.revision, 3);
    assert.equal(resetNoop.actions[0].max_participants, 60);
});

test('mock draft patch skips technical expected_* keys when computing user_edited_paths', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const r1 = await repo.getProposal('mock-prop-schedule-launch-1');
    assert.equal(r1.revision, 1);
    const edited = cloneJson(r1.actions);
    edited[0].action.expected_version = 'act-ffffffffffffffff';
    const r2 = await repo.patchProposalDraft('mock-prop-schedule-launch-1', {
        expected_revision: 1,
        actions: edited,
    });
    assert.equal(r2.revision, 2);
    assert.equal(r2.actions[0].action.expected_version, 'act-ffffffffffffffff');
    assert.deepEqual(r2.edit_meta.user_edited_paths, []);
});

// ------------------------------------------------------------------
// MockChatRepository.patchProposalDraft — schedule bundle operations
// ------------------------------------------------------------------

test('mock draft patch allows adding, removing, and reordering schedule_action steps', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');
    const proposalId = 'mock-prop-schedule-launch-1';
    const r1 = await repo.getProposal(proposalId);
    assert.equal(r1.actions.length, 3);
    assert.ok(r1.actions.every((action) => action.type === 'schedule_action'));

    // Reorder steps 2 and 3 (parent publish step stays first).
    const reordered = cloneJson(r1.actions);
    [reordered[1], reordered[2]] = [reordered[2], reordered[1]];
    const r2 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 1,
        actions: reordered,
    });
    assert.equal(r2.revision, 2);
    assert.equal(r2.actions.length, 3);

    // Add a fourth schedule step.
    const added = cloneJson(r2.actions);
    const extraStep = {
        type: 'schedule_action',
        step_ref: 'extra_announce',
        title: 'Extra announcement',
        trigger: {
            type: 'after_schedule',
            depends_on_ref: 'publish_workshop',
            delay_minutes: 5,
        },
        action: {
            type: 'post_group_notice',
            conversation_ids: ['g-cess'],
            text: 'Extra reminder for the workshop.',
            linked_activity_id: 105,
            expected_facts_version: 'facts-1234567890abcdef',
        },
    };
    added.push(extraStep);
    const r3 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 2,
        actions: added,
    });
    assert.equal(r3.revision, 3);
    assert.equal(r3.actions.length, 4);

    // Remove two steps.
    const removed = cloneJson(r3.actions);
    removed.splice(2, 1);
    removed.pop();
    const r4 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 3,
        actions: removed,
    });
    assert.equal(r4.revision, 4);
    assert.equal(r4.actions.length, 2);
    assert.ok(r4.actions.every((action) => action.type === 'schedule_action'));
});

// ------------------------------------------------------------------
// MockChatRepository.patchProposalDraft — errors
// ------------------------------------------------------------------

test('mock draft patch rejects unknown, forbidden, member_request, expired, decided, executing, and stale proposals', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');

    const pending = await repo.getProposal('mock-prop-debate-launch-1');
    const actions = cloneJson(pending.actions);

    await expectReject(
        () => repo.patchProposalDraft('unknown-proposal', { expected_revision: 1, actions }),
        404,
        'proposal_not_found',
    );
    await expectReject(
        () => repo.patchProposalDraft('mock-prop-forbidden', { expected_revision: 1, actions }),
        403,
        'permission_denied',
    );
    const memberRequest = await repo.getProposal('mock-prop-member-req-publish-pending');
    assert.equal(memberRequest.origin, 'member_request');
    await expectReject(
        () =>
            repo.patchProposalDraft('mock-prop-member-req-publish-pending', {
                expected_revision: 1,
                actions: cloneJson(memberRequest.actions),
            }),
        403,
        'member_request_read_only',
    );
    await expectReject(
        () => repo.patchProposalDraft('mock-prop-expired', { expected_revision: 1, actions }),
        409,
        'proposal_expired',
    );
    await expectReject(
        () => repo.patchProposalDraft('mock-prop-cancelled', { expected_revision: 1, actions }),
        409,
        'proposal_already_decided',
    );
    await expectReject(
        () =>
            repo.patchProposalDraft('mock-prop-debate-launch-1', {
                expected_revision: 99,
                actions,
            }),
        409,
        'proposal_stale_revision',
    );

    // `executing` maps to proposal_executing.
    repo.state.proposals['mock-prop-draft-only'].status = 'executing';
    await expectReject(
        () => repo.patchProposalDraft('mock-prop-draft-only', { expected_revision: 1, actions }),
        409,
        'proposal_executing',
    );
});

test('mock draft patch lazily expires proposals whose expires_at has passed', async () => {
    let nowMs = Date.parse(NOW);
    const repo = makeRepo(() => new Date(nowMs));
    const proposalId = await createWorkshopProposal(repo);
    const r1 = await repo.getProposal(proposalId);
    const actions = cloneJson(r1.actions);
    nowMs = Date.parse(r1.expires_at) + 1000;
    await expectReject(
        () => repo.patchProposalDraft(proposalId, { expected_revision: 1, actions }),
        409,
        'proposal_expired',
    );
    const after = await repo.getProposal(proposalId);
    assert.equal(after.status, 'expired');
});

test('mock draft patch validates strict body shape', async () => {
    const repo = makeRepo();
    const proposalId = await createWorkshopProposal(repo);
    const r1 = await repo.getProposal(proposalId);
    const actions = cloneJson(r1.actions);

    const both = await expectValidationError(
        repo.patchProposalDraft(proposalId, {
            expected_revision: 1,
            actions,
            reset_to_ai_baseline: true,
        }),
    );
    assert.ok(Array.isArray(both.data.errors));
    assert.equal(both.data.errors[0].field, null);
    assert.equal(both.data.errors[0].field_path, 'body');
    assert.equal(both.data.errors[0].code, 'value_error');

    const neither = await expectValidationError(
        repo.patchProposalDraft(proposalId, { expected_revision: 1 }),
    );
    assert.equal(neither.data.errors[0].field_path, 'body');
    assert.equal(neither.data.errors[0].code, 'value_error');

    const empty = await expectValidationError(
        repo.patchProposalDraft(proposalId, { expected_revision: 1, actions: [] }),
    );
    assert.equal(empty.data.errors[0].field_path, 'body');
    assert.equal(empty.data.errors[0].code, 'value_error');

    const tooMany = await expectValidationError(
        repo.patchProposalDraft(proposalId, {
            expected_revision: 1,
            actions: Array.from({ length: 11 }, () => cloneJson(actions[0])),
        }),
    );
    assert.equal(tooMany.data.errors[0].field_path, 'body');

    const resetWithPreferred = await expectValidationError(
        repo.patchProposalDraft(proposalId, {
            expected_revision: 1,
            reset_to_ai_baseline: true,
            preferred_variant: 'draft',
        }),
    );
    assert.equal(resetWithPreferred.data.errors[0].field_path, 'body');
    assert.equal(resetWithPreferred.data.errors[0].code, 'value_error');

    const badRevision = await expectValidationError(
        repo.patchProposalDraft(proposalId, {
            expected_revision: 0,
            actions,
        }),
    );
    assert.equal(badRevision.data.errors[0].field_path, 'expected_revision');
    assert.equal(badRevision.data.errors[0].code, 'greater_than_equal');

    const extraKey = await expectValidationError(
        repo.patchProposalDraft('non-existent-id', {
            expected_revision: 1,
            actions,
            unexpected_extra_key: true,
        }),
    );
    assert.equal(extraKey.data.errors[0].code, 'extra_forbidden');

    const badVariant = await expectValidationError(
        repo.patchProposalDraft(proposalId, {
            expected_revision: 1,
            actions,
            preferred_variant: 'bogus_variant',
        }),
        422,
        'invalid_variant',
    );
    assert.equal(badVariant.data.errors[0].code, 'invalid_variant');

    const stillR1 = await repo.getProposal(proposalId);
    assert.equal(stillR1.revision, 1);
});

test('mock draft patch enforces top-level action-type lock across families', async () => {
    const repo = makeRepo();
    const proposalId = await createWorkshopProposal(repo);
    const r1 = await repo.getProposal(proposalId);
    const actions = cloneJson(r1.actions);

    const caught = await expectValidationError(
        repo.patchProposalDraft(proposalId, {
            expected_revision: 1,
            actions: [
                {
                    type: 'publish_activity',
                    activity_id: 999,
                    expected_version: 'act-1',
                },
            ],
        }),
        422,
        'action_type_change_unsupported',
    );
    assert.ok(Array.isArray(caught.data.errors));
    assert.equal(caught.data.errors[0].field, 'type');
    assert.equal(caught.data.errors[0].field_path, 'actions[0].type');
    assert.equal(caught.data.errors[0].code, 'action_type_change_unsupported');

    // Schedule bundle cannot switch top-level family either.
    await repo.setViewerRole('president');
    const scheduleCaught = await expectValidationError(
        repo.patchProposalDraft('mock-prop-schedule-launch-1', {
            expected_revision: 1,
            actions: [
                {
                    type: 'publish_activity',
                    activity_id: 105,
                    expected_version: 'act-1234567890abcdef',
                },
            ],
        }),
        422,
        'action_type_change_unsupported',
    );
    assert.equal(scheduleCaught.data.errors[0].code, 'action_type_change_unsupported');

    // Different action count / mixed top-level types are rejected.
    await expectValidationError(
        repo.patchProposalDraft(proposalId, {
            expected_revision: 1,
            actions: [...actions, cloneJson(actions[0])],
        }),
        422,
        'action_type_change_unsupported',
    );

    const stillR1 = await repo.getProposal(proposalId);
    assert.equal(stillR1.revision, 1);
});

test('mock draft patch returns structured 422 validation errors with field_path', async () => {
    const repo = makeRepo();
    const proposalId = await createWorkshopProposal(repo);
    const r1 = await repo.getProposal(proposalId);
    const baseActions = cloneJson(r1.actions);

    // max_participants <= 0
    const badCapacity = cloneJson(baseActions);
    badCapacity[0].max_participants = 0;
    const capacityErr = await expectValidationError(
        repo.patchProposalDraft(proposalId, { expected_revision: 1, actions: badCapacity }),
    );
    assert.ok(
        capacityErr.data.errors.some(
            (item) =>
                item.action_index === 0 &&
                item.field === 'max_participants' &&
                item.field_path === 'actions[0].max_participants' &&
                item.code === 'greater_than' &&
                typeof item.message === 'string',
        ),
    );

    // blank title
    const blankTitle = cloneJson(baseActions);
    blankTitle[0].title = '   ';
    const titleErr = await expectValidationError(
        repo.patchProposalDraft(proposalId, { expected_revision: 1, actions: blankTitle }),
    );
    assert.ok(
        titleErr.data.errors.some(
            (item) =>
                item.field === 'title' &&
                item.field_path === 'actions[0].title' &&
                item.code === 'value_error',
        ),
    );

    // waitlist_max <= 0 when has_waitlist
    const badWaitlist = cloneJson(baseActions);
    badWaitlist[0].has_waitlist = true;
    badWaitlist[0].waitlist_max = 0;
    const waitlistErr = await expectValidationError(
        repo.patchProposalDraft(proposalId, { expected_revision: 1, actions: badWaitlist }),
    );
    assert.ok(
        waitlistErr.data.errors.some(
            (item) =>
                item.field === 'waitlist_max' &&
                item.field_path === 'actions[0].waitlist_max' &&
                item.code === 'greater_than',
        ),
    );

    // nested related role waitlist_max <= 0
    const badRole = cloneJson(baseActions);
    badRole[0].related_roles = [
        {
            role_label: 'Audience',
            max_participants: 20,
            has_waitlist: true,
            waitlist_max: 0,
        },
    ];
    const roleErr = await expectValidationError(
        repo.patchProposalDraft(proposalId, { expected_revision: 1, actions: badRole }),
    );
    assert.ok(
        roleErr.data.errors.some(
            (item) =>
                item.field === 'related_roles[0].waitlist_max' &&
                item.field_path === 'actions[0].related_roles[0].waitlist_max' &&
                item.code === 'greater_than',
        ),
    );

    // update_activity patch validation
    repo.state.proposals['mock-prop-draft-only'].actions = [
        {
            type: 'update_activity',
            activity_id: 101,
            expected_version: 'act-1',
            patch: { max_participants: 50 },
        },
    ];
    const updateErr = await expectValidationError(
        repo.patchProposalDraft('mock-prop-draft-only', {
            expected_revision: 1,
            actions: [
                {
                    type: 'update_activity',
                    activity_id: 101,
                    expected_version: 'act-1',
                    patch: { max_participants: 0 },
                },
            ],
        }),
    );
    assert.ok(
        updateErr.data.errors.some(
            (item) =>
                item.field === 'patch.max_participants' &&
                item.field_path === 'actions[0].patch.max_participants' &&
                item.code === 'greater_than',
        ),
    );

    // State/revision unaffected by failed validations.
    const stillR1 = await repo.getProposal(proposalId);
    assert.equal(stillR1.revision, 1);
});

test('mock draft patch enforces drafter permissions and variant validation/clamping', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('member_drafter');
    const r1 = await repo.getProposal('mock-prop-debate-launch-1');
    assert.equal(r1.revision, 1);
    assert.deepEqual(r1.allowed_variants, ['publish', 'draft']);

    // Leaving post_publish_notice attached without group_notice.send -> field-scoped 422.
    const withNotice = cloneJson(r1.actions);
    withNotice[0].description = 'Updated copy while notice is still attached.';
    const noticeErr = await expectValidationError(
        repo.patchProposalDraft('mock-prop-debate-launch-1', {
            expected_revision: 1,
            actions: withNotice,
        }),
    );
    assert.ok(
        noticeErr.data.errors.some(
            (item) =>
                item.action_index === 0 &&
                item.field === 'post_publish_notice' &&
                item.field_path === 'actions[0].post_publish_notice' &&
                item.code === 'missing_power',
        ),
    );

    // Removing post_publish_notice but explicitly requesting "publish" -> 422 invalid_variant.
    const withoutNotice = cloneJson(r1.actions);
    withoutNotice[0].post_publish_notice = null;
    const invalidVariant = await expectReject(
        repo.patchProposalDraft('mock-prop-debate-launch-1', {
            expected_revision: 1,
            actions: cloneJson(withoutNotice),
            preferred_variant: 'publish',
        }),
        422,
        'invalid_variant',
    );
    assert.deepEqual(invalidVariant.data.allowed_variants, ['draft']);
    assert.ok(
        invalidVariant.data.errors.some(
            (item) =>
                item.field === 'preferred_variant' &&
                item.field_path === 'preferred_variant' &&
                item.code === 'invalid_variant',
        ),
    );

    // Omitting preferred_variant clamps to "draft" and narrows allowed_variants.
    const patched = await repo.patchProposalDraft('mock-prop-debate-launch-1', {
        expected_revision: 1,
        actions: withoutNotice,
    });
    assert.equal(patched.revision, 2);
    assert.deepEqual(patched.allowed_variants, ['draft']);
    assert.equal(patched.preferred_variant, 'draft');
    assert.equal(patched.actions[0].post_publish_notice, null);

    // Seeded draft-only proposal already enforces invalid_variant.
    const draftOnly = await repo.getProposal('mock-prop-drafter-draft');
    const draftActions = cloneJson(draftOnly.actions);
    draftActions[0].description = 'Small tweak';
    await expectReject(
        repo.patchProposalDraft('mock-prop-drafter-draft', {
            expected_revision: 1,
            actions: draftActions,
            preferred_variant: 'publish',
        }),
        422,
        'invalid_variant',
    );
    const clamped = await repo.patchProposalDraft('mock-prop-drafter-draft', {
        expected_revision: 1,
        actions: draftActions,
    });
    assert.equal(clamped.revision, 2);
    assert.equal(clamped.preferred_variant, 'draft');
    assert.deepEqual(clamped.allowed_variants, ['draft']);
});

test('mock draft patch recomputes allowed_variants and publish_blockers dynamically on session edits', async () => {
    const repo = makeRepo();
    await repo.setViewerRole('president');

    // Adding a session to mock-prop-draft-only clears the blocker and allows publish.
    const draftOnly = await repo.getProposal('mock-prop-draft-only');
    assert.deepEqual(draftOnly.allowed_variants, ['draft']);
    const withSession = cloneJson(draftOnly.actions);
    withSession[0].sessions = [
        {
            session_date: '2027-01-18',
            start_time: '2027-01-18T10:00:00Z',
            end_time: '2027-01-18T12:00:00Z',
            location: 'Hall A',
        },
    ];
    const unlocked = await repo.patchProposalDraft('mock-prop-draft-only', {
        expected_revision: draftOnly.revision,
        actions: withSession,
        preferred_variant: 'publish',
    });
    assert.deepEqual(unlocked.allowed_variants, ['publish', 'draft']);
    assert.equal(unlocked.preferred_variant, 'publish');
    assert.deepEqual(unlocked.publish_blockers, []);

    // Removing all sessions narrows allowed_variants back to ['draft'] and rejects explicit publish.
    const noSessions = cloneJson(unlocked.actions);
    noSessions[0].sessions = [];
    await expectReject(
        () =>
            repo.patchProposalDraft('mock-prop-draft-only', {
                expected_revision: unlocked.revision,
                actions: noSessions,
                preferred_variant: 'publish',
            }),
        422,
        'invalid_variant',
    );
    const narrowed = await repo.patchProposalDraft('mock-prop-draft-only', {
        expected_revision: unlocked.revision,
        actions: noSessions,
    });
    assert.deepEqual(narrowed.allowed_variants, ['draft']);
    assert.equal(narrowed.preferred_variant, 'draft');
    assert.ok(narrowed.publish_blockers.length >= 1);
});

test('mock getActionSchema enforces organizer access and AI revision resets baseline', async () => {
    const repo = makeRepo();

    // Student without organizer role gets 403 permission_denied
    await repo.setViewerRole('student');
    await expectReject(() => repo.getActionSchema(), 403, 'permission_denied');

    // President gets full 31-action schema matching CAMS fixes
    await repo.setViewerRole('president');
    const schema = await repo.getActionSchema();
    assert.equal(Object.keys(schema.actions).length, 31);
    const schedFields = Object.fromEntries(
        schema.actions.schedule_action.ui_hints.fields.map((f) => [f.path, f]),
    );
    assert.deepEqual(schedFields['trigger.run_at'].visible_when, {
        path: 'trigger.type',
        equals: 'at_time',
    });
    assert.deepEqual(schedFields.stale_policy.presets, ['pause_on_change', 'auto_shift_only']);

    // Patching r1 -> r2 sets ai_baseline_revision=1; subsequent AI turn revision resets baseline!
    const proposalId = await createWorkshopProposal(repo);
    const r1 = await repo.getProposal(proposalId);
    const edited = cloneJson(r1.actions);
    edited[0].max_participants = 55;
    const r2 = await repo.patchProposalDraft(proposalId, {
        expected_revision: 1,
        actions: edited,
    });
    assert.equal(r2.revision, 2);
    assert.equal(r2.edit_meta.ai_baseline_revision, 1);
    assert.deepEqual(r2.edit_meta.user_edited_paths, ['actions[0].max_participants']);

    const dm = await repo.openPersonalAssistantDm();
    await repo.sendMessage({
        conversationId: dm.conversationId,
        text: 'Change capacity to 80 seats instead',
    });
    await repo.settle();
    const r3 = await repo.getProposal(proposalId);
    assert.ok(r3.revision >= 3);
    assert.equal(r3.edit_meta.edit_source, 'ai');
    assert.equal(r3.edit_meta.ai_baseline_revision, r3.revision);
    assert.deepEqual(r3.edit_meta.user_edited_paths, []);
});
