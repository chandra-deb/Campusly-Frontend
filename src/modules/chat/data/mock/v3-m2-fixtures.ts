import type {
    ProposalDetailResponse,
    ProposalExecutionResultResponse,
    ProposalHydratedEscalationResponse,
    ProposalHydratedGroupResponse,
    ProposalHydratedKnowledgeResponse,
    ProposalHydratedOrgMemberResponse,
    ProposalHydratedPowerPresetResponse,
    ProposalHydratedStudentResponse,
    ProposalVariant,
} from '../../models/chat.models';
import type { PersonalAssistantMessage } from '../../models/chat.types';

const PRESIDENT_PA_CONVERSATION_ID = 'dm-personal-assistant';
const DRAFTER_PA_CONVERSATION_ID = 'dm-personal-assistant-drafter';

export const V3_M2_GROUP_PYTHON: ProposalHydratedGroupResponse = {
    group_id: '11111111-2222-4333-8444-555555555555',
    conversation_id: '550e8400-e29b-41d4-a716-446655440000',
    name: 'Python Workshop Group',
    activity_id: 101,
    assistant_enabled: true,
    member_count: 48,
};

export const V3_M2_GROUP_ROBOTICS: ProposalHydratedGroupResponse = {
    group_id: '22222222-3333-4444-8555-666666666666',
    conversation_id: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    name: 'Robotics Group',
    activity_id: 104,
    assistant_enabled: true,
    member_count: 32,
};

export const V3_M2_GROUP_DESIGN: ProposalHydratedGroupResponse = {
    group_id: '33333333-4444-4555-8666-777777777777',
    conversation_id: '6ba7b811-9dad-11d1-80b4-00c04fd430c8',
    name: 'Design Collective',
    activity_id: null,
    assistant_enabled: false,
    member_count: 60,
};

export const V3_M2_GROUPS: ProposalHydratedGroupResponse[] = [
    V3_M2_GROUP_PYTHON,
    V3_M2_GROUP_ROBOTICS,
    V3_M2_GROUP_DESIGN,
];

export const V3_M2_STUDENT_KRISHNA: ProposalHydratedStudentResponse = {
    student_id: 88,
    university_id: 'STU-2023-0012',
    name: 'Krishna Roy',
    department: 'CST',
    year: 3,
};

export const V3_M2_STUDENT_SARA: ProposalHydratedStudentResponse = {
    student_id: 90,
    university_id: 'STU-2023-0041',
    name: 'Sita',
    department: 'CST',
    year: 3,
};

export const V3_M2_STUDENT_MEI: ProposalHydratedStudentResponse = {
    student_id: 92,
    university_id: 'STU-2023-0025',
    name: 'Saraswati',
    department: 'AI',
    year: 3,
};

export const V3_M2_STUDENT_SIDDHARTHA: ProposalHydratedStudentResponse = {
    student_id: 95,
    university_id: 'STU-2023-0021',
    name: 'Siddhartha Goutam',
    department: 'IET',
    year: 4,
};

export const V3_M2_STUDENTS: ProposalHydratedStudentResponse[] = [
    V3_M2_STUDENT_KRISHNA,
    V3_M2_STUDENT_SARA,
    V3_M2_STUDENT_MEI,
    V3_M2_STUDENT_SIDDHARTHA,
];

export const V3_M2_PRESET_ACTIVITY_DRAFTER: ProposalHydratedPowerPresetResponse = {
    id: 'activity_drafter',
    label: 'Activity Drafter',
    direct_powers: ['activity.create', 'activity.edit'],
    effective_powers: ['activity.create', 'activity.edit', 'activity.read_internal'],
};

export const V3_M2_PRESET_EVENT_OPS: ProposalHydratedPowerPresetResponse = {
    id: 'event_ops',
    label: 'Event Ops',
    direct_powers: ['attendance.manage', 'registration.read', 'volunteer.manage'],
    effective_powers: [
        'activity.read_internal',
        'attendance.manage',
        'attendance.read_stats',
        'registration.read',
        'volunteer.manage',
    ],
};

export const V3_M2_PRESET_APPLICATIONS_REVIEWER: ProposalHydratedPowerPresetResponse = {
    id: 'applications_reviewer',
    label: 'Applications Reviewer',
    direct_powers: ['registration.review'],
    effective_powers: ['activity.read_internal', 'registration.read', 'registration.review'],
};

export const V3_M2_PRESET_EVENT_MANAGER: ProposalHydratedPowerPresetResponse = {
    id: 'event_manager',
    label: 'Event Manager',
    direct_powers: [
        'activity.create',
        'activity.edit',
        'activity.publish',
        'attendance.manage',
        'volunteer.manage',
        'registration.review',
        'group_assistant.manage',
        'group_notice.send',
    ],
    effective_powers: [
        'activity.create',
        'activity.edit',
        'activity.publish',
        'activity.read_internal',
        'attendance.manage',
        'attendance.read_stats',
        'group_assistant.manage',
        'group_notice.send',
        'registration.read',
        'registration.review',
        'volunteer.manage',
    ],
};

export const V3_M2_PRESETS: ProposalHydratedPowerPresetResponse[] = [
    V3_M2_PRESET_ACTIVITY_DRAFTER,
    V3_M2_PRESET_EVENT_OPS,
    V3_M2_PRESET_APPLICATIONS_REVIEWER,
    V3_M2_PRESET_EVENT_MANAGER,
];

export const V3_M2_MEMBER_KRISHNA: ProposalHydratedOrgMemberResponse = {
    student_id: 88,
    display_title: 'Activity Drafter',
    is_acting_president: false,
    direct_powers: ['activity.create', 'activity.edit'],
    effective_powers: ['activity.create', 'activity.edit', 'activity.read_internal'],
};

export const V3_M2_MEMBER_SARA: ProposalHydratedOrgMemberResponse = {
    student_id: 90,
    display_title: 'Workshop Coordinator',
    is_acting_president: false,
    direct_powers: ['activity.create', 'activity.edit'],
    effective_powers: ['activity.create', 'activity.edit', 'activity.read_internal'],
};

export const V3_M2_MEMBER_MEI: ProposalHydratedOrgMemberResponse = {
    student_id: 92,
    display_title: 'Applications Lead',
    is_acting_president: false,
    direct_powers: ['registration.review'],
    effective_powers: ['activity.read_internal', 'registration.read', 'registration.review'],
};

export const V3_M2_ORG_MEMBERS: ProposalHydratedOrgMemberResponse[] = [
    V3_M2_MEMBER_KRISHNA,
    V3_M2_MEMBER_SARA,
    V3_M2_MEMBER_MEI,
];

export const V3_M2_ESCALATION_LAPTOPS: ProposalHydratedEscalationResponse = {
    id: 19,
    group_id: V3_M2_GROUP_PYTHON.group_id,
    conversation_id: V3_M2_GROUP_PYTHON.conversation_id,
    kind: 'question',
    topic: 'Laptops',
    summary: 'Do we need to bring laptops to the Python workshop?',
    message_seq: 42,
};

export const V3_M2_ESCALATION_VENUE_CONFLICT: ProposalHydratedEscalationResponse = {
    id: 31,
    group_id: V3_M2_GROUP_ROBOTICS.group_id,
    conversation_id: V3_M2_GROUP_ROBOTICS.conversation_id,
    kind: 'conflict',
    topic: 'Venue',
    summary: 'Chandra said Sports Hall; the activity page says Innovation Hall B201.',
    message_seq: 18,
};

export const V3_M2_KNOWLEDGE_VENUE: ProposalHydratedKnowledgeResponse = {
    id: 42,
    group_id: V3_M2_GROUP_PYTHON.group_id,
    conversation_id: V3_M2_GROUP_PYTHON.conversation_id,
    topic: 'Venue',
    statement: 'Python Workshop meets in Engineering Hall B201.',
};

export const V3_M2_KNOWLEDGE_ROBOTICS_VENUE: ProposalHydratedKnowledgeResponse = {
    id: 201,
    group_id: V3_M2_GROUP_ROBOTICS.group_id,
    conversation_id: V3_M2_GROUP_ROBOTICS.conversation_id,
    topic: 'Venue',
    statement: 'Innovation Hall B201',
};

interface FixtureInput
    extends Partial<
        Pick<
            ProposalDetailResponse,
            | 'conversation_id'
            | 'origin'
            | 'requested_by_user_id'
            | 'requested_by_name'
            | 'request_reason'
            | 'status'
            | 'revision'
            | 'allowed_variants'
            | 'preferred_variant'
            | 'warnings'
            | 'execution_result'
            | 'decision'
            | 'title'
            | 'summary'
            | 'hydrated_entities'
            | 'changes_from_previous'
            | 'created_at'
            | 'updated_at'
            | 'expires_at'
        >
    > {
    proposal_id: string;
    kind: string;
    title: string;
    summary: string;
    actions: Record<string, unknown>[];
}

function fixture(now: Date, input: FixtureInput): ProposalDetailResponse {
    const created = input.created_at ?? new Date(now.getTime() - 3_600_000).toISOString();
    return {
        proposal_id: input.proposal_id,
        conversation_id: input.conversation_id ?? PRESIDENT_PA_CONVERSATION_ID,
        org_id: 12,
        org_name: 'CESS',
        revision: input.revision ?? 1,
        status: input.status ?? 'pending_approval',
        kind: input.kind,
        title: input.title,
        summary: input.summary,
        cloned_from: null,
        changes_from_previous: input.changes_from_previous ?? [],
        allowed_variants: input.allowed_variants ?? ['execute'],
        preferred_variant: input.preferred_variant ?? 'execute',
        publish_blockers: [],
        warnings: input.warnings ?? [],
        expires_at:
            input.expires_at ?? new Date(now.getTime() + 24 * 3_600_000).toISOString(),
        created_at: created,
        updated_at: input.updated_at ?? created,
        actions: input.actions as unknown as ProposalDetailResponse['actions'],
        hydrated_entities: input.hydrated_entities ?? {
            activities: [],
            sessions: [],
            students: [],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        decision: input.decision ?? null,
        execution_result: input.execution_result ?? null,
        error: null,
        missing_powers: [],
        ...(input.origin !== undefined ? { origin: input.origin } : {}),
        ...(input.requested_by_user_id !== undefined
            ? { requested_by_user_id: input.requested_by_user_id }
            : {}),
        ...(input.requested_by_name !== undefined
            ? { requested_by_name: input.requested_by_name }
            : {}),
        ...(input.request_reason !== undefined ? { request_reason: input.request_reason } : {}),
    };
}

function emptyExecutionResult(
    summary: string,
    extra: Partial<ProposalExecutionResultResponse> = {},
): ProposalExecutionResultResponse {
    return {
        summary,
        activity_id: null,
        activity_status: null,
        created_session_ids: [],
        created_window_ids: [],
        assigned_volunteer_student_ids: [],
        group_conversation_id: null,
        delivered_groups: [],
        failed_groups: [],
        affected_student_ids: [],
        closed_escalation_ids: [],
        closed_conflict_ids: [],
        knowledge_item_ids: [],
        handed_off_proposal_id: null,
        follow_up_suggestions: [],
        ...extra,
    };
}

const NOTICE_TITLE = 'Venue Update for Code Sprint';
const NOTICE_TEXT =
    'Code Sprint 2026 will now meet in **Innovation Hall B201** instead of the Sports Hall.\n\nPlease arrive 15 minutes early on 18 Dec with your student ID and a laptop with Python 3.12 installed. Registration closes on 10 Dec — check the activity page for the full schedule.';

export function buildGroupNoticeProposal(
    now: Date,
    proposalId = 'mock-prop-notice-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'post_group_notice',
        title: 'Publish Venue Update Notice',
        summary: '3 groups · ~140 members · Save to assistant knowledge',
        warnings: [
            'Design Collective has the group assistant disabled, so knowledge will not be saved there.',
        ],
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: V3_M2_GROUPS,
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'post_group_notice',
                conversation_ids: V3_M2_GROUPS.map((group) => group.conversation_id),
                title: NOTICE_TITLE,
                text: NOTICE_TEXT,
                save_as_knowledge: true,
                knowledge_topic: 'Venue',
                knowledge_statement: 'Code Sprint 2026 takes place in Innovation Hall B201.',
                knowledge_activity_id: 101,
            },
        ],
    });
}

export function buildGroupNoticePartialPendingProposal(
    now: Date,
): ProposalDetailResponse {
    return buildGroupNoticeProposal(now, 'mock-prop-notice-partial-1');
}

export function buildGroupNoticeReceiptProposal(
    now: Date,
    variant: 'full' | 'partial',
): ProposalDetailResponse {
    const base = buildGroupNoticeProposal(
        now,
        variant === 'full'
            ? 'mock-prop-notice-receipt-full'
            : 'mock-prop-notice-receipt-partial',
    );
    const decidedAt = new Date(now.getTime() - 10 * 60_000).toISOString();
    const delivered: NonNullable<ProposalExecutionResultResponse['delivered_groups']> = [
        {
            group_id: V3_M2_GROUP_PYTHON.group_id,
            conversation_id: V3_M2_GROUP_PYTHON.conversation_id,
            name: V3_M2_GROUP_PYTHON.name,
            message_id: 'mock-notice-msg-1',
            seq: 101,
            knowledge_saved: true,
            knowledge_item_id: variant === 'full' ? 501 : 502,
            knowledge_error: null,
        },
    ];
    const failed: NonNullable<ProposalExecutionResultResponse['failed_groups']> = [];
    if (variant === 'full') {
        delivered.push(
            {
                group_id: V3_M2_GROUP_ROBOTICS.group_id,
                conversation_id: V3_M2_GROUP_ROBOTICS.conversation_id,
                name: V3_M2_GROUP_ROBOTICS.name,
                message_id: 'mock-notice-msg-2',
                seq: 102,
                knowledge_saved: false,
                knowledge_item_id: null,
                knowledge_error: 'Assistant knowledge sync failed',
            },
            {
                group_id: V3_M2_GROUP_DESIGN.group_id,
                conversation_id: V3_M2_GROUP_DESIGN.conversation_id,
                name: V3_M2_GROUP_DESIGN.name,
                message_id: 'mock-notice-msg-3',
                seq: 103,
                knowledge_saved: null,
                knowledge_item_id: null,
                knowledge_error: null,
            },
        );
    } else {
        delivered.push({
            group_id: V3_M2_GROUP_DESIGN.group_id,
            conversation_id: V3_M2_GROUP_DESIGN.conversation_id,
            name: V3_M2_GROUP_DESIGN.name,
            message_id: 'mock-notice-msg-3',
            seq: 103,
            knowledge_saved: null,
            knowledge_item_id: null,
            knowledge_error: null,
        });
        failed.push({
            group_id: V3_M2_GROUP_ROBOTICS.group_id,
            conversation_id: V3_M2_GROUP_ROBOTICS.conversation_id,
            name: V3_M2_GROUP_ROBOTICS.name,
            error_code: 'messaging_unavailable',
            error: 'Group unavailable — could not deliver notice',
        });
    }
    const summary =
        variant === 'full'
            ? 'Delivered to 3/3 groups.'
            : 'Delivered to 2/3 groups · 1 failed.';
    return fixture(now, {
        ...base,
        status: 'executed',
        decision: {
            decision: 'approve',
            variant: 'execute',
            decided_at: decidedAt,
        },
        execution_result: emptyExecutionResult(summary, {
            delivered_groups: delivered,
            failed_groups: failed,
            knowledge_item_ids: variant === 'full' ? [501] : [502],
        }),
    });
}

export function buildAnswerEscalationProposal(
    now: Date,
    proposalId = 'mock-prop-escalation-answer-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'answer_group_escalation',
        title: 'Answer question about laptops',
        summary: 'Python Workshop Group · Reply in group and save to knowledge',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [V3_M2_GROUP_PYTHON],
            escalations: [V3_M2_ESCALATION_LAPTOPS],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'answer_group_escalation',
                group_id: V3_M2_GROUP_PYTHON.group_id,
                escalation_id: 19,
                reply_text:
                    'Yes — please bring a laptop with Python 3.12 installed. We have power strips and Wi-Fi for everyone.',
                post_reply_to_group: true,
                save_to_knowledge: true,
                knowledge_topic: 'Laptops',
                knowledge_statement: 'Students should bring a laptop with Python 3.12 installed.',
                knowledge_activity_id: 101,
            },
        ],
    });
}

export function buildResolveConflictProposal(
    now: Date,
    proposalId = 'mock-prop-conflict-resolve-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'resolve_group_conflict',
        title: 'Resolve conflict: Venue',
        summary: 'Robotics Group · Confirm official activity info and clarify in group',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [V3_M2_GROUP_ROBOTICS],
            escalations: [V3_M2_ESCALATION_VENUE_CONFLICT],
            knowledge_items: [V3_M2_KNOWLEDGE_ROBOTICS_VENUE],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'resolve_group_conflict',
                group_id: V3_M2_GROUP_ROBOTICS.group_id,
                conflict_id: 31,
                resolution_action: 'choose_item',
                winning_item_id: 201,
                post_clarification_to_group: true,
                clarification_text:
                    'The official venue for the Robotics session is Innovation Hall B201 — please follow the activity page.',
            },
        ],
    });
}

export function buildDismissEscalationProposal(
    now: Date,
    proposalId = 'mock-prop-escalation-dismiss-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'dismiss_group_escalation',
        title: 'Dismiss stale group question',
        summary: 'Python Workshop Group · Dismiss question #19',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [V3_M2_GROUP_PYTHON],
            escalations: [V3_M2_ESCALATION_LAPTOPS],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'dismiss_group_escalation',
                group_id: V3_M2_GROUP_PYTHON.group_id,
                escalation_id: 19,
            },
        ],
    });
}

export function buildAddGroupKnowledgeProposal(
    now: Date,
    proposalId = 'mock-prop-knowledge-add-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'add_group_knowledge',
        title: 'Add laptop guidance to group assistants',
        summary: '2 groups · Laptops · Clean answer',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [V3_M2_GROUP_PYTHON, V3_M2_GROUP_ROBOTICS],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'add_group_knowledge',
                group_ids: [V3_M2_GROUP_PYTHON.group_id, V3_M2_GROUP_ROBOTICS.group_id],
                topic: 'Laptops',
                statement: 'Bring a laptop with Python 3.12 installed to every workshop session.',
                status: 'answer',
                activity_id: 101,
            },
        ],
    });
}

export function buildUpdateGroupKnowledgeProposal(
    now: Date,
    proposalId = 'mock-prop-knowledge-update-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'update_group_knowledge',
        title: 'Update group knowledge: Venue',
        summary: 'Python Workshop Group · Update venue details',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [V3_M2_GROUP_PYTHON],
            escalations: [],
            knowledge_items: [V3_M2_KNOWLEDGE_VENUE],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'update_group_knowledge',
                group_id: V3_M2_GROUP_PYTHON.group_id,
                item_id: 42,
                topic: 'Venue',
                statement: 'Python Workshop meets in Innovation Hall B201.',
                status: 'answer',
                activity_id: null,
            },
        ],
    });
}

export function buildRemoveGroupKnowledgeProposal(
    now: Date,
    proposalId = 'mock-prop-knowledge-remove-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'remove_group_knowledge',
        title: 'Remove outdated group knowledge',
        summary: 'Python Workshop Group · Remove item: Venue',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [V3_M2_GROUP_PYTHON],
            escalations: [],
            knowledge_items: [V3_M2_KNOWLEDGE_VENUE],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'remove_group_knowledge',
                group_id: V3_M2_GROUP_PYTHON.group_id,
                item_id: 42,
            },
        ],
    });
}

export function buildUpdateOrgMemberPowersProposal(
    now: Date,
    proposalId = 'mock-prop-org-powers-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'update_org_member_powers',
        title: 'Update Krishna Roy powers',
        summary: 'Krishna Roy · Activity Drafter → Event Ops',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_KRISHNA],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [V3_M2_MEMBER_KRISHNA],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'update_org_member_powers',
                student_id: 88,
                mode: 'replace',
                preset_id: 'event_ops',
                expires_at: '2027-01-31T15:59:59Z',
            },
        ],
    });
}

export function buildAssignActingPresidentProposal(
    now: Date,
    proposalId = 'mock-prop-org-acting-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'assign_acting_president',
        title: 'Assign Saraswati as acting president',
        summary: 'Saraswati · Grants all current and future operational powers',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_MEI],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [V3_M2_MEMBER_MEI],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'assign_acting_president',
                student_id: 92,
            },
        ],
    });
}

export function buildAddOrgMemberProposal(
    now: Date,
    proposalId = 'mock-prop-org-add-member-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'add_org_member',
        title: 'Add Sita to CESS team',
        summary: 'Sita · Activity Drafter · Workshop Coordinator',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_SARA],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'add_org_member',
                student_id: 90,
                display_title: 'Workshop Coordinator',
                preset_id: 'activity_drafter',
                expires_at: '2027-02-28T15:59:59Z',
            },
        ],
    });
}

export function buildUpdateOrgMemberTitleProposal(
    now: Date,
    proposalId = 'mock-prop-org-title-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'update_org_member_title',
        title: 'Update Sita title',
        summary: 'Sita · Title: Media Lead',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_SARA],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [V3_M2_MEMBER_SARA],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'update_org_member_title',
                student_id: 90,
                display_title: 'Media Lead',
            },
        ],
    });
}

export function buildRemoveOrgMemberProposal(
    now: Date,
    proposalId = 'mock-prop-org-remove-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'remove_org_member',
        title: 'Remove Sita from CESS team',
        summary: 'Sita · Revokes org membership and delegated powers',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_SARA],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [V3_M2_MEMBER_SARA],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'remove_org_member',
                student_id: 90,
            },
        ],
    });
}

export function buildRevokeActingPresidentProposal(
    now: Date,
    proposalId = 'mock-prop-org-revoke-acting-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'revoke_acting_president',
        title: 'Revoke Saraswati acting president access',
        summary: 'Saraswati · Revokes temporary acting president access',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_MEI],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [
                {
                    ...V3_M2_MEMBER_MEI,
                    is_acting_president: true,
                },
            ],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'revoke_acting_president',
                student_id: 92,
            },
        ],
    });
}

export function buildAddOrgGroupLeaderProposal(
    now: Date,
    proposalId = 'mock-prop-org-leader-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        kind: 'add_org_group_leader',
        title: 'Make Sita a group leader',
        summary: 'Sita · 2 groups · Add/promote as Messaging group leader',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_SARA],
            groups: [V3_M2_GROUP_PYTHON, V3_M2_GROUP_ROBOTICS],
            escalations: [],
            knowledge_items: [],
            org_members: [V3_M2_MEMBER_SARA],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'add_org_group_leader',
                student_id: 90,
                conversation_ids: [
                    V3_M2_GROUP_PYTHON.conversation_id,
                    V3_M2_GROUP_ROBOTICS.conversation_id,
                ],
            },
        ],
    });
}

export function buildMemberSubmitPresidentRequestProposal(
    now: Date,
    options: { proposalId?: string; executed?: boolean } = {},
): ProposalDetailResponse {
    const proposalId =
        options.proposalId ??
        (options.executed
            ? 'mock-prop-member-request-sent-1'
            : 'mock-prop-member-request-publish-1');
    const base = fixture(now, {
        proposal_id: proposalId,
        conversation_id: DRAFTER_PA_CONVERSATION_ID,
        origin: 'self',
        kind: 'submit_president_request',
        title: 'Ask President to publish Photography Walk',
        summary: 'Publish Photography Walk · Send to Organization President',
        hydrated_entities: {
            activities: [{ id: 104, title: 'Photography Walk', status: 'DRAFT' }],
            sessions: [],
            students: [],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'submit_president_request',
                reason:
                    'Photography Walk is ready — I need your approval to publish it to students before registration closes.',
                requested_action: {
                    type: 'publish_activity',
                    activity_id: 104,
                    expected_version: 'act-photography-104',
                    create_group: true,
                },
            },
        ],
    });
    if (!options.executed) return base;
    return {
        ...base,
        status: 'executed',
        decision: {
            decision: 'approve',
            variant: 'execute',
            decided_at: new Date(now.getTime() - 5 * 60_000).toISOString(),
        },
        execution_result: emptyExecutionResult(
            'Sent request to Organization President for approval.',
            {
                handed_off_proposal_id: 'mock-prop-member-req-publish-pending',
            },
        ),
    };
}

export function buildInboundMemberRequestPublishProposal(
    now: Date,
    proposalId = 'mock-prop-member-req-publish-pending',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        conversation_id: PRESIDENT_PA_CONVERSATION_ID,
        origin: 'member_request',
        requested_by_user_id: 'u-krishna',
        requested_by_name: 'Krishna Roy',
        request_reason:
            'Photography Walk is ready — I need your approval to publish it to students before registration closes.',
        kind: 'publish_activity',
        title: 'Publish Photography Walk',
        summary: 'Krishna Roy · Photography Walk (Draft)',
        hydrated_entities: {
            activities: [{ id: 104, title: 'Photography Walk', status: 'DRAFT' }],
            sessions: [],
            students: [],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        actions: [
            {
                type: 'publish_activity',
                activity_id: 104,
                expected_version: 'act-photography-104',
                create_group: true,
            },
        ],
    });
}

export function buildInboundMemberRequestLeaderProposal(
    now: Date,
    proposalId = 'mock-prop-member-req-leader-pending',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        conversation_id: PRESIDENT_PA_CONVERSATION_ID,
        origin: 'member_request',
        requested_by_user_id: 'u-krishna',
        requested_by_name: 'Krishna Roy',
        request_reason:
            'I help run the Robotics workshop and need leader access to post updates to the group.',
        kind: 'add_org_group_leader',
        title: 'Add Krishna Roy as group leader',
        summary: 'Krishna Roy · Robotics Group · Group leader access',
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_KRISHNA],
            groups: [V3_M2_GROUP_ROBOTICS],
            escalations: [],
            knowledge_items: [],
            org_members: [V3_M2_MEMBER_KRISHNA],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'add_org_group_leader',
                student_id: 88,
                conversation_ids: [V3_M2_GROUP_ROBOTICS.conversation_id],
            },
        ],
    });
}

export function buildInboundMemberRequestDeclinedProposal(
    now: Date,
    proposalId = 'mock-prop-member-req-declined-1',
): ProposalDetailResponse {
    return fixture(now, {
        proposal_id: proposalId,
        conversation_id: PRESIDENT_PA_CONVERSATION_ID,
        origin: 'member_request',
        requested_by_user_id: 'u-krishna',
        requested_by_name: 'Krishna Roy',
        request_reason:
            'Please grant me group_notice.send so I can post the workshop reminder.',
        kind: 'update_org_member_powers',
        title: 'Grant group_notice.send to Krishna Roy',
        summary: 'Krishna Roy · Add power: Publish group notices',
        status: 'cancelled',
        decision: {
            decision: 'cancel',
            variant: null,
            decided_at: new Date(now.getTime() - 30 * 60_000).toISOString(),
        },
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [V3_M2_STUDENT_KRISHNA],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [V3_M2_MEMBER_KRISHNA],
            presets: V3_M2_PRESETS,
        },
        actions: [
            {
                type: 'update_org_member_powers',
                student_id: 88,
                mode: 'add',
                powers: ['group_notice.send'],
            },
        ],
    });
}

export function buildInboundMemberRequestFromSubmit(
    now: Date,
    source: ProposalDetailResponse,
    proposalId: string,
): ProposalDetailResponse {
    const sourceAction = (source.actions[0] ?? {}) as Record<string, unknown>;
    const requested =
        sourceAction.requested_action &&
        typeof sourceAction.requested_action === 'object' &&
        !Array.isArray(sourceAction.requested_action)
            ? (sourceAction.requested_action as Record<string, unknown>)
            : {};
    const innerType = typeof requested.type === 'string' ? requested.type : '';
    const requesterName =
        source.conversation_id === DRAFTER_PA_CONVERSATION_ID ? 'Krishna Roy' : 'Org member';
    const requesterUserId =
        source.conversation_id === DRAFTER_PA_CONVERSATION_ID ? 'u-krishna' : 'u-member';
    const reason = typeof sourceAction.reason === 'string' ? sourceAction.reason : '';
    let kind = 'publish_activity';
    let title = source.title.replace(/^Ask President to /i, '');
    let action: Record<string, unknown> = { ...requested };
    if (innerType === 'publish_activity') {
        kind = 'publish_activity';
        title = 'Publish Photography Walk';
        action = {
            type: 'publish_activity',
            activity_id: requested.activity_id ?? 104,
            expected_version: requested.expected_version ?? 'act-photography-104',
            create_group: requested.create_group !== false,
        };
    } else if (innerType === 'grant_org_member_powers') {
        kind = 'update_org_member_powers';
        title = 'Grant organization powers to Krishna Roy';
        action = {
            type: 'update_org_member_powers',
            student_id: 88,
            mode: 'add',
            ...(requested.preset_id !== undefined ? { preset_id: requested.preset_id } : {}),
            ...(requested.powers !== undefined ? { powers: requested.powers } : {}),
            ...(requested.expires_at !== undefined ? { expires_at: requested.expires_at } : {}),
        };
    } else if (innerType === 'add_org_group_leader') {
        kind = 'add_org_group_leader';
        title = 'Add Krishna Roy as group leader';
        action = {
            type: 'add_org_group_leader',
            student_id: 88,
            conversation_ids: Array.isArray(requested.conversation_ids)
                ? requested.conversation_ids
                : [],
        };
    } else if (innerType === 'post_group_notice') {
        kind = 'post_group_notice';
        title =
            typeof requested.title === 'string' && requested.title.trim()
                ? `Post notice: ${requested.title.trim()}`
                : 'Post group notice';
        action = { ...requested, type: 'post_group_notice' };
    }
    return fixture(now, {
        proposal_id: proposalId,
        conversation_id: PRESIDENT_PA_CONVERSATION_ID,
        origin: 'member_request',
        requested_by_user_id: requesterUserId,
        requested_by_name: requesterName,
        request_reason: reason,
        kind,
        title,
        summary: `${requesterName} · ${title}`,
        hydrated_entities: source.hydrated_entities ?? {
            activities: [{ id: 104, title: 'Photography Walk', status: 'DRAFT' }],
            sessions: [],
            students: [V3_M2_STUDENT_KRISHNA],
            groups: V3_M2_GROUPS,
            escalations: [],
            knowledge_items: [],
            org_members: V3_M2_ORG_MEMBERS,
            presets: V3_M2_PRESETS,
        },
        actions: [action],
    });
}

/** Deterministic mock execution results for the 15 V3-M2 actions. */
export function buildV3M2ExecutionResult(
    proposal: ProposalDetailResponse,
    variant: ProposalVariant,
): ProposalExecutionResultResponse | null {
    const first = (proposal.actions[0] ?? {}) as Record<string, unknown>;
    const type = typeof first.type === 'string' ? first.type : '';
    const hydrated = proposal.hydrated_entities;
    const groups = Array.isArray(hydrated?.groups) ? hydrated!.groups : [];
    const findGroup = (id: string) =>
        groups.find((group) => group.conversation_id === id || group.group_id === id) ?? null;
    const groupForId = (id: string): ProposalHydratedGroupResponse => {
        const found = findGroup(id);
        return (
            found ?? {
                group_id: id,
                conversation_id: id,
                name: 'Group',
                assistant_enabled: false,
                member_count: null,
            }
        );
    };
    if (type === 'post_group_notice') {
        const conversationIds = Array.isArray(first.conversation_ids)
            ? first.conversation_ids
                .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
                .map((item) => item.trim())
            : [];
        const partial = proposal.proposal_id.includes('partial');
        let partialFailIndex = -1;
        if (partial && conversationIds.length > 0) {
            const roboticsIndex = conversationIds.findIndex((id) =>
                groupForId(id).name.toLowerCase().includes('robotics'),
            );
            partialFailIndex =
                roboticsIndex >= 0 ? roboticsIndex : conversationIds.length - 1;
        }
        const saveKnowledge = first.save_as_knowledge === true;
        const delivered: NonNullable<
            ProposalExecutionResultResponse['delivered_groups']
        > = [];
        const failed: NonNullable<ProposalExecutionResultResponse['failed_groups']> = [];
        const knowledgeIds: number[] = [];
        for (let index = 0; index < conversationIds.length; index += 1) {
            const conversationId = conversationIds[index]!;
            const group = groupForId(conversationId);
            if (partial && index === partialFailIndex) {
                failed.push({
                    group_id: group.group_id,
                    conversation_id: group.conversation_id,
                    name: group.name,
                    error_code: 'messaging_unavailable',
                    error: 'Group unavailable — could not deliver notice',
                });
                continue;
            }
            let knowledgeSaved: boolean | null = null;
            let knowledgeItemId: number | null = null;
            let knowledgeError: string | null = null;
            if (saveKnowledge && group.assistant_enabled) {
                if (group.name.toLowerCase().includes('knowledge fail')) {
                    knowledgeSaved = false;
                    knowledgeError = 'Assistant knowledge sync failed';
                } else {
                    knowledgeSaved = true;
                    knowledgeItemId = 700 + index;
                    knowledgeIds.push(knowledgeItemId);
                }
            }
            delivered.push({
                group_id: group.group_id,
                conversation_id: group.conversation_id,
                name: group.name,
                message_id: `mock-notice-${proposal.proposal_id}-${index + 1}`,
                seq: 101 + index,
                knowledge_saved: knowledgeSaved,
                knowledge_item_id: knowledgeItemId,
                knowledge_error: knowledgeError,
            });
        }
        const summary =
            failed.length > 0
                ? `Delivered to ${delivered.length}/${conversationIds.length} groups · ${failed.length} failed.`
                : `Delivered to ${delivered.length}/${conversationIds.length} groups.`;
        return emptyExecutionResult(summary, {
            delivered_groups: delivered,
            failed_groups: failed,
            knowledge_item_ids: knowledgeIds,
        });
    }
    if (type === 'answer_group_escalation') {
        const escalationId =
            typeof first.escalation_id === 'number' ? first.escalation_id : 0;
        const groupId = typeof first.group_id === 'string' ? first.group_id : '';
        const group = groupId ? groupForId(groupId) : null;
        const hasReply = first.post_reply_to_group !== false;
        const saveKnowledge = first.save_to_knowledge !== false;
        const delivered = hasReply && group
            ? [
                  {
                      group_id: group.group_id,
                      conversation_id: group.conversation_id,
                      name: group.name,
                      message_id: `mock-reply-${escalationId}`,
                      seq: 201,
                      knowledge_saved: null,
                      knowledge_item_id: null,
                      knowledge_error: null,
                  },
              ]
            : [];
        return emptyExecutionResult(
            hasReply
                ? saveKnowledge
                    ? 'Answered the group question, saved it to knowledge, and posted the reply.'
                    : 'Answered the group question and posted the reply.'
                : saveKnowledge
                  ? 'Answered the group question and saved it to knowledge.'
                  : 'Closed the group question.',
            {
                closed_escalation_ids: escalationId > 0 ? [escalationId] : [],
                knowledge_item_ids: saveKnowledge ? [801] : [],
                delivered_groups: delivered,
            },
        );
    }
    if (type === 'resolve_group_conflict') {
        const conflictId = typeof first.conflict_id === 'number' ? first.conflict_id : 0;
        const postClarification = first.post_clarification_to_group === true;
        const group = typeof first.group_id === 'string' ? groupForId(first.group_id) : null;
        const delivered = postClarification && group
            ? [
                  {
                      group_id: group.group_id,
                      conversation_id: group.conversation_id,
                      name: group.name,
                      message_id: `mock-clarification-${conflictId}`,
                      seq: 202,
                      knowledge_saved: null,
                      knowledge_item_id: null,
                      knowledge_error: null,
                  },
              ]
            : [];
        return emptyExecutionResult(
            postClarification
                ? 'Resolved the conflict and posted a clarification to the group.'
                : 'Resolved the group conflict.',
            {
                closed_conflict_ids: conflictId > 0 ? [conflictId] : [],
                delivered_groups: delivered,
            },
        );
    }
    if (type === 'dismiss_group_escalation') {
        const escalationId =
            typeof first.escalation_id === 'number' ? first.escalation_id : 0;
        return emptyExecutionResult('Dismissed the group escalation.', {
            closed_escalation_ids: escalationId > 0 ? [escalationId] : [],
        });
    }
    if (type === 'add_group_knowledge') {
        const groupIds = Array.isArray(first.group_ids)
            ? first.group_ids.filter((item): item is string => typeof item === 'string')
            : [];
        return emptyExecutionResult(
            `Added knowledge to ${groupIds.length} group${groupIds.length === 1 ? '' : 's'}.`,
            {
                knowledge_item_ids: groupIds.map((_, index) => 810 + index),
            },
        );
    }
    if (type === 'update_group_knowledge') {
        const itemId = typeof first.item_id === 'number' ? first.item_id : 0;
        return emptyExecutionResult('Updated group knowledge.', {
            knowledge_item_ids: itemId > 0 ? [itemId] : [],
        });
    }
    if (type === 'remove_group_knowledge') {
        const itemId = typeof first.item_id === 'number' ? first.item_id : 0;
        return emptyExecutionResult('Removed group knowledge.', {
            knowledge_item_ids: itemId > 0 ? [itemId] : [],
        });
    }
    if (type === 'add_org_member') {
        const studentId = typeof first.student_id === 'number' ? first.student_id : 0;
        return emptyExecutionResult('Added the member to the organization team.', {
            affected_student_ids: studentId > 0 ? [studentId] : [],
        });
    }
    if (type === 'update_org_member_powers') {
        const studentId = typeof first.student_id === 'number' ? first.student_id : 0;
        return emptyExecutionResult('Updated organization member powers.', {
            affected_student_ids: studentId > 0 ? [studentId] : [],
        });
    }
    if (type === 'update_org_member_title') {
        const studentId = typeof first.student_id === 'number' ? first.student_id : 0;
        return emptyExecutionResult('Updated organization member title.', {
            affected_student_ids: studentId > 0 ? [studentId] : [],
        });
    }
    if (type === 'remove_org_member') {
        const studentId = typeof first.student_id === 'number' ? first.student_id : 0;
        return emptyExecutionResult('Removed the member from the organization team.', {
            affected_student_ids: studentId > 0 ? [studentId] : [],
        });
    }
    if (type === 'assign_acting_president') {
        const studentId = typeof first.student_id === 'number' ? first.student_id : 0;
        return emptyExecutionResult('Assigned acting president access.', {
            affected_student_ids: studentId > 0 ? [studentId] : [],
        });
    }
    if (type === 'revoke_acting_president') {
        const studentId = typeof first.student_id === 'number' ? first.student_id : 0;
        return emptyExecutionResult('Revoked acting president access.', {
            affected_student_ids: studentId > 0 ? [studentId] : [],
        });
    }
    if (type === 'add_org_group_leader') {
        const conversationIds = Array.isArray(first.conversation_ids)
            ? first.conversation_ids
                .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
                .map((item) => item.trim())
            : [];
        const delivered = conversationIds.map((conversationId, index) => {
            const group = groupForId(conversationId);
            return {
                group_id: group.group_id,
                conversation_id: group.conversation_id,
                name: group.name,
                message_id: null,
                seq: null,
                knowledge_saved: null,
                knowledge_item_id: null,
                knowledge_error: null,
            };
        });
        return emptyExecutionResult(
            `Promoted the member as Messaging group leader in ${conversationIds.length} group${
                conversationIds.length === 1 ? '' : 's'
            }.`,
            { delivered_groups: delivered },
        );
    }
    if (type === 'submit_president_request') {
        return emptyExecutionResult(
            'Sent request to Organization President for approval.',
            {
                handed_off_proposal_id: `mock-prop-member-req-from-${proposal.proposal_id}`,
            },
        );
    }
    if (variant === 'execute' && proposal.kind === 'post_group_notice') {
        return emptyExecutionResult('Done.');
    }
    return null;
}

export function buildV3M2EscalationsReport(): Extract<
    PersonalAssistantMessage,
    { kind: 'report' }
> {
    return {
        kind: 'report',
        headline: 'Open group questions & conflicts',
        body: '2 open items across 2 organization groups. Approve a card below to respond without opening each group.',
        reportType: 'escalations',
        metrics: [
            { label: 'Open questions', value: '1' },
            { label: 'Unresolved conflicts', value: '1' },
            { label: 'Groups checked', value: '2' },
            { label: 'Active knowledge items', value: '2' },
        ],
        suggestions: [],
    };
}

export function v3M2SeedProposals(now: Date): Record<string, ProposalDetailResponse> {
    const fixtures: ProposalDetailResponse[] = [
        buildGroupNoticeProposal(now),
        buildGroupNoticePartialPendingProposal(now),
        buildGroupNoticeReceiptProposal(now, 'full'),
        buildGroupNoticeReceiptProposal(now, 'partial'),
        buildAnswerEscalationProposal(now),
        buildResolveConflictProposal(now),
        buildDismissEscalationProposal(now),
        buildAddGroupKnowledgeProposal(now),
        buildUpdateGroupKnowledgeProposal(now),
        buildRemoveGroupKnowledgeProposal(now),
        buildAddOrgMemberProposal(now),
        buildUpdateOrgMemberPowersProposal(now),
        buildUpdateOrgMemberTitleProposal(now),
        buildRemoveOrgMemberProposal(now),
        buildAssignActingPresidentProposal(now),
        buildRevokeActingPresidentProposal(now),
        buildAddOrgGroupLeaderProposal(now),
        buildMemberSubmitPresidentRequestProposal(now),
        buildMemberSubmitPresidentRequestProposal(now, { executed: true }),
        buildInboundMemberRequestPublishProposal(now),
        buildInboundMemberRequestLeaderProposal(now),
        buildInboundMemberRequestDeclinedProposal(now),
    ];
    const out: Record<string, ProposalDetailResponse> = {};
    for (const item of fixtures) {
        out[item.proposal_id] = item;
    }
    return out;
}
