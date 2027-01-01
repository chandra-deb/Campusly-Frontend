import type {
    CreatedRoleActivityResponse,
    CreateActivityBundleRelatedRole,
    PostPublishNoticeAction,
    ProposalDecisionOverrides,
    ProposalDetailResponse,
    ProposalExecutionResultResponse,
    ProposalHydratedActivityResponse,
    ProposalHydratedGroupResponse,
} from '../models/chat.models';
import { formatShortDate, formatTime } from './chat-time';
import {
    parseCreatedRoleActivities,
    parseDecisionOverrides,
    parseHydratedGroups,
} from './personal-proposal-preview';

export type LaunchCardKind =
    | 'launch_announce'
    | 'multi_role'
    | 'team'
    | 'multi_step'
    | null;

export type LaunchSectionKey = 'event' | 'roles' | 'notice';
export type NoticeGroupFilter = 'all' | 'org';

export interface LaunchRoleView {
    key: string;
    host: boolean;
    roleLabel: string;
    title: string;
    description: string;
    entryModeLabel: string;
    modeLabel: 'TEAM' | 'INDIVIDUAL' | 'WALK-IN';
    modeKind: 'team' | 'individual' | 'walkin';
    registrationMode: 'INDIVIDUAL' | 'TEAM';
    capacityLabel: string;
    teamSizeMin: number | null;
    teamSizeMax: number | null;
    maxTeams: number | null;
    maxWaitlistedTeams: number | null;
    teamGraceSeconds: number | null;
    teamGraceLabel: string;
    maxParticipants: number | null;
    hasWaitlist: boolean;
    waitlistMax: number | null;
    requiresApproval: boolean;
    sessionPills: string[];
    registrationWindow: string;
    priorityAudiences: string[];
}

export interface LaunchNoticeGroupView {
    conversationId: string;
    groupId: string;
    name: string;
    groupKind: 'org' | 'activity';
    kindLabel: string;
    activityTitle: string;
    isRecentActivityGroup: boolean;
    memberCount: number | null;
    canPostNotice: boolean;
    ineligibleReason: string;
    ineligibleLabel: string;
    eligible: boolean;
}

export interface LaunchNoticeView {
    title: string;
    text: string;
    saveAsKnowledge: boolean;
    knowledgeTopic: string;
    knowledgeStatement: string;
    hasKnowledgeDetails: boolean;
    includeCreatedGroup: boolean;
    targetIds: string[];
    eligibleGroups: LaunchNoticeGroupView[];
    orgGroups: LaunchNoticeGroupView[];
    activityGroups: LaunchNoticeGroupView[];
    skippedGroups: LaunchNoticeGroupView[];
    totalEligibleCount: number;
    totalSkippedCount: number;
}

export interface LaunchSessionView {
    key: string;
    index: number;
    date: string;
    time: string;
    location: string;
}

export interface LaunchCardView {
    kind: LaunchCardKind;
    isCreateBundle: boolean;
    isPublishActivity: boolean;
    badgeLabel: string;
    title: string;
    activityTitle: string;
    activityStatusLabel: string;
    description: string;
    metaLine: string;
    rolePills: string[];
    roles: LaunchRoleView[];
    hostRole: LaunchRoleView;
    roleCount: number;
    eventSummary: string;
    rolesSummary: string;
    notice: LaunchNoticeView | null;
    createGroup: boolean;
    publishChildren: boolean;
    canTogglePublishChildren: boolean;
    registrationWindow: string;
    teamGraceNote: string;
    sessions: LaunchSessionView[];
    isRichLaunchCard: boolean;
    hasMultipleSections: boolean;
    hasNotice: boolean;
}

export interface LaunchCardState {
    sendNotice: boolean;
    selectedNoticeIds: string[];
    saveAsKnowledge: boolean;
    createGroup: boolean;
    publishChildren: boolean;
    noticeFilter: NoticeGroupFilter;
    noticePreviewExpanded: boolean;
    expandedSections: Partial<Record<LaunchSectionKey, boolean>>;
}

function asString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function asPositiveInt(value: unknown): number | null {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const parsed = Number(value.trim());
        return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
}

function asStringList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (let i = 0; i < value.length; i += 1) {
        const item = value[i];
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
    return out;
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

function normalizeRegistrationMode(value: unknown): 'INDIVIDUAL' | 'TEAM' {
    return asString(value).toUpperCase() === 'TEAM' ? 'TEAM' : 'INDIVIDUAL';
}

function formatLocalDateTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${formatShortDate(date)} · ${formatTime(date)}`;
}

function formatSessionDate(value: string): string {
    const parts = value.split('-');
    if (parts.length !== 3) return value;
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
        return value;
    }
    const date = new Date(year, month - 1, day);
    if (Number.isNaN(date.getTime())) return value;
    return `${formatShortDate(date)} ${year}`;
}

function formatTimeRange(start: string, end: string): string {
    const startLabel = formatTime(start);
    const endLabel = formatTime(end);
    if (startLabel && endLabel) return `${startLabel}–${endLabel}`;
    return startLabel || endLabel;
}

export function formatTeamGrace(seconds: unknown): string {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '';
    if (seconds % 3600 === 0) {
        const hours = seconds / 3600;
        return `${hours} hour${hours === 1 ? '' : 's'} grace for incomplete teams`;
    }
    const minutes = Math.round(seconds / 60);
    return `${minutes} min grace for incomplete teams`;
}

function humanizeIneligibleReason(reason: string): string {
    const trimmed = reason.trim();
    if (!trimmed) return 'Not eligible for a notice';
    const known: Record<string, string> = {
        not_group_leader: 'Only group leaders can post notices',
        assistant_disabled: 'Group assistant is disabled',
        archived: 'Group is archived',
        not_org_member: 'You are not a member of this group',
    };
    if (known[trimmed]) return known[trimmed];
    const words = trimmed.replace(/_/g, ' ');
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : trimmed;
}

function roleMode(
    entryMode: unknown,
    registrationMode: 'INDIVIDUAL' | 'TEAM',
): { modeLabel: LaunchRoleView['modeLabel']; modeKind: LaunchRoleView['modeKind']; entryModeLabel: string } {
    const rawEntry = asString(entryMode).toUpperCase();
    if (rawEntry === 'WALK_IN') {
        return { modeLabel: 'WALK-IN', modeKind: 'walkin', entryModeLabel: 'Walk-in' };
    }
    const entryModeLabel = rawEntry === 'WALK_IN' ? 'Walk-in' : 'Registered';
    if (registrationMode === 'TEAM') {
        return { modeLabel: 'TEAM', modeKind: 'team', entryModeLabel };
    }
    return { modeLabel: 'INDIVIDUAL', modeKind: 'individual', entryModeLabel };
}

function teamCapacityLabel(role: {
    registrationMode: 'INDIVIDUAL' | 'TEAM';
    maxParticipants: number | null;
    hasWaitlist: boolean;
    waitlistMax: number | null;
    teamSizeMin: number | null;
    teamSizeMax: number | null;
    maxTeams: number | null;
}): string {
    if (role.registrationMode === 'TEAM') {
        const sizeMin = role.teamSizeMin;
        const sizeMax = role.teamSizeMax ?? sizeMin;
        const sizeLabel =
            sizeMin !== null && sizeMax !== null && sizeMin !== sizeMax
                ? `${sizeMin}–${sizeMax}`
                : sizeMax !== null
                  ? `${sizeMax}`
                  : '';
        if (role.maxTeams !== null) {
            if (sizeLabel) return `${role.maxTeams}×${sizeLabel} Teams`;
            return `${role.maxTeams} team${role.maxTeams === 1 ? '' : 's'}`;
        }
        if (sizeLabel) return `Teams of ${sizeLabel}`;
        return 'Team registration';
    }
    if (role.maxParticipants !== null) {
        if (role.hasWaitlist) {
            return role.waitlistMax !== null
                ? `${role.maxParticipants} + ${role.waitlistMax} WL`
                : `${role.maxParticipants} + WL`;
        }
        return `${role.maxParticipants} seats`;
    }
    if (role.hasWaitlist) return 'Unlimited + WL';
    return 'Open capacity';
}

function registrationWindowLabel(open: unknown, close: unknown): string {
    const openLabel = formatLocalDateTime(asString(open));
    const closeLabel = formatLocalDateTime(asString(close));
    if (openLabel && closeLabel) return `${openLabel} – ${closeLabel}`;
    return openLabel || closeLabel;
}

function priorityAudienceLabels(
    departments: unknown,
    levels: unknown,
): string[] {
    const out: string[] = [];
    for (const dept of asStringList(departments)) out.push(dept);
    for (const level of asStringList(levels)) {
        const spaced = level.replace(/_/g, ' ');
        out.push(spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase() : level);
    }
    return out;
}

function buildRoleView(
    input: {
        key: string;
        host: boolean;
        roleLabel: string;
        title: string;
        description: string;
        entryMode: unknown;
        registrationMode: unknown;
        maxParticipants: unknown;
        hasWaitlist: unknown;
        waitlistMax: unknown;
        teamSizeMin: unknown;
        teamSizeMax: unknown;
        maxTeams: unknown;
        maxWaitlistedTeams: unknown;
        teamGraceSeconds: unknown;
        requiresApproval: unknown;
        sessionNumbers: number[] | null;
        registrationOpen: unknown;
        registrationClose: unknown;
        priorityDepartments: unknown;
        priorityAcademicLevels: unknown;
        fallbackSessionCount: number;
    },
): LaunchRoleView {
    const registrationMode = normalizeRegistrationMode(input.registrationMode);
    const mode = roleMode(input.entryMode, registrationMode);
    const maxParticipants = asPositiveInt(input.maxParticipants);
    const waitlistMax = asPositiveInt(input.waitlistMax);
    const teamSizeMin = asPositiveInt(input.teamSizeMin);
    const teamSizeMax = asPositiveInt(input.teamSizeMax);
    const maxTeams = asPositiveInt(input.maxTeams);
    const maxWaitlistedTeams = asPositiveInt(input.maxWaitlistedTeams);
    const teamGraceSeconds = asPositiveInt(input.teamGraceSeconds);
    const hasWaitlist = input.hasWaitlist === true;
    let sessionPills: string[] = [];
    if (Array.isArray(input.sessionNumbers) && input.sessionNumbers.length > 0) {
        const seen = new Set<number>();
        for (const raw of input.sessionNumbers) {
            const num = asPositiveInt(raw);
            if (num === null || seen.has(num)) continue;
            seen.add(num);
            sessionPills.push(`Session ${num}`);
        }
    } else if (!input.sessionNumbers && input.fallbackSessionCount > 0) {
        sessionPills = Array.from(
            { length: input.fallbackSessionCount },
            (_, index) => `Session ${index + 1}`,
        );
    }
    return {
        key: input.key,
        host: input.host,
        roleLabel: input.roleLabel || (input.host ? 'Participant' : 'Role'),
        title: input.title || input.roleLabel,
        description: input.description,
        entryModeLabel: mode.entryModeLabel,
        modeLabel: mode.modeLabel,
        modeKind: mode.modeKind,
        registrationMode,
        capacityLabel: teamCapacityLabel({
            registrationMode,
            maxParticipants,
            hasWaitlist,
            waitlistMax,
            teamSizeMin,
            teamSizeMax,
            maxTeams,
        }),
        teamSizeMin,
        teamSizeMax,
        maxTeams,
        maxWaitlistedTeams,
        teamGraceSeconds,
        teamGraceLabel: formatTeamGrace(teamGraceSeconds),
        maxParticipants,
        hasWaitlist,
        waitlistMax,
        requiresApproval: input.requiresApproval === true,
        sessionPills,
        registrationWindow: registrationWindowLabel(
            input.registrationOpen,
            input.registrationClose,
        ),
        priorityAudiences: priorityAudienceLabels(
            input.priorityDepartments,
            input.priorityAcademicLevels,
        ),
    };
}

function parseHydratedActivities(raw: unknown): ProposalHydratedActivityResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedActivityResponse[] = [];
    for (const item of raw) {
        const record = asRecord(item);
        if (!record) continue;
        const id = asPositiveInt(record.id);
        if (id === null) continue;
        out.push({
            id,
            title: asString(record.title) || 'Activity',
            status: asString(record.status),
        });
    }
    return out;
}

function parseSessions(action: Record<string, unknown>): LaunchSessionView[] {
    const rawList = Array.isArray(action.sessions) ? action.sessions : [];
    const out: LaunchSessionView[] = [];
    for (let index = 0; index < rawList.length; index += 1) {
        const session = asRecord(rawList[index]);
        if (!session) continue;
        const dateValue = asString(session.session_date);
        out.push({
            key: `launch-session-${index}`,
            index: index + 1,
            date: dateValue ? formatSessionDate(dateValue) : '',
            time: formatTimeRange(asString(session.start_time), asString(session.end_time)),
            location: asString(session.location) || 'Location to be announced',
        });
    }
    return out;
}

function parseNotice(
    raw: unknown,
    hydratedGroups: ProposalHydratedGroupResponse[],
): LaunchNoticeView | null {
    const notice = asRecord(raw);
    if (!notice) return null;
    const targetIds = asStringList(notice.conversation_ids);
    const title = asString(notice.title);
    const text = asString(notice.text);
    const knowledgeTopic = asString(notice.knowledge_topic);
    const knowledgeStatement = asString(notice.knowledge_statement);
    const saveAsKnowledge = notice.save_as_knowledge === true;
    const includeCreatedGroup = notice.include_created_group === true;

    const byConversationId = new Map<string, ProposalHydratedGroupResponse>();
    for (const group of hydratedGroups) {
        const id = group.conversation_id || group.group_id;
        if (id) byConversationId.set(id, group);
    }

    const skippedByConversationId = new Map<string, LaunchNoticeGroupView>();
    const toGroupView = (group: ProposalHydratedGroupResponse): LaunchNoticeGroupView => {
        const conversationId = group.conversation_id || group.group_id;
        const groupKind: 'org' | 'activity' =
            group.group_kind ??
            (group.activity_id !== null && group.activity_id !== undefined
                ? 'activity'
                : 'org');
        const ineligibleReason = asString(group.ineligible_reason);
        const canPostNotice =
            group.can_post_notice === false || Boolean(ineligibleReason) ? false : true;
        return {
            conversationId,
            groupId: group.group_id || conversationId,
            name: group.name || 'Group',
            groupKind,
            kindLabel: groupKind === 'activity' ? 'Activity' : 'Org',
            activityTitle: asString(group.activity_title),
            isRecentActivityGroup:
                group.is_recent_activity_group === true ||
                groupKind === 'activity',
            memberCount: group.member_count,
            canPostNotice,
            ineligibleReason,
            ineligibleLabel: ineligibleReason
                ? humanizeIneligibleReason(ineligibleReason)
                : 'Cannot post notices here',
            eligible: canPostNotice,
        };
    };

    const eligibleGroups: LaunchNoticeGroupView[] = [];
    const seenEligible = new Set<string>();
    for (const id of targetIds) {
        const group = byConversationId.get(id);
        if (!group) {
            if (seenEligible.has(id)) continue;
            seenEligible.add(id);
            eligibleGroups.push({
                conversationId: id,
                groupId: id,
                name: 'Group',
                groupKind: 'org',
                kindLabel: 'Org',
                activityTitle: '',
                isRecentActivityGroup: false,
                memberCount: null,
                canPostNotice: true,
                ineligibleReason: '',
                ineligibleLabel: '',
                eligible: true,
            });
            continue;
        }
        const view = toGroupView(group);
        if (!view.eligible) {
            skippedByConversationId.set(view.conversationId, view);
            continue;
        }
        if (seenEligible.has(view.conversationId)) continue;
        seenEligible.add(view.conversationId);
        eligibleGroups.push(view);
    }

    for (const group of hydratedGroups) {
        const conversationId = group.conversation_id || group.group_id;
        if (!conversationId) continue;
        const view = toGroupView(group);
        if (!view.eligible && !seenEligible.has(conversationId)) {
            skippedByConversationId.set(conversationId, view);
        } else if (
            view.eligible &&
            group.is_recent_activity_group === true &&
            targetIds.length === 0
        ) {
            // Hydrated recent activity groups can preview notice targets even
            // when the action targets list isn't populated yet.
            if (!seenEligible.has(conversationId)) {
                seenEligible.add(conversationId);
                eligibleGroups.push(view);
            }
        }
    }

    const orgGroups = eligibleGroups.filter((group) => !group.isRecentActivityGroup);
    const activityGroups = eligibleGroups.filter((group) => group.isRecentActivityGroup);
    const skippedGroups = Array.from(skippedByConversationId.values());

    return {
        title,
        text,
        saveAsKnowledge,
        knowledgeTopic,
        knowledgeStatement,
        hasKnowledgeDetails: Boolean(knowledgeTopic || knowledgeStatement || saveAsKnowledge),
        includeCreatedGroup,
        targetIds,
        eligibleGroups,
        orgGroups,
        activityGroups,
        skippedGroups,
        totalEligibleCount: eligibleGroups.length,
        totalSkippedCount: skippedGroups.length,
    };
}

export function buildLaunchCardView(
    proposal: ProposalDetailResponse | null | undefined,
): LaunchCardView | null {
    if (!proposal) return null;
    const actions = Array.isArray(proposal.actions) ? proposal.actions : [];
    const createAction =
        actions.find((action) => action && asString(action.type) === 'create_activity_bundle') ?? null;
    const publishAction =
        actions.find(
            (action) =>
                action &&
                action.type === 'publish_activity' &&
                Boolean(asRecord(action.post_publish_notice)),
        ) ?? null;
    if (!createAction && !publishAction) return null;

    const hydratedGroups = parseHydratedGroups(proposal.hydrated_entities?.groups);
    const hydratedActivities = parseHydratedActivities(proposal.hydrated_entities?.activities);
    const source = asRecord(createAction ?? publishAction!) ?? {};
    const isCreateBundle = Boolean(createAction);
    const isPublishActivity = !createAction && Boolean(publishAction);
    const sourceActivityId = asPositiveInt(source.activity_id);
    const hydratedActivity =
        sourceActivityId !== null
            ? hydratedActivities.find((activity) => activity.id === sourceActivityId) ?? null
            : null;
    const hydratedActivityTitle = asString(hydratedActivity?.title);
    const hydratedActivityStatus = asString(hydratedActivity?.status);

    const relatedRaw = Array.isArray(source.related_roles) ? source.related_roles : [];
    const relatedRoles = relatedRaw.filter(
        (item): item is Record<string, unknown> => Boolean(asRecord(item)),
    );
    const rawRelatedRoles = relatedRoles as unknown as CreateActivityBundleRelatedRole[];
    const noticeRaw = asRecord(source.post_publish_notice);
    const notice = noticeRaw
        ? parseNotice(noticeRaw as Partial<PostPublishNoticeAction>, hydratedGroups)
        : null;
    const registrationMode = normalizeRegistrationMode(source.registration_mode);
    const isTeam = registrationMode === 'TEAM';
    const hasRelatedRoles = rawRelatedRoles.length > 0;

    if (!notice && !hasRelatedRoles && !isTeam) return null;

    const sessions = parseSessions(source);
    const rawSessions = Array.isArray(source.sessions) ? source.sessions : [];
    const activityTitle =
        (isPublishActivity && hydratedActivityTitle ? hydratedActivityTitle : '') ||
        asString(source.title) ||
        proposal.title.replace(/^(?:Create|Launch|Publish)\s+/i, '').trim() ||
        hydratedActivityTitle;
    const activityStatusLabel = hydratedActivityStatus
        ? formatRoleStatusLabel(hydratedActivityStatus)
        : '';
    const roleLabel = asString(source.role_label) || 'Participant';
    const hostRole = buildRoleView({
        key: 'role-host',
        host: true,
        roleLabel,
        title: activityTitle || roleLabel,
        description: asString(source.description),
        entryMode: source.entry_mode,
        registrationMode,
        maxParticipants: source.max_participants,
        hasWaitlist: source.has_waitlist,
        waitlistMax: source.waitlist_max,
        teamSizeMin: source.team_size_min,
        teamSizeMax: source.team_size_max,
        maxTeams: source.max_teams,
        maxWaitlistedTeams: source.max_waitlisted_teams,
        teamGraceSeconds: source.team_grace_seconds,
        requiresApproval: source.requires_approval,
        sessionNumbers: null,
        registrationOpen: source.registration_open,
        registrationClose: source.registration_close,
        priorityDepartments: source.priority_departments,
        priorityAcademicLevels: source.priority_academic_levels,
        // Host role applies to every session unless related_roles specify.
        fallbackSessionCount: sessions.length || rawSessions.length,
    });
    if (isPublishActivity) {
        // PublishActivityAction carries no role/capacity fields; avoid showing
        // a synthetic "Open capacity" label for an already-created activity.
        hostRole.capacityLabel = '';
    }
    const childRoles: LaunchRoleView[] = rawRelatedRoles.map((role, index) => {
        const raw = role as unknown as Record<string, unknown>;
        const label = asString(raw.role_label) || `Role ${index + 2}`;
        const sessionNumbers = Array.isArray(raw.eligible_session_numbers)
            ? (raw.eligible_session_numbers as unknown[])
                  .map((value) => asPositiveInt(value))
                  .filter((value): value is number => value !== null)
            : null;
        return buildRoleView({
            key: `role-${index + 1}`,
            host: false,
            roleLabel: label,
            title: asString(raw.title) || label,
            description: asString(raw.description),
            entryMode: raw.entry_mode,
            registrationMode: raw.registration_mode,
            maxParticipants: raw.max_participants,
            hasWaitlist: raw.has_waitlist,
            waitlistMax: raw.waitlist_max,
            teamSizeMin: raw.team_size_min,
            teamSizeMax: raw.team_size_max,
            maxTeams: raw.max_teams,
            maxWaitlistedTeams: raw.max_waitlisted_teams,
            teamGraceSeconds: raw.team_grace_seconds,
            requiresApproval: raw.requires_approval,
            sessionNumbers,
            registrationOpen: raw.registration_open,
            registrationClose: raw.registration_close,
            priorityDepartments: raw.priority_departments,
            priorityAcademicLevels: raw.priority_academic_levels,
            fallbackSessionCount: 0,
        });
    });
    const allRoles = [hostRole, ...childRoles];
    const roles = isPublishActivity ? [] : allRoles;
    const rolePills = isPublishActivity
        ? []
        : allRoles.map((role) => `${role.roleLabel} · ${role.capacityLabel}`);
    const canTogglePublishChildren =
        roles.length > 1 || source.publish_children === true;

    let kind: LaunchCardKind = null;
    if (notice) kind = 'launch_announce';
    else if (hasRelatedRoles) kind = 'multi_role';
    else if (isTeam) kind = 'team';
    const badgeLabel =
        kind === 'launch_announce'
            ? 'Launch & Announce'
            : kind === 'multi_role'
              ? 'Multi-Role Event'
              : kind === 'team'
                ? 'Team Activity'
                : '';

    const firstSession = sessions[0];
    const metaParts: string[] = [];
    if (sessions.length > 0) {
        metaParts.push(
            sessions.length === 1 ? '1 session' : `${sessions.length} sessions`,
        );
        if (firstSession?.date) metaParts.push(firstSession.date);
        if (firstSession?.location) metaParts.push(firstSession.location);
    }
    const publishMetaParts = [
        hydratedActivityTitle || activityTitle,
        activityStatusLabel,
    ].filter(Boolean);
    const metaLine = isPublishActivity
        ? publishMetaParts.join(' · ')
        : metaParts.join(' · ');
    const publishEventSummary =
        publishMetaParts.join(' · ') ||
        [formatLocalDateTime(asString(source.registration_open)), asString(source.description)]
            .filter(Boolean)
            .join(' · ');
    const eventSummary = isPublishActivity
        ? publishEventSummary
        : metaLine ||
          [formatLocalDateTime(asString(source.registration_open)), asString(source.description)]
              .filter(Boolean)
              .join(' · ') ||
          'No schedule details yet';
    const rolesSummary = roles
        .map((role) => `${role.roleLabel} (${role.capacityLabel})`)
        .join(' · ');
    const registrationWindow = hostRole.registrationWindow;
    const teamGraceNote = [hostRole.teamGraceLabel, ...childRoles.map((r) => r.teamGraceLabel)]
        .filter(Boolean)
        .filter((value, index, list) => list.indexOf(value) === index)
        .join(' · ');

    return {
        kind,
        isCreateBundle,
        isPublishActivity,
        badgeLabel,
        title: proposal.title,
        activityTitle,
        activityStatusLabel,
        description: asString(source.description),
        metaLine,
        rolePills,
        roles,
        hostRole,
        roleCount: roles.length,
        eventSummary,
        rolesSummary,
        notice,
        createGroup: source.create_group !== false,
        publishChildren: isCreateBundle
            ? source.publish_children !== false
            : source.publish_children === true,
        canTogglePublishChildren,
        registrationWindow,
        teamGraceNote,
        sessions,
        isRichLaunchCard: true,
        hasMultipleSections: true,
        hasNotice: Boolean(notice),
    };
}

export function createLaunchState(view: LaunchCardView | null): LaunchCardState {
    const notice = view?.notice ?? null;
    const selectedNoticeIds = notice
        ? notice.eligibleGroups.map((group) => group.conversationId)
        : [];
    return {
        sendNotice: Boolean(notice),
        selectedNoticeIds,
        saveAsKnowledge: notice?.saveAsKnowledge === true,
        createGroup: view?.createGroup !== false,
        publishChildren: view?.publishChildren !== false,
        noticeFilter: 'all',
        noticePreviewExpanded: false,
        expandedSections: {},
    };
}

/** Smart accordion defaults: rich multi-section cards start collapsed. */
export function defaultSectionExpanded(
    view: LaunchCardView | null,
    key: LaunchSectionKey,
): boolean {
    if (!view) return true;
    if (view.isRichLaunchCard) return false;
    return key !== 'notice';
}

export function announcementPillLabel(
    view: LaunchCardView | null,
    state: Pick<LaunchCardState, 'sendNotice' | 'selectedNoticeIds'>,
): string {
    if (!view?.notice) return '';
    if (!state.sendNotice) return '📢 Off';
    const count = view.notice.eligibleGroups.filter((group) =>
        state.selectedNoticeIds.includes(group.conversationId),
    ).length;
    if (count === 0) return '📢 Off';
    return `📢 ${count} group${count === 1 ? '' : 's'}`;
}

export function launchNoticeSelectedCount(
    view: LaunchCardView | null,
    state: Pick<LaunchCardState, 'sendNotice' | 'selectedNoticeIds'>,
): number {
    if (!view?.notice || !state.sendNotice) return 0;
    return view.notice.eligibleGroups.filter((group) =>
        state.selectedNoticeIds.includes(group.conversationId),
    ).length;
}

export function launchNoticeEffectiveSend(
    view: LaunchCardView | null,
    state: Pick<LaunchCardState, 'sendNotice' | 'selectedNoticeIds' | 'createGroup'>,
): boolean {
    const notice = view?.notice;
    if (!notice || !state.sendNotice) return false;
    if (launchNoticeSelectedCount(view, state) > 0) return true;
    return notice.includeCreatedGroup && state.createGroup;
}

export function launchPublishButtonLabel(
    view: LaunchCardView | null,
    state: Pick<LaunchCardState, 'sendNotice' | 'selectedNoticeIds'>,
): string {
    if (!view) return '';
    const createFallback = view.isCreateBundle ? 'Create & Publish' : 'Publish Only';
    if (!view.notice) return createFallback;
    const count = launchNoticeSelectedCount(view, state);
    if (count === 0) return createFallback;
    return `Publish & Notify (${count})`;
}

export function buildLaunchDecisionOverrides(
    view: LaunchCardView | null,
    state: Pick<
        LaunchCardState,
        | 'sendNotice'
        | 'selectedNoticeIds'
        | 'saveAsKnowledge'
        | 'createGroup'
        | 'publishChildren'
    >,
): ProposalDecisionOverrides | null {
    if (!view) return null;
    const overrides: ProposalDecisionOverrides = {};
    const notice = view.notice;
    if (notice) {
        const selected = notice.eligibleGroups
            .filter((group) => state.selectedNoticeIds.includes(group.conversationId))
            .map((group) => group.conversationId);
        const effectiveSend = launchNoticeEffectiveSend(view, state);
        if (!effectiveSend) {
            overrides.send_notice = false;
            if (!state.saveAsKnowledge && notice.saveAsKnowledge) {
                overrides.save_as_knowledge = false;
            }
        } else {
            if (selected.length !== notice.eligibleGroups.length) {
                overrides.selected_notice_conversation_ids = selected;
            }
            if (state.saveAsKnowledge !== notice.saveAsKnowledge) {
                overrides.save_as_knowledge = state.saveAsKnowledge;
            }
        }
    }
    if (
        (view.isCreateBundle || view.isPublishActivity) &&
        state.createGroup !== view.createGroup
    ) {
        overrides.create_group = state.createGroup;
    }
    if (
        (view.roles.length > 1 || view.canTogglePublishChildren) &&
        state.publishChildren !== view.publishChildren
    ) {
        overrides.publish_children = state.publishChildren;
    }
    return Object.keys(overrides).length > 0 ? overrides : null;
}

export function describeAppliedOverrides(
    result: ProposalExecutionResultResponse | null | undefined,
): string[] {
    if (!result) return [];
    const overrides = parseDecisionOverrides(result.applied_overrides);
    if (!overrides) return [];
    const out: string[] = [];
    if (overrides.send_notice === false) {
        out.push('Announcement skipped');
    } else if (Array.isArray(overrides.selected_notice_conversation_ids)) {
        const count = overrides.selected_notice_conversation_ids.length;
        out.push(`Announcement sent to ${count} selected group${count === 1 ? '' : 's'}`);
    }
    if (overrides.save_as_knowledge === false) out.push('Group knowledge save off');
    if (overrides.save_as_knowledge === true) out.push('Saved to group knowledge');
    if (overrides.create_group === false) out.push('Activity group not created');
    if (overrides.create_group === true) out.push('Activity group created');
    if (overrides.publish_children === false) out.push('Child roles saved as drafts');
    if (overrides.publish_children === true) out.push('Published all roles together');
    return out;
}

export function parseCreatedRoleActivitiesFromResult(
    result: ProposalExecutionResultResponse | null | undefined,
): CreatedRoleActivityResponse[] {
    return parseCreatedRoleActivities(result?.created_role_activity_ids);
}

export function formatRoleStatusLabel(status: string): string {
    const raw = status.trim().toUpperCase();
    if (raw === 'PUBLISHED') return 'Published';
    if (raw === 'DRAFT') return 'Draft';
    if (raw === 'ACTIVE') return 'Active';
    if (raw === 'COMPLETED') return 'Completed';
    if (raw === 'PENDING') return 'Pending';
    return raw ? raw.charAt(0) + raw.slice(1).toLowerCase() : 'Created';
}

export function deliveryCountLabel(deliveredCount: number, failedCount: number): string {
    const total = deliveredCount + failedCount;
    if (total === 0) return '';
    return `Delivered ${deliveredCount}/${total} groups`;
}
