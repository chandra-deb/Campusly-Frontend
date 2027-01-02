import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load } = harness();
const { resolveAssistantEntranceLinks } = load('modules/chat/utils/assistant-entrance-links.ts');

function makeProposal(overrides = {}) {
    const base = {
        proposal_id: 'prop-1',
        conversation_id: 'dm-pa',
        org_id: 12,
        org_name: 'CESS',
        revision: 1,
        status: 'pending_approval',
        kind: 'publish_activity',
        title: 'Test proposal',
        summary: '',
        cloned_from: null,
        changes_from_previous: [],
        allowed_variants: ['execute'],
        preferred_variant: 'execute',
        publish_blockers: [],
        warnings: [],
        expires_at: '2026-12-27T09:00:00Z',
        created_at: '2026-12-26T09:00:00Z',
        updated_at: '2026-12-26T09:00:00Z',
        actions: [],
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
            scheduled_actions: [],
        },
        decision: null,
        execution_result: null,
        error: null,
        ...overrides,
    };
    return base;
}

function proposalPointer() {
    return {
        kind: 'proposal',
        headline: 'Review proposal',
        body: 'Ready to apply.',
        proposalId: 'prop-1',
        revision: 1,
        proposalKind: 'publish_activity',
        summary: '',
        suggestions: [],
    };
}

function messageWith(pointer, text = '') {
    return {
        id: 'm-1',
        conversationId: 'dm-pa',
        senderId: 'pa-u-lin',
        senderName: 'Campusly Assistant',
        senderKind: 'agent',
        text,
        createdAt: '2026-12-26T02:00:00Z',
        mentions: [],
        personalAssistant: pointer,
    };
}

function summaryOf(links) {
    return links.map((link) => ({
        kind: link.kind,
        label: link.label,
        ...(link.activityId !== undefined ? { activityId: link.activityId } : {}),
        ...(link.sessionId !== undefined ? { sessionId: link.sessionId } : {}),
        ...(link.conversationId !== undefined ? { conversationId: link.conversationId } : {}),
        ...(link.scheduledActionId !== undefined
            ? { scheduledActionId: link.scheduledActionId }
            : {}),
    }));
}

test('Tier 1 uses exact execution_result metadata: draft edit, event group and scheduled ids', () => {
    const proposal = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Saved as draft.',
            activity_id: 105,
            activity_status: 'DRAFT',
            group_conversation_id: 'g-group-1',
            scheduled_action_ids: ['sa-1'],
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    const links = resolveAssistantEntranceLinks({
        pointer: proposalPointer(),
        proposal,
        currentConversationId: 'dm-pa',
    });
    assert.deepEqual(summaryOf(links), [
        { kind: 'activity', label: 'Edit Draft', activityId: 105 },
        { kind: 'group', label: 'Event Group', conversationId: 'g-group-1' },
        { kind: 'scheduled', label: 'Scheduled', scheduledActionId: 'sa-1' },
    ]);
    assert.equal(new Set(links.map((link) => link.key)).size, links.length);

    const published = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Published.',
            activity_id: 105,
            activity_status: 'PUBLISHED',
            group_conversation_id: null,
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: published,
            }),
        ),
        [{ kind: 'activity', label: 'Activity', activityId: 105 }],
    );
});

test('Tier 1 falls back to delivered group name and cancelled/resumed scheduled ids', () => {
    const delivered = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Delivered.',
            activity_id: null,
            activity_status: null,
            group_conversation_id: null,
            delivered_groups: [
                {
                    group_id: 'gid-1',
                    conversation_id: 'g-music',
                    name: 'Music Club',
                    message_id: 'msg-1',
                    seq: 10,
                },
            ],
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: delivered,
                currentConversationId: 'dm-pa',
            }),
        ),
        [{ kind: 'group', label: 'Music Club', conversationId: 'g-music' }],
    );

    const cancelled = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Cancelled scheduled action.',
            activity_id: null,
            activity_status: null,
            group_conversation_id: null,
            cancelled_scheduled_action_ids: ['sa-cancel-9'],
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: cancelled,
            }),
        ),
        [{ kind: 'scheduled', label: 'Scheduled', scheduledActionId: 'sa-cancel-9' }],
    );

    const resumed = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Resumed.',
            activity_id: null,
            activity_status: null,
            group_conversation_id: null,
            resumed_scheduled_action_ids: ['sa-resume-3'],
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: resumed,
            }),
        ),
        [{ kind: 'scheduled', label: 'Scheduled', scheduledActionId: 'sa-resume-3' }],
    );
});

test('Tier 1 report pointer yields Activity + Attendance and registrations when mentioned', () => {
    const reportPointer = {
        kind: 'report',
        headline: 'Attendance report',
        body: 'Code Sprint 2026 · Session 1: 44 of 60 checked in.',
        reportType: 'attendance',
        metrics: [],
        activityId: 101,
        suggestions: [],
    };
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: reportPointer,
                proposal: null,
            }),
        ),
        [
            { kind: 'activity', label: 'Activity', activityId: 101 },
            { kind: 'roster', label: 'Attendance', activityId: 101 },
        ],
    );

    const withWaitlist = {
        ...reportPointer,
        body: 'Robotics Workshop has a waitlist of 8 applicants.',
    };
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: withWaitlist,
                proposal: null,
            }),
        ),
        [
            { kind: 'activity', label: 'Activity', activityId: 101 },
            { kind: 'roster', label: 'Attendance', activityId: 101 },
            { kind: 'registrations', label: 'Registrations', activityId: 101 },
        ],
    );
});

test('Tier 1 derives attendance, session, scheduled, group info and org team from proposal actions', () => {
    const attendance = makeProposal({
        actions: [{ type: 'create_attendance_window', activity_id: 502, session_id: 701 }],
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: attendance,
            }),
        ),
        [
            { kind: 'activity', label: 'Activity', activityId: 502 },
            { kind: 'roster', label: 'Attendance', activityId: 502 },
        ],
    );

    const session = makeProposal({
        actions: [
            {
                type: 'update_session',
                activity_id: 101,
                session_id: 501,
            },
        ],
        hydrated_entities: {
            activities: [{ id: 101, title: 'Code Sprint 2026', status: 'PUBLISHED' }],
            sessions: [],
            students: [],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: session,
            }),
        ),
        [
            { kind: 'activity', label: 'Activity', activityId: 101 },
            { kind: 'session', label: 'Session', activityId: 101, sessionId: 501 },
        ],
    );

    const scheduled = makeProposal({
        actions: [{ type: 'reschedule_scheduled_action', scheduled_action_id: 'sa-7' }],
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: scheduled,
            }),
        ),
        [{ kind: 'scheduled', label: 'Scheduled', scheduledActionId: 'sa-7' }],
    );

    const scheduleProposal = makeProposal({
        actions: [{ type: 'schedule_action', title: 'Schedule launch' }],
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: scheduleProposal,
            }),
        ),
        [{ kind: 'scheduled', label: 'Scheduled' }],
    );

    const groupConflict = makeProposal({
        actions: [
            {
                type: 'resolve_group_conflict',
                group_id: 'group-uuid-1',
            },
        ],
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [
                {
                    group_id: 'group-uuid-1',
                    conversation_id: 'conversation-uuid-1',
                    name: 'Robotics Group',
                    assistant_enabled: true,
                    member_count: 32,
                },
            ],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: groupConflict,
            }),
        ),
        [
            {
                kind: 'group_info',
                label: 'Group Info',
                conversationId: 'conversation-uuid-1',
            },
        ],
    );

    const leader = makeProposal({
        actions: [
            {
                type: 'add_org_group_leader',
                student_id: 90,
                conversation_ids: ['conversation-uuid-2'],
            },
        ],
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [
                {
                    group_id: 'group-uuid-2',
                    conversation_id: 'conversation-uuid-2',
                    name: 'Python Workshop Group',
                    assistant_enabled: true,
                    member_count: 48,
                },
            ],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
    });
    assert.deepEqual(
        summaryOf(
            resolveAssistantEntranceLinks({
                pointer: proposalPointer(),
                proposal: leader,
            }),
        ),
        [
            {
                kind: 'group_info',
                label: 'Group Info',
                conversationId: 'conversation-uuid-2',
            },
        ],
    );

    for (const type of [
        'add_org_member',
        'update_org_member_powers',
        'update_org_member_title',
        'remove_org_member',
        'assign_acting_president',
        'revoke_acting_president',
    ]) {
        const governance = makeProposal({ actions: [{ type, student_id: 88 }] });
        assert.deepEqual(
            summaryOf(
                resolveAssistantEntranceLinks({
                    pointer: proposalPointer(),
                    proposal: governance,
                }),
            ),
            [{ kind: 'org_team', label: 'Org Team' }],
            type,
        );
    }
});

test('Tier 2 fuzzy-matches cached activity and group titles and rejects ties', () => {
    const replyPointer = {
        kind: 'reply',
        headline: 'Status',
        body: 'Robotics Workshop registration is almost full.',
        suggestions: [],
    };
    const fuzzyActivity = resolveAssistantEntranceLinks({
        pointer: replyPointer,
        messageText: 'How are signups for Robotics Workshop?',
        activities: [{ id: 301, title: 'Robotics Workshop' }],
    });
    assert.deepEqual(summaryOf(fuzzyActivity), [
        { kind: 'activity', label: 'Activity', activityId: 301 },
        { kind: 'registrations', label: 'Registrations', activityId: 301 },
    ]);

    const tokenOverlap = resolveAssistantEntranceLinks({
        pointer: { kind: 'reply', headline: 'Info', body: 'hello', suggestions: [] },
        messageText: 'Tell me about the Campus Music Festival',
        activities: [{ id: 401, title: 'Campus Music Festival' }],
    });
    assert.deepEqual(summaryOf(tokenOverlap), [
        { kind: 'activity', label: 'Activity', activityId: 401 },
    ]);

    const rejectedLowOverlap = resolveAssistantEntranceLinks({
        pointer: { kind: 'reply', headline: 'Info', body: 'hello', suggestions: [] },
        messageText: 'Tell me about the Campus Music Event',
        activities: [{ id: 401, title: 'Campus Music Festival' }],
    });
    assert.deepEqual(summaryOf(rejectedLowOverlap), []);

    const tied = resolveAssistantEntranceLinks({
        pointer: { kind: 'reply', headline: 'Info', body: 'hello', suggestions: [] },
        messageText: 'Show Music Club details',
        activities: [
            { id: 501, title: 'Music Club' },
            { id: 502, title: 'Music Club' },
        ],
    });
    assert.deepEqual(summaryOf(tied), []);

    const fuzzyGroup = resolveAssistantEntranceLinks({
        pointer: { kind: 'reply', headline: 'Info', body: 'hello', suggestions: [] },
        messageText: 'Who leads Music Club this year?',
        ledGroups: [{ id: 'conv-music', title: 'Music Club' }],
    });
    assert.deepEqual(summaryOf(fuzzyGroup), [
        { kind: 'group_info', label: 'Group Info', conversationId: 'conv-music' },
    ]);
});

test('Tier 2 keyword rules require an activity id and gate org team links on organizer access', () => {
    const reply = { kind: 'reply', headline: 'Info', body: '', suggestions: [] };

    const signups = resolveAssistantEntranceLinks({
        pointer: reply,
        messageText: 'Show sign-ups for Design Workshop',
        activities: [{ id: 601, title: 'Design Workshop' }],
    });
    assert.deepEqual(summaryOf(signups), [
        { kind: 'activity', label: 'Activity', activityId: 601 },
        { kind: 'registrations', label: 'Registrations', activityId: 601 },
    ]);

    const noActivitySignups = resolveAssistantEntranceLinks({
        pointer: { ...reply, body: 'Check waitlist and applicants' },
    });
    assert.deepEqual(summaryOf(noActivitySignups), []);

    const attendance = resolveAssistantEntranceLinks({
        pointer: reply,
        messageText: 'Open check-in QR roster for Code Sprint 2026',
        activities: [{ id: 602, title: 'Code Sprint 2026' }],
    });
    assert.deepEqual(
        summaryOf(attendance).map((item) => item.kind),
        ['activity', 'roster'],
    );

    const scheduled = resolveAssistantEntranceLinks({
        pointer: { ...reply, body: 'Your upcoming actions are queued for reminders' },
    });
    assert.deepEqual(summaryOf(scheduled), [{ kind: 'scheduled', label: 'Scheduled' }]);

    const unauthorized = resolveAssistantEntranceLinks({
        pointer: { ...reply, body: 'Show org team member powers and delegation' },
    });
    assert.deepEqual(summaryOf(unauthorized), []);

    const memberManager = resolveAssistantEntranceLinks({
        pointer: { ...reply, body: 'Show org team member powers' },
        canManageMembers: true,
    });
    assert.deepEqual(summaryOf(memberManager), [{ kind: 'org_team', label: 'Org Team' }]);

    const president = resolveAssistantEntranceLinks({
        pointer: { ...reply, body: 'Assign acting president permissions' },
        isPresident: true,
    });
    assert.deepEqual(summaryOf(president), [{ kind: 'org_team', label: 'Org Team' }]);
});

test('resolver dedupes by key, caps at three links and excludes the current conversation', () => {
    const duplicateAttendance = makeProposal({
        actions: [
            { type: 'create_attendance_window', activity_id: 10 },
            { type: 'assign_session_volunteers', activity_id: 10, session_id: 20 },
            { type: 'extend_attendance_window', activity_id: 10, additional_minutes: 15 },
        ],
    });
    const deduped = resolveAssistantEntranceLinks({
        pointer: proposalPointer(),
        proposal: duplicateAttendance,
    });
    assert.deepEqual(summaryOf(deduped), [
        { kind: 'activity', label: 'Activity', activityId: 10 },
        { kind: 'roster', label: 'Attendance', activityId: 10 },
    ]);
    assert.equal(new Set(deduped.map((link) => link.key)).size, 2);

    const capped = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Done.',
            activity_id: 10,
            activity_status: 'PUBLISHED',
            group_conversation_id: 'g-1',
            scheduled_action_ids: ['sa-1'],
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
        actions: [
            { type: 'create_attendance_window', activity_id: 10 },
            { type: 'update_org_member_powers', student_id: 88 },
        ],
    });
    const cappedLinks = resolveAssistantEntranceLinks({
        pointer: proposalPointer(),
        proposal: capped,
        messageText: 'check-in signups org team scheduled',
    });
    assert.equal(cappedLinks.length, 3);
    assert.deepEqual(summaryOf(cappedLinks), [
        { kind: 'activity', label: 'Activity', activityId: 10 },
        { kind: 'group', label: 'Event Group', conversationId: 'g-1' },
        { kind: 'scheduled', label: 'Scheduled', scheduledActionId: 'sa-1' },
    ]);

    const selfGroupOp = makeProposal({
        actions: [{ type: 'resolve_group_conflict', group_id: 'gid-self' }],
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [
                {
                    group_id: 'gid-self',
                    conversation_id: 'dm-pa',
                    name: 'Current Room',
                    assistant_enabled: true,
                    member_count: 2,
                },
            ],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
    });
    assert.deepEqual(
        resolveAssistantEntranceLinks({
            pointer: proposalPointer(),
            proposal: selfGroupOp,
            currentConversationId: 'dm-pa',
        }),
        [],
    );

    const selfDelivered = makeProposal({
        status: 'executed',
        execution_result: {
            summary: 'Delivered.',
            activity_id: null,
            activity_status: null,
            group_conversation_id: null,
            delivered_groups: [
                {
                    group_id: 'gid-self',
                    conversation_id: 'dm-pa',
                    name: 'Current Room',
                },
            ],
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
        },
    });
    assert.deepEqual(
        resolveAssistantEntranceLinks({
            pointer: proposalPointer(),
            proposal: selfDelivered,
            currentConversationId: 'dm-pa',
        }),
        [],
        'delivered group link must not point at the room the user is already in',
    );
});
