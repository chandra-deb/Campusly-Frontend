import type {
    HydratedScheduledActionResponse,
    ProposalDetailResponse,
    ProposalExecutionResultResponse,
    ProposalHydratedGroupResponse,
    ProposalHydratedSessionResponse,
    ScheduleTriggerWire,
    ScheduledActionResponse,
    ScheduledActionStatus,
} from '../../models/chat.models';
import type { PersonalAssistantMessage } from '../../models/chat.types';
import { formatShanghaiScheduleLabel } from '../../utils/scheduled-actions';

export const V3_S1_ORG_ID = 12;
export const V3_S1_ORG_NAME = 'CESS';
export const V3_S1_PA_CONVERSATION_ID = 'dm-personal-assistant';

export const V3_S1_GROUP_CESS: ProposalHydratedGroupResponse = {
    group_id: '55555555-6666-4777-8888-999999999999',
    conversation_id: 'g-cess',
    name: 'CESS Members',
    activity_id: null,
    assistant_enabled: true,
    member_count: 209,
};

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

interface ProposalFixtureInput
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

function proposalFixture(now: Date, input: ProposalFixtureInput): ProposalDetailResponse {
    const created = input.created_at ?? isoOffset(now, -3_600_000);
    return {
        proposal_id: input.proposal_id,
        conversation_id: input.conversation_id ?? V3_S1_PA_CONVERSATION_ID,
        org_id: V3_S1_ORG_ID,
        org_name: V3_S1_ORG_NAME,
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
        expires_at: input.expires_at ?? isoOffset(now, 24 * 3_600_000),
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

export function buildChainedLaunchScheduleProposal(
    now: Date,
    proposalId = 'mock-prop-schedule-launch-1',
): ProposalDetailResponse {
    const launchDate = shanghaiDateString(now, 2);
    const reminderDate = shanghaiDateString(now, 1);
    const publishRunAt = shanghaiUtcIso(launchDate, 10, 0);
    const resolvedReminderRunAt = shanghaiUtcIso(reminderDate, 14, 0);
    const sessionStart = shanghaiUtcIso(launchDate, 14, 0);
    const sessionEnd = shanghaiUtcIso(launchDate, 16, 0);
    const hydratedSession: ProposalHydratedSessionResponse = {
        id: 501,
        activity_id: 101,
        session_number: 1,
        session_date: launchDate,
        start_time: sessionStart,
        end_time: sessionEnd,
        location: 'Innovation Hall B201',
    };
    return proposalFixture(now, {
        proposal_id: proposalId,
        kind: 'schedule_action',
        title: 'Schedule Python Workshop launch',
        summary: '3 scheduled actions · Publish → Notice → Reminder',
        hydrated_entities: {
            activities: [
                { id: 105, title: 'Python Workshop', status: 'DRAFT' },
                { id: 101, title: 'Code Sprint 2026', status: 'PUBLISHED' },
            ],
            sessions: [hydratedSession],
            students: [],
            groups: [V3_S1_GROUP_CESS],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
            scheduled_actions: [],
        },
        actions: [
            {
                type: 'schedule_action',
                step_ref: 'publish_workshop',
                title: 'Publish Python Workshop',
                trigger: {
                    type: 'at_time',
                    run_at: publishRunAt,
                } satisfies ScheduleTriggerWire,
                action: {
                    type: 'publish_activity',
                    activity_id: 105,
                    expected_version: 'act-1234567890abcdef',
                    create_group: true,
                },
                stale_policy: 'pause_on_change',
            },
            {
                type: 'schedule_action',
                step_ref: 'announce_workshop',
                title: 'Announce Python Workshop',
                trigger: {
                    type: 'after_schedule',
                    depends_on_ref: 'publish_workshop',
                    delay_minutes: 0,
                } satisfies ScheduleTriggerWire,
                action: {
                    type: 'post_group_notice',
                    conversation_ids: [V3_S1_GROUP_CESS.conversation_id],
                    include_parent_created_group: true,
                    title: 'Python Workshop is open',
                    text: 'Registration is now open for the Python Workshop in Innovation Hall B201. Bring a laptop with Python 3.12 installed.',
                    save_as_knowledge: true,
                    knowledge_topic: 'Python Workshop',
                    knowledge_statement: 'Python Workshop meets in Innovation Hall B201.',
                    linked_activity_id: 105,
                    expected_facts_version: 'facts-1234567890abcdef',
                },
                stale_policy: 'pause_on_change',
            },
            {
                type: 'schedule_action',
                step_ref: 'remind_session',
                title: 'Remind about Session 1',
                trigger: {
                    type: 'relative_to_event',
                    activity_id: 101,
                    session_id: 501,
                    anchor: 'session_start',
                    offset_minutes: -1440,
                    expected_resolved_run_at: resolvedReminderRunAt,
                } satisfies ScheduleTriggerWire,
                action: {
                    type: 'post_group_notice',
                    conversation_ids: [V3_S1_GROUP_CESS.conversation_id],
                    linked_activity_id: 101,
                    expected_facts_version: 'facts-abcdef1234567890',
                    title: 'Code Sprint Session 1 starts tomorrow',
                    text: 'Innovation Hall B201 at 14:00 — bring your laptop.',
                    save_as_knowledge: false,
                },
                stale_policy: 'pause_on_change',
            },
        ],
    });
}

function scheduledRow(
    now: Date,
    input: Partial<ScheduledActionResponse> &
        Pick<
            ScheduledActionResponse,
            | 'id'
            | 'title'
            | 'action_type'
            | 'trigger_type'
            | 'status'
            | 'action_payload'
        >,
): ScheduledActionResponse {
    const runAt = input.run_at ?? null;
    const computedLabel = runAt ? formatShanghaiScheduleLabel(runAt) : null;
    const label =
        input.run_at_local_label !== undefined
            ? input.run_at_local_label
            : computedLabel;
    const created = input.created_at ?? isoOffset(now, -2 * 3_600_000);
    return {
        id: input.id,
        org_id: input.org_id ?? V3_S1_ORG_ID,
        org_name: input.org_name ?? V3_S1_ORG_NAME,
        title: input.title,
        edit_rev: input.edit_rev ?? 1,
        action_type: input.action_type,
        action_payload: input.action_payload,
        trigger_type: input.trigger_type,
        run_at: runAt,
        run_at_local_label: label,
        display_timezone: 'Asia/Shanghai',
        linked_activity_id: input.linked_activity_id ?? null,
        linked_activity_title: input.linked_activity_title ?? null,
        linked_session_id: input.linked_session_id ?? null,
        relative_anchor: input.relative_anchor ?? null,
        offset_minutes: input.offset_minutes ?? null,
        depends_on_schedule_id: input.depends_on_schedule_id ?? null,
        depends_on_title: input.depends_on_title ?? null,
        delay_minutes: input.delay_minutes ?? 0,
        stale_policy: input.stale_policy ?? 'pause_on_change',
        status: input.status,
        pause_reason: input.pause_reason ?? null,
        attempts: input.attempts ?? 0,
        max_attempts: input.max_attempts ?? 4,
        execution_result: input.execution_result ?? null,
        error_code: input.error_code ?? null,
        error_message: input.error_message ?? null,
        executed_at: input.executed_at ?? null,
        cancelled_at: input.cancelled_at ?? null,
        created_at: created,
        events: input.events ?? [],
    };
}

export function buildScheduledActionFixtures(now: Date): ScheduledActionResponse[] {
    const futurePublishAt = shanghaiUtcIso(shanghaiDateString(now, 2), 10, 0);
    const futureReminderAt = shanghaiUtcIso(shanghaiDateString(now, 1), 14, 0);
    const pastSuccessAt = shanghaiUtcIso(shanghaiDateString(now, -1), 9, 0);
    const pastFailureAt = shanghaiUtcIso(shanghaiDateString(now, -2), 10, 0);

    const pendingPublish = scheduledRow(now, {
        id: 'sa-pending-publish',
        title: 'Publish Python Workshop',
        edit_rev: 3,
        action_type: 'publish_activity',
        action_payload: {
            type: 'publish_activity',
            activity_id: 105,
            expected_version: 'act-1234567890abcdef',
            create_group: true,
        },
        trigger_type: 'at_time',
        run_at: futurePublishAt,
        linked_activity_id: 105,
        linked_activity_title: 'Python Workshop',
        status: 'pending',
        created_at: isoOffset(now, -3 * 3_600_000),
    });

    const waitingNotice = scheduledRow(now, {
        id: 'sa-waiting-notice',
        title: 'Announce Python Workshop in CESS Members',
        edit_rev: 1,
        action_type: 'post_group_notice',
        action_payload: {
            type: 'post_group_notice',
            conversation_ids: [V3_S1_GROUP_CESS.conversation_id],
            include_parent_created_group: true,
            linked_activity_id: 105,
            expected_facts_version: 'facts-1234567890abcdef',
            title: 'Python Workshop is open',
            text: 'Registration is now open for Python Workshop in Innovation Hall B201.',
            save_as_knowledge: true,
            knowledge_topic: 'Python Workshop',
        },
        trigger_type: 'after_schedule',
        run_at: null,
        linked_activity_id: 105,
        linked_activity_title: 'Python Workshop',
        depends_on_schedule_id: pendingPublish.id,
        depends_on_title: pendingPublish.title,
        delay_minutes: 0,
        status: 'waiting_parent',
        created_at: isoOffset(now, -3 * 3_600_000 + 1000),
    });

    const pausedReminder = scheduledRow(now, {
        id: 'sa-paused-reminder',
        title: 'Remind CESS Members about Code Sprint',
        edit_rev: 2,
        action_type: 'post_group_notice',
        action_payload: {
            type: 'post_group_notice',
            conversation_ids: [V3_S1_GROUP_CESS.conversation_id],
            linked_activity_id: 101,
            expected_facts_version: 'facts-1111111111111111',
            title: 'Code Sprint venue reminder',
            text: 'Code Sprint meets in Innovation Hall B201. Bring a laptop with Python 3.12 installed.',
            save_as_knowledge: false,
        },
        trigger_type: 'relative_to_event',
        run_at: futureReminderAt,
        linked_activity_id: 101,
        linked_activity_title: 'Code Sprint 2026',
        relative_anchor: 'activity_start',
        offset_minutes: -1440,
        status: 'paused_stale',
        pause_reason: 'activity_facts_changed',
        attempts: 1,
        created_at: isoOffset(now, -5 * 3_600_000),
        events: [
            {
                id: 'sae-paused-reminder-1',
                event_type: 'paused_stale',
                edit_rev: 2,
                from_status: 'pending',
                to_status: 'paused_stale',
                detail: { pause_reason: 'activity_facts_changed' },
                created_at: isoOffset(now, -30 * 60_000),
            },
        ],
    });

    const succeededNotice = scheduledRow(now, {
        id: 'sa-succeeded-notice',
        title: 'Send venue notice to 3 CESS groups',
        edit_rev: 1,
        action_type: 'post_group_notice',
        action_payload: {
            type: 'post_group_notice',
            conversation_ids: ['g-cess', 'g-code-sprint', 'g-finals'],
            title: 'Venue notice',
            text: 'Code Sprint meets in Innovation Hall B201.',
            save_as_knowledge: false,
        },
        trigger_type: 'at_time',
        run_at: pastSuccessAt,
        status: 'succeeded',
        attempts: 1,
        executed_at: pastSuccessAt,
        created_at: isoOffset(now, -26 * 3_600_000),
        execution_result: emptyExecutionResult(
            'Delivered to 2/3 groups · 1 failed.',
            {
                delivered_groups: [
                    {
                        group_id: 'g-cess',
                        conversation_id: 'g-cess',
                        name: 'CESS Members',
                        message_id: 'mock-notice-delivered-1',
                        seq: 301,
                        knowledge_saved: null,
                        knowledge_item_id: null,
                        knowledge_error: null,
                    },
                    {
                        group_id: 'g-code-sprint',
                        conversation_id: 'g-code-sprint',
                        name: 'Code Sprint 2026',
                        message_id: 'mock-notice-delivered-2',
                        seq: 302,
                        knowledge_saved: null,
                        knowledge_item_id: null,
                        knowledge_error: null,
                    },
                ],
                failed_groups: [
                    {
                        group_id: 'g-finals',
                        conversation_id: 'g-finals',
                        name: 'Code Sprint Finals',
                        error_code: 'messaging_unavailable',
                        error: 'Group unavailable — could not deliver notice',
                    },
                ],
            },
        ),
    });

    const failedPublish = scheduledRow(now, {
        id: 'sa-failed-publish',
        title: 'Publish Robotics Workshop',
        edit_rev: 1,
        action_type: 'publish_activity',
        action_payload: {
            type: 'publish_activity',
            activity_id: 104,
            expected_version: 'act-robotics-104',
            create_group: true,
        },
        trigger_type: 'at_time',
        run_at: pastFailureAt,
        linked_activity_id: 104,
        linked_activity_title: 'Robotics Workshop',
        status: 'failed',
        attempts: 1,
        executed_at: pastFailureAt,
        error_code: 'permission_denied',
        error_message: 'Your organizer permission was removed before this action could run.',
        created_at: isoOffset(now, -50 * 3_600_000),
    });

    return [
        pendingPublish,
        waitingNotice,
        pausedReminder,
        succeededNotice,
        failedPublish,
    ];
}

export function v3S1SeedScheduledActions(
    now: Date,
): Record<string, ScheduledActionResponse> {
    const out: Record<string, ScheduledActionResponse> = {};
    for (const item of buildScheduledActionFixtures(now)) {
        out[item.id] = item;
    }
    return out;
}

function hydratedScheduledPreview(
    item: ScheduledActionResponse,
): HydratedScheduledActionResponse {
    return {
        id: item.id,
        title: item.title,
        edit_rev: item.edit_rev,
        action_type: item.action_type,
        status: item.status,
        trigger_type: item.trigger_type,
        run_at: item.run_at,
        run_at_local_label: item.run_at_local_label,
        linked_activity_id: item.linked_activity_id ?? null,
        pause_reason: item.pause_reason ?? null,
    };
}

export function buildRescheduleScheduledActionProposal(
    now: Date,
    proposalId = 'mock-prop-reschedule-1',
): ProposalDetailResponse {
    const fixtures = buildScheduledActionFixtures(now);
    const target = fixtures[0]!;
    const newRunAt = shanghaiUtcIso(shanghaiDateString(now, 3), 11, 30);
    return proposalFixture(now, {
        proposal_id: proposalId,
        kind: 'reschedule_scheduled_action',
        title: 'Reschedule Publish Python Workshop',
        summary: `${target.title} · ${formatShanghaiScheduleLabel(newRunAt)}`,
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
            scheduled_actions: [hydratedScheduledPreview(target)],
        },
        actions: [
            {
                type: 'reschedule_scheduled_action',
                scheduled_action_id: target.id,
                expected_edit_rev: target.edit_rev,
                trigger: {
                    type: 'at_time',
                    run_at: newRunAt,
                } satisfies ScheduleTriggerWire,
            },
        ],
    });
}

export function buildCancelScheduledActionProposal(
    now: Date,
    proposalId = 'mock-prop-cancel-1',
): ProposalDetailResponse {
    const fixtures = buildScheduledActionFixtures(now);
    const target = fixtures[0]!;
    return proposalFixture(now, {
        proposal_id: proposalId,
        kind: 'cancel_scheduled_action',
        title: 'Cancel Publish Python Workshop',
        summary: `${target.title} · Waiting chained steps cancel too`,
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
            scheduled_actions: [hydratedScheduledPreview(target)],
        },
        actions: [
            {
                type: 'cancel_scheduled_action',
                scheduled_action_id: target.id,
                expected_edit_rev: target.edit_rev,
            },
        ],
    });
}

export function buildResumeScheduledActionProposal(
    now: Date,
    proposalId = 'mock-prop-resume-1',
): ProposalDetailResponse {
    const fixtures = buildScheduledActionFixtures(now);
    const target = fixtures[2]!;
    const newRunAt = shanghaiUtcIso(shanghaiDateString(now, 1), 16, 0);
    return proposalFixture(now, {
        proposal_id: proposalId,
        kind: 'resume_scheduled_action',
        title: 'Resume paused Code Sprint reminder',
        summary: `${target.title} · Review notice text and resume`,
        hydrated_entities: {
            activities: [],
            sessions: [],
            students: [],
            groups: [V3_S1_GROUP_CESS],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
            scheduled_actions: [hydratedScheduledPreview(target)],
        },
        actions: [
            {
                type: 'resume_scheduled_action',
                scheduled_action_id: target.id,
                expected_edit_rev: target.edit_rev,
                trigger: {
                    type: 'at_time',
                    run_at: newRunAt,
                } satisfies ScheduleTriggerWire,
                updated_notice_title: 'Code Sprint venue reminder (updated)',
                updated_notice_text:
                    'Code Sprint now meets in Innovation Hall B201. Bring a laptop with Python 3.12 installed.',
            },
        ],
    });
}

export function buildMemberScheduleRequestProposal(
    now: Date,
    options: { proposalId?: string; inner?: 'publish_activity' | 'post_group_notice' } = {},
): ProposalDetailResponse {
    const inner = options.inner ?? 'publish_activity';
    const runAt = shanghaiUtcIso(shanghaiDateString(now, 2), 10, 0);
    const requestedAction =
        inner === 'publish_activity'
            ? {
                  type: 'schedule_action',
                  title: 'Publish Python Workshop',
                  trigger: { type: 'at_time', run_at: runAt },
                  action: {
                      type: 'publish_activity',
                      activity_id: 105,
                      expected_version: 'act-1234567890abcdef',
                      create_group: true,
                  },
              }
            : {
                  type: 'schedule_action',
                  title: 'Schedule Python Workshop notice',
                  trigger: { type: 'at_time', run_at: runAt },
                  action: {
                      type: 'post_group_notice',
                      conversation_ids: [V3_S1_GROUP_CESS.conversation_id],
                      include_parent_created_group: true,
                      title: 'Python Workshop is open',
                      text: 'Registration is now open for the Python Workshop.',
                      save_as_knowledge: true,
                      knowledge_topic: 'Python Workshop',
                  },
              };
    const proposalId =
        options.proposalId ??
        (inner === 'publish_activity'
            ? 'mock-prop-member-req-schedule-publish-1'
            : 'mock-prop-member-req-schedule-notice-1');
    return proposalFixture(now, {
        proposal_id: proposalId,
        kind: 'submit_president_request',
        title:
            inner === 'publish_activity'
                ? 'Ask President to schedule publishing Python Workshop'
                : 'Ask President to schedule a Python Workshop notice',
        summary: 'Scheduled action · Send to Organization President',
        hydrated_entities: {
            activities: [{ id: 105, title: 'Python Workshop', status: 'DRAFT' }],
            sessions: [],
            students: [],
            groups: [V3_S1_GROUP_CESS],
            escalations: [],
            knowledge_items: [],
            org_members: [],
            presets: [],
            scheduled_actions: [],
        },
        actions: [
            {
                type: 'submit_president_request',
                reason:
                    inner === 'publish_activity'
                        ? 'Please schedule publishing Python Workshop on Monday morning.'
                        : 'Please schedule the Python Workshop notice for CESS Members.',
                requested_action: requestedAction,
            },
        ],
    });
}

export function buildScheduledAlertReply(): Extract<
    PersonalAssistantMessage,
    { kind: 'reply' }
> {
    return {
        kind: 'reply',
        headline: 'Scheduled reminder paused',
        body: 'Activity venue or schedule changed — review notice text before sending.',
        scheduledActionId: 'sa-paused-reminder',
        suggestions: [],
    };
}

export function v3S1SeedProposals(now: Date): Record<string, ProposalDetailResponse> {
    const fixtures: ProposalDetailResponse[] = [
        buildChainedLaunchScheduleProposal(now),
        buildRescheduleScheduledActionProposal(now),
        buildCancelScheduledActionProposal(now),
        buildResumeScheduledActionProposal(now),
        buildMemberScheduleRequestProposal(now),
        buildMemberScheduleRequestProposal(now, { inner: 'post_group_notice' }),
    ];
    const out: Record<string, ProposalDetailResponse> = {};
    for (const item of fixtures) {
        out[item.proposal_id] = item;
    }
    return out;
}

export function scheduledStatusItems(
    items: ScheduledActionResponse[],
    status: ScheduledActionStatus,
): ScheduledActionResponse[] {
    return items.filter((item) => item.status === status);
}
