import type {
    ProposalDetailResponse,
    ProposalExecutionResultResponse,
    ProposalHydratedGroupResponse,
    ProposalHydratedSessionResponse,
    ScheduleTriggerWire,
} from '../../models/chat.models';
import type { PersonalAssistantMessage } from '../../models/chat.types';

export const V3_LAUNCH_ORG_ID = 12;
export const V3_LAUNCH_ORG_NAME = 'CESS';
export const V3_LAUNCH_PA_CONVERSATION_ID = 'dm-personal-assistant';
export const V3_LAUNCH_DRAFTER_CONVERSATION_ID = 'dm-personal-assistant-drafter';

export const V3_LAUNCH_ORG_GROUP_CESS: ProposalHydratedGroupResponse = {
    group_id: '44444444-5555-4666-8777-888888888888',
    conversation_id: 'g-cess',
    name: 'CESS Members',
    activity_id: null,
    group_kind: 'org',
    activity_title: null,
    is_recent_activity_group: false,
    can_post_notice: true,
    ineligible_reason: null,
    assistant_enabled: true,
    member_count: 209,
};

export const V3_LAUNCH_ORG_GROUP_TECH: ProposalHydratedGroupResponse = {
    group_id: '44444444-5555-4666-8777-999999999999',
    conversation_id: 'g-tech',
    name: 'Tech Team',
    activity_id: null,
    group_kind: 'org',
    activity_title: null,
    is_recent_activity_group: false,
    can_post_notice: true,
    ineligible_reason: null,
    assistant_enabled: true,
    member_count: 12,
};

export const V3_LAUNCH_ACTIVITY_GROUP_CODE_SPRINT: ProposalHydratedGroupResponse = {
    group_id: '55555555-6666-4777-8888-111111111111',
    conversation_id: 'g-code-sprint',
    name: 'Code Sprint 2026',
    activity_id: 101,
    group_kind: 'activity',
    activity_title: 'Code Sprint 2026',
    is_recent_activity_group: true,
    can_post_notice: true,
    ineligible_reason: null,
    assistant_enabled: true,
    member_count: 42,
};

export const V3_LAUNCH_ACTIVITY_GROUP_FINALS: ProposalHydratedGroupResponse = {
    group_id: '55555555-6666-4777-8888-222222222222',
    conversation_id: 'g-finals',
    name: 'Code Sprint Finals',
    activity_id: 102,
    group_kind: 'activity',
    activity_title: 'Code Sprint Finals',
    is_recent_activity_group: true,
    can_post_notice: true,
    ineligible_reason: null,
    assistant_enabled: true,
    member_count: 42,
};

export const V3_LAUNCH_ACTIVITY_GROUP_DEBATE_CUP: ProposalHydratedGroupResponse = {
    group_id: '55555555-6666-4777-8888-333333333333',
    conversation_id: 'g-debate-cup',
    name: 'Debate Cup',
    activity_id: 103,
    group_kind: 'activity',
    activity_title: 'Debate Cup',
    is_recent_activity_group: true,
    can_post_notice: true,
    ineligible_reason: null,
    assistant_enabled: true,
    member_count: 36,
};

export const V3_LAUNCH_GROUP_SKIPPED_DEBATE_SOCIETY: ProposalHydratedGroupResponse = {
    group_id: '55555555-6666-4777-8888-444444444444',
    conversation_id: 'g-debate-society',
    name: 'Debate Society',
    activity_id: null,
    group_kind: 'org',
    activity_title: null,
    is_recent_activity_group: false,
    can_post_notice: false,
    ineligible_reason: 'not_group_leader',
    assistant_enabled: true,
    member_count: 58,
};

export const V3_LAUNCH_ORG_GROUPS: ProposalHydratedGroupResponse[] = [
    V3_LAUNCH_ORG_GROUP_CESS,
    V3_LAUNCH_ORG_GROUP_TECH,
];

export const V3_LAUNCH_ACTIVITY_GROUPS: ProposalHydratedGroupResponse[] = [
    V3_LAUNCH_ACTIVITY_GROUP_CODE_SPRINT,
    V3_LAUNCH_ACTIVITY_GROUP_FINALS,
    V3_LAUNCH_ACTIVITY_GROUP_DEBATE_CUP,
];

export const V3_LAUNCH_ELIGIBLE_GROUPS: ProposalHydratedGroupResponse[] = [
    ...V3_LAUNCH_ORG_GROUPS,
    ...V3_LAUNCH_ACTIVITY_GROUPS,
];

export const V3_LAUNCH_HYDRATED_GROUPS: ProposalHydratedGroupResponse[] = [
    ...V3_LAUNCH_ELIGIBLE_GROUPS,
    V3_LAUNCH_GROUP_SKIPPED_DEBATE_SOCIETY,
];

export const V3_LAUNCH_ELIGIBLE_CONVERSATION_IDS: string[] =
    V3_LAUNCH_ELIGIBLE_GROUPS.map((group) => group.conversation_id);

export interface DebateLaunchOptions {
    proposalId?: string;
    conversationId?: string;
    revision?: number;
    allowedVariants?: Array<'publish' | 'draft' | 'execute'>;
    preferredVariant?: 'publish' | 'draft' | 'execute';
    publishBlockers?: string[];
    origin?: 'self' | 'member_request';
    requestedByUserId?: string;
    requestedByName?: string;
    requestReason?: string;
}

function pad2(value: number): string {
    return `${value}`.padStart(2, '0');
}

function shanghaiDateString(now: Date, addDays: number): string {
    const shifted = new Date(now.getTime() + 8 * 3_600_000 + addDays * 86_400_000);
    return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(
        shifted.getUTCDate(),
    )}`;
}

function shanghaiUtcIso(
    dateStr: string,
    hour: number,
    minute = 0,
    second = 0,
): string {
    const parts = dateStr.split('-').map((part) => Number(part));
    const year = parts[0] ?? 2026;
    const month = parts[1] ?? 1;
    const day = parts[2] ?? 1;
    return new Date(
        Date.UTC(year, month - 1, day, hour - 8, minute, second, 0),
    ).toISOString();
}

function isoOffset(now: Date, deltaMs: number): string {
    return new Date(now.getTime() + deltaMs).toISOString();
}

export function emptyLaunchExecutionResult(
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
        created_role_activity_ids: [],
        applied_overrides: null,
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

function debateLaunchAction(now: Date): Record<string, unknown> {
    const sessionOneDate = shanghaiDateString(now, 5);
    const sessionTwoDate = shanghaiDateString(now, 6);
    const registrationOpen = isoOffset(now, 60 * 60_000);
    const registrationClose = shanghaiUtcIso(shanghaiDateString(now, 3), 23, 59);
    return {
        type: 'create_activity_bundle',
        title: 'Debate Competition',
        activity_type: 'COMPETITION',
        category: 'Academic',
        description:
            'Campus-wide team debate. Teams of four argue current-affairs motions in two preliminary rounds and a grand final. Open to all departments.',
        entry_mode: 'REGISTERED',
        registration_mode: 'TEAM',
        role_label: 'Debaters',
        team_size_min: 4,
        team_size_max: 4,
        max_teams: 8,
        max_waitlisted_teams: 2,
        team_grace_seconds: 900,
        max_participants: 32,
        has_waitlist: false,
        publish_children: true,
        requires_approval: false,
        priority_departments: ['CST', 'AI', 'IET'],
        priority_academic_levels: ['YEAR_1', 'YEAR_2', 'YEAR_3', 'YEAR_4'],
        registration_open: registrationOpen,
        registration_close: registrationClose,
        questionnaire_questions: [],
        reviewer_emails: [],
        create_group: true,
        related_roles: [
            {
                role_label: 'Audience',
                title: 'Audience · Debate Competition',
                description:
                    'Open to all students. Watch the preliminary rounds and grand final from the auditorium gallery.',
                entry_mode: 'REGISTERED',
                registration_mode: 'INDIVIDUAL',
                max_participants: 60,
                has_waitlist: true,
                waitlist_max: 20,
                eligible_session_numbers: [1, 2],
                requires_approval: false,
                priority_departments: [],
                priority_academic_levels: [],
            },
        ],
        post_publish_notice: {
            conversation_ids: [...V3_LAUNCH_ELIGIBLE_CONVERSATION_IDS],
            title: 'Debate Competition — registration is open',
            text: '**Debate Competition** registrations are open!\n\n- Teams of 4 · 8 teams (2 waitlisted teams)\n- Audience seats: 60 + 20 waitlist\n- Rounds on two evenings in the Student Center Auditorium\n\nCaptain registers the team before the close date.',
            save_as_knowledge: true,
            knowledge_topic: 'Debate Competition',
            knowledge_statement:
                'Debate Competition runs in the Student Center Auditorium with teams of four and a 60-seat audience.',
            include_created_group: true,
        },
        sessions: [
            {
                session_date: sessionOneDate,
                start_time: shanghaiUtcIso(sessionOneDate, 17, 0),
                end_time: shanghaiUtcIso(sessionOneDate, 20, 0),
                location: 'Student Center Auditorium',
            },
            {
                session_date: sessionTwoDate,
                start_time: shanghaiUtcIso(sessionTwoDate, 17, 0),
                end_time: shanghaiUtcIso(sessionTwoDate, 20, 0),
                location: 'Student Center Auditorium',
            },
        ],
        overridden_fields: [],
        highlighted_fields: [],
    };
}

export function buildDebateLaunchProposal(
    now: Date,
    options: DebateLaunchOptions = {},
): ProposalDetailResponse {
    const created = isoOffset(now, -45 * 60_000);
    return {
        proposal_id: options.proposalId ?? 'mock-prop-debate-launch-1',
        conversation_id: options.conversationId ?? V3_LAUNCH_PA_CONVERSATION_ID,
        org_id: V3_LAUNCH_ORG_ID,
        org_name: V3_LAUNCH_ORG_NAME,
        revision: options.revision ?? 1,
        status: 'pending_approval',
        kind: 'create_activity_bundle',
        title: 'Create Debate Competition',
        summary:
            '2 roles · Debaters (8×4 Teams) + Audience (60 + 20 WL) · 📢 5 groups',
        cloned_from: null,
        changes_from_previous: [],
        allowed_variants: options.allowedVariants ?? ['publish', 'draft'],
        preferred_variant: options.preferredVariant ?? 'publish',
        publish_blockers: options.publishBlockers ?? [],
        warnings: [],
        expires_at: isoOffset(now, 24 * 3_600_000),
        created_at: created,
        updated_at: created,
        actions: [debateLaunchAction(now) as unknown as ProposalDetailResponse['actions'][number]],
        hydrated_entities: {
            activities: [{ id: 106, title: 'Debate Competition', status: 'DRAFT' }],
            sessions: [],
            students: [],
            groups: V3_LAUNCH_HYDRATED_GROUPS,
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
        },
        decision: null,
        execution_result: null,
        error: null,
        missing_powers: [],
        ...(options.origin !== undefined ? { origin: options.origin } : {}),
        ...(options.requestedByUserId !== undefined
            ? { requested_by_user_id: options.requestedByUserId }
            : {}),
        ...(options.requestedByName !== undefined
            ? { requested_by_name: options.requestedByName }
            : {}),
        ...(options.requestReason !== undefined ? { request_reason: options.requestReason } : {}),
    };
}

export function buildDebateDrafterLaunchProposal(
    now: Date,
    proposalId = 'mock-prop-drafter-debate-launch-1',
): ProposalDetailResponse {
    return buildDebateLaunchProposal(now, {
        proposalId,
        conversationId: V3_LAUNCH_DRAFTER_CONVERSATION_ID,
        allowedVariants: ['draft', 'execute'],
        preferredVariant: 'draft',
        publishBlockers: [
            'Missing activity.publish permission.',
            'Missing group_notice.send permission.',
        ],
    });
}

export function buildInboundDebateLaunchRequestProposal(
    now: Date,
    proposalId = 'mock-prop-member-req-debate-launch-1',
): ProposalDetailResponse {
    const base = buildDebateLaunchProposal(now, {
        proposalId,
        conversationId: V3_LAUNCH_PA_CONVERSATION_ID,
        allowedVariants: ['publish', 'draft'],
        preferredVariant: 'publish',
        origin: 'member_request',
        requestedByUserId: 'u-krishna',
        requestedByName: 'Krishna Roy',
        requestReason:
            'Please publish Debate Competition and announce it to the 5 eligible groups.',
    });
    return {
        ...base,
        warnings: [],
    };
}

export function buildDebatePartialLaunchProposal(
    now: Date,
    proposalId = 'mock-prop-debate-launch-partial-1',
): ProposalDetailResponse {
    return buildDebateLaunchProposal(now, {
        proposalId,
        conversationId: V3_LAUNCH_PA_CONVERSATION_ID,
    });
}

export function buildDebateLaunchRevision(
    now: Date,
    base: ProposalDetailResponse,
    promptText: string,
): ProposalDetailResponse {
    const clone = JSON.parse(JSON.stringify(base)) as ProposalDetailResponse;
    const changes: string[] = [];
    const action = (clone.actions[0] ?? {}) as Record<string, unknown>;
    const relatedRoles = Array.isArray(action.related_roles)
        ? (action.related_roles as Array<Record<string, unknown>>)
        : [];
    const audience = relatedRoles.find(
        (role) => typeof role.role_label === 'string' && /audience/i.test(role.role_label),
    );

    const seatMatch = /audience[^0-9]{0,20}(\d{1,4})\s*seats?/i.exec(promptText) ||
        /(\d{1,4})\s*seats?[^.]{0,30}audience/i.exec(promptText);
    if (audience && seatMatch) {
        const nextSeats = Number(seatMatch[1]);
        const previousSeats =
            typeof audience.max_participants === 'number' ? audience.max_participants : 0;
        if (Number.isSafeInteger(nextSeats) && nextSeats > 0 && nextSeats !== previousSeats) {
            audience.max_participants = nextSeats;
            changes.push(`Audience capacity: ${previousSeats} → ${nextSeats} seats`);
        }
    }

    if (/audience[^.]{0,30}walk[- ]?in/i.test(promptText)) {
        if (audience && audience.entry_mode !== 'WALK_IN') {
            audience.entry_mode = 'WALK_IN';
            changes.push('Audience entry mode: Registered → Walk-in');
        }
    }

    if (/remove\s+(?:the\s+)?tech\s+team|exclude\s+(?:the\s+)?tech\s+team/i.test(promptText)) {
        const notice = action.post_publish_notice as Record<string, unknown> | undefined;
        const ids = Array.isArray(notice?.conversation_ids)
            ? (notice!.conversation_ids as string[]).filter((id) => id !== 'g-tech')
            : [];
        if (notice && ids.length !== (notice.conversation_ids as string[]).length) {
            notice.conversation_ids = ids;
            changes.push('Notice groups: Tech Team removed');
        }
    }

    if (/add\s+(?:the\s+)?tech\s+team|include\s+(?:the\s+)?tech\s+team/i.test(promptText)) {
        const notice = action.post_publish_notice as Record<string, unknown> | undefined;
        const ids = Array.isArray(notice?.conversation_ids)
            ? (notice!.conversation_ids as string[])
            : [];
        if (notice && !ids.includes('g-tech')) {
            notice.conversation_ids = [...ids, 'g-tech'];
            changes.push('Notice groups: Tech Team added');
        }
    }

    if (/turn off (?:the )?announcement|skip (?:the )?announcement|no notice/i.test(promptText)) {
        const notice = action.post_publish_notice as Record<string, unknown> | undefined;
        if (notice) {
            delete action.post_publish_notice;
            changes.push('Launch announcement: removed');
        }
    }

    action.overridden_fields = changes.length > 0 ? ['related_roles', 'post_publish_notice'] : [];
    action.highlighted_fields = changes.length > 0 ? ['related_roles', 'post_publish_notice'] : [];
    clone.revision = base.revision + 1;
    clone.status = 'pending_approval';
    clone.decision = null;
    clone.execution_result = null;
    clone.changes_from_previous =
        changes.length > 0 ? changes : ['Audience role details reviewed'];
    clone.title = base.title;
    clone.summary = base.summary;
    clone.updated_at = isoOffset(now, 0);
    clone.created_at = base.created_at;
    clone.expires_at = isoOffset(now, 24 * 3_600_000);
    return clone;
}

export function buildDebateLaunchScheduleProposal(
    now: Date,
    proposalId = 'mock-prop-schedule-debate-1',
): ProposalDetailResponse {
    const created = isoOffset(now, -3_600_000);
    const launchDate = shanghaiDateString(now, 2);
    const closeDate = shanghaiDateString(now, 3);
    const publishRunAt = shanghaiUtcIso(launchDate, 10, 0);
    const sessionDate = shanghaiDateString(now, 5);
    const sessionStart = shanghaiUtcIso(sessionDate, 17, 0);
    const sessionEnd = shanghaiUtcIso(sessionDate, 20, 0);
    const closeReminderAt = shanghaiUtcIso(closeDate, 23, 59);
    const checkinRunAt = shanghaiUtcIso(sessionDate, 16, 45);
    const checkinCloseAt = shanghaiUtcIso(sessionDate, 18, 0);
    const hydratedSession: ProposalHydratedSessionResponse = {
        id: 601,
        activity_id: 106,
        session_number: 1,
        session_date: sessionDate,
        start_time: sessionStart,
        end_time: sessionEnd,
        location: 'Student Center Auditorium',
    };
    const hydratedActivities = [
        { id: 106, title: 'Debate Competition', status: 'DRAFT' },
        { id: 101, title: 'Code Sprint 2026', status: 'PUBLISHED' },
    ];
    return {
        proposal_id: proposalId,
        conversation_id: V3_LAUNCH_PA_CONVERSATION_ID,
        org_id: V3_LAUNCH_ORG_ID,
        org_name: V3_LAUNCH_ORG_NAME,
        revision: 1,
        status: 'pending_approval',
        kind: 'schedule_action',
        title: 'Schedule Debate Competition launch',
        summary: '4 scheduled actions · Publish → Announce → Reminder → Check-in',
        cloned_from: null,
        changes_from_previous: [],
        allowed_variants: ['execute'],
        preferred_variant: 'execute',
        publish_blockers: [],
        warnings: [],
        expires_at: isoOffset(now, 24 * 3_600_000),
        created_at: created,
        updated_at: created,
        actions: [
            {
                type: 'schedule_action',
                step_ref: 'publish_debate',
                title: 'Publish Debate Competition',
                trigger: {
                    type: 'at_time',
                    run_at: publishRunAt,
                } satisfies ScheduleTriggerWire,
                action: {
                    type: 'publish_activity',
                    activity_id: 106,
                    expected_version: 'act-debate-106',
                    create_group: true,
                },
                stale_policy: 'pause_on_change',
            },
            {
                type: 'schedule_action',
                step_ref: 'announce_debate',
                title: 'Announce Debate Competition',
                trigger: {
                    type: 'after_schedule',
                    depends_on_ref: 'publish_debate',
                    delay_minutes: 0,
                } satisfies ScheduleTriggerWire,
                action: {
                    type: 'post_group_notice',
                    conversation_ids: [...V3_LAUNCH_ELIGIBLE_CONVERSATION_IDS],
                    include_parent_created_group: true,
                    title: 'Debate Competition is open',
                    text: 'Registration is open for Debate Competition — teams of 4, 8 teams, 60 audience seats with a 20-seat waitlist.',
                    save_as_knowledge: true,
                    knowledge_topic: 'Debate Competition',
                    knowledge_statement:
                        'Debate Competition runs in the Student Center Auditorium.',
                    linked_activity_id: 106,
                    expected_facts_version: 'facts-debate-106',
                },
                stale_policy: 'pause_on_change',
            },
            {
                type: 'schedule_action',
                step_ref: 'close_reminder',
                title: 'Remind groups 24h before close',
                trigger: {
                    type: 'relative_to_event',
                    activity_id: 106,
                    anchor: 'registration_close',
                    offset_minutes: -1440,
                    expected_resolved_run_at: closeReminderAt,
                } satisfies ScheduleTriggerWire,
                action: {
                    type: 'post_group_notice',
                    conversation_ids: [...V3_LAUNCH_ELIGIBLE_CONVERSATION_IDS],
                    linked_activity_id: 106,
                    expected_facts_version: 'facts-debate-106',
                    title: 'Last day to register for Debate Competition',
                    text: 'Team registration closes tonight at 23:59. Finish your roster before the deadline.',
                    save_as_knowledge: false,
                },
                stale_policy: 'pause_on_change',
            },
            {
                type: 'schedule_action',
                step_ref: 'open_checkin',
                title: 'Open check-in 15m before start',
                trigger: {
                    type: 'relative_to_event',
                    activity_id: 106,
                    session_id: 601,
                    anchor: 'session_start',
                    offset_minutes: -15,
                    expected_resolved_run_at: checkinRunAt,
                } satisfies ScheduleTriggerWire,
                action: {
                    type: 'create_attendance_window',
                    activity_id: 106,
                    session_id: 601,
                    attendance_mode: 'STATIC_QR',
                    is_live: false,
                    opens_at: checkinRunAt,
                    closes_at: checkinCloseAt,
                },
                stale_policy: 'pause_on_change',
            },
        ],
        hydrated_entities: {
            activities: hydratedActivities,
            sessions: [hydratedSession],
            students: [],
            groups: V3_LAUNCH_HYDRATED_GROUPS,
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
            scheduled_actions: [],
        },
        decision: null,
        execution_result: null,
        error: null,
        missing_powers: [],
    };
}

export function buildDebateBrainstormReply(): Extract<
    PersonalAssistantMessage,
    { kind: 'reply' }
> {
    return {
        kind: 'reply',
        headline: 'Brainstorm · Debate Competition',
        body:
            'Here is a clean outline we can shape before building the launch card:\n\n' +
            '**Format** — 8 teams of 4 debaters, two preliminary rounds and a grand final.\n\n' +
            '**Audience** — 60 seats with a 20-seat waitlist.\n\n' +
            '**Schedule** — two evenings, 17:00–20:00, Student Center Auditorium.\n\n' +
            '**Launch** — publish the host activity and Audience role together, then announce to 2 org groups and 3 recent activity groups.\n\n' +
            'Nothing is created yet. Pick a next step below when the outline looks right.',
        suggestions: [
            {
                label: '✨ Build Launch Card',
                message:
                    'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
            },
            {
                label: '👥 Add 60-seat Audience role',
                message:
                    'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
            },
            {
                label: '📢 Draft org notice too',
                message:
                    'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
            },
        ],
    };
}

export function debateLaunchFollowUpSuggestions(): string[] {
    return [
        '⏰ Remind groups 24h before close',
        '📋 Open check-in 15m before start',
    ];
}

export function v3LaunchSeedProposals(
    now: Date,
): Record<string, ProposalDetailResponse> {
    const fixtures: ProposalDetailResponse[] = [
        buildDebateLaunchProposal(now),
        buildDebatePartialLaunchProposal(now),
        buildDebateDrafterLaunchProposal(now),
        buildDebateLaunchScheduleProposal(now),
        buildInboundDebateLaunchRequestProposal(now),
    ];
    const out: Record<string, ProposalDetailResponse> = {};
    for (const item of fixtures) {
        out[item.proposal_id] = item;
    }
    return out;
}
