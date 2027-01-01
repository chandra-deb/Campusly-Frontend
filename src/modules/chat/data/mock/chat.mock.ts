import type {
    ActionSchemaCatalogResponse,
    PatchScheduledActionRequest,
    ProposalDecisionOverrides,
    ProposalDecisionRequest,
    ProposalDetailResponse,
    ProposalDraftPatchRequest,
    ProposalEditMetaResponse,
    ProposalExecutionResultResponse,
    ProposalValidationErrorItem,
    ProposalVariant,
    ResumeScheduledActionRequest,
    ScheduleTriggerWire,
    ScheduledActionEditRevRequest,
    ScheduledActionResponse,
    ScheduledActionsListQuery,
    ScheduledActionsListResponse,
    V2Action,
} from '../../models/chat.models';
import { normalizeProposalDetail } from '../../models/chat.models';
import type {
    ActivityGroupPreview,
    AssistantMode,
    AssistantReply,
    AssistantSettingsInput,
    ChatActivity,
    ChatConversation,
    ChatGroup,
    ChatGroupDetail,
    ChatInvitePreview,
    ChatInviteSummary,
    ChatMessage,
    ChatRepository,
    ChatRepositoryEvent,
    ChatRepositoryListener,
    ChatRoom,
    ChatUser,
    ChatViewerRole,
    CreateGroupInput,
    DraftReply,
    EnableAssistantInput,
    KnowledgeInput,
    KnowledgeItem,
    LeaderNotification,
    OpenQuestion,
    PersonalAssistantDmInfo,
    PersonalAssistantMessage,
    ResolveConflictInput,
    ResolveConflictResult,
    RoomAssistantState,
    SendMessageInput,
    ViewerActivityStatus,
} from '../../models/chat.types';
import {
    DEMO_ACTIVITIES,
    DEMO_STATE_VERSION,
    DEMO_USERS,
    PERSONAL_ASSISTANT_AGENT_ID,
    PERSONAL_ASSISTANT_AGENT_NAME,
    PERSONAL_ASSISTANT_CONVERSATION_ID,
    PERSONAL_ASSISTANT_ORGANIZATION,
    VIEWER_BY_ROLE,
    activityById,
    createSeedState,
    mockPersonaOrganizations,
    personalAssistantAgentIdForUser,
    personalAssistantConversationIdForRole,
    personalStatusFor,
    type MockChatState,
    type MockProposalBaseline,
} from './seed';
import { MOCK_ACTION_SCHEMA_CATALOG } from './action-schema.mock';
import {
    canonicalizeForCompare,
    checkDraftActionTypeLock,
    collectEditedPaths,
    isPlainRecord,
    makeDraftValidationError,
    validateDraftActions,
} from './proposal-draft-validation';
import {
    CORE_FACT_TOPICS,
    buildPersonalAttendanceReport,
    buildPersonalCloneProposal,
    buildPersonalDebateBrainstormReply,
    buildPersonalKrishnaDisambiguation,
    buildPersonalVolunteerBundleProposal,
    buildPersonalWorkshopProposal,
    buildPersonalWorkshopRevision,
    collectVolunteerStudents,
    decideAssistantReply,
    inferTopic,
    isPersonalAssistantApproveText,
    isPersonalAssistantAttendanceReportPrompt,
    isPersonalAssistantClonePrompt,
    isPersonalAssistantCreatePrompt,
    isPersonalAssistantDebateBrainstormPrompt,
    isPersonalAssistantDebateLaunchPrompt,
    isPersonalAssistantDebateLaunchTweakPrompt,
    isPersonalAssistantDebatePartialPrompt,
    isPersonalAssistantDebateReminderChipPrompt,
    isPersonalAssistantDebateRetryPrompt,
    isPersonalAssistantDebateSchedulePrompt,
    isPersonalAssistantSideQuestion,
    isPersonalAssistantTweakPrompt,
    isPersonalAssistantVolunteerPrompt,
    isSocialChatter,
    mentionsAmbiguousKrishna,
    personalAssistantProposalReply,
    readLeaderStatement,
    resolveVolunteerStudent,
    type AssistantContext,
    type AssistantDecision,
    type LeaderStatementEffect,
} from './assistant-engine';
import {
    buildDebateLaunchRevision,
    buildDebateLaunchScheduleProposal,
    buildDebateLaunchProposal,
    buildDebatePartialLaunchProposal,
    buildInboundDebateLaunchRequestProposal,
    debateLaunchFollowUpSuggestions,
    emptyLaunchExecutionResult,
    V3_LAUNCH_ELIGIBLE_GROUPS,
    V3_LAUNCH_PA_CONVERSATION_ID,
} from './v3-launch-fixtures';
import { formatShortDate } from '../../utils/chat-time';
import { extractMentions } from '../../utils/chat-text';
import { missingPowerLabel, parseHydratedGroups } from '../../utils/personal-proposal-preview';
import {
    buildGroupNoticePartialPendingProposal,
    buildGroupNoticeProposal,
    buildInboundMemberRequestFromSubmit,
    buildMemberSubmitPresidentRequestProposal,
    buildV3M2EscalationsReport,
    buildV3M2ExecutionResult,
} from './v3-m2-fixtures';
import {
    buildChainedLaunchScheduleProposal,
    buildScheduledAlertReply,
} from './v3-s1-fixtures';
import {
    formatShanghaiScheduleLabel,
    isValidScheduledRunAt,
} from '../../utils/scheduled-actions';
import {
    CHAT_DATA_STORAGE_KEY,
    CHAT_ROLE_META,
    CHAT_ROLE_STORAGE_KEY,
} from '../chat.config';
import { setSessionRole } from '../chat.session';

interface MockRepositoryOptions {
    now?: () => Date;
    assistantDelayMs?: number;
    persist?: boolean;
}

const LEARNABLE_TOPICS = new Set([
    'java',
    'certificate',
    'deadline',
    'food',
    'venue',
    'laptop',
    'dress',
    'team',
    'schedule',
    'registration',
]);

const SUPERSEDE_PATTERN =
    /(moved|changed|updated|actually|instead|now (?:it|the|we)|correction|sorry,? the|rescheduled|postponed)/i;

function isPendingStatement(text: string): boolean {
    return /(depends on|waiting on|not decided|not confirmed|will tell|we.ll tell|let you know|tbd|still)/i.test(
        text,
    );
}

function firstName(name: string): string {
    return name.trim().split(/\s+/)[0] ?? name;
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function normalizeStatement(text: string): string {
    return text.trim().toLowerCase().replace(/[.!]+$/, '');
}

function looseTokens(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[–—]/g, '-')
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 3);
}

/** Conservative agreement test for a leader statement vs a Core-owned value. */
function statementsAgree(statement: string, coreValue: string): boolean {
    const core = looseTokens(coreValue);
    if (!core.length) return true;
    const spoken = new Set(looseTokens(statement));
    const hits = core.filter((token) => spoken.has(token)).length;
    return hits / core.length >= 0.5;
}

function coreFieldLabel(topic: string): string {
    if (topic === 'venue') return 'Venue';
    if (topic === 'schedule') return 'Date';
    if (topic === 'registration') return 'Registration close';
    return 'Activity page';
}

function coreValueFor(activity: ChatActivity, topic: string): string | null {
    if (topic === 'venue') return activity.venue;
    if (topic === 'schedule') return activity.dateLabel;
    if (topic === 'registration') return activity.registrationCloseLabel ?? null;
    return null;
}

function personalAssistantError(
    statusCode: number,
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
): Error {
    const error = new Error(message) as Error & {
        statusCode?: number;
        code?: string;
        data?: unknown;
    };
    error.statusCode = statusCode;
    error.code = code;
    error.data = { error: code, message, ...extra };
    return error;
}

function draftBodyValidationError(
    field: string | null,
    fieldPath: string,
    message: string,
    code = 'value_error',
    topCode = 'validation_failed',
): Error {
    return personalAssistantError(422, topCode, message, {
        errors: [makeDraftValidationError(0, field, fieldPath, code, message)],
    });
}

const DRAFT_PATCH_ALLOWED_KEYS: ReadonlySet<string> = new Set([
    'expected_revision',
    'actions',
    'preferred_variant',
    'reset_to_ai_baseline',
]);

function validateDraftPatchEnvelope(input: unknown): {
    expectedRevision: number;
    actions: Record<string, unknown>[] | null;
    preferredVariant: ProposalVariant | null;
    reset: boolean;
} {
    if (!isPlainRecord(input)) {
        throw draftBodyValidationError(
            null,
            'body',
            'Request body must be a JSON object',
            'dict_type',
        );
    }
    for (const key of Object.keys(input)) {
        if (!DRAFT_PATCH_ALLOWED_KEYS.has(key)) {
            throw draftBodyValidationError(
                key,
                key,
                `Extra inputs are not permitted ('${key}')`,
                'extra_forbidden',
            );
        }
    }
    if (!Object.prototype.hasOwnProperty.call(input, 'expected_revision') || input.expected_revision === undefined || input.expected_revision === null) {
        throw draftBodyValidationError(
            'expected_revision',
            'expected_revision',
            'Field required',
            'missing',
        );
    }
    if (
        typeof input.expected_revision !== 'number' ||
        !Number.isSafeInteger(input.expected_revision)
    ) {
        throw draftBodyValidationError(
            'expected_revision',
            'expected_revision',
            'Input should be a valid integer',
            'int_parsing',
        );
    }
    if (input.expected_revision < 1) {
        throw draftBodyValidationError(
            'expected_revision',
            'expected_revision',
            'Input should be greater than or equal to 1',
            'greater_than_equal',
        );
    }

    let preferredVariant: ProposalVariant | null = null;
    if (input.preferred_variant !== undefined && input.preferred_variant !== null) {
        if (
            input.preferred_variant !== 'publish' &&
            input.preferred_variant !== 'draft' &&
            input.preferred_variant !== 'execute'
        ) {
            throw draftBodyValidationError(
                'preferred_variant',
                'preferred_variant',
                `Input should be 'publish', 'draft' or 'execute'`,
                'invalid_variant',
                'invalid_variant',
            );
        }
        preferredVariant = input.preferred_variant;
    }

    const resetRaw = input.reset_to_ai_baseline;
    if (resetRaw !== undefined && typeof resetRaw !== 'boolean') {
        throw draftBodyValidationError(
            'reset_to_ai_baseline',
            'reset_to_ai_baseline',
            'Input should be a valid boolean',
            'bool_parsing',
        );
    }
    const reset = resetRaw === true;
    const hasActions = input.actions !== undefined && input.actions !== null;

    if (reset) {
        if (hasActions) {
            throw draftBodyValidationError(
                null,
                'body',
                "'actions' must be omitted when 'reset_to_ai_baseline' is true",
                'value_error',
            );
        }
        if (preferredVariant !== null) {
            throw draftBodyValidationError(
                null,
                'body',
                "'preferred_variant' must be omitted when 'reset_to_ai_baseline' is true",
                'value_error',
            );
        }
        return {
            expectedRevision: input.expected_revision,
            actions: null,
            preferredVariant: null,
            reset: true,
        };
    }

    if (!hasActions) {
        throw draftBodyValidationError(
            null,
            'body',
            "Either 'actions' or 'reset_to_ai_baseline: true' must be supplied",
            'value_error',
        );
    }
    if (!Array.isArray(input.actions)) {
        throw draftBodyValidationError(
            'actions',
            'actions',
            'Input should be a valid list',
            'list_type',
        );
    }
    if (input.actions.length < 1 || input.actions.length > 10) {
        throw draftBodyValidationError(
            null,
            'body',
            "'actions' must contain between 1 and 10 items",
            'value_error',
        );
    }
    return {
        expectedRevision: input.expected_revision,
        actions: clone(input.actions) as Record<string, unknown>[],
        preferredVariant,
        reset: false,
    };
}

function draftValidationError(errors: ProposalValidationErrorItem[]): Error {
    const message = errors[0]?.message ?? 'Draft validation failed';
    return personalAssistantError(422, 'validation_failed', message, { errors });
}

function recordOf(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

function stringListOf(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const item of value) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
    return out;
}

function sanitizeDecisionOverrides(
    raw: ProposalDecisionOverrides | null | undefined,
): ProposalDecisionOverrides | null {
    if (!raw || typeof raw !== 'object') return null;
    const out: ProposalDecisionOverrides = {};
    if (typeof raw.send_notice === 'boolean') out.send_notice = raw.send_notice;
    if (Array.isArray(raw.selected_notice_conversation_ids)) {
        out.selected_notice_conversation_ids = stringListOf(
            raw.selected_notice_conversation_ids,
        );
    }
    if (typeof raw.save_as_knowledge === 'boolean') {
        out.save_as_knowledge = raw.save_as_knowledge;
    }
    if (typeof raw.create_group === 'boolean') out.create_group = raw.create_group;
    if (typeof raw.publish_children === 'boolean') {
        out.publish_children = raw.publish_children;
    }
    return Object.keys(out).length > 0 ? out : null;
}

function isLaunchBundleAction(action: Record<string, unknown>): boolean {
    if (action.type !== 'create_activity_bundle') return false;
    const related = Array.isArray(action.related_roles) ? action.related_roles : [];
    if (related.length > 0) return true;
    if (recordOf(action.post_publish_notice)) return true;
    return typeof action.registration_mode === 'string' &&
        action.registration_mode.toUpperCase() === 'TEAM';
}

function buildLaunchExecutionResult(
    proposal: ProposalDetailResponse,
    variant: ProposalVariant,
    overrides: ProposalDecisionOverrides | null,
): ProposalExecutionResultResponse | null {
    const firstAction = recordOf(proposal.actions[0]);
    if (!firstAction) return null;
    const isCreate = firstAction.type === 'create_activity_bundle';
    if (!isCreate && firstAction.type !== 'publish_activity') return null;
    const notice = recordOf(firstAction.post_publish_notice);
    if (!isCreate && !notice) return null;
    if (isCreate && !isLaunchBundleAction(firstAction)) return null;

    const title =
        typeof firstAction.title === 'string' && firstAction.title.trim()
            ? firstAction.title.trim()
            : proposal.title.replace(/^(?:Create|Launch|Publish)\s+/i, '').trim() ||
              'activity';
    const sessions = Array.isArray(firstAction.sessions) ? firstAction.sessions : [];
    const relatedRoles = Array.isArray(firstAction.related_roles)
        ? firstAction.related_roles
              .map((item) => recordOf(item))
              .filter((item): item is Record<string, unknown> => item !== null)
        : [];
    const hostActivityId =
        typeof firstAction.activity_id === 'number' && firstAction.activity_id > 0
            ? firstAction.activity_id
            : 106;
    const hostRoleLabel =
        typeof firstAction.role_label === 'string' && firstAction.role_label.trim()
            ? firstAction.role_label.trim()
            : 'Participants';
    const createGroup =
        overrides?.create_group !== undefined
            ? overrides.create_group === true
            : firstAction.create_group !== false;
    const publishChildren =
        overrides?.publish_children !== undefined
            ? overrides.publish_children === true
            : firstAction.publish_children !== false;

    const createdRoleActivityIds: NonNullable<
        ProposalExecutionResultResponse['created_role_activity_ids']
    > = [];
    if (isCreate) {
        const hostStatus = variant === 'draft' ? 'DRAFT' : 'PUBLISHED';
        createdRoleActivityIds.push({
            activity_id: hostActivityId,
            role_label: hostRoleLabel,
            status: hostStatus,
        });
        relatedRoles.forEach((role, index) => {
            const label =
                typeof role.role_label === 'string' && role.role_label.trim()
                    ? role.role_label.trim()
                    : `Role ${index + 2}`;
            createdRoleActivityIds.push({
                activity_id: hostActivityId + index + 1,
                role_label: label,
                status:
                    variant === 'draft'
                        ? 'DRAFT'
                        : publishChildren
                          ? 'PUBLISHED'
                          : 'DRAFT',
            });
        });
    }

    const baseResult = emptyLaunchExecutionResult('', {
        activity_id: hostActivityId,
        activity_status: variant === 'draft' ? 'DRAFT' : 'PUBLISHED',
        created_session_ids:
            variant === 'draft'
                ? sessions.length > 0
                    ? [601]
                    : []
                : sessions.length > 0
                  ? sessions.map((_, index) => 601 + index)
                  : [],
        created_role_activity_ids: createdRoleActivityIds,
        applied_overrides: overrides ?? null,
    });

    if (variant === 'draft') {
        return {
            ...baseResult,
            summary: `Saved ${title} as a draft.`,
            group_conversation_id: null,
        };
    }

    const groupCreated = isCreate && createGroup;
    const groupConversationId = groupCreated
        ? `550e8400-e29b-41d4-a716-446655440${String(hostActivityId).padStart(3, '0')}`
        : null;
    baseResult.group_conversation_id = groupConversationId;

    const hydratedGroups = parseHydratedGroups(proposal.hydrated_entities?.groups);
    const groupFor = (conversationId: string) =>
        hydratedGroups.find(
            (group) =>
                group.conversation_id === conversationId || group.group_id === conversationId,
        ) ?? null;

    const delivered: NonNullable<
        ProposalExecutionResultResponse['delivered_groups']
    > = [];
    const failed: NonNullable<
        ProposalExecutionResultResponse['failed_groups']
    > = [];
    const knowledgeItemIds: number[] = [];
    let noticeTargetCount = 0;
    let noticeSentCount = 0;
    const effectiveSendNotice = Boolean(notice) && overrides?.send_notice !== false;
    if (notice && effectiveSendNotice) {
        const baseIds = stringListOf(notice.conversation_ids);
        const selectedOverride = Array.isArray(overrides?.selected_notice_conversation_ids)
            ? new Set(overrides!.selected_notice_conversation_ids)
            : null;
        const targetIds = selectedOverride
            ? baseIds.filter((id) => selectedOverride.has(id))
            : baseIds;
        noticeTargetCount = targetIds.length;
        const saveKnowledge =
            overrides?.save_as_knowledge !== undefined
                ? overrides.save_as_knowledge === true
                : notice.save_as_knowledge === true;
        const partial = proposal.proposal_id.includes('partial');
        const failIndex = partial && targetIds.length > 0 ? targetIds.length - 1 : -1;
        for (let index = 0; index < targetIds.length; index += 1) {
            const conversationId = targetIds[index]!;
            const group = groupFor(conversationId);
            const name = group?.name ?? 'Group';
            if (index === failIndex) {
                failed.push({
                    group_id: group?.group_id ?? conversationId,
                    conversation_id: conversationId,
                    name,
                    error_code: 'messaging_unavailable',
                    error: 'Group unavailable — could not deliver notice',
                });
                continue;
            }
            const knowledgeSaved = saveKnowledge && group?.assistant_enabled !== false;
            const itemId = knowledgeSaved ? 900 + index : null;
            if (itemId !== null) knowledgeItemIds.push(itemId);
            delivered.push({
                group_id: group?.group_id ?? conversationId,
                conversation_id: conversationId,
                name,
                message_id: `mock-launch-notice-${proposal.proposal_id}-${index + 1}`,
                seq: 301 + index,
                knowledge_saved: saveKnowledge ? knowledgeSaved : null,
                knowledge_item_id: itemId,
                knowledge_error: null,
            });
            noticeSentCount += 1;
        }
    }

    const followUps: string[] = [];
    if (failed.length > 0) followUps.push('🔁 Retry failed notice delivery');
    if (isCreate || notice) {
        for (const suggestion of debateLaunchFollowUpSuggestions()) {
            if (!followUps.includes(suggestion)) followUps.push(suggestion);
        }
    }

    const summaryParts: string[] = [];
    if (isCreate) {
        const rolesCount = createdRoleActivityIds.length;
        summaryParts.push(
            rolesCount > 1
                ? `Created and published ${title} with ${rolesCount} roles`
                : `Created and published ${title}`,
        );
        if (groupCreated) summaryParts.push('activity group created');
        else summaryParts.push('no activity group');
        if (relatedRoles.length > 0 && !publishChildren) {
            summaryParts.push('child roles saved as drafts');
        }
    } else {
        summaryParts.push(`Published ${title}`);
    }
    if (notice) {
        if (!effectiveSendNotice) {
            summaryParts.push('announcement skipped');
        } else if (noticeTargetCount > 0) {
            summaryParts.push(
                failed.length > 0
                    ? `Delivered to ${noticeSentCount}/${noticeTargetCount} groups · ${failed.length} failed`
                    : `Delivered to ${noticeSentCount}/${noticeTargetCount} groups`,
            );
        }
    }
    return {
        ...baseResult,
        summary: `${summaryParts.join(' · ')}.`,
        delivered_groups: delivered,
        failed_groups: failed,
        knowledge_item_ids: knowledgeItemIds,
        follow_up_suggestions: followUps,
    };
}

function buildPersonalExecutionResult(
    proposal: ProposalDetailResponse,
    variant: ProposalVariant,
    overrides: ProposalDecisionOverrides | null = null,
) {
    const firstAction = (proposal.actions[0] ?? {}) as Record<string, unknown>;
    const actionType = typeof firstAction.type === 'string' ? firstAction.type : '';
    const v3Result = buildV3M2ExecutionResult(proposal, variant);
    if (v3Result) return v3Result;
    const launchResult = buildLaunchExecutionResult(proposal, variant, overrides);
    if (launchResult) return launchResult;
    if (actionType === 'schedule_action') {
        const count = proposal.actions.filter(
            (action) => action && action.type === 'schedule_action',
        ).length;
        const ids = Array.from(
            { length: count },
            (_, index) => `sa-${proposal.proposal_id}-${index + 1}`,
        );
        return {
            summary:
                count === 1
                    ? 'Scheduled 1 action. Review it in Scheduled.'
                    : `Scheduled ${count} actions. Review them in Scheduled.`,
            activity_id: null,
            activity_status: null,
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            group_conversation_id: null,
            scheduled_action_ids: ids,
        };
    }
    if (actionType === 'reschedule_scheduled_action') {
        const id =
            typeof firstAction.scheduled_action_id === 'string'
                ? firstAction.scheduled_action_id
                : '';
        return {
            summary: 'Rescheduled the action.',
            activity_id: null,
            activity_status: null,
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            group_conversation_id: null,
            scheduled_action_ids: id ? [id] : [],
        };
    }
    if (actionType === 'cancel_scheduled_action') {
        const id =
            typeof firstAction.scheduled_action_id === 'string'
                ? firstAction.scheduled_action_id
                : '';
        return {
            summary: 'Cancelled the scheduled action.',
            activity_id: null,
            activity_status: null,
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            group_conversation_id: null,
            cancelled_scheduled_action_ids: id ? [id] : [],
        };
    }
    if (actionType === 'resume_scheduled_action') {
        const id =
            typeof firstAction.scheduled_action_id === 'string'
                ? firstAction.scheduled_action_id
                : '';
        return {
            summary: 'Resumed the scheduled action.',
            activity_id: null,
            activity_status: null,
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            group_conversation_id: null,
            resumed_scheduled_action_ids: id ? [id] : [],
        };
    }
    if (actionType === 'create_activity_bundle') {
        const title =
            typeof firstAction.title === 'string' && firstAction.title.trim()
                ? firstAction.title.trim()
                : proposal.title.replace(/^Create\s+/i, '');
        const sessions = Array.isArray(firstAction.sessions) ? firstAction.sessions : [];
        const createdSessionIds = sessions.length > 0 ? [601] : [];
        if (variant === 'draft') {
            return {
                summary: `Saved ${title} as a draft.`,
                activity_id: 105,
                activity_status: 'DRAFT',
                created_session_ids: createdSessionIds,
                created_window_ids: [],
                assigned_volunteer_student_ids: [],
                group_conversation_id: null,
            };
        }
        return {
            summary: `Created and published ${title} (${sessions.length} session${sessions.length === 1 ? '' : 's'}).`,
            activity_id: 105,
            activity_status: 'PUBLISHED',
            created_session_ids: createdSessionIds,
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            group_conversation_id: '550e8400-e29b-41d4-a716-446655440099',
        };
    }
    if (actionType === 'create_attendance_window') {
        const assignAction = proposal.actions.find(
            (action) => action && action.type === 'assign_session_volunteers',
        ) as Record<string, unknown> | undefined;
        const rawIds = Array.isArray(assignAction?.student_ids)
            ? assignAction?.student_ids
            : [];
        const assignedIds = rawIds.filter(
            (id): id is number => typeof id === 'number' && Number.isSafeInteger(id),
        );
        const activityId =
            typeof firstAction.activity_id === 'number' ? firstAction.activity_id : 101;
        return {
            summary: `Created a Volunteer QR window and assigned ${assignedIds.length} volunteer${assignedIds.length === 1 ? '' : 's'}.`,
            activity_id: activityId,
            activity_status: 'ACTIVE',
            created_session_ids: [],
            created_window_ids: [701],
            assigned_volunteer_student_ids: assignedIds,
            group_conversation_id: null,
        };
    }
    if (actionType === 'extend_attendance_window') {
        const minutes =
            typeof firstAction.additional_minutes === 'number'
                ? firstAction.additional_minutes
                : 15;
        const activityId =
            typeof firstAction.activity_id === 'number' ? firstAction.activity_id : 101;
        return {
            summary: `Extended the attendance window by ${minutes} minutes.`,
            activity_id: activityId,
            activity_status: 'ACTIVE',
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            group_conversation_id: null,
        };
    }
    if (actionType === 'publish_activity') {
        const activityId =
            typeof firstAction.activity_id === 'number' ? firstAction.activity_id : 104;
        const title = proposal.title.replace(/^Publish\s+/i, '').trim() || 'activity';
        return {
            summary: `Published ${title}.`,
            activity_id: activityId,
            activity_status: 'PUBLISHED',
            created_session_ids: [],
            created_window_ids: [],
            assigned_volunteer_student_ids: [],
            group_conversation_id: null,
        };
    }
    const activityId =
        typeof firstAction.activity_id === 'number' ? firstAction.activity_id : 101;
    return {
        summary: `Applied ${proposal.title}.`,
        activity_id: activityId,
        activity_status: 'PUBLISHED',
        created_session_ids: [],
        created_window_ids: [],
        assigned_volunteer_student_ids: [],
        group_conversation_id: null,
    };
}

export class MockChatRepository implements ChatRepository {
    readonly source = 'mock' as const;

    private state: MockChatState;
    private listeners = new Set<ChatRepositoryListener>();
    private pendingTimers = new Set<ReturnType<typeof setTimeout>>();
    private messageCounter = 0;
    private readonly now: () => Date;
    private readonly assistantDelayMs: number;
    private readonly persistEnabled: boolean;

    constructor(options: MockRepositoryOptions = {}) {
        this.now = options.now ?? (() => new Date());
        this.assistantDelayMs = options.assistantDelayMs ?? 900;
        this.persistEnabled = options.persist ?? true;
        this.state = this.loadState();
        this.state.viewerRole = this.getViewerRole();
    }

    private get storageAvailable(): boolean {
        return this.persistEnabled && typeof uni !== 'undefined';
    }

    private loadState(): MockChatState {
        if (this.storageAvailable) {
            try {
                const stored = uni.getStorageSync(CHAT_DATA_STORAGE_KEY) as
                    | MockChatState
                    | string
                    | null;
                const parsed =
                    typeof stored === 'string'
                        ? (JSON.parse(stored) as MockChatState)
                        : stored;
                if (parsed && parsed.version === DEMO_STATE_VERSION && parsed.groups) {
                    const fallback = createSeedState(this.now());
                    return {
                        ...parsed,
                        pendingChoices: parsed.pendingChoices ?? {},
                        proposals: parsed.proposals ?? fallback.proposals,
                        proposalBaselines: parsed.proposalBaselines ?? {},
                        scheduledActions: parsed.scheduledActions ?? fallback.scheduledActions,
                        personalAssistant: parsed.personalAssistant ?? fallback.personalAssistant,
                    };
                }
            } catch {
                // Corrupt demo storage should never block the preview.
            }
        }
        return createSeedState(this.now());
    }

    private save(): void {
        if (!this.storageAvailable) return;
        try {
            uni.setStorageSync(CHAT_DATA_STORAGE_KEY, this.state);
        } catch {
            // Storage quota or private mode: the in-memory demo keeps working.
        }
    }

    getViewerRole(): ChatViewerRole {
        if (typeof uni !== 'undefined') {
            try {
                const stored = uni.getStorageSync(CHAT_ROLE_STORAGE_KEY);
                if (CHAT_ROLE_META.some((item) => item.role === stored)) {
                    return stored as ChatViewerRole;
                }
            } catch {
                // Fall through to the seed role.
            }
        }
        return this.state?.viewerRole ?? 'student';
    }

    getViewer(): ChatUser {
        return DEMO_USERS[VIEWER_BY_ROLE[this.getViewerRole()]] ?? DEMO_USERS['u-ayesha'];
    }

    async setViewerRole(role: ChatViewerRole): Promise<void> {
        this.state.viewerRole = role;
        setSessionRole(role);
        if (typeof uni !== 'undefined') {
            try {
                uni.setStorageSync(CHAT_ROLE_STORAGE_KEY, role);
            } catch {
                // Ignore storage failures in the preview.
            }
        }
        this.save();
        for (const id of Object.keys(this.state.groups)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
        for (const id of Object.keys(this.state.directChats)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
    }

    subscribe(listener: ChatRepositoryListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private emit(event: ChatRepositoryEvent): void {
        for (const listener of this.listeners) {
            try {
                listener(event);
            } catch {
                // A page listener must never break the demo data layer.
            }
        }
    }

    private schedule(callback: () => void, delay: number): void {
        const timer = setTimeout(() => {
            this.pendingTimers.delete(timer);
            callback();
        }, delay);
        this.pendingTimers.add(timer);
    }

    /** Test helper: wait for scripted assistant messages to land. */
    async settle(): Promise<void> {
        while (this.pendingTimers.size) {
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
    }

    private nextMessageId(prefix = 'm'): string {
        this.messageCounter += 1;
        return `${prefix}-${this.now().getTime()}-${this.messageCounter}`;
    }

    /** Monotonic timestamp inside a Personal Assistant DM, even with a fixed test clock. */
    private nextPersonalMessageTimestamp(
        conversationId = this.personalConversationId(),
    ): string {
        const base = this.now().getTime();
        let latest = base - 1;
        for (let i = 0; i < this.state.messages.length; i += 1) {
            const message = this.state.messages[i];
            if (!message || message.conversationId !== conversationId) {
                continue;
            }
            const ms = Date.parse(message.createdAt);
            if (Number.isFinite(ms) && ms > latest) latest = ms;
        }
        return new Date(latest + 1).toISOString();
    }

    private groupMessages(conversationId: string): ChatMessage[] {
        return this.state.messages
            .filter((message) => message.conversationId === conversationId)
            .sort((a, b) => {
                const delta = Date.parse(a.createdAt) - Date.parse(b.createdAt);
                return delta !== 0 ? delta : a.id.localeCompare(b.id);
            });
    }

    private groupFor(conversationId: string): ChatGroup | undefined {
        return this.state.groups[conversationId];
    }

    private directChatFor(conversationId: string) {
        return this.state.directChats[conversationId];
    }

    private requireGroup(conversationId: string): ChatGroup {
        const group = this.groupFor(conversationId);
        if (!group) throw new Error('This group no longer exists.');
        return group;
    }

    private requireMembership(conversationId: string, group?: ChatGroup): ChatGroup | null {
        const viewer = this.getViewer();
        const resolved = group ?? this.groupFor(conversationId);
        if (resolved) {
            if (!resolved.members.some((member) => member.id === viewer.id)) {
                throw new Error('Join this group to see its messages.');
            }
            return resolved;
        }
        const direct = this.directChatFor(conversationId);
        if (!direct) throw new Error('Conversation not found.');
        if (!direct.participantIds.includes(viewer.id)) {
            throw new Error('This conversation is private.');
        }
        return null;
    }

    private requireLeader(conversationId: string): ChatGroup {
        const group = this.requireGroup(conversationId);
        const viewer = this.getViewer();
        if (!group.leaderIds.includes(viewer.id)) {
            throw new Error('Only group leaders can do that.');
        }
        return group;
    }

    private leadsAnyGroup(userId: string): boolean {
        return Object.values(this.state.groups).some((group) =>
            group.leaderIds.includes(userId),
        );
    }

    private isLeaderOf(group: ChatGroup, userId: string): boolean {
        return group.leaderIds.includes(userId);
    }

    private isEligibleForPersonalAssistant(): boolean {
        return mockPersonaOrganizations(this.getViewerRole()).length > 0;
    }

    private personalConversationId(): string {
        return personalAssistantConversationIdForRole(this.getViewerRole());
    }

    private currentOperationalPowers(): Set<string> {
        const powers = new Set<string>();
        for (const org of mockPersonaOrganizations(this.getViewerRole())) {
            for (const power of org.powers) powers.add(power);
        }
        return powers;
    }

    private groupOrgNumericId(group: ChatGroup): number | null {
        if (group.orgNumericId !== null && group.orgNumericId !== undefined) {
            return group.orgNumericId;
        }
        if (/^org-\d+$/.test(group.orgId)) {
            return Number(group.orgId.replace('org-', ''));
        }
        if (group.orgId === 'org-cess') return 12;
        if (group.orgId === 'org-debate') return 13;
        return null;
    }

    private viewerHasPowerOnGroup(group: ChatGroup, power: string): boolean {
        const orgId = this.groupOrgNumericId(group);
        if (orgId === null) return false;
        return mockPersonaOrganizations(this.getViewerRole()).some(
            (org) => org.orgId === orgId && org.powers.includes(power),
        );
    }

    private canUseGroupAssistant(group: ChatGroup): boolean {
        return (
            this.isLeaderOf(group, this.getViewer().id) ||
            this.viewerHasPowerOnGroup(group, 'group_assistant.manage')
        );
    }

    private requireAssistantManager(conversationId: string): ChatGroup {
        const group = this.requireGroup(conversationId);
        if (!this.canUseGroupAssistant(group)) {
            throw new Error('Only group leaders or authorized organization members can do that.');
        }
        return group;
    }

    private markReadMarker(conversationId: string, userId: string): void {
        const markers = this.state.readMarkers[conversationId] ?? {};
        markers[userId] = this.now().toISOString();
        this.state.readMarkers[conversationId] = markers;
    }

    private unreadCount(conversationId: string, userId: string): number {
        const marker = this.state.readMarkers[conversationId]?.[userId];
        const markerMs = marker ? Date.parse(marker) : 0;
        return this.groupMessages(conversationId).filter(
            (message) =>
                message.senderId !== userId &&
                Date.parse(message.createdAt) > markerMs,
        ).length;
    }

    private openQuestionCount(group: ChatGroup, userId: string): number {
        if (!this.isLeaderOf(group, userId)) return 0;
        return this.state.openQuestions.filter(
            (question) => question.conversationId === group.id && question.status === 'open',
        ).length;
    }

    private coveredActivities(group: ChatGroup): ChatActivity[] {
        return group.activityIds
            .map((id) => activityById(id))
            .filter((activity): activity is ChatActivity => Boolean(activity));
    }

    private conversationFor(conversationId: string): ChatConversation {
        const viewer = this.getViewer();
        const group = this.groupFor(conversationId);
        const messages = this.groupMessages(conversationId);
        const last = messages[messages.length - 1];
        if (group) {
            const activities = this.coveredActivities(group);
            const activityTitles = activities.map((activity) => activity.title);
            return {
                id: group.id,
                kind: 'group',
                title: group.name,
                subtitle: `${group.memberCount} member${
                    group.memberCount === 1 ? '' : 's'
                } · ${activityTitles[0] ?? 'Social group'}`,
                lastMessage: last?.text ?? 'No messages yet',
                lastMessageAt: last?.createdAt ?? group.createdAt,
                lastMessageSenderId: last?.senderId ?? null,
                unreadCount: this.unreadCount(group.id, viewer.id),
                assistantMode: group.assistant.mode,
                assistantPaused: this.isPaused(group),
                isLeader: group.leaderIds.includes(viewer.id),
                isAdmin: group.adminIds.includes(viewer.id),
                memberCount: group.memberCount,
                activityTitles,
                activityIds: [...group.activityIds],
                peerId: null,
                openQuestionCount: this.openQuestionCount(group, viewer.id),
                canManageAssistant: this.canUseGroupAssistant(group),
            };
        }
        const direct = this.directChatFor(conversationId);
        if (!direct) throw new Error('Conversation not found.');
        const otherId = direct.participantIds.find((id) => id !== viewer.id);
        const other = otherId ? DEMO_USERS[otherId] : undefined;
        const personalAssistant = direct.isPersonalAssistant === true;
        return {
            id: direct.id,
            kind: 'direct',
            title: personalAssistant ? 'Personal Assistant' : other?.name ?? 'Direct message',
            subtitle: personalAssistant
                ? 'Create, edit & manage activities'
                : 'Direct message',
            lastMessage: last?.text ?? 'No messages yet',
            lastMessageAt: last?.createdAt ?? direct.createdAt,
            lastMessageSenderId: last?.senderId ?? null,
            unreadCount: this.unreadCount(direct.id, viewer.id),
            assistantMode: 'off',
            assistantPaused: false,
            isLeader: personalAssistant ? false : this.leadsAnyGroup(viewer.id),
            isAdmin: false,
            memberCount: 2,
            activityTitles: [],
            peerId: otherId ?? null,
            openQuestionCount: 0,
            ...(personalAssistant ? { isPersonalAssistant: true } : {}),
        };
    }

    private isPaused(group: ChatGroup): boolean {
        if (!group.assistant.pausedUntil) return false;
        const until = Date.parse(group.assistant.pausedUntil);
        return Number.isFinite(until) && until > this.now().getTime();
    }

    async listConversations(): Promise<ChatConversation[]> {
        const viewer = this.getViewer();
        const ids: string[] = [];
        for (const group of Object.values(this.state.groups)) {
            if (group.members.some((member) => member.id === viewer.id)) ids.push(group.id);
        }
        for (const direct of Object.values(this.state.directChats)) {
            if (direct.participantIds.includes(viewer.id)) ids.push(direct.id);
        }
        return ids
            .map((id) => this.conversationFor(id))
            .sort((a, b) => {
                const aTime = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
                const bTime = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
                if (aTime === bTime) return a.title.localeCompare(b.title);
                return bTime - aTime;
            });
    }

    async getRoom(conversationId: string): Promise<ChatRoom> {
        const group = this.requireMembership(conversationId);
        const viewer = this.getViewer();
        const conversation = this.conversationFor(conversationId);
        const messages = this.groupMessages(conversationId).map((message) => ({
            ...message,
            mentions: message.mentions ?? [],
        }));
        const isLeader = group ? this.isLeaderOf(group, viewer.id) : false;
        const activities = group ? this.coveredActivities(group) : [];
        const viewerStatuses: ViewerActivityStatus[] = activities.map((activity) =>
            personalStatusFor(viewer.id, activity.id),
        );
        return {
            conversation,
            group: group ? clone(group) : null,
            messages,
            activities,
            knowledge: isLeader
                ? clone(
                      this.state.knowledge.filter(
                          (item) => item.conversationId === conversationId,
                      ),
                  )
                : [],
            assistantUnavailable: false,
            viewerStatuses,
            viewer,
        };
    }

    async refreshRoomAssistant(conversationId: string): Promise<RoomAssistantState> {
        const group = this.groupFor(conversationId);
        if (!group) {
            return {
                assistantMode: 'off',
                assistantPaused: false,
                pausedUntil: null,
                knowledge: [],
                assistantUnavailable: false,
            };
        }
        const canManage = this.canUseGroupAssistant(group);
        return {
            assistantMode: group.assistant.mode,
            assistantPaused: this.isPaused(group),
            pausedUntil: group.assistant.pausedUntil,
            knowledge: canManage
                ? clone(
                      this.state.knowledge.filter(
                          (item) => item.conversationId === conversationId,
                      ),
                  )
                : [],
            assistantUnavailable: false,
        };
    }

    async markRead(conversationId: string): Promise<void> {
        const viewer = this.getViewer();
        this.requireMembership(conversationId);
        this.markReadMarker(conversationId, viewer.id);
        this.save();
    }

    async searchUsers(query: string): Promise<ChatUser[]> {
        const trimmed = query.trim().toLowerCase();
        if (!trimmed) return [];
        const viewer = this.getViewer();
        return Object.values(DEMO_USERS)
            .filter(
                (user) =>
                    !user.isAgent &&
                    user.id !== viewer.id &&
                    user.name.toLowerCase().includes(trimmed),
            )
            .map((user) => clone(user));
    }

    async openDirectConversation(userId: string): Promise<ChatConversation> {
        const viewer = this.getViewer();
        if (userId === viewer.id) {
            throw new Error('You cannot start a direct message with yourself.');
        }
        const peer = DEMO_USERS[userId];
        if (!peer || peer.isAgent) {
            throw new Error('User not found.');
        }
        const existing = Object.values(this.state.directChats).find(
            (direct) =>
                direct.participantIds.includes(viewer.id) &&
                direct.participantIds.includes(userId),
        );
        if (existing) {
            return this.conversationFor(existing.id);
        }
        const id = `dm-${this.now().getTime()}-${Math.random().toString(36).slice(2, 6)}`;
        this.state.directChats[id] = {
            id,
            participantIds: [viewer.id, userId],
            createdAt: this.now().toISOString(),
        };
        this.markReadMarker(id, viewer.id);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId: id });
        return this.conversationFor(id);
    }

    async recallMessage(conversationId: string, messageId: string): Promise<ChatMessage> {
        this.requireMembership(conversationId);
        const viewer = this.getViewer();
        const target = this.state.messages.find(
            (item) => item.id === messageId && item.conversationId === conversationId,
        );
        if (!target) {
            throw new Error('Message not found.');
        }
        if (target.senderId !== viewer.id) {
            throw new Error('You can only recall your own messages.');
        }
        target.recalled = true;
        target.redactedAt = this.now().toISOString();
        target.text = '';
        target.mentions = [];
        delete target.replyToId;
        this.state.knowledge = this.state.knowledge.filter(
            (item) =>
                item.conversationId !== conversationId ||
                item.sourceMessageId !== messageId,
        );
        this.state.openQuestions = this.state.openQuestions.filter((question) => {
            if (question.conversationId !== conversationId || question.status !== 'open') {
                return true;
            }
            if (question.questionMessageId === messageId) return false;
            if (question.kind !== 'conflict') return true;
            const options = question.conflictDetails?.options ?? [];
            return !options.some((option) => option.messageId === messageId);
        });
        this.save();
        const snapshot = clone(target);
        this.emit({ type: 'message-recalled', conversationId, message: snapshot });
        this.emit({ type: 'conversation-changed', conversationId });
        return snapshot;
    }

    async loadOlderMessages(
        _conversationId: string,
        _beforeSeq: number,
    ): Promise<ChatMessage[]> {
        return [];
    }

    async regenerateInvite(
        conversationId: string,
        maxUses: number | null = null,
    ): Promise<ChatInviteSummary> {
        const group = this.requireLeader(conversationId);
        const code = `invite-${this.now().getTime().toString(36)}-${Math.random()
            .toString(36)
            .slice(2, 6)}`;
        group.inviteToken = code;
        group.inviteMaxUses = maxUses;
        group.inviteUseCount = 0;
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
        return {
            code,
            maxUses,
            useCount: 0,
        };
    }

    async revokeInvite(conversationId: string): Promise<void> {
        const group = this.requireLeader(conversationId);
        group.inviteToken = '';
        group.inviteMaxUses = null;
        group.inviteUseCount = 0;
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async enterRoom(_conversationId: string): Promise<void> {
        // Mock data is already in-memory.
    }

    async exitRoom(_conversationId: string): Promise<void> {
        // Mock data has no live transport to detach.
    }

    private assistantContext(group: ChatGroup): AssistantContext {
        return {
            group,
            groups: Object.values(this.state.groups),
            activities: DEMO_ACTIVITIES,
            knowledge: this.state.knowledge,
            openQuestions: this.state.openQuestions,
            askerName: this.getViewer().name,
            pendingQuestion: this.state.pendingChoices[group.id],
        };
    }

    async sendMessage(input: SendMessageInput): Promise<ChatMessage> {
        const text = input.text.trim();
        if (!text) throw new Error('Write a message first.');
        const viewer = this.getViewer();
        const group = this.requireMembership(input.conversationId);
        const replyTo = input.replyToId
            ? this.state.messages.find((message) => message.id === input.replyToId)
            : undefined;
        if (replyTo && replyTo.conversationId !== input.conversationId) {
            throw new Error('That message is in another conversation.');
        }
        const names = (group?.members ?? []).map((member) => member.name);
        const message: ChatMessage = {
            id: this.nextMessageId(),
            conversationId: input.conversationId,
            senderId: viewer.id,
            senderName: viewer.name,
            senderKind: 'human',
            text,
            createdAt:
                input.conversationId === this.personalConversationId()
                    ? this.nextPersonalMessageTimestamp()
                    : this.now().toISOString(),
            replyToId: replyTo?.id,
            mentions: extractMentions(text, names),
        };
        this.state.messages.push(message);
        this.markReadMarker(input.conversationId, viewer.id);
        this.save();
        this.emit({ type: 'message', conversationId: input.conversationId, message });
        this.emit({ type: 'conversation-changed', conversationId: input.conversationId });

        if (group && group.leaderIds.includes(viewer.id)) {
            this.processLeaderMessage(group, message);
        } else if (group) {
            this.maybeAnswer(group, message);
        } else if (
            input.conversationId === this.personalConversationId() &&
            this.isEligibleForPersonalAssistant()
        ) {
            this.maybePersonalAssistantReply(message);
        }
        return message;
    }

    private maybeAnswer(group: ChatGroup, question: ChatMessage): void {
        if (this.isPaused(group) || group.assistant.mode === 'off') return;
        const decision = decideAssistantReply(
            question.text,
            this.assistantContext(group),
        );

        // Remember (or clear) the multi-activity question awaiting a choice.
        if (decision?.pendingQuestion) {
            this.state.pendingChoices[group.id] = decision.pendingQuestion;
        } else {
            delete this.state.pendingChoices[group.id];
        }

        if (!decision) return;

        if (decision.escalate) {
            this.state.openQuestions.push({
                id: `q-${this.nextMessageId('k')}`,
                conversationId: group.id,
                questionMessageId: question.id,
                questionText: question.text,
                askerName: question.senderName,
                kind: decision.escalate.kind,
                status: 'open',
                createdAt: this.now().toISOString(),
                note: decision.escalate.note,
                conflictDetails: decision.escalate.conflictDetails,
            });
            this.save();
            this.emitNotification(group, question, decision.escalate.kind);
        }

        const delay = this.assistantDelayMs;
        this.schedule(() => {
            const assistantMessage = this.assistantMessage(
                group.id,
                decision,
                question.id,
                decision.activityId,
            );
            this.state.messages.push(assistantMessage);
            this.save();
            this.emit({ type: 'message', conversationId: group.id, message: assistantMessage });
            this.emit({ type: 'conversation-changed', conversationId: group.id });
        }, delay);
    }

    private emitNotification(
        group: ChatGroup,
        question: ChatMessage,
        kind: 'question' | 'conflict',
    ): void {
        const notification: LeaderNotification = {
            id: question.id,
            conversationId: group.id,
            conversationTitle: group.name,
            questionMessageId: question.id,
            text: question.text,
            askerName: firstName(question.senderName),
            kind,
            createdAt: this.now().toISOString(),
        };
        this.emit({ type: 'notification', notification });
    }

    private assistantMessage(
        conversationId: string,
        decision: AssistantDecision,
        questionMessageId: string,
        activityId?: number,
    ): ChatMessage {
        const reply: AssistantReply = {
            outcome: decision.outcome,
            headline: decision.headline,
            body: decision.body,
            sources: decision.sources,
            suggestions: decision.suggestions,
            topic: decision.topic,
            activityId,
        };
        return {
            id: this.nextMessageId('a'),
            conversationId,
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: decision.body,
            createdAt: this.now().toISOString(),
            replyToId: questionMessageId,
            mentions: [],
            assistant: reply,
            pending: false,
        };
    }

    private processLeaderMessage(group: ChatGroup, message: ChatMessage): void {
        if (group.assistant.mode === 'off' || this.isPaused(group)) return;
        if (!message.replyToId && isSocialChatter(message.text)) return;
        const effect = readLeaderStatement(
            message.text,
            this.assistantContext(group),
            message.id,
            message.replyToId,
        );
        if (!effect) return;

        const shouldLearn =
            LEARNABLE_TOPICS.has(effect.topic) ||
            effect.answersQuestionIds.length > 0 ||
            effect.resolvesKnowledgeIds.length > 0 ||
            effect.resolvesConflictIds.length > 0;
        if (!shouldLearn) return;

        this.applyKnowledgeEffect(group, message, effect);

        for (const questionId of effect.answersQuestionIds) {
            const question = this.state.openQuestions.find((item) => item.id === questionId);
            if (!question || question.status !== 'open') continue;
            question.status = 'answered';
        }

        this.save();
        this.emit({ type: 'conversation-changed', conversationId: group.id });
    }

    private applyKnowledgeEffect(
        group: ChatGroup,
        message: ChatMessage,
        effect: LeaderStatementEffect,
    ): void {
        const activity = effect.activityId ? activityById(effect.activityId) : undefined;
        const isCoreTopic = Boolean(activity && CORE_FACT_TOPICS.has(effect.topic));

        if (activity && isCoreTopic) {
            const coreValue = coreValueFor(activity, effect.topic);
            if (coreValue) {
                if (statementsAgree(effect.statement, coreValue)) {
                    // The page already answers it; a fresh statement settles any
                    // open conflict without storing a duplicate Core fact.
                    this.closeConflicts(group, effect.topic, activity.id);
                    return;
                }
                this.openCoreConflict(group, message, effect, activity, coreValue);
                return;
            }
        }

        if (effect.resolvesKnowledgeIds.length) {
            for (const item of this.state.knowledge) {
                if (effect.resolvesKnowledgeIds.includes(item.id)) {
                    item.status = 'answer';
                    item.statement = effect.statement;
                    item.authorId = message.senderId;
                    item.authorName = message.senderName;
                    item.createdAt = message.createdAt;
                    item.sourceMessageId = message.id;
                }
            }
            this.closeConflicts(group, effect.topic, effect.activityId);
            return;
        }

        const existing = this.state.knowledge.find(
            (item) =>
                item.conversationId === group.id &&
                item.topic === effect.topic &&
                item.status === 'answer' &&
                (!effect.activityId || !item.activityId || item.activityId === effect.activityId),
        );

        if (
            existing &&
            existing.authorId !== message.senderId &&
            !SUPERSEDE_PATTERN.test(message.text) &&
            normalizeStatement(existing.statement) !== normalizeStatement(effect.statement)
        ) {
            this.openLeaderConflict(group, message, effect, existing);
            this.state.knowledge = this.state.knowledge.filter(
                (item) => item.id !== existing.id,
            );
            return;
        }

        if (existing) {
            existing.statement = effect.statement;
            existing.authorId = message.senderId;
            existing.authorName = message.senderName;
            existing.createdAt = message.createdAt;
            existing.sourceMessageId = message.id;
            existing.activityId = effect.activityId ?? existing.activityId;
            this.closeConflicts(group, effect.topic, effect.activityId);
            return;
        }

        this.state.knowledge.push({
            id: `k-${this.nextMessageId('k')}`,
            conversationId: group.id,
            topic: effect.topic,
            statement: effect.statement,
            authorId: message.senderId,
            authorName: message.senderName,
            createdAt: message.createdAt,
            status: isPendingStatement(message.text) ? 'pending' : 'answer',
            sourceKind: 'chat',
            sourceMessageId: message.id,
            activityId: effect.activityId,
        });
        this.closeConflicts(group, effect.topic, effect.activityId);
    }

    private closeConflicts(group: ChatGroup, topic: string, activityId?: number): void {
        for (const question of this.state.openQuestions) {
            if (question.conversationId !== group.id) continue;
            if (question.kind !== 'conflict' || question.status !== 'open') continue;
            const details = question.conflictDetails;
            if (!details || details.topic !== topic) continue;
            if (activityId && details.activityId && details.activityId !== activityId) continue;
            question.status = 'answered';
        }
    }

    private upsertConflict(question: OpenQuestion): void {
        const details = question.conflictDetails;
        const existing = this.state.openQuestions.find(
            (item) =>
                item.conversationId === question.conversationId &&
                item.kind === 'conflict' &&
                item.status === 'open' &&
                item.conflictDetails?.topic === details?.topic &&
                (item.conflictDetails?.activityId ?? null) === (details?.activityId ?? null),
        );
        if (existing) {
            existing.note = question.note;
            existing.conflictDetails = question.conflictDetails;
            existing.questionMessageId = question.questionMessageId;
            existing.questionText = question.questionText;
            return;
        }
        this.state.openQuestions.push(question);
    }

    private openCoreConflict(
        group: ChatGroup,
        message: ChatMessage,
        effect: LeaderStatementEffect,
        activity: ChatActivity,
        coreValue: string,
    ): void {
        const id = `q-${this.nextMessageId('k')}`;
        this.upsertConflict({
            id,
            conversationId: group.id,
            questionMessageId: message.id,
            questionText: message.text,
            askerName: message.senderName,
            kind: 'conflict',
            status: 'open',
            createdAt: message.createdAt,
            note: `${firstName(message.senderName)} said “${message.text}”; the activity page says ${coreValue}.`,
            conflictDetails: {
                kind: 'leader-vs-core',
                topic: effect.topic,
                activityId: activity.id,
                summary: `${firstName(message.senderName)} said “${message.text}”; the activity page says ${coreValue}.`,
                options: [
                    {
                        id: 'leader',
                        label: firstName(message.senderName),
                        value: message.text,
                        authorId: message.senderId,
                        authorName: message.senderName,
                        messageId: message.id,
                    },
                    {
                        id: 'core',
                        label: 'Activity page',
                        value: coreValue,
                    },
                ],
                coreField: coreFieldLabel(effect.topic),
                coreValue,
            },
        });
        this.save();
        this.emitNotification(group, message, 'conflict');
    }

    private openLeaderConflict(
        group: ChatGroup,
        message: ChatMessage,
        effect: LeaderStatementEffect,
        existing: KnowledgeItem,
    ): void {
        const id = `q-${this.nextMessageId('k')}`;
        this.upsertConflict({
            id,
            conversationId: group.id,
            questionMessageId: message.id,
            questionText: message.text,
            askerName: message.senderName,
            kind: 'conflict',
            status: 'open',
            createdAt: message.createdAt,
            note: `${firstName(existing.authorName)} said “${existing.statement}”; ${firstName(
                message.senderName,
            )} said “${message.text}”.`,
            conflictDetails: {
                kind: 'leader-vs-leader',
                topic: effect.topic,
                activityId: effect.activityId,
                summary: `${firstName(existing.authorName)} and ${firstName(
                    message.senderName,
                )} disagree.`,
                options: [
                    {
                        id: 'existing',
                        label: firstName(existing.authorName),
                        value: existing.statement,
                        authorId: existing.authorId,
                        authorName: existing.authorName,
                        messageId: existing.sourceMessageId,
                    },
                    {
                        id: 'new',
                        label: firstName(message.senderName),
                        value: message.text,
                        authorId: message.senderId,
                        authorName: message.senderName,
                        messageId: message.id,
                    },
                ],
            },
        });
        this.save();
        this.emitNotification(group, message, 'conflict');
    }

    async getGroupDetail(conversationId: string): Promise<ChatGroupDetail> {
        const group = this.requireMembership(conversationId);
        if (!group) throw new Error('Group info is only available for groups.');
        const viewer = this.getViewer();
        const canManage = this.canUseGroupAssistant(group);
        const canManageByPower = this.viewerHasPowerOnGroup(group, 'group_assistant.manage');
        const linkable = DEMO_ACTIVITIES.filter(
            (activity) =>
                (!group.orgId || activity.orgId === group.orgId) &&
                (canManageByPower || activity.editableBy.includes(viewer.id)),
        );
        const isLeader = canManage;
        const open = isLeader
            ? this.state.openQuestions.filter(
                  (item) => item.conversationId === conversationId && item.status === 'open',
              )
            : [];
        const covered = this.coveredActivities(group);
        return {
            conversation: this.conversationFor(conversationId),
            group: clone(group),
            assistantActivityTitles: covered.map((activity) => activity.title),
            coveredActivities: clone(covered),
            knowledge: isLeader
                ? clone(
                      this.state.knowledge.filter(
                          (item) => item.conversationId === conversationId,
                      ),
                  )
                : [],
            openQuestions: clone(open.filter((item) => item.kind === 'question')),
            conflicts: clone(open.filter((item) => item.kind === 'conflict')),
            linkableActivities: clone(linkable),
            viewer,
            assistantUnavailable: false,
        };
    }

    async listEditableActivities(): Promise<ChatActivity[]> {
        const viewer = this.getViewer();
        return clone(
            DEMO_ACTIVITIES.filter((activity) =>
                activity.editableBy.includes(viewer.id),
            ),
        );
    }

    async getActivity(activityId: number): Promise<ChatActivity | null> {
        const activity = activityById(activityId);
        return activity ? clone(activity) : null;
    }

    async listLedGroups(): Promise<ChatConversation[]> {
        const viewer = this.getViewer();
        return Object.values(this.state.groups)
            .filter((group) => this.canUseGroupAssistant(group))
            .map((group) => this.conversationFor(group.id));
    }

    async createGroup(input: CreateGroupInput): Promise<ChatConversation> {
        const viewer = this.getViewer();
        const name = input.name.trim();
        if (name.length < 2) throw new Error('Give the group a name.');
        if (name.length > 60) throw new Error('Keep the name under 60 characters.');
        const allowedActivities = input.activityIds.filter((id) => {
            const activity = activityById(id);
            return activity?.editableBy.includes(viewer.id);
        });
        const id = `g-${this.now().getTime()}`;
        const nowIso = this.now().toISOString();
        const orgId = allowedActivities.length
            ? (activityById(allowedActivities[0])?.orgId ?? 'org-cess')
            : 'org-cess';
        const wantsAssistant = input.enableAssistant === true;
        const assistantMode: AssistantMode = wantsAssistant
            ? (input.assistantMode ?? 'auto')
            : allowedActivities.length
              ? 'auto'
              : 'mention_only';
        const orgMatch = /^org-(\d+)$/.exec(orgId);
        const group: ChatGroup = {
            id,
            orgId,
            orgNumericId: orgMatch ? Number(orgMatch[1]) : null,
            orgName: null,
            name,
            description: input.description.trim(),
            memberCount: 1,
            members: [
                {
                    ...viewer,
                    role: 'leader',
                    joinedAt: nowIso,
                },
            ],
            leaderIds: [viewer.id],
            adminIds: [viewer.id],
            activityIds: allowedActivities,
            assistant: {
                mode: assistantMode,
                pausedUntil: null,
            },
            assistantEnabled: wantsAssistant,
            inviteToken: `invite-${this.now().getTime().toString(36)}`,
            createdAt: nowIso,
        };
        this.state.groups[id] = group;
        this.markReadMarker(id, viewer.id);
        this.state.messages.push({
            id: this.nextMessageId(),
            conversationId: id,
            senderId: 'agent-assistant',
            senderName: 'Assistant',
            senderKind: 'agent',
            text: 'I’m the assistant for this group. I’ll answer questions about its activities, and pass anything else to the leaders.',
            createdAt: nowIso,
            mentions: [],
            assistant: {
                outcome: 'answer',
                headline: 'Group assistant',
                body: 'I’m the assistant for this group. I’ll answer questions about its activities, and pass anything else to the leaders.',
                sources: [],
                suggestions: [],
                topic: 'intro',
            },
        });
        this.save();
        this.emit({ type: 'conversation-changed', conversationId: id });
        return this.conversationFor(id);
    }

    async getInvitePreview(token: string): Promise<ChatInvitePreview | null> {
        const group = Object.values(this.state.groups).find(
            (item) => item.inviteToken === token,
        );
        if (!group) return null;
        const viewer = this.getViewer();
        return {
            token,
            conversationId: group.id,
            groupName: group.name,
            description: group.description,
            memberCount: group.memberCount,
            activityTitles: this.coveredActivities(group).map((activity) => activity.title),
            leaderNames: group.leaderIds
                .map((id) => DEMO_USERS[id]?.name)
                .filter((name): name is string => Boolean(name)),
            alreadyMember: group.members.some((member) => member.id === viewer.id),
            assistantMode: group.assistant.mode,
        };
    }

    async joinGroup(token: string): Promise<ChatConversation> {
        const group = Object.values(this.state.groups).find(
            (item) => item.inviteToken === token,
        );
        if (!group) throw new Error('This invitation is no longer valid.');
        const viewer = this.getViewer();
        if (!group.members.some((member) => member.id === viewer.id)) {
            group.members.push({
                ...viewer,
                role: 'member',
                joinedAt: this.now().toISOString(),
            });
            group.memberCount += 1;
            this.markReadMarker(group.id, viewer.id);
            this.save();
            this.emit({ type: 'conversation-changed', conversationId: group.id });
        }
        return this.conversationFor(group.id);
    }

    async leaveGroup(conversationId: string): Promise<void> {
        const group = this.requireGroup(conversationId);
        const viewer = this.getViewer();
        if (
            group.leaderIds.includes(viewer.id) &&
            group.leaderIds.filter((id) => id !== viewer.id).length === 0 &&
            group.members.length > 1
        ) {
            throw new Error('Make another leader before leaving this group.');
        }
        group.members = group.members.filter((member) => member.id !== viewer.id);
        group.leaderIds = group.leaderIds.filter((id) => id !== viewer.id);
        group.adminIds = group.adminIds.filter((id) => id !== viewer.id);
        group.memberCount = Math.max(0, group.memberCount - 1);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async deleteGroup(conversationId: string): Promise<void> {
        const group = this.requireGroup(conversationId);
        const viewer = this.getViewer();
        if (!group.leaderIds.includes(viewer.id)) {
            throw new Error('Only group leaders can delete this group.');
        }
        delete this.state.groups[conversationId];
        this.state.messages = this.state.messages.filter(
            (message) => message.conversationId !== conversationId,
        );
        this.state.knowledge = this.state.knowledge.filter(
            (item) => item.conversationId !== conversationId,
        );
        this.state.openQuestions = this.state.openQuestions.filter(
            (item) => item.conversationId !== conversationId,
        );
        delete this.state.readMarkers[conversationId];
        delete this.state.pendingChoices[conversationId];
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async addLeader(conversationId: string, userId: string): Promise<void> {
        const group = this.requireLeader(conversationId);
        const member = group.members.find((item) => item.id === userId);
        if (!member) throw new Error('That person is not in this group.');
        if (!group.leaderIds.includes(userId)) group.leaderIds.push(userId);
        member.role = 'leader';
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async removeLeader(conversationId: string, userId: string): Promise<void> {
        const group = this.requireLeader(conversationId);
        if (group.leaderIds.length <= 1) {
            throw new Error('A group needs at least one leader.');
        }
        group.leaderIds = group.leaderIds.filter((id) => id !== userId);
        const member = group.members.find((item) => item.id === userId);
        if (member) member.role = 'member';
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async updateAssistantSettings(
        conversationId: string,
        input: AssistantSettingsInput,
    ): Promise<void> {
        const group = this.requireAssistantManager(conversationId);
        if (input.mode) {
            group.assistant.mode = input.mode;
        }
        if (input.pausedUntil !== undefined) {
            group.assistant.pausedUntil = input.pausedUntil;
        } else if (input.pauseMinutes !== undefined) {
            group.assistant.pausedUntil = input.pauseMinutes
                ? new Date(
                      this.now().getTime() + input.pauseMinutes * 60_000,
                  ).toISOString()
                : null;
        }
        this.save();
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async enableAssistant(
        conversationId: string,
        input: EnableAssistantInput,
    ): Promise<void> {
        const group = this.requireAssistantManager(conversationId);
        const viewer = this.getViewer();
        const canManageByPower = this.viewerHasPowerOnGroup(group, 'group_assistant.manage');
        const selectedIds = input.activityIds ?? [];
        let selectedOrgId: string | null = null;
        const chosen: ChatActivity[] = [];
        for (let i = 0; i < selectedIds.length; i += 1) {
            const activityId = selectedIds[i];
            if (activityId === undefined) continue;
            const activity = activityById(activityId);
            if (!activity) throw new Error('Activity not found.');
            if (!canManageByPower && !activity.editableBy.includes(viewer.id)) {
                throw new Error('You need edit rights on that activity to link it.');
            }
            if (selectedOrgId === null) {
                selectedOrgId = activity.orgId;
            } else if (selectedOrgId !== activity.orgId) {
                throw new Error('All linked activities must belong to the same organization.');
            }
            chosen.push(activity);
        }
        let nextOrgId = group.orgId;
        if (input.orgId !== undefined) {
            const requestedOrgId = `org-${input.orgId}`;
            if (group.orgId && group.orgId !== requestedOrgId) {
                throw new Error('Group is already bound to a different organization.');
            }
            nextOrgId = requestedOrgId;
        }
        if (selectedOrgId !== null) {
            if (group.orgId && group.orgId !== selectedOrgId) {
                throw new Error('Group is already bound to a different organization.');
            }
            nextOrgId = selectedOrgId;
        }
        for (let i = 0; i < chosen.length; i += 1) {
            const activity = chosen[i];
            if (activity && !group.activityIds.includes(activity.id)) {
                group.activityIds.push(activity.id);
            }
        }
        group.orgId = nextOrgId || group.orgId;
        const orgMatch = /^org-(\d+)$/.exec(group.orgId);
        group.orgNumericId = orgMatch ? Number(orgMatch[1]) : (group.orgNumericId ?? null);
        group.assistantEnabled = true;
        group.assistant.mode = input.mode ?? 'auto';
        this.save();
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async linkActivity(conversationId: string, activityId: number): Promise<void> {
        const group = this.requireAssistantManager(conversationId);
        const viewer = this.getViewer();
        const canManageByPower = this.viewerHasPowerOnGroup(group, 'group_assistant.manage');
        const activity = activityById(activityId);
        if (!activity) throw new Error('Activity not found.');
        if (!canManageByPower && !activity.editableBy.includes(viewer.id)) {
            throw new Error('You need edit rights on that activity to link it.');
        }
        if (!group.activityIds.includes(activityId)) {
            group.activityIds.push(activityId);
        }
        if (group.assistant.mode === 'mention_only') {
            group.assistant.mode = 'auto';
        }
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async unlinkActivity(conversationId: string, activityId: number): Promise<void> {
        const group = this.requireAssistantManager(conversationId);
        group.activityIds = group.activityIds.filter((id) => id !== activityId);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId });
    }

    async addKnowledge(conversationId: string, input: KnowledgeInput): Promise<void> {
        const group = this.requireAssistantManager(conversationId);
        const viewer = this.getViewer();
        const statement = input.statement.trim();
        if (!statement) throw new Error('Write what the assistant should remember.');
        const activityId =
            input.activityId === null
                ? undefined
                : input.activityId ?? group.activityIds[0];
        const added: KnowledgeItem = {
            id: `k-${this.nextMessageId('k')}`,
            conversationId: group.id,
            topic: input.topic?.trim() || inferTopic(statement),
            statement,
            authorId: viewer.id,
            authorName: viewer.name,
            createdAt: this.now().toISOString(),
            status: input.status,
            sourceKind: 'manual',
        };
        if (activityId !== undefined) added.activityId = activityId;
        this.state.knowledge.push(added);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async updateKnowledge(
        conversationId: string,
        knowledgeId: string,
        input: KnowledgeInput,
    ): Promise<void> {
        const group = this.requireAssistantManager(conversationId);
        const viewer = this.getViewer();
        const item = this.state.knowledge.find(
            (entry) =>
                entry.id === knowledgeId && entry.conversationId === conversationId,
        );
        if (!item) throw new Error('That knowledge item no longer exists.');
        const statement = input.statement.trim();
        if (!statement) throw new Error('Write what the assistant should remember.');
        item.statement = statement;
        item.topic = input.topic?.trim() || item.topic;
        item.status = input.status;
        if (input.activityId !== undefined) {
            if (input.activityId === null) {
                delete item.activityId;
            } else {
                item.activityId = input.activityId;
            }
        }
        item.sourceKind = 'manual';
        delete item.sourceMessageId;
        item.authorId = viewer.id;
        item.authorName = viewer.name;
        item.createdAt = this.now().toISOString();
        void group;
        this.save();
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async removeKnowledge(conversationId: string, knowledgeId: string): Promise<void> {
        this.requireAssistantManager(conversationId);
        this.state.knowledge = this.state.knowledge.filter(
            (item) =>
                item.id !== knowledgeId || item.conversationId !== conversationId,
        );
        this.save();
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
    }

    async resolveConflict(
        conversationId: string,
        questionId: string,
        input: ResolveConflictInput,
    ): Promise<ResolveConflictResult> {
        const group = this.requireAssistantManager(conversationId);
        const viewer = this.getViewer();
        const emptyResult = (suggestion: string): ResolveConflictResult => ({
            conflictId: questionId,
            clarificationSuggestion: suggestion,
            unchangedForeignItemIds: [],
            closedRelatedConflictIds: [],
        });
        const question = this.state.openQuestions.find(
            (item) =>
                item.id === questionId &&
                item.conversationId === conversationId &&
                item.kind === 'conflict',
        );
        if (!question) throw new Error('That conflict is no longer open.');
        if (question.status !== 'open') throw new Error('That conflict is no longer open.');
        const details = question.conflictDetails;
        if (!details) {
            question.status = 'answered';
            this.save();
            this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
            return emptyResult('');
        }

        if (input.action === 'confirm_core') {
            if (details.kind !== 'leader-vs-core') {
                throw new Error('Only activity-page conflicts can keep the activity page.');
            }
            const localIds = new Set(
                this.state.knowledge
                    .filter(
                        (item) =>
                            item.conversationId === conversationId &&
                            item.topic === details.topic &&
                            (!details.activityId ||
                                !item.activityId ||
                                item.activityId === details.activityId),
                    )
                    .map((item) => item.id),
            );
            this.state.knowledge = this.state.knowledge.filter(
                (item) => !localIds.has(item.id),
            );
            question.status = 'answered';
            this.save();
            this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
            const coreValue = details.coreValue?.trim() || 'the activity page';
            return emptyResult(`Quick update on ${details.topic}: ${coreValue}`);
        }

        if (details.kind !== 'leader-vs-leader') {
            throw new Error('Keep the activity page for this conflict.');
        }
        const option = details.options.find(
            (item) => item.id === input.winningItemId,
        );
        if (!option) throw new Error('Choose the answer to keep.');
        if (option.isActive === false) throw new Error('That option is no longer active.');

        this.state.knowledge = this.state.knowledge.filter(
            (item) =>
                !(
                    item.conversationId === conversationId &&
                    item.topic === details.topic &&
                    (!details.activityId ||
                        !item.activityId ||
                        item.activityId === details.activityId)
                ),
        );
        const winning: KnowledgeItem = {
            id: `k-${this.nextMessageId('k')}`,
            conversationId,
            topic: details.topic,
            statement: option.value,
            authorId: option.authorId ?? viewer.id,
            authorName: option.authorName ?? option.label,
            createdAt: this.now().toISOString(),
            status: 'answer',
            sourceKind: option.sourceKind ?? 'chat',
        };
        if (option.messageId) winning.sourceMessageId = option.messageId;
        if (details.activityId !== undefined) winning.activityId = details.activityId;
        this.state.knowledge.push(winning);

        question.status = 'answered';
        this.save();
        this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
        void group;
        return emptyResult(`Quick update on ${details.topic}: ${option.value}`);
    }

    async dismissOpenQuestion(conversationId: string, questionId: string): Promise<void> {
        this.requireAssistantManager(conversationId);
        const question = this.state.openQuestions.find(
            (item) => item.id === questionId && item.conversationId === conversationId,
        );
        if (question) {
            question.status = 'dismissed';
            this.save();
            this.emit({ type: 'conversation-changed', conversationId, reason: 'assistant' });
        }
    }

    async listLeaderNotifications(): Promise<LeaderNotification[]> {
        const viewer = this.getViewer();
        const notifications: LeaderNotification[] = [];
        for (const group of Object.values(this.state.groups)) {
            if (!group.leaderIds.includes(viewer.id)) continue;
            for (const question of this.state.openQuestions) {
                if (question.conversationId !== group.id) continue;
                if (question.status !== 'open') continue;
                if (this.state.dismissedNotificationIds.includes(question.id)) continue;
                notifications.push({
                    id: question.id,
                    conversationId: group.id,
                    conversationTitle: group.name,
                    questionMessageId: question.questionMessageId,
                    text: question.questionText,
                    askerName: firstName(question.askerName),
                    kind: question.kind,
                    createdAt: question.createdAt,
                });
            }
        }
        return notifications.sort(
            (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
        );
    }

    async dismissLeaderNotification(notificationId: string): Promise<void> {
        if (!this.state.dismissedNotificationIds.includes(notificationId)) {
            this.state.dismissedNotificationIds.push(notificationId);
            this.save();
        }
    }

    async draftReply(conversationId: string, messageId: string): Promise<DraftReply> {
        const direct = this.directChatFor(conversationId);
        if (!direct) throw new Error('Draft reply is available in direct messages.');
        const viewer = this.getViewer();
        if (!direct.participantIds.includes(viewer.id)) {
            throw new Error('This conversation is private.');
        }
        const canDraftReply =
            this.leadsAnyGroup(viewer.id) ||
            mockPersonaOrganizations(this.getViewerRole()).some((org) =>
                org.powers.includes('group_assistant.manage'),
            );
        if (!canDraftReply) {
            throw new Error('Draft reply is available to group leaders.');
        }
        const message = this.state.messages.find(
            (item) => item.id === messageId && item.conversationId === conversationId,
        );
        if (!message) throw new Error('Message not found.');
        const text = message.text.toLowerCase();
        if (/finals?|register|registration/.test(text)) {
            return {
                text: 'No — you don’t need to register again. Your Code Sprint registration covers the finals on 27 Dec at Innovation Hall B201.',
                sourceLabel: 'Code Sprint Finals',
                sources: [
                    {
                        kind: 'activity',
                        label: 'Code Sprint Finals',
                    },
                ],
            };
        }
        if (/certificate/.test(text)) {
            return {
                text: 'The certificate date is still with the teacher. I’ll post here as soon as it’s confirmed.',
                sourceLabel: 'Code Sprint 2026',
                sources: [
                    {
                        kind: 'knowledge',
                        label: 'Chandra · 13 Dec · Code Sprint 2026',
                    },
                ],
            };
        }
        if (/debate cup|first year/.test(text)) {
            return {
                text: 'Yes — Debate Cup is open to all students. Registration closes 20 Dec, 23:59.',
                sourceLabel: 'Debate Cup',
                sources: [
                    {
                        kind: 'activity',
                        label: 'Debate Cup',
                    },
                ],
            };
        }
        if (/food|lunch|dinner/.test(text)) {
            return {
                text: 'We don’t have the food details confirmed yet. I’ll post here when the organizers know.',
                sourceLabel: 'Code Sprint Finals',
                sources: [
                    {
                        kind: 'activity',
                        label: 'Code Sprint Finals',
                    },
                ],
            };
        }
        if (/venue|where/.test(text)) {
            return {
                text: 'Code Sprint is at Innovation Hall B201. For the finals, keep an eye on this chat — I’ll post the venue here.',
                sourceLabel: 'Code Sprint 2026',
                sources: [
                    {
                        kind: 'activity',
                        label: 'Code Sprint 2026',
                    },
                ],
            };
        }
        return {
            text: 'Thanks for asking — let me check with the organizers and get back to you here.',
            sourceLabel: 'Your groups',
            sources: [
                {
                    kind: 'knowledge',
                    label: 'Your groups',
                },
            ],
        };
    }

    private requireScheduledAction(scheduledActionId: string): ScheduledActionResponse {
        const item = this.state.scheduledActions[scheduledActionId];
        if (!item) {
            throw personalAssistantError(
                404,
                'scheduled_action_not_found',
                'Scheduled action not found.',
            );
        }
        return item;
    }

    private assertScheduledEditRev(item: ScheduledActionResponse, expectedEditRev: number): void {
        if (!Number.isSafeInteger(expectedEditRev) || expectedEditRev !== item.edit_rev) {
            throw personalAssistantError(
                409,
                'stale_scheduled_action',
                'This scheduled action changed elsewhere. Refresh and try again.',
                { current_scheduled_action: clone(item) },
            );
        }
    }

    private pushScheduledEvent(
        item: ScheduledActionResponse,
        eventType: NonNullable<ScheduledActionResponse['events']>[number]['event_type'],
        fromStatus: ScheduledActionResponse['status'] | null,
        toStatus: ScheduledActionResponse['status'],
        detail: Record<string, unknown> = {},
    ): void {
        if (!Array.isArray(item.events)) item.events = [];
        item.events.push({
            id: `sae-${item.id}-${item.events.length + 1}`,
            event_type: eventType,
            edit_rev: item.edit_rev,
            from_status: fromStatus,
            to_status: toStatus,
            detail,
            created_at: this.now().toISOString(),
        });
    }

    private refreshScheduledRunLabel(item: ScheduledActionResponse): void {
        item.run_at_local_label = item.run_at
            ? formatShanghaiScheduleLabel(item.run_at)
            : null;
    }

    private applyScheduledTrigger(
        item: ScheduledActionResponse,
        trigger: NonNullable<PatchScheduledActionRequest['trigger']>,
        nowMs: number,
    ): void {
        if (trigger.type === 'at_time') {
            if (!isValidScheduledRunAt(trigger.run_at, nowMs)) {
                throw personalAssistantError(
                    422,
                    'validation_failed',
                    'Pick a campus time at least 1 minute from now.',
                );
            }
            if (item.trigger_type === 'after_schedule') {
                item.run_at = trigger.run_at;
                this.refreshScheduledRunLabel(item);
                return;
            }
            item.trigger_type = 'at_time';
            item.run_at = trigger.run_at;
            item.relative_anchor = null;
            item.offset_minutes = null;
            this.refreshScheduledRunLabel(item);
            return;
        }
        if (trigger.type === 'relative_to_event') {
            if (item.trigger_type === 'after_schedule') {
                throw personalAssistantError(
                    422,
                    'validation_failed',
                    'Waiting chained steps cannot use a relative trigger.',
                );
            }
            const resolved = trigger.expected_resolved_run_at;
            if (!isValidScheduledRunAt(resolved, nowMs)) {
                throw personalAssistantError(
                    422,
                    'validation_failed',
                    'The resolved run time is outside the allowed window.',
                );
            }
            item.trigger_type = 'relative_to_event';
            item.run_at = resolved;
            item.relative_anchor = trigger.anchor;
            item.offset_minutes = trigger.offset_minutes;
            item.linked_activity_id = trigger.activity_id;
            item.linked_session_id = trigger.session_id ?? null;
            this.refreshScheduledRunLabel(item);
            if (item.action_type === 'post_group_notice') {
                const payload = { ...(item.action_payload ?? {}) };
                if (!payload.linked_activity_id) {
                    payload.linked_activity_id = trigger.activity_id;
                    payload.expected_facts_version =
                        payload.expected_facts_version ?? 'facts-0000000000000000';
                }
                item.action_payload = payload;
                item.linked_activity_title =
                    item.linked_activity_title ?? `Activity #${trigger.activity_id}`;
            }
            return;
        }
        throw personalAssistantError(422, 'validation_failed', 'Unsupported trigger.');
    }

    private applyScheduledNoticeMutation(
        item: ScheduledActionResponse,
        input: { updated_notice_title?: string | null; updated_notice_text?: string },
    ): boolean {
        const hasTitle = input.updated_notice_title !== undefined;
        const hasText = input.updated_notice_text !== undefined;
        if (!hasTitle && !hasText) return false;
        if (item.action_type !== 'post_group_notice') {
            throw personalAssistantError(
                422,
                'invalid_patch_for_action',
                'Only group notices can update notice text.',
            );
        }
        const payload = { ...(item.action_payload ?? {}) };
        if (hasTitle) {
            payload.title =
                typeof input.updated_notice_title === 'string'
                    ? input.updated_notice_title.trim()
                    : '';
        }
        if (hasText) {
            payload.text =
                typeof input.updated_notice_text === 'string'
                    ? input.updated_notice_text.trim()
                    : '';
        }
        item.action_payload = payload;
        return true;
    }

    private cancelScheduledRow(item: ScheduledActionResponse): void {
        const fromStatus = item.status;
        const nowIso = this.now().toISOString();
        item.status = 'cancelled';
        item.cancelled_at = nowIso;
        item.pause_reason = null;
        item.edit_rev += 1;
        this.pushScheduledEvent(item, 'cancelled', fromStatus, 'cancelled');
        for (const child of Object.values(this.state.scheduledActions)) {
            if (
                !child ||
                child.id === item.id ||
                child.depends_on_schedule_id !== item.id ||
                child.status !== 'waiting_parent'
            ) {
                continue;
            }
            const childFrom = child.status;
            child.status = 'cancelled';
            child.cancelled_at = nowIso;
            child.pause_reason = null;
            child.edit_rev += 1;
            this.pushScheduledEvent(child, 'cancelled', childFrom, 'cancelled', {
                cascade_from: item.id,
            });
        }
    }

    private applyScheduledProposalEffects(proposal: ProposalDetailResponse): void {
        const actions = Array.isArray(proposal.actions) ? proposal.actions : [];
        if (actions.length === 0) return;
        const firstType = (actions[0] as Record<string, unknown>)?.type;
        if (firstType === 'schedule_action') {
            const alignedIds = proposal.execution_result?.scheduled_action_ids ?? [];
            const byStepRef: Record<string, string> = {};
            const activityTitleById = new Map<number, string>();
            const activities = proposal.hydrated_entities?.activities;
            if (Array.isArray(activities)) {
                for (const activity of activities) {
                    if (activity && typeof activity.id === 'number' && typeof activity.title === 'string') {
                        activityTitleById.set(activity.id, activity.title);
                    }
                }
            }
            for (let index = 0; index < actions.length; index += 1) {
                const action = actions[index] as Record<string, unknown>;
                if (!action || action.type !== 'schedule_action') continue;
                const trigger =
                    action.trigger && typeof action.trigger === 'object'
                        ? (action.trigger as Record<string, unknown>)
                        : {};
                const innerAction =
                    action.action && typeof action.action === 'object'
                        ? (action.action as Record<string, unknown>)
                        : {};
                const id = alignedIds[index] ?? `sa-${proposal.proposal_id}-${index + 1}`;
                if (this.state.scheduledActions[id]) continue;
                const triggerType =
                    trigger.type === 'relative_to_event'
                        ? 'relative_to_event'
                        : trigger.type === 'after_schedule'
                          ? 'after_schedule'
                          : 'at_time';
                const stepRef = typeof action.step_ref === 'string' ? action.step_ref.trim() : '';
                const dependsOnRef =
                    typeof trigger.depends_on_ref === 'string'
                        ? trigger.depends_on_ref.trim()
                        : '';
                const parentId = dependsOnRef ? byStepRef[dependsOnRef] : undefined;
                if (stepRef) byStepRef[stepRef] = id;
                const runAt =
                    triggerType === 'after_schedule'
                        ? null
                        : triggerType === 'relative_to_event'
                          ? typeof trigger.expected_resolved_run_at === 'string'
                              ? trigger.expected_resolved_run_at
                              : null
                          : typeof trigger.run_at === 'string'
                            ? trigger.run_at
                            : null;
                const linkedActivityId =
                    typeof trigger.activity_id === 'number'
                        ? trigger.activity_id
                        : typeof innerAction.activity_id === 'number'
                          ? innerAction.activity_id
                          : typeof innerAction.linked_activity_id === 'number'
                            ? innerAction.linked_activity_id
                            : null;
                const title =
                    typeof action.title === 'string' && action.title.trim()
                        ? action.title.trim()
                        : 'Scheduled action';
                const item: ScheduledActionResponse = {
                    id,
                    org_id: proposal.org_id,
                    org_name: proposal.org_name,
                    title,
                    edit_rev: 1,
                    action_type:
                        typeof innerAction.type === 'string' ? innerAction.type : 'schedule_action',
                    action_payload: clone(innerAction),
                    trigger_type: triggerType,
                    run_at: runAt,
                    run_at_local_label: formatShanghaiScheduleLabel(runAt),
                    display_timezone: 'Asia/Shanghai',
                    linked_activity_id: linkedActivityId,
                    linked_activity_title:
                        linkedActivityId !== null
                            ? activityTitleById.get(linkedActivityId) ?? null
                            : null,
                    linked_session_id:
                        typeof trigger.session_id === 'number' ? trigger.session_id : null,
                    relative_anchor:
                        triggerType === 'relative_to_event' && typeof trigger.anchor === 'string'
                            ? trigger.anchor
                            : null,
                    offset_minutes:
                        triggerType === 'relative_to_event' &&
                        typeof trigger.offset_minutes === 'number'
                            ? trigger.offset_minutes
                            : null,
                    depends_on_schedule_id: parentId ?? null,
                    depends_on_title: parentId
                        ? this.state.scheduledActions[parentId]?.title ?? null
                        : null,
                    delay_minutes:
                        typeof trigger.delay_minutes === 'number' ? trigger.delay_minutes : 0,
                    stale_policy:
                        action.stale_policy === 'auto_shift_only'
                            ? 'auto_shift_only'
                            : 'pause_on_change',
                    status: triggerType === 'after_schedule' ? 'waiting_parent' : 'pending',
                    pause_reason: null,
                    attempts: 0,
                    max_attempts: 4,
                    execution_result: null,
                    error_code: null,
                    error_message: null,
                    executed_at: null,
                    cancelled_at: null,
                    created_at: this.now().toISOString(),
                    events: [],
                };
                this.pushScheduledEvent(
                    item,
                    'created',
                    null,
                    item.status,
                    { trigger_type: triggerType },
                );
                this.state.scheduledActions[id] = item;
            }
            return;
        }
        if (
            firstType !== 'reschedule_scheduled_action' &&
            firstType !== 'cancel_scheduled_action' &&
            firstType !== 'resume_scheduled_action'
        ) {
            return;
        }
        for (const raw of actions) {
            const action = raw as Record<string, unknown>;
            if (!action || typeof action.scheduled_action_id !== 'string') continue;
            const item = this.state.scheduledActions[action.scheduled_action_id];
            if (!item) continue;
            try {
                if (action.type === 'cancel_scheduled_action') {
                    if (item.status !== 'cancelled') this.cancelScheduledRow(item);
                    continue;
                }
                if (
                    action.type === 'reschedule_scheduled_action' &&
                    (item.status === 'pending' || item.status === 'waiting_parent')
                ) {
                    if (item.status === 'waiting_parent' && action.trigger) continue;
                    if (typeof action.delay_minutes === 'number') {
                        item.delay_minutes = action.delay_minutes;
                    }
                    if (action.trigger && typeof action.trigger === 'object') {
                        this.applyScheduledTrigger(
                            item,
                            action.trigger as NonNullable<PatchScheduledActionRequest['trigger']>,
                            this.now().getTime(),
                        );
                    }
                    this.applyScheduledNoticeMutation(item, action as {
                        updated_notice_title?: string | null;
                        updated_notice_text?: string;
                    });
                    item.edit_rev += 1;
                    this.pushScheduledEvent(
                        item,
                        action.trigger ? 'rescheduled' : 'edited',
                        item.status,
                        item.status,
                    );
                }
                if (
                    action.type === 'resume_scheduled_action' &&
                    item.status === 'paused_stale'
                ) {
                    if (action.trigger && typeof action.trigger === 'object') {
                        this.applyScheduledTrigger(
                            item,
                            action.trigger as NonNullable<PatchScheduledActionRequest['trigger']>,
                            this.now().getTime(),
                        );
                    }
                    this.applyScheduledNoticeMutation(item, action as {
                        updated_notice_title?: string | null;
                        updated_notice_text?: string;
                    });
                    item.status = 'pending';
                    item.pause_reason = null;
                    item.attempts = 0;
                    item.edit_rev += 1;
                    this.pushScheduledEvent(item, 'resumed', 'paused_stale', 'pending');
                }
            } catch {
                // Proposal already executed; keep mock state consistent and non-blocking.
            }
        }
    }

    async listScheduledActions(
        query: ScheduledActionsListQuery = {},
    ): Promise<ScheduledActionsListResponse> {
        const items = Object.values(this.state.scheduledActions)
            .filter((item) => item && typeof item.id === 'string')
            .filter((item) => {
                if (query.org_id !== undefined && item.org_id !== query.org_id) return false;
                if (query.status !== undefined && item.status !== query.status) return false;
                if (
                    query.activity_id !== undefined &&
                    item.linked_activity_id !== query.activity_id
                ) {
                    return false;
                }
                return true;
            })
            .map((item) => clone(item));
        const total = items.length;
        const limit =
            typeof query.limit === 'number' && Number.isSafeInteger(query.limit) && query.limit > 0
                ? query.limit
                : 50;
        return { items: items.slice(0, limit), total };
    }

    async getScheduledAction(
        scheduledActionId: string,
    ): Promise<ScheduledActionResponse | null> {
        const item = this.state.scheduledActions[scheduledActionId];
        return item ? clone(item) : null;
    }

    async patchScheduledAction(
        scheduledActionId: string,
        input: PatchScheduledActionRequest,
    ): Promise<ScheduledActionResponse> {
        const item = this.requireScheduledAction(scheduledActionId);
        if (item.status === 'paused_stale') {
            throw personalAssistantError(
                409,
                'schedule_paused_stale',
                'Resume this paused action instead of editing it.',
                { current_scheduled_action: clone(item) },
            );
        }
        if (item.status !== 'pending' && item.status !== 'waiting_parent') {
            throw personalAssistantError(
                409,
                'invalid_scheduled_action_state',
                'This scheduled action can no longer be edited.',
                { current_scheduled_action: clone(item) },
            );
        }
        this.assertScheduledEditRev(item, input.expected_edit_rev);
        if (
            input.trigger === undefined &&
            input.delay_minutes === undefined &&
            input.updated_notice_title === undefined &&
            input.updated_notice_text === undefined
        ) {
            throw personalAssistantError(
                422,
                'validation_failed',
                'Provide a new time, delay or notice update.',
            );
        }
        if (input.trigger !== undefined && input.delay_minutes !== undefined) {
            throw personalAssistantError(
                422,
                'validation_failed',
                'Provide either a trigger or a delay, not both.',
            );
        }
        let rescheduled = false;
        if (item.status === 'waiting_parent') {
            if (input.trigger !== undefined) {
                throw personalAssistantError(
                    422,
                    'validation_failed',
                    'Waiting chained steps cannot take a new trigger.',
                );
            }
            if (input.delay_minutes !== undefined) {
                if (
                    !Number.isSafeInteger(input.delay_minutes) ||
                    input.delay_minutes < 0 ||
                    input.delay_minutes > 10080
                ) {
                    throw personalAssistantError(
                        422,
                        'validation_failed',
                        'Delay must be between 0 and 10080 minutes.',
                    );
                }
                item.delay_minutes = input.delay_minutes;
            }
            const noticeChanged = this.applyScheduledNoticeMutation(item, input);
            if (input.delay_minutes === undefined && !noticeChanged) {
                throw personalAssistantError(
                    422,
                    'validation_failed',
                    'Provide a delay or notice update.',
                );
            }
            item.edit_rev += 1;
            this.pushScheduledEvent(item, 'edited', 'waiting_parent', 'waiting_parent');
            this.save();
            return clone(item);
        }
        if (input.delay_minutes !== undefined) {
            throw personalAssistantError(
                422,
                'validation_failed',
                'Delay changes only apply to waiting chained steps.',
            );
        }
        if (input.trigger !== undefined) {
            this.applyScheduledTrigger(item, input.trigger, this.now().getTime());
            rescheduled = true;
        }
        const noticeChanged = this.applyScheduledNoticeMutation(item, input);
        if (!rescheduled && !noticeChanged) {
            throw personalAssistantError(
                422,
                'validation_failed',
                'Provide a new time or notice update.',
            );
        }
        item.edit_rev += 1;
        this.pushScheduledEvent(
            item,
            rescheduled ? 'rescheduled' : 'edited',
            'pending',
            'pending',
        );
        this.save();
        return clone(item);
    }

    async resumeScheduledAction(
        scheduledActionId: string,
        input: ResumeScheduledActionRequest,
    ): Promise<ScheduledActionResponse> {
        const item = this.requireScheduledAction(scheduledActionId);
        if (item.status !== 'paused_stale') {
            throw personalAssistantError(
                409,
                'scheduled_action_not_paused',
                'Only paused actions can be resumed.',
                { current_scheduled_action: clone(item) },
            );
        }
        this.assertScheduledEditRev(item, input.expected_edit_rev);
        const nowMs = this.now().getTime();
        const triggerRequired =
            item.pause_reason === 'trigger_time_passed' ||
            item.pause_reason === 'anchor_session_deleted' ||
            (typeof item.run_at === 'string' &&
                Number.isFinite(Date.parse(item.run_at)) &&
                Date.parse(item.run_at) <= nowMs + 60_000);
        if (triggerRequired && !input.trigger) {
            throw personalAssistantError(
                422,
                'validation_failed',
                'Pick a new campus time before resuming this action.',
            );
        }
        if (input.trigger !== undefined) {
            this.applyScheduledTrigger(item, input.trigger, nowMs);
        }
        this.applyScheduledNoticeMutation(item, input);
        item.status = 'pending';
        item.pause_reason = null;
        item.attempts = 0;
        item.edit_rev += 1;
        this.pushScheduledEvent(item, 'resumed', 'paused_stale', 'pending');
        this.save();
        return clone(item);
    }

    async cancelScheduledAction(
        scheduledActionId: string,
        input: ScheduledActionEditRevRequest,
    ): Promise<ScheduledActionResponse> {
        const item = this.requireScheduledAction(scheduledActionId);
        if (item.status === 'cancelled') return clone(item);
        if (
            item.status !== 'waiting_parent' &&
            item.status !== 'pending' &&
            item.status !== 'paused_stale'
        ) {
            throw personalAssistantError(
                409,
                'invalid_scheduled_action_state',
                'This scheduled action can no longer be cancelled.',
                { current_scheduled_action: clone(item) },
            );
        }
        this.assertScheduledEditRev(item, input.expected_edit_rev);
        this.cancelScheduledRow(item);
        this.save();
        return clone(item);
    }

    async runScheduledActionNow(
        scheduledActionId: string,
        input: ScheduledActionEditRevRequest,
    ): Promise<ScheduledActionResponse> {
        const item = this.requireScheduledAction(scheduledActionId);
        if (item.status === 'paused_stale') {
            throw personalAssistantError(
                409,
                'schedule_paused_stale',
                'Resume this paused action before running it now.',
                { current_scheduled_action: clone(item) },
            );
        }
        if (item.status !== 'pending') {
            throw personalAssistantError(
                409,
                'scheduled_action_not_runnable',
                'Only pending actions can be queued to run now.',
                { current_scheduled_action: clone(item) },
            );
        }
        this.assertScheduledEditRev(item, input.expected_edit_rev);
        return clone(item);
    }

    async openPersonalAssistantDm(): Promise<PersonalAssistantDmInfo> {
        const viewer = this.getViewer();
        const organizations = mockPersonaOrganizations(this.getViewerRole());
        if (organizations.length === 0) {
            return {
                eligible: false,
                conversationId: null,
                agentSub: null,
                assistantName: null,
                defaultTimezone: 'Asia/Shanghai',
                organizations: [],
            };
        }
        return {
            eligible: true,
            conversationId: this.personalConversationId(),
            agentSub: personalAssistantAgentIdForUser(viewer.id),
            assistantName: PERSONAL_ASSISTANT_AGENT_NAME,
            defaultTimezone: 'Asia/Shanghai',
            organizations: organizations.map((org) => ({
                orgId: org.orgId,
                name: org.name,
                role: org.role,
                isActing: org.isActing,
                displayTitle: org.displayTitle,
                powers: org.powers,
                can_manage_members: org.canManageMembers,
                can_manage_acting_presidents: org.canManageActingPresidents,
                canManageMembers: org.canManageMembers,
                canManageActingPresidents: org.canManageActingPresidents,
            })),
        };
    }

    async getActionSchema(): Promise<ActionSchemaCatalogResponse> {
        if (mockPersonaOrganizations(this.getViewerRole()).length === 0) {
            throw personalAssistantError(
                403,
                'permission_denied',
                'Organizer access is no longer active',
            );
        }
        return clone(MOCK_ACTION_SCHEMA_CATALOG);
    }

    private effectiveProposalEditMeta(
        proposal: ProposalDetailResponse,
    ): ProposalEditMetaResponse {
        const meta = proposal.edit_meta;
        if (meta && typeof meta === 'object') {
            const baselineRaw = meta.ai_baseline_revision;
            const baseline =
                typeof baselineRaw === 'number' &&
                Number.isSafeInteger(baselineRaw) &&
                baselineRaw >= 1
                    ? baselineRaw
                    : proposal.revision;
            return {
                edit_source: meta.edit_source === 'user_patch' ? 'user_patch' : 'ai',
                ai_baseline_revision: baseline,
                user_edited_paths: Array.isArray(meta.user_edited_paths)
                    ? meta.user_edited_paths.filter(
                          (item): item is string => typeof item === 'string',
                      )
                    : [],
            };
        }
        return {
            edit_source: 'ai',
            ai_baseline_revision: proposal.revision,
            user_edited_paths: [],
        };
    }

    private ensureProposalBaseline(
        proposal: ProposalDetailResponse,
    ): MockProposalBaseline {
        const meta = this.effectiveProposalEditMeta(proposal);
        const stored = this.state.proposalBaselines[proposal.proposal_id];
        const hasUserPatchMeta =
            Boolean(proposal.edit_meta) && meta.edit_source === 'user_patch';
        if (hasUserPatchMeta) {
            if (stored && stored.revision === meta.ai_baseline_revision) {
                return clone(stored);
            }
            const fallback: MockProposalBaseline = {
                revision: meta.ai_baseline_revision,
                actions: clone(proposal.actions),
                preferred_variant: proposal.preferred_variant,
            };
            this.state.proposalBaselines[proposal.proposal_id] = fallback;
            return clone(fallback);
        }
        const baseline: MockProposalBaseline = {
            revision: proposal.revision,
            actions: clone(proposal.actions),
            preferred_variant: proposal.preferred_variant,
        };
        this.state.proposalBaselines[proposal.proposal_id] = baseline;
        return clone(baseline);
    }

    private resolveDraftVariantsAndBlockers(
        candidateActions: readonly Record<string, unknown>[],
    ): { allowedVariants: ProposalVariant[]; publishBlockers: string[] } {
        const powers = this.currentOperationalPowers();
        const first = candidateActions[0];
        if (isPlainRecord(first) && first.type === 'create_activity_bundle') {
            const blockers: string[] = [];
            const sessions = Array.isArray(first.sessions) ? first.sessions : [];
            if (sessions.length === 0) {
                blockers.push('Add at least one session to publish.');
            }
            if (!powers.has('activity.publish')) {
                blockers.push('Missing activity.publish permission.');
            }
            return {
                allowedVariants: blockers.length === 0 ? ['publish', 'draft'] : ['draft'],
                publishBlockers: blockers,
            };
        }
        return {
            allowedVariants: ['execute'],
            publishBlockers: [],
        };
    }

    private commitProposalDraftPatch(
        proposal: ProposalDetailResponse,
        patch: {
            actions: V2Action[];
            preferred_variant: ProposalVariant;
            allowed_variants: ProposalVariant[];
            publish_blockers: string[];
            edit_meta: ProposalEditMetaResponse;
        },
    ): ReturnType<typeof normalizeProposalDetail> {
        const updated: ProposalDetailResponse = clone(proposal);
        updated.revision = proposal.revision + 1;
        updated.actions = clone(patch.actions);
        updated.preferred_variant = patch.preferred_variant;
        updated.allowed_variants = [...patch.allowed_variants];
        updated.publish_blockers = [...patch.publish_blockers];
        updated.edit_meta = clone(patch.edit_meta);
        const firstAction = patch.actions[0];
        if (
            firstAction &&
            firstAction.type === 'create_activity_bundle' &&
            typeof firstAction.title === 'string' &&
            firstAction.title.trim()
        ) {
            updated.title = `Create ${firstAction.title.trim()}`;
        }
        updated.origin = 'self';
        updated.expires_at = proposal.expires_at;
        updated.updated_at = this.now().toISOString();
        this.state.proposals[updated.proposal_id] = updated;
        this.save();
        return normalizeProposalDetail(clone(updated));
    }

    async patchProposalDraft(
        proposalId: string,
        input: ProposalDraftPatchRequest,
    ): Promise<ReturnType<typeof normalizeProposalDetail>> {
        // Mirror CAMS: validate request envelope BEFORE proposal lookup / state checks.
        const parsedEnvelope = validateDraftPatchEnvelope(input);

        if (mockPersonaOrganizations(this.getViewerRole()).length === 0) {
            throw personalAssistantError(
                403,
                'permission_denied',
                'Organizer access is no longer active',
            );
        }
        const id = typeof proposalId === 'string' ? proposalId.trim() : '';
        if (!id) {
            throw personalAssistantError(404, 'proposal_not_found', 'Proposal not found.');
        }
        if (id === 'mock-prop-forbidden') {
            throw personalAssistantError(
                403,
                'permission_denied',
                'Organizer access is no longer active',
            );
        }
        const proposal = this.state.proposals[id];
        if (!proposal) {
            throw personalAssistantError(404, 'proposal_not_found', 'Proposal not found.');
        }
        if ((proposal.origin ?? 'self') === 'member_request') {
            throw personalAssistantError(
                403,
                'member_request_read_only',
                'Member approval requests are read-only and cannot be edited directly',
            );
        }
        if (proposal.status === 'executing') {
            throw personalAssistantError(
                409,
                'proposal_executing',
                'This proposal is currently being applied',
            );
        }
        if (proposal.status === 'expired') {
            throw personalAssistantError(409, 'proposal_expired', 'This proposal has expired');
        }
        if (proposal.status !== 'pending_approval') {
            throw personalAssistantError(
                409,
                'proposal_already_decided',
                'This proposal can no longer be edited',
            );
        }
        if (this.expirePersonalProposalIfNeeded(proposal)) {
            throw personalAssistantError(409, 'proposal_expired', 'This proposal has expired');
        }
        if (parsedEnvelope.expectedRevision !== proposal.revision) {
            throw personalAssistantError(
                409,
                'proposal_stale_revision',
                'Proposal has been updated; refresh and try again',
            );
        }

        if (parsedEnvelope.reset) {
            const meta = this.effectiveProposalEditMeta(proposal);
            if (meta.ai_baseline_revision === proposal.revision) {
                return normalizeProposalDetail(clone(proposal));
            }
            const baseline = this.ensureProposalBaseline(proposal);
            const candidateActions = clone(
                baseline.actions,
            ) as unknown as Record<string, unknown>[];
            const powers = this.currentOperationalPowers();
            const errors = validateDraftActions(candidateActions, powers);
            if (errors.length > 0) {
                throw draftValidationError(errors);
            }
            const { allowedVariants, publishBlockers } =
                this.resolveDraftVariantsAndBlockers(candidateActions);
            const resolvedPreferred = allowedVariants.includes(baseline.preferred_variant)
                ? baseline.preferred_variant
                : allowedVariants[0]!;
            if (
                canonicalizeForCompare(candidateActions) ===
                    canonicalizeForCompare(proposal.actions) &&
                resolvedPreferred === proposal.preferred_variant
            ) {
                return normalizeProposalDetail(clone(proposal));
            }
            return this.commitProposalDraftPatch(proposal, {
                actions: clone(baseline.actions),
                preferred_variant: resolvedPreferred,
                allowed_variants: allowedVariants,
                publish_blockers: publishBlockers,
                edit_meta: {
                    edit_source: 'user_patch',
                    ai_baseline_revision: baseline.revision,
                    user_edited_paths: [],
                },
            });
        }

        const candidateActions = parsedEnvelope.actions ?? [];
        const lockError = checkDraftActionTypeLock(proposal.actions, candidateActions);
        if (lockError) {
            throw personalAssistantError(
                422,
                'action_type_change_unsupported',
                'Direct edits cannot switch top-level action types; ask the assistant in chat to change the proposal type.',
                { errors: [lockError] },
            );
        }
        const powers = this.currentOperationalPowers();
        const errors = validateDraftActions(candidateActions, powers);
        if (errors.length > 0) {
            throw draftValidationError(errors);
        }
        const { allowedVariants, publishBlockers } =
            this.resolveDraftVariantsAndBlockers(candidateActions);
        const explicitPreferred = parsedEnvelope.preferredVariant;
        let resolvedPreferred: ProposalVariant;
        if (explicitPreferred !== null) {
            if (!allowedVariants.includes(explicitPreferred)) {
                const message = `Variant '${String(explicitPreferred)}' is not allowed for this proposal`;
                throw personalAssistantError(422, 'invalid_variant', message, {
                    allowed_variants: allowedVariants,
                    errors: [
                        makeDraftValidationError(
                            0,
                            'preferred_variant',
                            'preferred_variant',
                            'invalid_variant',
                            message,
                        ),
                    ],
                });
            }
            resolvedPreferred = explicitPreferred;
        } else {
            resolvedPreferred = allowedVariants.includes(proposal.preferred_variant)
                ? proposal.preferred_variant
                : allowedVariants[0]!;
        }
        if (
            canonicalizeForCompare(candidateActions) ===
                canonicalizeForCompare(proposal.actions) &&
            resolvedPreferred === proposal.preferred_variant
        ) {
            return normalizeProposalDetail(clone(proposal));
        }
        const baseline = this.ensureProposalBaseline(proposal);
        const userEditedPaths = collectEditedPaths(
            baseline.actions,
            candidateActions,
            'actions',
            [],
        );
        return this.commitProposalDraftPatch(proposal, {
            actions: candidateActions as unknown as V2Action[],
            preferred_variant: resolvedPreferred,
            allowed_variants: allowedVariants,
            publish_blockers: publishBlockers,
            edit_meta: {
                edit_source: 'user_patch',
                ai_baseline_revision: baseline.revision,
                user_edited_paths: userEditedPaths,
            },
        });
    }

    private expirePersonalProposalIfNeeded(proposal: ProposalDetailResponse): boolean {
        if (proposal.status !== 'pending_approval') return false;
        const expiresMs = Date.parse(proposal.expires_at);
        if (!Number.isFinite(expiresMs) || expiresMs > this.now().getTime()) return false;
        proposal.status = 'expired';
        proposal.updated_at = this.now().toISOString();
        this.save();
        return true;
    }

    async getProposal(proposalId: string): Promise<ReturnType<typeof normalizeProposalDetail> | null> {
        if (proposalId === 'mock-prop-forbidden') {
            throw personalAssistantError(
                403,
                'permission_denied',
                'Organizer access is no longer active',
            );
        }
        const proposal = this.state.proposals[proposalId];
        if (!proposal) return null;
        this.expirePersonalProposalIfNeeded(proposal);
        return normalizeProposalDetail(clone(proposal));
    }

    async decideProposal(
        proposalId: string,
        input: ProposalDecisionRequest,
    ): Promise<ReturnType<typeof normalizeProposalDetail>> {
        const proposal = this.state.proposals[proposalId];
        if (!proposal) {
            throw personalAssistantError(404, 'proposal_not_found', 'Proposal not found.');
        }
        this.expirePersonalProposalIfNeeded(proposal);
        if (proposalId === 'mock-prop-forbidden') {
            throw personalAssistantError(
                403,
                'permission_denied',
                'Organizer access is no longer active',
            );
        }
        if (
            input.decision === 'approve' &&
            Array.isArray(proposal.missing_powers) &&
            proposal.missing_powers.length > 0
        ) {
            throw personalAssistantError(
                403,
                'permission_denied',
                `You no longer have permission to approve this action (${proposal.missing_powers
                    .map(missingPowerLabel)
                    .join(', ')}).`,
            );
        }
        if (proposal.status === 'expired') {
            throw personalAssistantError(
                409,
                'proposal_expired',
                'This proposal has expired. Ask the assistant to draft again.',
                { current_proposal: clone(proposal) },
            );
        }
        if (
            proposal.status === 'superseded' ||
            input.revision < proposal.revision
        ) {
            throw personalAssistantError(
                409,
                'proposal_superseded',
                'A newer revision is available.',
                { current_proposal: clone(proposal) },
            );
        }
        if (input.revision !== proposal.revision) {
            throw personalAssistantError(
                409,
                'proposal_superseded',
                'This revision is out of date.',
                { current_proposal: clone(proposal) },
            );
        }
        if (proposal.status !== 'pending_approval') {
            throw personalAssistantError(
                409,
                'proposal_already_decided',
                'This proposal was already decided.',
                { current_proposal: clone(proposal) },
            );
        }
        const nowIso = this.now().toISOString();
        if (input.decision === 'cancel') {
            proposal.status = 'cancelled';
            proposal.decision = {
                decision: 'cancel',
                variant: null,
                decided_at: nowIso,
            };
            proposal.updated_at = nowIso;
            if (this.state.personalAssistant.activeProposalId === proposal.proposal_id) {
                this.state.personalAssistant.activeProposalId = null;
            }
            this.save();
            this.emit({
                type: 'conversation-changed',
                conversationId: proposal.conversation_id,
                reason: 'metadata',
            });
            return normalizeProposalDetail(clone(proposal));
        }
        if (input.decision !== 'approve') {
            throw personalAssistantError(
                422,
                'validation_failed',
                'Unknown proposal decision.',
            );
        }
        const variant: ProposalVariant | null = input.variant ?? null;
        if (!variant || !proposal.allowed_variants.includes(variant)) {
            throw personalAssistantError(
                409,
                'invalid_variant',
                'That option is not available for this revision.',
                { current_proposal: clone(proposal) },
            );
        }
        const firstApprovedAction = (proposal.actions[0] ?? {}) as Record<string, unknown>;
        const noticeAction = recordOf(firstApprovedAction.post_publish_notice);
        const overrides = sanitizeDecisionOverrides(input.overrides);
        if (overrides && noticeAction) {
            const allowedTargets = new Set(stringListOf(noticeAction.conversation_ids));
            if (Array.isArray(overrides.selected_notice_conversation_ids)) {
                const invalid = overrides.selected_notice_conversation_ids.some(
                    (id) => !allowedTargets.has(id),
                );
                if (invalid) {
                    throw personalAssistantError(
                        422,
                        'validation_failed',
                        'Selected notice groups must be a subset of the proposed targets.',
                    );
                }
            }
        }
        const isLaunchHandoff =
            variant === 'execute' &&
            proposal.kind === 'create_activity_bundle' &&
            Boolean(noticeAction) &&
            !proposal.allowed_variants.includes('publish');
        if (isLaunchHandoff) {
            const title =
                typeof firstApprovedAction.title === 'string' && firstApprovedAction.title.trim()
                    ? firstApprovedAction.title.trim()
                    : proposal.title.replace(/^Create\s+/i, '').trim() || 'activity';
            const handedOffId = `mock-prop-member-req-from-${proposal.proposal_id}`;
            proposal.status = 'executed';
            proposal.decision = {
                decision: 'approve',
                variant,
                decided_at: nowIso,
            };
            proposal.execution_result = emptyLaunchExecutionResult(
                `Sent request to Organization President to publish & announce ${title}.`,
                { handed_off_proposal_id: handedOffId },
            );
            proposal.updated_at = nowIso;
            if (this.state.personalAssistant.activeProposalId === proposal.proposal_id) {
                this.state.personalAssistant.activeProposalId = null;
            }
            this.createInboundLaunchRequest(proposal, handedOffId);
            const handoffPayload = personalAssistantProposalReply(proposal, variant);
            const handoffMessage = this.pushPersonalAgentMessage(handoffPayload);
            this.save();
            this.emitPersonalMessage(handoffMessage);
            return normalizeProposalDetail(clone(proposal));
        }
        proposal.status = 'executed';
        proposal.decision = {
            decision: 'approve',
            variant,
            decided_at: nowIso,
            ...(overrides ? { overrides } : {}),
        };
        proposal.execution_result = buildPersonalExecutionResult(
            proposal,
            variant,
            overrides,
        );
        proposal.updated_at = nowIso;
        this.applyScheduledProposalEffects(proposal);
        if (this.state.personalAssistant.activeProposalId === proposal.proposal_id) {
            this.state.personalAssistant.activeProposalId = null;
        }
        if (firstApprovedAction.type === 'submit_president_request') {
            this.createInboundMemberRequest(proposal);
        }
        const donePayload = personalAssistantProposalReply(proposal, variant);
        const doneMessage = this.pushPersonalAgentMessage(donePayload);
        this.save();
        this.emitPersonalMessage(doneMessage);
        return normalizeProposalDetail(clone(proposal));
    }

    private nextPersonalProposalId(base: string): string {
        if (!this.state.proposals[base]) return base;
        const suffix = this.state.personalAssistant.nextProposalSuffix;
        this.state.personalAssistant.nextProposalSuffix = suffix + 1;
        return `${base}-${suffix}`;
    }

    private activePersonalProposal(): ProposalDetailResponse | null {
        const id = this.state.personalAssistant.activeProposalId;
        if (!id) return null;
        return this.state.proposals[id] ?? null;
    }

    private storePersonalProposal(proposal: ProposalDetailResponse): void {
        const origin = proposal.origin ?? 'self';
        if (origin === 'self') {
            const active = this.activePersonalProposal();
            if (
                active &&
                (active.origin ?? 'self') === 'self' &&
                active.status === 'pending_approval' &&
                active.proposal_id !== proposal.proposal_id
            ) {
                active.status = 'superseded';
                active.updated_at = this.now().toISOString();
            }
            this.state.personalAssistant.activeProposalId = proposal.proposal_id;
        }
        this.state.proposals[proposal.proposal_id] = proposal;
        this.save();
    }

    private pushPersonalAgentMessage(
        payload: PersonalAssistantMessage,
        createdAt?: string,
    ): ChatMessage {
        const text =
            payload.kind === 'proposal'
                ? `${payload.headline}: ${payload.summary}`
                : payload.body;
        const viewer = this.getViewer();
        const message: ChatMessage = {
            id: this.nextMessageId('pa'),
            conversationId: this.personalConversationId(),
            senderId: personalAssistantAgentIdForUser(viewer.id),
            senderName: PERSONAL_ASSISTANT_AGENT_NAME,
            senderKind: 'agent',
            text,
            createdAt: createdAt ?? this.nextPersonalMessageTimestamp(),
            mentions: [],
            personalAssistant: payload,
        };
        this.state.messages.push(message);
        return message;
    }

    private emitPersonalMessage(message: ChatMessage): void {
        this.emit({
            type: 'message',
            conversationId: message.conversationId,
            message,
        });
        this.emit({
            type: 'conversation-changed',
            conversationId: message.conversationId,
            reason: 'assistant',
        });
    }

    private replyPersonal(
        payload: PersonalAssistantMessage,
        createdAt?: string,
    ): ChatMessage {
        const message = this.pushPersonalAgentMessage(payload, createdAt);
        this.save();
        this.emitPersonalMessage(message);
        return message;
    }

    private pushPersonalProposalMessage(
        proposal: ProposalDetailResponse,
        pointerRevision: number,
        options: {
            body?: string;
            summary?: string;
            suggestions?: Array<{ label: string; message: string }>;
            createdAt?: string;
        } = {},
    ): ChatMessage {
        const payload: Extract<PersonalAssistantMessage, { kind: 'proposal' }> = {
            kind: 'proposal',
            headline: 'Review proposal',
            body:
                options.body ??
                (pointerRevision < proposal.revision
                    ? `Earlier revision ${pointerRevision} of ${proposal.title}.`
                    : `Ready to apply ${proposal.title}.`),
            proposalId: proposal.proposal_id,
            revision: pointerRevision,
            proposalKind: proposal.kind,
            summary: options.summary ?? proposal.summary,
            suggestions: options.suggestions ?? [],
            ...(proposal.origin === 'member_request'
                ? { origin: 'member_request' as const }
                : {}),
            ...(proposal.origin === 'member_request' && proposal.requested_by_name
                ? { requestedByName: proposal.requested_by_name }
                : {}),
        };
        return this.pushPersonalAgentMessage(payload, options.createdAt);
    }

    private proposalPointerSuggestions(
        proposal: ProposalDetailResponse,
    ): Array<{ label: string; message: string }> {
        if (
            proposal.kind === 'create_activity_bundle' &&
            proposal.status === 'pending_approval' &&
            (proposal.proposal_id.includes('debate-launch') ||
                Boolean(
                    recordOf(
                        ((proposal.actions[0] ?? {}) as Record<string, unknown>)
                            .post_publish_notice,
                    ),
                ))
        ) {
            return [
                {
                    label: 'Change audience to 80 seats',
                    message: 'change audience to 80 seats',
                },
                {
                    label: 'Remove Tech Team from notice',
                    message: 'remove Tech Team from notice',
                },
            ];
        }
        if (
            proposal.kind === 'create_activity_bundle' &&
            proposal.status === 'pending_approval' &&
            proposal.proposal_id.startsWith('mock-prop-create')
        ) {
            return [
                {
                    label: 'Change seats to 80',
                    message: 'Change seats to 80 and add questions',
                },
                { label: 'Add a question', message: 'Add application questions' },
                { label: 'Move to 2:30', message: 'Move to 2:30' },
            ];
        }
        return [];
    }

    private publishPersonalProposal(
        proposal: ProposalDetailResponse,
        body: string,
        suggestions: Array<{ label: string; message: string }> = [],
    ): void {
        this.storePersonalProposal(proposal);
        const message = this.pushPersonalProposalMessage(proposal, proposal.revision, {
            body,
            suggestions,
        });
        this.save();
        this.emitPersonalMessage(message);
    }

    private publishVolunteerBundleProposal(
        students: ReturnType<typeof collectVolunteerStudents>,
    ): void {
        const proposalId = this.nextPersonalProposalId('mock-prop-volunteer-1');
        const proposal = this.applyPersonalPowerScope(buildPersonalVolunteerBundleProposal(
            this.now(),
            students,
            proposalId,
        ));
        const names = students.map((student) => student.name).join(' and ');
        this.publishPersonalProposal(
            proposal,
            `Ready to create a Volunteer QR attendance window and assign ${names || 'the selected volunteer'}.`,
        );
    }

    private postPersonalEdgeFixtures(): void {
        const fixtures: Array<{
            id: string;
            pointerRevision: number;
            summary?: string;
            body: string;
        }> = [
            {
                id: 'mock-prop-superseded',
                pointerRevision: 1,
                summary: '1 session · AI Lab 204 · 40 seats',
                body: 'Earlier revision of Create AI Seminar.',
            },
            {
                id: 'mock-prop-cancelled',
                pointerRevision: 1,
                body: 'Cancelled update fixture.',
            },
            {
                id: 'mock-prop-expired',
                pointerRevision: 1,
                body: 'Expired proposal fixture.',
            },
            {
                id: 'mock-prop-failed',
                pointerRevision: 1,
                body: 'Failed stale-activity proposal fixture.',
            },
            {
                id: 'mock-prop-draft-only',
                pointerRevision: 1,
                body: 'Draft-only proposal with publish blockers.',
            },
        ];
        const messages: ChatMessage[] = [];
        for (const fixture of fixtures) {
            if (!fixture) continue;
            const proposal = this.state.proposals[fixture.id];
            if (!proposal) continue;
            messages.push(
                this.pushPersonalProposalMessage(proposal, fixture.pointerRevision, {
                    body: fixture.body,
                    summary: fixture.summary,
                }),
            );
        }
        this.save();
        for (const message of messages) this.emitPersonalMessage(message);
    }

    private postPersonalForbiddenFixture(): void {
        const proposal = this.state.proposals['mock-prop-forbidden'];
        if (!proposal) return;
        const message = this.pushPersonalProposalMessage(proposal, proposal.revision, {
            body: 'Approve this fixture to simulate a revoked organizer role (403).',
        });
        this.save();
        this.emitPersonalMessage(message);
    }

    private viewerCanManageMembers(): boolean {
        return mockPersonaOrganizations(this.getViewerRole()).some(
            (org) => org.canManageMembers === true,
        );
    }

    private pushProposalToConversation(
        conversationId: string,
        agentUserId: string,
        proposal: ProposalDetailResponse,
        body: string,
    ): ChatMessage {
        const payload: Extract<PersonalAssistantMessage, { kind: 'proposal' }> = {
            kind: 'proposal',
            headline: 'Review proposal',
            body,
            proposalId: proposal.proposal_id,
            revision: proposal.revision,
            proposalKind: proposal.kind,
            summary: proposal.summary,
            suggestions: [],
            ...(proposal.origin === 'member_request'
                ? { origin: 'member_request' as const }
                : {}),
            ...(proposal.origin === 'member_request' && proposal.requested_by_name
                ? { requestedByName: proposal.requested_by_name }
                : {}),
        };
        const message: ChatMessage = {
            id: this.nextMessageId('pa'),
            conversationId,
            senderId: personalAssistantAgentIdForUser(agentUserId),
            senderName: PERSONAL_ASSISTANT_AGENT_NAME,
            senderKind: 'agent',
            text: `Review proposal: ${payload.summary}`,
            createdAt: this.nextPersonalMessageTimestamp(conversationId),
            mentions: [],
            personalAssistant: payload,
        };
        this.state.messages.push(message);
        return message;
    }

    private emitSeededProposalCards(
        entries: Array<{ id: string; body: string }>,
    ): void {
        const messages: ChatMessage[] = [];
        for (const entry of entries) {
            const proposal = this.state.proposals[entry.id];
            if (!proposal) continue;
            messages.push(
                this.pushPersonalProposalMessage(proposal, proposal.revision, {
                    body: entry.body,
                }),
            );
        }
        if (messages.length === 0) return;
        this.save();
        for (const message of messages) this.emitPersonalMessage(message);
    }

    private postGroupNoticeScenario(): void {
        const proposal = buildGroupNoticeProposal(this.now());
        this.publishPersonalProposal(
            proposal,
            'Ready to publish your venue update to 3 groups. Review the target groups and knowledge toggle before approving.',
        );
    }

    private postGroupNoticePartialScenario(): void {
        const proposal = buildGroupNoticePartialPendingProposal(this.now());
        this.publishPersonalProposal(
            proposal,
            'Partial-delivery scenario: approving this notice will fail on the last target group.',
        );
    }

    private postNoticeReceiptsScenario(): void {
        this.emitSeededProposalCards([
            {
                id: 'mock-prop-notice-receipt-full',
                body: 'Full delivery receipt: 3 of 3 groups received the notice.',
            },
            {
                id: 'mock-prop-notice-receipt-partial',
                body: 'Partial delivery receipt: 2 of 3 groups received the notice and 1 failed.',
            },
        ]);
    }

    private postGroupOpsScenario(includeKnowledgeOps = false): void {
        const messages: ChatMessage[] = [
            this.pushPersonalAgentMessage(buildV3M2EscalationsReport()),
        ];
        const ids = includeKnowledgeOps
            ? [
                  'mock-prop-escalation-dismiss-1',
                  'mock-prop-knowledge-add-1',
                  'mock-prop-knowledge-update-1',
                  'mock-prop-knowledge-remove-1',
              ]
            : ['mock-prop-escalation-answer-1', 'mock-prop-conflict-resolve-1'];
        for (const id of ids) {
            const proposal = this.state.proposals[id];
            if (!proposal) continue;
            messages.push(
                this.pushPersonalProposalMessage(proposal, proposal.revision, {
                    body: `Ready to apply ${proposal.title}.`,
                }),
            );
        }
        this.save();
        for (const message of messages) this.emitPersonalMessage(message);
    }

    private postOrgDelegationScenario(): void {
        this.emitSeededProposalCards([
            {
                id: 'mock-prop-org-powers-1',
                body: 'Review the power diff for Krishna Roy before granting Event Ops.',
            },
            {
                id: 'mock-prop-org-acting-1',
                body: 'High-risk change: assign Saraswati as acting president.',
            },
        ]);
    }

    private postMemberRequestScenario(): void {
        this.emitSeededProposalCards([
            {
                id: 'mock-prop-member-req-publish-pending',
                body: 'Krishna Roy asked you to approve publishing Photography Walk.',
            },
            {
                id: 'mock-prop-member-req-leader-pending',
                body: 'Krishna Roy asked for Messaging group leader access to Robotics Group.',
            },
            {
                id: 'mock-prop-member-req-declined-1',
                body: 'Previously declined member request from Krishna Roy.',
            },
        ]);
    }

    private postMemberRequestPublishScenario(executed = false): void {
        if (executed) {
            this.emitSeededProposalCards([
                {
                    id: 'mock-prop-member-request-sent-1',
                    body: 'Request sent to the Organization President for approval.',
                },
            ]);
            return;
        }
        const proposal = buildMemberSubmitPresidentRequestProposal(this.now());
        this.publishPersonalProposal(
            proposal,
            'Ready to ask the Organization President to publish Photography Walk.',
        );
    }

    private createInboundMemberRequest(source: ProposalDetailResponse): void {
        const p2Id =
            source.execution_result?.handed_off_proposal_id ||
            `mock-prop-member-req-from-${source.proposal_id}`;
        if (this.state.proposals[p2Id]) return;
        const p2 = buildInboundMemberRequestFromSubmit(this.now(), source, p2Id);
        this.state.proposals[p2.proposal_id] = p2;
        this.pushProposalToConversation(
            PERSONAL_ASSISTANT_CONVERSATION_ID,
            'u-lin',
            p2,
            'Request from Krishna Roy — review and approve or decline.',
        );
    }

    private createInboundLaunchRequest(
        source: ProposalDetailResponse,
        handedOffId: string,
    ): void {
        if (this.state.proposals[handedOffId]) return;
        const p2 = buildInboundDebateLaunchRequestProposal(this.now(), handedOffId);
        p2.request_reason =
            source.request_reason ||
            'Please publish Debate Competition and announce it to the 5 eligible groups.';
        this.state.proposals[p2.proposal_id] = p2;
        this.pushProposalToConversation(
            PERSONAL_ASSISTANT_CONVERSATION_ID,
            'u-lin',
            p2,
            'Request from Krishna Roy — review and approve or decline.',
        );
    }

    private maybePersonalAssistantReply(message: ChatMessage): void {
        const text = message.text;
        if (!text.trim()) return;
        const delay = this.assistantDelayMs;
        this.schedule(() => {
            if (!this.isEligibleForPersonalAssistant()) return;
            this.handlePersonalAssistantPrompt(text);
        }, delay);
    }

    private applyPersonalPowerScope(proposal: ProposalDetailResponse): ProposalDetailResponse {
        const powers = this.currentOperationalPowers();
        if (proposal.kind === 'create_activity_bundle' && !powers.has('activity.publish')) {
            const firstAction = (proposal.actions[0] ?? {}) as Record<string, unknown>;
            const hasLaunchNotice = Boolean(recordOf(firstAction.post_publish_notice));
            proposal.allowed_variants = (proposal.allowed_variants ?? []).filter(
                (variant) => variant !== 'publish',
            );
            if (hasLaunchNotice && !proposal.allowed_variants.includes('execute')) {
                proposal.allowed_variants = [...proposal.allowed_variants, 'execute'];
            }
            if (proposal.allowed_variants.length === 0) {
                proposal.allowed_variants = ['draft'];
            }
            proposal.preferred_variant = 'draft';
            const blockers = Array.isArray(proposal.publish_blockers)
                ? [...proposal.publish_blockers]
                : [];
            if (!blockers.includes('Missing activity.publish permission.')) {
                blockers.unshift('Missing activity.publish permission.');
            }
            if (
                hasLaunchNotice &&
                !powers.has('group_notice.send') &&
                !blockers.includes('Missing group_notice.send permission.')
            ) {
                blockers.push('Missing group_notice.send permission.');
            }
            proposal.publish_blockers = blockers;
        } else if (
            proposal.kind === 'publish_activity' &&
            !powers.has('activity.publish')
        ) {
            // Keep existing behavior for publish_activity requests.
        }
        return proposal;
    }

    private replyPersonalPermissionNeeded(headline: string, message: string, suggestionLabel: string, suggestionMessage: string): void {
        this.replyPersonal({
            kind: 'reply',
            headline,
            body: message,
            suggestions: [{ label: suggestionLabel, message: suggestionMessage }],
        });
    }

    private handlePersonalAssistantPrompt(text: string): void {
        const lower = text.toLowerCase();
        const powers = this.currentOperationalPowers();

        if (isPersonalAssistantDebateBrainstormPrompt(text)) {
            this.replyPersonal(buildPersonalDebateBrainstormReply());
            return;
        }
        if (isPersonalAssistantDebatePartialPrompt(text)) {
            if (!powers.has('group_notice.send') || !powers.has('activity.publish')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You need activity.publish and group_notice.send in this organization to publish and announce an activity.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            const proposal = this.applyPersonalPowerScope(
                buildDebatePartialLaunchProposal(this.now()),
            );
            this.publishPersonalProposal(
                proposal,
                'Partial-delivery scenario: approving this launch publishes both roles and delivers 4 of 5 notices — one group will fail.',
                this.proposalPointerSuggestions(proposal),
            );
            return;
        }
        if (isPersonalAssistantDebateSchedulePrompt(text)) {
            if (!powers.has('group_notice.send') || !powers.has('activity.publish')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You need activity.publish and group_notice.send in this organization to schedule a launch and reminders together.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            const proposal = this.applyPersonalPowerScope(
                buildDebateLaunchScheduleProposal(this.now()),
            );
            this.publishPersonalProposal(
                proposal,
                '4-step launch: publish Debate Competition, announce it, remind groups 24h before close, and open check-in 15m before start.',
            );
            return;
        }
        if (isPersonalAssistantDebateLaunchPrompt(text)) {
            if (!powers.has('activity.create')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You do not have activity.create in this organization, so I can’t draft the Debate Competition launch card.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            const canPublishDirectly = powers.has('activity.publish');
            const proposal = this.applyPersonalPowerScope(
                buildDebateLaunchProposal(this.now(), {
                    conversationId: this.personalConversationId(),
                    ...(canPublishDirectly
                        ? {}
                        : { proposalId: 'mock-prop-drafter-debate-launch-1' }),
                }),
            );
            const body = proposal.allowed_variants.includes('publish')
                ? 'Interactive launch card ready: 2 roles (Debaters 8×4 teams + Audience 60 with 20 waitlist) and 5 eligible notice groups. Review, tweak any section, then publish and notify.'
                : 'Draft launch card ready. Direct publish and announcement need President approval — request it in one tap or save as a draft.';
            this.publishPersonalProposal(
                proposal,
                body,
                this.proposalPointerSuggestions(proposal),
            );
            return;
        }
        if (isPersonalAssistantDebateReminderChipPrompt(text)) {
            const isCheckin = /check-?in/i.test(text);
            this.replyPersonal({
                kind: 'reply',
                headline: isCheckin ? 'Check-in window ready to schedule' : 'Close reminder ready to schedule',
                body: isCheckin
                    ? 'I can open a STATIC_QR check-in window 15 minutes before Debate Competition Session 1 starts. Schedule a launch chain to review every step before approving.'
                    : 'I can remind the groups 24 hours before Debate Competition registration closes. Schedule a launch chain to review every step before approving.',
                suggestions: [
                    {
                        label: 'Open 4-step scheduler card',
                        message: 'schedule debate launch and reminders',
                    },
                ],
            });
            return;
        }
        if (isPersonalAssistantDebateRetryPrompt(text)) {
            this.replyPersonal({
                kind: 'reply',
                headline: 'Retry queued',
                body: 'I queued a retry for the failed notice group. The other groups already received the announcement.',
                suggestions: [
                    {
                        label: 'Back to launch card',
                        message: 'Make Debate Competition: 8 teams of 4, 60 audience with 20 waitlist, publish and notify all org groups',
                    },
                ],
            });
            return;
        }

        if (
            /\b(schedule (?:a |the )?group notice|schedule (?:a |the )?(?:python workshop |workshop )?launch|chained launch|schedule.*publish.*notice)\b/i.test(
                lower,
            )
        ) {
            if (!powers.has('group_notice.send') || !powers.has('activity.publish')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You need activity.publish and group_notice.send in this organization to schedule a launch and notice together.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            const proposal = this.applyPersonalPowerScope(
                buildChainedLaunchScheduleProposal(this.now()),
            );
            this.publishPersonalProposal(
                proposal,
                '3-step launch: publish Python Workshop, post the notice including the new activity group, and remind before Session 1.',
            );
            return;
        }
        if (
            /\b(show my scheduled actions|scheduled alerts?|scheduled notifications?|review scheduled actions?|paused scheduled actions?)\b/i.test(
                lower,
            )
        ) {
            this.replyPersonal(buildScheduledAlertReply());
            return;
        }
        if (/\b(edge cases?|edge states?|show fixtures|show edges)\b/i.test(lower)) {
            this.postPersonalEdgeFixtures();
            return;
        }
        if (/\b(permission denied|403|forbidden|revoke access)\b/i.test(lower)) {
            this.postPersonalForbiddenFixture();
            return;
        }
        if (/\b(partial revocation|partial revoke|missing_powers)\b/i.test(lower)) {
            const proposal = this.state.proposals['mock-prop-partial-revoked'];
            if (proposal) {
                const message = this.pushPersonalProposalMessage(proposal, proposal.revision, {
                    body: 'Your activity.publish permission was removed while this card was open.',
                });
                this.save();
                this.emitPersonalMessage(message);
            }
            return;
        }
        if (/\b(notice receipts?|delivery receipts?|partial delivery)\b/i.test(lower)) {
            this.postNoticeReceiptsScenario();
            return;
        }
        if (/\b(partial group notice|simulate partial notice)\b/i.test(lower)) {
            if (!powers.has('group_notice.send')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You do not have group_notice.send in this organization, so you can’t publish a group notice. Ask your organization President to update your access.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            this.postGroupNoticePartialScenario();
            return;
        }
        if (/\b(publish a group notice|group notice)\b/i.test(lower)) {
            if (!powers.has('group_notice.send')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You do not have group_notice.send in this organization, so you can’t publish a group notice. Ask your organization President to update your access.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            this.postGroupNoticeScenario();
            return;
        }
        if (
            /\b(check open group questions|open group questions|group questions & conflicts|show escalations)\b/i.test(
                lower,
            )
        ) {
            if (!powers.has('group_assistant.manage')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You do not have group_assistant.manage in this organization, so you can’t review group questions and conflicts.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            this.postGroupOpsScenario();
            return;
        }
        if (/\b(group knowledge ops|knowledge operations|show knowledge ops)\b/i.test(lower)) {
            if (!powers.has('group_assistant.manage')) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'You do not have group_assistant.manage in this organization, so you can’t manage group knowledge.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            this.postGroupOpsScenario(true);
            return;
        }
        if (/\b(show my org team|org team & powers|org delegation|acting president)\b/i.test(lower)) {
            if (!this.viewerCanManageMembers()) {
                this.replyPersonalPermissionNeeded(
                    'Permission needed',
                    'Only a Real Organization President or org-owning Admin can manage the organization team.',
                    'Show our upcoming activities',
                    'Show our upcoming activities',
                );
                return;
            }
            this.postOrgDelegationScenario();
            return;
        }
        if (/\b(show member requests|inbound member requests|member requests)\b/i.test(lower)) {
            this.postMemberRequestScenario();
            return;
        }
        if (/\b(show sent request|sent request)\b/i.test(lower)) {
            this.postMemberRequestPublishScenario(true);
            return;
        }
        if (/\b(ask president|request publish|publish my photography walk)\b/i.test(lower)) {
            this.postMemberRequestPublishScenario(false);
            return;
        }
        if (isPersonalAssistantCreatePrompt(text) && !powers.has('activity.create')) {
            this.replyPersonalPermissionNeeded(
                'Permission needed',
                'You do not have activity.create in this organization, so I can’t draft a new activity. Ask your organization President to update your access.',
                'Show our upcoming activities',
                'Show our upcoming activities',
            );
            return;
        }
        if (isPersonalAssistantClonePrompt(text) && !powers.has('activity.create')) {
            this.replyPersonalPermissionNeeded(
                'Permission needed',
                'You do not have activity.create in this organization, so I can’t clone an activity. Ask your organization President to update your access.',
                'Show our upcoming activities',
                'Show our upcoming activities',
            );
            return;
        }
        if (isPersonalAssistantAttendanceReportPrompt(text) && !powers.has('attendance.read_stats')) {
            this.replyPersonalPermissionNeeded(
                'Permission needed',
                'You do not have attendance.read_stats in this organization, so I can’t run an attendance report.',
                'Show our upcoming activities',
                'Show our upcoming activities',
            );
            return;
        }
        if (/extend window/i.test(lower) && !powers.has('attendance.manage')) {
            this.replyPersonalPermissionNeeded(
                'Permission needed',
                'You do not have attendance.manage in this organization, so I can’t extend an attendance window.',
                'Show our upcoming activities',
                'Show our upcoming activities',
            );
            return;
        }
        if (/who hasn'?t checked in|not checked in/i.test(lower) && !powers.has('attendance.read_stats')) {
            this.replyPersonalPermissionNeeded(
                'Permission needed',
                'You do not have attendance.read_stats in this organization, so I can’t check who hasn’t checked in.',
                'Show our upcoming activities',
                'Show our upcoming activities',
            );
            return;
        }
        if (isPersonalAssistantVolunteerPrompt(text) && (!powers.has('volunteer.manage') || !powers.has('attendance.manage'))) {
            this.replyPersonalPermissionNeeded(
                'Permission needed',
                'You need attendance.manage and volunteer.manage in this organization to set up a volunteer attendance window.',
                'Show our upcoming activities',
                'Show our upcoming activities',
            );
            return;
        }

        const pending = this.state.personalAssistant.pendingDisambiguation;
        if (pending) {
            const resolved = resolveVolunteerStudent(text);
            if (resolved) {
                const others = collectVolunteerStudents(pending.originalText).filter(
                    (student) => student.studentId !== resolved.studentId,
                );
                this.state.personalAssistant.pendingDisambiguation = null;
                this.publishVolunteerBundleProposal([resolved, ...others]);
                return;
            }
            if (mentionsAmbiguousKrishna(text)) {
                this.replyPersonal(buildPersonalKrishnaDisambiguation());
                return;
            }
            this.state.personalAssistant.pendingDisambiguation = null;
        }

        if (mentionsAmbiguousKrishna(text)) {
            this.state.personalAssistant.pendingDisambiguation = { originalText: text };
            this.replyPersonal(buildPersonalKrishnaDisambiguation());
            return;
        }

        const active = this.activePersonalProposal();
        const activeFirstAction = active
            ? ((active.actions[0] ?? {}) as Record<string, unknown>)
            : null;
        const activeIsDebateLaunch = Boolean(
            active &&
                active.kind === 'create_activity_bundle' &&
                active.status === 'pending_approval' &&
                activeFirstAction &&
                (recordOf(activeFirstAction.post_publish_notice) ||
                    (Array.isArray(activeFirstAction.related_roles) &&
                        activeFirstAction.related_roles.length > 0)),
        );
        if (active && activeIsDebateLaunch) {
            if (
                isPersonalAssistantDebateLaunchTweakPrompt(text) ||
                isPersonalAssistantTweakPrompt(text)
            ) {
                const next = this.applyPersonalPowerScope(
                    buildDebateLaunchRevision(this.now(), active, text),
                );
                active.status = 'superseded';
                active.updated_at = this.now().toISOString();
                this.state.proposals[next.proposal_id] = next;
                this.state.personalAssistant.activeProposalId = next.proposal_id;
                const message = this.pushPersonalProposalMessage(next, next.revision, {
                    body: `Updated ${next.title} (revision ${next.revision}) — review the highlighted role or notice changes.`,
                    suggestions: this.proposalPointerSuggestions(next),
                });
                this.save();
                this.emitPersonalMessage(message);
                return;
            }
            if (isPersonalAssistantApproveText(text)) {
                this.replyPersonal({
                    kind: 'reply',
                    headline: 'Use the card button',
                    body: active.allowed_variants.includes('publish')
                        ? 'Tap Publish & Notify or Save as Draft on the card above to confirm.'
                        : 'Tap Request President to Publish & Announce or Save as Draft on the card above.',
                    suggestions: [],
                });
                return;
            }
        }
        if (
            active &&
            active.kind === 'create_activity_bundle' &&
            active.status === 'pending_approval' &&
            active.proposal_id.startsWith('mock-prop-create')
        ) {
            if (isPersonalAssistantTweakPrompt(text)) {
                const next = this.applyPersonalPowerScope(buildPersonalWorkshopRevision(this.now(), active, text));
                active.status = 'superseded';
                active.updated_at = this.now().toISOString();
                this.state.proposals[active.proposal_id] = next;
                this.state.personalAssistant.activeProposalId = next.proposal_id;
                const message = this.pushPersonalProposalMessage(next, next.revision, {
                    body: `Updated ${next.title} — review the changes and approve when ready.`,
                    suggestions: this.proposalPointerSuggestions(next),
                });
                this.save();
                this.emitPersonalMessage(message);
                return;
            }
            if (isPersonalAssistantApproveText(text)) {
                this.replyPersonal({
                    kind: 'reply',
                    headline: 'Use the card button',
                    body: 'Tap Create & Publish or Save as Draft on the card above to confirm.',
                    suggestions: [],
                });
                return;
            }
            if (isPersonalAssistantSideQuestion(text)) {
                if (/walk[- ]?in/i.test(text)) {
                    this.replyPersonal({
                        kind: 'reply',
                        headline: 'Walk-in eligibility',
                        body: 'This workshop is set to Registered entry. Ask me to change it to Walk-in before publishing if you want walk-ins.',
                        activityId: 101,
                        suggestions: [],
                    });
                } else if (/\b(how many|attended|checked in|registered)\b/i.test(text)) {
                    this.replyPersonal(buildPersonalAttendanceReport());
                } else {
                    this.replyPersonal({
                        kind: 'reply',
                        headline: 'Workshop details',
                        body: 'The Python Workshop has 60 seats and one session in Engineering Hall B201. Ask me to change the seats or time on the card above.',
                        activityId: 101,
                        suggestions: [],
                    });
                }
                return;
            }
        }

        if (isPersonalAssistantClonePrompt(text)) {
            const proposalId = this.nextPersonalProposalId('mock-prop-clone-1');
            const proposal = this.applyPersonalPowerScope(buildPersonalCloneProposal(this.now(), proposalId));
            this.publishPersonalProposal(
                proposal,
                'Cloned Code Sprint 2025 with your overrides — review the highlighted fields before approving.',
            );
            return;
        }

        if (isPersonalAssistantCreatePrompt(text)) {
            const proposalId = this.nextPersonalProposalId('mock-prop-create-1');
            const proposal = this.applyPersonalPowerScope(buildPersonalWorkshopProposal(this.now(), proposalId));
            this.publishPersonalProposal(
                proposal,
                'Ready to create Python Workshop. Review the details or ask for changes before approving.',
                this.proposalPointerSuggestions(proposal),
            );
            return;
        }

        if (isPersonalAssistantAttendanceReportPrompt(text)) {
            this.replyPersonal(buildPersonalAttendanceReport());
            return;
        }

        if (/extend window/i.test(lower)) {
            this.replyPersonal({
                kind: 'reply',
                headline: 'Window extended',
                body: 'Window 1 for Code Sprint 2026 now runs 15 minutes longer.',
                activityId: 101,
                suggestions: [],
            });
            return;
        }
        if (/who hasn'?t checked in|not checked in/i.test(lower)) {
            this.replyPersonal({
                kind: 'reply',
                headline: 'Not checked in',
                body: '16 registered students have not checked in yet: Arjun · STU-2023-0004, Vishnu · STU-2023-0019, Siddhartha Goutam · STU-2023-0021, and 13 more.',
                activityId: 101,
                suggestions: [],
            });
            return;
        }

        if (isPersonalAssistantVolunteerPrompt(text)) {
            const resolved = resolveVolunteerStudent(text);
            if (resolved) {
                const students = collectVolunteerStudents(text);
                if (!students.some((student) => student.studentId === resolved.studentId)) {
                    students.unshift(resolved);
                }
                this.publishVolunteerBundleProposal(students);
                return;
            }
            this.replyPersonal({
                kind: 'reply',
                headline: 'Assign volunteers',
                body: 'Who should I assign? Name one or more students, for example Krishna, Sita, or Siddhartha Goutam.',
                activityId: 101,
                suggestions: [
                    {
                        label: 'Assign Krishna',
                        message: 'Make Krishna a volunteer for today’s session',
                    },
                    {
                        label: 'Assign Sita',
                        message: 'Make Sita a volunteer for today’s session',
                    },
                    {
                        label: 'Assign Siddhartha Goutam',
                        message: 'Make Siddhartha Goutam a volunteer for today’s session',
                    },
                ],
            });
            return;
        }

        this.replyPersonal({
            kind: 'reply',
            headline: 'Personal Assistant',
            body: 'I can help create, clone or edit activities, check attendance, and assign session volunteers. Try one of the starter prompts.',
            suggestions: [
                { label: 'Create a workshop', message: 'Create a workshop' },
                { label: "Today's attendance report", message: "Today's attendance report" },
            ],
        });
    }

    async openActivityGroup(activityId: number): Promise<ChatConversation | null> {
        const viewer = this.getViewer();
        const group = Object.values(this.state.groups).find(
            (item) =>
                item.activityIds.includes(activityId) &&
                item.members.some((member) => member.id === viewer.id),
        );
        return group ? this.conversationFor(group.id) : null;
    }

    async getActivityGroupPreview(activityId: number): Promise<ActivityGroupPreview | null> {
        const group = Object.values(this.state.groups).find((item) =>
            item.activityIds.includes(activityId),
        );
        const activity = activityById(activityId);
        if (!group) return null;
        return {
            conversationId: group.id,
            title: group.name,
            memberCount: group.memberCount,
            activityTitle: activity?.title ?? group.name,
            assistantMode: group.assistant.mode,
        };
    }

    async createGroupForActivity(
        activityId: number,
        title: string,
        leaderIds: string[],
    ): Promise<ChatConversation> {
        const viewer = this.getViewer();
        const activity = activityById(activityId);
        const id = `g-${this.now().getTime()}`;
        const nowIso = this.now().toISOString();
        const uniqueLeaders = [...new Set([viewer.id, ...leaderIds])];
        const group: ChatGroup = {
            id,
            orgId: activity?.orgId ?? 'org-cess',
            name: title.trim() || activity?.title || 'New activity group',
            description: activity?.description.slice(0, 120) ?? '',
            memberCount: uniqueLeaders.length,
            members: uniqueLeaders.map((userId) => ({
                ...(DEMO_USERS[userId] ?? viewer),
                role: 'leader',
                joinedAt: nowIso,
            })),
            leaderIds: uniqueLeaders,
            adminIds: [viewer.id],
            activityIds: [activityId],
            assistant: { mode: 'auto', pausedUntil: null },
            inviteToken: `invite-${this.now().getTime().toString(36)}`,
            createdAt: nowIso,
        };
        this.state.groups[id] = group;
        this.markReadMarker(id, viewer.id);
        this.save();
        this.emit({ type: 'conversation-changed', conversationId: id });
        return this.conversationFor(id);
    }

    async resetDemoData(): Promise<void> {
        const role = this.getViewerRole();
        this.state = createSeedState(this.now());
        this.state.viewerRole = role;
        for (const timer of this.pendingTimers) clearTimeout(timer);
        this.pendingTimers.clear();
        this.save();
        for (const id of Object.keys(this.state.groups)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
        for (const id of Object.keys(this.state.directChats)) {
            this.emit({ type: 'conversation-changed', conversationId: id });
        }
    }

    /** Test/demo helper only. */
    getMessageSourceLabel(messageId: string): string {
        const message = this.state.messages.find((item) => item.id === messageId);
        return message ? firstName(message.senderName) : 'Source';
    }

    sourceDate(messageId: string): string {
        const message = this.state.messages.find((item) => item.id === messageId);
        return message ? formatShortDate(message.createdAt) : '';
    }
}
