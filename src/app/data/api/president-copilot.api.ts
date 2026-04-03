import {
    getActivityDetailForStudent,
    getActivityRegistrations,
    getActivityVolunteerSummary,
    getMemberInviteInfo,
    getOrganizationWorkspaceActivities,
    getSessionAttendanceStats,
    getSessionVolunteerStats,
    getSessionWindows,
    getStampEligibility,
    getWindowAttendanceStats,
    listSessionVolunteers,
    searchStudents,
} from '@/app/data/api/activities.api';
import { getOrganizationMembers, searchOrganizationStudents } from '@/app/data/api/president.api';
import {
    createPresidentCopilotMockState,
    getPresidentCopilotScopeState,
    savePresidentCopilotScopeState,
} from '@/app/core/services/president-copilot-storage.service';
import type { OrgRole } from '@/app/data/models/auth.models';
import type {
    ActivityRegistrationsResponse,
    ActivitySession,
    ActivityStatus,
    ActivitySummary,
    ActivityType,
    ActivityVolunteerSummaryResponse,
    AttendanceMode,
    AttendanceWindowSummary,
    MemberInviteInfoResponse,
    SessionAttendanceStatsResponse,
    SessionVolunteerStatsResponse,
    VolunteerInfo,
    VolunteerListResponse,
    WindowAttendanceStatsResponse,
} from '@/app/data/models/activity.models';
import type {
    OrganizationMemberResponse,
    OrganizationStudentSearchResult,
} from '@/app/data/models/organization-member.models';
import type {
    PresidentCopilotActionType,
    PresidentCopilotActivityDraftPayload,
    PresidentCopilotMessage,
    PresidentCopilotMockActivity,
    PresidentCopilotMockState,
    PresidentCopilotPendingAction,
    PresidentCopilotScope,
    PresidentCopilotSession,
    PresidentCopilotSessionDraftPayload,
    PresidentCopilotTimelineItem,
    PresidentCopilotToolEvent,
    PresidentCopilotToolName,
    PresidentCopilotWindowDraftPayload,
    PresidentCopilotWindowOverride,
    PresidentCopilotMemberDraft,
} from '@/app/data/models/president-copilot.models';

type TurnResult = {
    assistantText: string;
    toolEvents: PresidentCopilotToolEvent[];
    pendingAction?: PresidentCopilotPendingAction;
};

type ResolvedSession = {
    activity: ActivitySummary;
    session: ActivitySession;
    isMockSession: boolean;
};

const MOCK_LATENCY_MS = 180;
const LIVE_ACTIVITY_STATUSES: ActivityStatus[] = ['PUBLISHED', 'ACTIVE', 'COMPLETED', 'ARCHIVED', 'CANCELLED'];

export const PRESIDENT_COPILOT_QUICK_PROMPTS = [
    'Summarize our activity pipeline for this week.',
    'Which sessions have the lowest attendance right now?',
    'Create a workshop draft called Leadership Lab.',
    'Show members who need attention.',
    'Assign a volunteer to session 1 for the latest live activity.',
    'Review stamp eligibility for the latest published activity.',
] as const;

function delay(ms = MOCK_LATENCY_MS): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

function nowIso(): string {
    return new Date().toISOString();
}

function createId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeText(value: string): string {
    return value.trim().toLowerCase();
}

function truncateText(value: string, max = 72): string {
    const trimmed = value.trim();
    if (trimmed.length <= max) {
        return trimmed;
    }

    return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

function createAssistantMessage(text: string): PresidentCopilotMessage {
    return {
        id: createId('msg'),
        kind: 'message',
        role: 'assistant',
        text,
        createdAt: nowIso(),
    };
}

function createUserMessage(text: string): PresidentCopilotMessage {
    return {
        id: createId('msg'),
        kind: 'message',
        role: 'user',
        text,
        createdAt: nowIso(),
    };
}

function createToolEvent(
    toolName: PresidentCopilotToolName,
    title: string,
    inputSummary: string,
    outputSummary: string,
    source: 'live' | 'mock' = 'live',
    status: 'completed' | 'failed' | 'planned' = 'completed',
): PresidentCopilotToolEvent {
    return {
        id: createId('tool'),
        kind: 'tool',
        toolName,
        title,
        source,
        status,
        inputSummary,
        outputSummary,
        createdAt: nowIso(),
    };
}

function createPendingAction(
    actionType: PresidentCopilotActionType,
    title: string,
    summary: string,
    previewLines: string[],
    payload: Record<string, unknown>,
    confirmLabel = 'Run mock action',
): PresidentCopilotPendingAction {
    return {
        id: createId('action'),
        kind: 'action',
        actionType,
        title,
        summary,
        status: 'pending',
        confirmLabel,
        previewLines,
        payload,
        createdAt: nowIso(),
    };
}

function sortSessions(sessions: PresidentCopilotSession[]): PresidentCopilotSession[] {
    return [...sessions].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
}

function replaceSession(sessions: PresidentCopilotSession[], nextSession: PresidentCopilotSession): PresidentCopilotSession[] {
    return sortSessions([
        nextSession,
        ...sessions.filter((session) => session.id !== nextSession.id),
    ]);
}

function findSession(sessions: PresidentCopilotSession[], sessionId: string): PresidentCopilotSession {
    const match = sessions.find((session) => session.id === sessionId);

    if (!match) {
        throw new Error('Copilot session was not found.');
    }

    return match;
}

function formatSessionTitle(text: string): string {
    const cleaned = text.trim().replace(/\s+/g, ' ');

    if (!cleaned) {
        return 'New copilot chat';
    }

    return truncateText(cleaned, 42);
}

function uniqueById<T extends { id: number }>(items: T[]): T[] {
    const byId = new Map<number, T>();
    items.forEach((item) => {
        byId.set(item.id, item);
    });

    return Array.from(byId.values());
}

function getMockCounter(mockState: PresidentCopilotMockState, key: keyof PresidentCopilotMockState['counters']): number {
    mockState.counters[key] += 1;
    return mockState.counters[key];
}

function parseQuotedText(text: string): string | null {
    const doubleQuoted = text.match(/"([^"]+)"/);
    if (doubleQuoted?.[1]) {
        return doubleQuoted[1].trim();
    }

    const singleQuoted = text.match(/'([^']+)'/);
    if (singleQuoted?.[1]) {
        return singleQuoted[1].trim();
    }

    return null;
}

function parseActivityType(text: string): ActivityType {
    const normalized = normalizeText(text);

    if (normalized.includes('competition')) {
        return 'COMPETITION';
    }

    if (normalized.includes('seminar')) {
        return 'SEMINAR';
    }

    if (normalized.includes('volunteer')) {
        return 'VOLUNTEER';
    }

    if (normalized.includes('workshop')) {
        return 'WORKSHOP';
    }

    return 'GENERAL';
}

function parseMaxParticipants(text: string): number | null {
    const match = text.match(/(\d+)\s+(?:participants|participant|seats|seat|people|students)/i);
    return match?.[1] ? Number(match[1]) : null;
}

function parseTitleCandidate(text: string): string | null {
    const quoted = parseQuotedText(text);
    if (quoted) {
        return quoted;
    }

    const explicit = text.match(/\b(?:called|named|title)\s+([a-z0-9][a-z0-9\s\-&,/]+)/i);
    if (explicit?.[1]) {
        return explicit[1].trim().replace(/\.$/, '');
    }

    return null;
}

function parseStudentQuery(text: string): string | null {
    const quoted = parseQuotedText(text);
    if (quoted) {
        return quoted;
    }

    const studentIdMatch = text.match(/\b(\d{6,12})\b/);
    if (studentIdMatch?.[1]) {
        return studentIdMatch[1];
    }

    const explicit = text.match(/\b(?:student|member|volunteer)\s+([a-z][a-z\s]+)$/i);
    if (explicit?.[1]) {
        return explicit[1].trim();
    }

    return null;
}

function parseSessionNumber(text: string): number | null {
    const match = text.match(/\bsession\s+(\d+)\b/i);
    return match?.[1] ? Number(match[1]) : null;
}

function parseWindowNumber(text: string): number | null {
    const match = text.match(/\bwindow\s+(\d+)\b/i);
    return match?.[1] ? Number(match[1]) : null;
}

function parseDurationMinutes(text: string, fallback = 10): number {
    const match = text.match(/(\d+)\s*(?:minutes|minute|mins|min)\b/i);
    return match?.[1] ? Number(match[1]) : fallback;
}

function parseTimes(text: string): { startTime: string; endTime: string } | null {
    const matches = [...text.matchAll(/\b(\d{1,2}:\d{2})\b/g)].map((match) => match[1]);
    if (matches.length < 2) {
        return null;
    }

    return {
        startTime: matches[0] ?? '',
        endTime: matches[1] ?? '',
    };
}

function parseIsoDate(text: string): string | null {
    const match = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    return match?.[1] ?? null;
}

function parseLocation(text: string): string | null {
    const match = text.match(/\bat\s+([a-z0-9][a-z0-9\s\-&,/]+)$/i);
    return match?.[1] ? match[1].trim().replace(/\.$/, '') : null;
}

function parseRole(text: string): Extract<OrgRole, 'MEMBER' | 'VICE_PRESIDENT'> {
    return normalizeText(text).includes('vice president') ? 'VICE_PRESIDENT' : 'MEMBER';
}

function parseReason(text: string): string {
    const match = text.match(/\b(?:because|reason|due to)\s+(.+)$/i);
    return match?.[1] ? truncateText(match[1], 80) : 'Removed by organizer';
}

function buildMockInviteUrl(activityId: number, seed: number): string {
    return `https://dev.nuistcams.me/activities/${activityId}/register?invite=mock-${activityId}-${seed}`;
}

function isWritePrompt(text: string): boolean {
    const normalized = normalizeText(text);
    return [
        'create',
        'draft',
        'publish',
        'assign',
        'remove',
        'delete',
        'cancel',
        'generate',
        'revoke',
        'add member',
        'add session',
        'extend',
        'activate',
        'deactivate',
    ].some((token) => normalized.includes(token));
}

function applySummaryOverlay(activity: ActivitySummary, mockState: PresidentCopilotMockState): ActivitySummary {
    const statusOverride = mockState.activityStatusOverrides[String(activity.id)];

    return {
        ...activity,
        status: statusOverride ?? activity.status,
        published_at: statusOverride === 'PUBLISHED' && !activity.published_at ? nowIso() : activity.published_at,
    };
}

async function getWorkspaceActivitiesWithOverlay(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
): Promise<ActivitySummary[]> {
    const liveActivities = await getOrganizationWorkspaceActivities(scope.orgId);
    const merged = uniqueById<ActivitySummary>([
        ...liveActivities.map((activity) => applySummaryOverlay(activity, mockState)),
        ...mockState.createdActivities,
    ]);

    return merged.sort((left, right) => {
        const leftTime = Date.parse(left.updated_at || left.created_at);
        const rightTime = Date.parse(right.updated_at || right.created_at);
        return (Number.isNaN(rightTime) ? 0 : rightTime) - (Number.isNaN(leftTime) ? 0 : leftTime);
    });
}

async function getActivityRecordWithOverlay(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    activityId: number,
): Promise<PresidentCopilotMockActivity | null> {
    const created = mockState.createdActivities.find((activity) => activity.id === activityId);
    if (created) {
        return {
            ...created,
            sessions: [...created.sessions],
        };
    }

    const activities = await getWorkspaceActivitiesWithOverlay(scope, mockState);
    const summary = activities.find((activity) => activity.id === activityId);

    if (!summary) {
        return null;
    }

    const detail = await getActivityDetailForStudent(activityId);

    return {
        ...applySummaryOverlay(detail, mockState),
        sessions: [
            ...detail.sessions,
            ...(mockState.activitySessionAdds[String(activityId)] ?? []),
        ].sort((left, right) => left.session_number - right.session_number),
    };
}

function matchActivityByText(text: string, activities: ActivitySummary[]): ActivitySummary | null {
    const normalized = normalizeText(text);
    const namedCandidate = parseTitleCandidate(text);
    const candidatePool = activities.filter((activity) => activity.org_id >= 0);

    if (namedCandidate) {
        const namedNormalized = normalizeText(namedCandidate);
        const namedMatch = candidatePool.find((activity) => normalizeText(activity.title) === namedNormalized)
            ?? candidatePool.find((activity) => normalizeText(activity.title).includes(namedNormalized))
            ?? candidatePool.find((activity) => namedNormalized.includes(normalizeText(activity.title)));

        if (namedMatch) {
            return namedMatch;
        }
    }

    const embeddedMatch = candidatePool.find((activity) => normalized.includes(normalizeText(activity.title)));
    if (embeddedMatch) {
        return embeddedMatch;
    }

    return null;
}

function pickRecentActivity(activities: ActivitySummary[], preferred: ActivityStatus[]): ActivitySummary | null {
    const preferredMatch = activities.find((activity) => preferred.includes(activity.status));
    return preferredMatch ?? activities[0] ?? null;
}

async function resolveActivityForPrompt(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    text: string,
    preferredStatuses: ActivityStatus[] = LIVE_ACTIVITY_STATUSES,
): Promise<ActivitySummary | null> {
    const activities = await getWorkspaceActivitiesWithOverlay(scope, mockState);

    return matchActivityByText(text, activities) ?? pickRecentActivity(activities, preferredStatuses);
}

async function resolveSessionForPrompt(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    text: string,
    preferredStatuses: ActivityStatus[] = LIVE_ACTIVITY_STATUSES,
): Promise<ResolvedSession | null> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, preferredStatuses);

    if (!activity) {
        return null;
    }

    const record = await getActivityRecordWithOverlay(scope, mockState, activity.id);

    if (!record || !record.sessions.length) {
        return null;
    }

    const requestedSession = parseSessionNumber(text);
    const matched = requestedSession
        ? record.sessions.find((session) => session.session_number === requestedSession)
        : record.sessions[0];

    if (!matched) {
        return null;
    }

    return {
        activity,
        session: matched,
        isMockSession: (mockState.activitySessionAdds[String(activity.id)] ?? []).some((session) => session.id === matched.id)
            || mockState.createdActivities.some((item) => item.id === activity.id),
    };
}

async function getRegistrationsWithOverlay(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    activity: ActivitySummary,
): Promise<ActivityRegistrationsResponse> {
    if (mockState.createdActivities.some((item) => item.id === activity.id)) {
        return {
            activity_id: activity.id,
            activity_title: activity.title,
            max_participants: activity.max_participants,
            has_waitlist: activity.has_waitlist,
            waitlist_max: activity.waitlist_max,
            registrations: [],
            waitlist_entries: [],
            registered_count: 0,
            withdrawn_count: 0,
            cancelled_count: 0,
            waitlist_count: 0,
            available_spots: activity.max_participants,
        };
    }

    const response = await getActivityRegistrations(activity.id);
    const cancelled = mockState.registrationCancellations.filter((entry) => entry.activityId === activity.id);
    const cancelledStudentIds = new Set(cancelled.map((entry) => entry.studentId));
    const registrations = response.registrations.filter((entry) => !cancelledStudentIds.has(entry.student_id));

    return {
        ...response,
        registrations,
        registered_count: registrations.filter((entry) => entry.status === 'REGISTERED').length,
        cancelled_count: response.cancelled_count + cancelled.length,
        available_spots: typeof response.max_participants === 'number'
            ? Math.max(response.max_participants - registrations.length, 0)
            : response.available_spots,
    };
}

async function getInviteInfoWithOverlay(
    activityId: number,
    mockState: PresidentCopilotMockState,
): Promise<MemberInviteInfoResponse> {
    const override = mockState.inviteOverrides[String(activityId)];
    if (override) {
        return override;
    }

    const isCreated = mockState.createdActivities.some((activity) => activity.id === activityId);
    if (isCreated) {
        return {
            has_invite: false,
            invite_token: null,
            invite_url: null,
            created_at: null,
            usage_count: 0,
        };
    }

    return getMemberInviteInfo(activityId);
}

async function getMembersWithOverlay(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
): Promise<OrganizationMemberResponse[]> {
    const response = await getOrganizationMembers(scope.orgId, {
        skip: 0,
        limit: 200,
        include_inactive: true,
    });

    const removedIds = new Set(mockState.removedMemberStudentIds);
    const merged = [
        ...response.members.filter((member) => !removedIds.has(member.student_id)),
        ...mockState.memberAdds.filter((member) => !removedIds.has(member.student_id)),
    ];

    return merged.sort((left, right) => left.name.localeCompare(right.name));
}

async function getSessionWindowsWithOverlay(
    sessionId: number,
    mockState: PresidentCopilotMockState,
): Promise<AttendanceWindowSummary[]> {
    let liveWindows: AttendanceWindowSummary[] = [];

    try {
        liveWindows = await getSessionWindows(sessionId);
    } catch {
        liveWindows = [];
    }

    const createdWindows = mockState.windowCreates[String(sessionId)] ?? [];
    const merged = [...liveWindows, ...createdWindows].map((window) => {
        const override = mockState.windowOverrides[String(window.id)] ?? {};
        return {
            ...window,
            ...override,
        };
    }).filter((window) => !mockState.windowOverrides[String(window.id)]?.deleted);

    return merged.sort((left, right) => left.window_number - right.window_number);
}

async function getWindowStatsWithOverlay(
    activityId: number,
    windowId: number,
    mockState: PresidentCopilotMockState,
): Promise<WindowAttendanceStatsResponse> {
    const createdWindow = Object.values(mockState.windowCreates)
        .flat()
        .find((window) => window.id === windowId);

    if (createdWindow) {
        return {
            window_id: createdWindow.id,
            window_number: createdWindow.window_number,
            opens_at: createdWindow.opens_at,
            closes_at: createdWindow.closes_at,
            is_active: createdWindow.is_active,
            is_expired: false,
            activity_id: activityId,
            activity_name: 'Mock window',
            session_number: 1,
            total_registered: 0,
            total_scanned: 0,
            students: [],
        };
    }

    return getWindowAttendanceStats(activityId, windowId);
}

async function getVolunteerRosterWithOverlay(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    sessionId: number,
    activityTitleFallback = 'Activity',
    sessionNumberFallback = 1,
): Promise<VolunteerListResponse> {
    let liveRoster: VolunteerListResponse | null = null;

    try {
        liveRoster = await listSessionVolunteers(sessionId);
    } catch {
        liveRoster = null;
    }

    const removed = new Set(mockState.volunteerRemovals[String(sessionId)] ?? []);
    const adds = mockState.volunteerAdds[String(sessionId)] ?? [];

    const volunteers = [
        ...(liveRoster?.volunteers ?? []).filter((volunteer) => !removed.has(volunteer.student_id)),
        ...adds.filter((volunteer) => !removed.has(volunteer.student_id)),
    ];

    return {
        session_id: sessionId,
        session_number: liveRoster?.session_number ?? sessionNumberFallback,
        activity_title: liveRoster?.activity_title ?? activityTitleFallback,
        volunteers: volunteers.sort((left, right) => left.name.localeCompare(right.name)),
    };
}

async function getSessionVolunteerStatsWithOverlaySafe(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    sessionId: number,
    activityTitleFallback = 'Activity',
    sessionNumberFallback = 1,
): Promise<SessionVolunteerStatsResponse> {
    let liveStats: SessionVolunteerStatsResponse | null = null;

    try {
        liveStats = await getSessionVolunteerStats(sessionId);
    } catch {
        liveStats = null;
    }

    const roster = await getVolunteerRosterWithOverlay(scope, mockState, sessionId, activityTitleFallback, sessionNumberFallback);
    const removed = new Set(mockState.volunteerRemovals[String(sessionId)] ?? []);

    const mergedVolunteerStats = [
        ...(liveStats?.volunteers ?? []).filter((volunteer) => !removed.has(volunteer.student_id)),
        ...roster.volunteers
            .filter((volunteer) => !(liveStats?.volunteers ?? []).some((entry) => entry.student_id === volunteer.student_id))
            .map((volunteer) => ({
                student_id: volunteer.student_id,
                name: volunteer.name,
                scans_count: volunteer.total_scans,
                first_scan_at: null,
                last_scan_at: null,
                windows_worked: [],
            })),
    ];

    return {
        session_id: sessionId,
        session_number: liveStats?.session_number ?? roster.session_number,
        activity_title: liveStats?.activity_title ?? roster.activity_title,
        total_volunteer_scans: liveStats?.total_volunteer_scans ?? 0,
        volunteers: mergedVolunteerStats,
    };
}

async function getActivityVolunteerSummaryWithOverlay(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    activity: ActivitySummary,
): Promise<ActivityVolunteerSummaryResponse> {
    const record = await getActivityRecordWithOverlay(scope, mockState, activity.id);
    const isCreated = mockState.createdActivities.some((item) => item.id === activity.id);

    if (!record) {
        return {
            activity_id: activity.id,
            activity_title: activity.title,
            sessions: [],
            total_volunteer_scans: 0,
        };
    }

    if (isCreated) {
        return {
            activity_id: activity.id,
            activity_title: activity.title,
            total_volunteer_scans: 0,
            sessions: record.sessions.map((session) => ({
                session_id: session.id,
                session_number: session.session_number,
                volunteer_count: (mockState.volunteerAdds[String(session.id)] ?? []).length,
                total_scans: 0,
            })),
        };
    }

    let liveSummary: ActivityVolunteerSummaryResponse | null = null;
    try {
        liveSummary = await getActivityVolunteerSummary(activity.id);
    } catch {
        liveSummary = null;
    }

    const sessions = await Promise.all(record.sessions.map(async (session) => {
        const liveItem = liveSummary?.sessions.find((item) => item.session_id === session.id);

        if (!(mockState.volunteerAdds[String(session.id)] || mockState.volunteerRemovals[String(session.id)])) {
            return liveItem ?? {
                session_id: session.id,
                session_number: session.session_number,
                volunteer_count: 0,
                total_scans: 0,
            };
        }

        const roster = await getVolunteerRosterWithOverlay(scope, mockState, session.id, activity.title, session.session_number);
        return {
            session_id: session.id,
            session_number: session.session_number,
            volunteer_count: roster.volunteers.length,
            total_scans: liveItem?.total_scans ?? 0,
        };
    }));

    return {
        activity_id: activity.id,
        activity_title: activity.title,
        sessions,
        total_volunteer_scans: liveSummary?.total_volunteer_scans ?? 0,
    };
}

function buildActionPreview(toolName: PresidentCopilotToolName, title: string, inputSummary: string, outputSummary: string): PresidentCopilotToolEvent {
    return createToolEvent(toolName, title, inputSummary, outputSummary, 'mock', 'planned');
}

async function handleWorkspaceOverview(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activities = await getWorkspaceActivitiesWithOverlay(scope, mockState);
    const draftCount = activities.filter((activity) => activity.status === 'DRAFT').length;
    const liveCount = activities.filter((activity) => activity.status === 'PUBLISHED' || activity.status === 'ACTIVE').length;
    const endedCount = activities.filter((activity) => ['COMPLETED', 'ARCHIVED', 'CANCELLED'].includes(activity.status)).length;
    const latest = activities[0];
    const mockCount = mockState.createdActivities.length;

    return {
        assistantText: latest
            ? `${scope.orgName} has ${activities.length} activities in the workspace: ${draftCount} drafts, ${liveCount} live, and ${endedCount} ended. Latest update is ${latest.title} (${latest.status}).${mockCount ? ` ${mockCount} item${mockCount === 1 ? '' : 's'} currently exist only in Copilot mock state.` : ''}`
            : `${scope.orgName} does not have any activities yet. I can help you draft the first one in Copilot.`,
        toolEvents: [
            createToolEvent(
                'workspace_overview',
                'Workspace overview',
                truncateText(text),
                activities.length ? `${activities.length} activities summarized` : 'No activities found',
            ),
        ],
    };
}

async function handleMembersOverview(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const members = await getMembersWithOverlay(scope, mockState);
    const activeMembers = members.filter((member) => member.is_active);
    const vicePresidents = activeMembers.filter((member) => member.role === 'VICE_PRESIDENT').length;
    const attentionMembers = members.filter((member) => !member.is_active);

    const wantsAttention = normalizeText(text).includes('attention');
    const body = wantsAttention
        ? attentionMembers.length
            ? `I found ${attentionMembers.length} inactive member record${attentionMembers.length === 1 ? '' : 's'} that need review: ${attentionMembers.slice(0, 3).map((member) => member.name).join(', ')}.`
            : 'No inactive member records need attention right now.'
        : `${scope.orgName} has ${activeMembers.length} active members, including ${vicePresidents} vice president${vicePresidents === 1 ? '' : 's'}.`;

    return {
        assistantText: body,
        toolEvents: [
            createToolEvent(
                'members',
                'Member roster',
                truncateText(text),
                `${members.length} member records loaded`,
            ),
        ],
    };
}

async function handleRegistrationsOverview(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'COMPLETED', 'DRAFT']);
    if (!activity) {
        return {
            assistantText: 'I could not find an activity to inspect. Mention the activity title or create a draft first.',
            toolEvents: [
                createToolEvent('activity_resolver', 'Resolve activity', truncateText(text), 'No activity matched', 'live', 'failed'),
            ],
        };
    }

    const registrations = await getRegistrationsWithOverlay(scope, mockState, activity);
    const nextWaitlist = registrations.waitlist_entries[0];

    return {
        assistantText: `${activity.title} has ${registrations.registered_count} registered students and ${registrations.waitlist_count} on the waitlist.${nextWaitlist ? ` Next in line is ${nextWaitlist.student_name} at #${nextWaitlist.position}.` : ''}`,
        toolEvents: [
            createToolEvent('registrations', 'Registration roster', activity.title, `${registrations.registered_count} registered / ${registrations.waitlist_count} waitlist`),
        ],
    };
}

async function handleInviteStatus(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'DRAFT']);
    if (!activity) {
        return {
            assistantText: 'I need an activity before I can check invite status.',
            toolEvents: [
                createToolEvent('activity_resolver', 'Resolve activity', truncateText(text), 'No activity matched', 'live', 'failed'),
            ],
        };
    }

    const info = await getInviteInfoWithOverlay(activity.id, mockState);
    const statusText = info.has_invite
        ? `${activity.title} has an active invite with ${info.usage_count} use${info.usage_count === 1 ? '' : 's'}.`
        : `${activity.title} does not have an active invite right now.`;

    return {
        assistantText: statusText,
        toolEvents: [
            createToolEvent('member_invite', 'Member invite status', activity.title, info.has_invite ? 'Invite is active' : 'Invite is not active'),
        ],
    };
}

async function handleStampReview(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'COMPLETED']);
    if (!activity) {
        return {
            assistantText: 'I need a published activity before I can review stamp eligibility.',
            toolEvents: [
                createToolEvent('activity_resolver', 'Resolve activity', truncateText(text), 'No published activity matched', 'live', 'failed'),
            ],
        };
    }

    if (mockState.createdActivities.some((item) => item.id === activity.id)) {
        return {
            assistantText: `${activity.title} only exists in Copilot mock state, so there is no live stamp eligibility data yet.`,
            toolEvents: [
                createToolEvent('stamp_review', 'Stamp eligibility', activity.title, 'No live stamp data for mock-only activity', 'mock'),
            ],
        };
    }

    const data = await getStampEligibility(activity.id);

    return {
        assistantText: `${activity.title} has ${data.general_stamps_pending} general stamps pending and ${data.per_session_stamps_pending} per-session stamps pending. ${data.students.length} student records were evaluated against ${data.stamp_rules.length} rule${data.stamp_rules.length === 1 ? '' : 's'}.`,
        toolEvents: [
            createToolEvent('stamp_review', 'Stamp eligibility', activity.title, `${data.general_stamps_pending} general pending / ${data.per_session_stamps_pending} per-session pending`),
        ],
    };
}

async function handleVolunteerSummary(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'COMPLETED']);
    if (!activity) {
        return {
            assistantText: 'I could not find an activity to inspect for volunteer coverage.',
            toolEvents: [
                createToolEvent('activity_resolver', 'Resolve activity', truncateText(text), 'No activity matched', 'live', 'failed'),
            ],
        };
    }

    const summary = await getActivityVolunteerSummaryWithOverlay(scope, mockState, activity);
    const firstSession = summary.sessions[0];

    return {
        assistantText: summary.sessions.length
            ? `${activity.title} has ${summary.sessions.length} volunteer-managed session${summary.sessions.length === 1 ? '' : 's'} and ${summary.total_volunteer_scans} total volunteer scans. ${firstSession ? `Session ${firstSession.session_number} currently shows ${firstSession.volunteer_count} assigned volunteer${firstSession.volunteer_count === 1 ? '' : 's'}.` : ''}`
            : `${activity.title} does not have volunteer summary data yet.`,
        toolEvents: [
            createToolEvent('volunteer_summary', 'Volunteer summary', activity.title, `${summary.sessions.length} sessions summarized`),
        ],
    };
}

async function handleWindowSummary(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const resolved = await resolveSessionForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'COMPLETED']);
    if (!resolved) {
        return {
            assistantText: 'I need an activity session before I can inspect attendance windows.',
            toolEvents: [
                createToolEvent('activity_sessions', 'Resolve session', truncateText(text), 'Session could not be resolved', 'live', 'failed'),
            ],
        };
    }

    const windows = await getSessionWindowsWithOverlay(resolved.session.id, mockState);
    const activeCount = windows.filter((window) => window.is_active).length;

    return {
        assistantText: `${resolved.activity.title} session ${resolved.session.session_number} has ${windows.length} attendance window${windows.length === 1 ? '' : 's'}, with ${activeCount} currently active.`,
        toolEvents: [
            createToolEvent('window_summary', 'Attendance windows', `${resolved.activity.title} session ${resolved.session.session_number}`, `${windows.length} windows loaded`, resolved.isMockSession ? 'mock' : 'live'),
        ],
    };
}

async function handleWindowDetail(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const resolved = await resolveSessionForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'COMPLETED']);
    if (!resolved) {
        return {
            assistantText: 'I need an activity session before I can inspect a specific attendance window.',
            toolEvents: [
                createToolEvent('activity_sessions', 'Resolve session', truncateText(text), 'Session could not be resolved', 'live', 'failed'),
            ],
        };
    }

    const windows = await getSessionWindowsWithOverlay(resolved.session.id, mockState);
    const requestedWindow = parseWindowNumber(text);
    const targetWindow = requestedWindow
        ? windows.find((window) => window.window_number === requestedWindow)
        : windows[0];

    if (!targetWindow) {
        return {
            assistantText: 'I could not find the requested attendance window.',
            toolEvents: [
                createToolEvent('window_summary', 'Resolve window', `${resolved.activity.title} session ${resolved.session.session_number}`, 'Window could not be resolved', 'live', 'failed'),
            ],
        };
    }

    const detail = await getWindowStatsWithOverlay(resolved.activity.id, targetWindow.id, mockState);

    return {
        assistantText: `Window ${detail.window_number} for ${resolved.activity.title} has ${detail.total_scanned} scanned and ${Math.max(detail.total_registered - detail.total_scanned, 0)} still missing.`,
        toolEvents: [
            createToolEvent('window_detail', 'Window detail', `Window ${detail.window_number}`, `${detail.total_scanned} scanned / ${detail.total_registered} total`, mockState.windowCreates[String(resolved.session.id)]?.some((window) => window.id === detail.window_id) ? 'mock' : 'live'),
        ],
    };
}

async function handleSessionAnalytics(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const resolved = await resolveSessionForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'COMPLETED']);

    if (resolved) {
        if (resolved.isMockSession) {
            return {
                assistantText: `${resolved.activity.title} session ${resolved.session.session_number} exists only in Copilot mock state, so there are no live attendance analytics yet.`,
                toolEvents: [
                    createToolEvent('session_analytics', 'Session analytics', `${resolved.activity.title} session ${resolved.session.session_number}`, 'No live analytics for mock-only session', 'mock'),
                ],
            };
        }

        const stats = await getSessionAttendanceStats(resolved.activity.id, resolved.session.id);
        const completionRate = stats.total_registered > 0
            ? Math.round((stats.completion_stats.completed_all_windows / stats.total_registered) * 100)
            : 0;

        return {
            assistantText: `${resolved.activity.title} session ${stats.session_number} shows ${completionRate}% full completion. ${stats.completion_stats.completed_all_windows} students completed all windows and ${stats.completion_stats.completed_some_windows} completed partially.`,
            toolEvents: [
                createToolEvent('session_analytics', 'Session analytics', `${resolved.activity.title} session ${stats.session_number}`, `${completionRate}% full completion`),
            ],
        };
    }

    const activities = (await getWorkspaceActivitiesWithOverlay(scope, mockState))
        .filter((activity) => LIVE_ACTIVITY_STATUSES.includes(activity.status))
        .slice(0, 6);

    const sessionAnalytics: Array<{
        activity: ActivitySummary;
        stats: SessionAttendanceStatsResponse;
        completionRate: number;
    }> = [];

    for (const activity of activities) {
        const detail = await getActivityDetailForStudent(activity.id);
        for (const session of detail.sessions) {
            const stats = await getSessionAttendanceStats(activity.id, session.id);
            const completionRate = stats.total_registered > 0
                ? Math.round((stats.completion_stats.completed_all_windows / stats.total_registered) * 100)
                : 0;
            sessionAnalytics.push({
                activity,
                stats,
                completionRate,
            });
        }
    }

    if (!sessionAnalytics.length) {
        return {
            assistantText: 'I could not find any live session analytics yet.',
            toolEvents: [
                createToolEvent('session_analytics', 'Session analytics sweep', truncateText(text), 'No live sessions found'),
            ],
        };
    }

    const lowest = [...sessionAnalytics]
        .sort((left, right) => left.completionRate - right.completionRate)
        .slice(0, 3);

    return {
        assistantText: `Lowest full-completion sessions right now:\n${lowest.map((entry) => `• ${entry.activity.title} session ${entry.stats.session_number}: ${entry.completionRate}% (${entry.stats.completion_stats.completed_all_windows}/${entry.stats.total_registered})`).join('\n')}`,
        toolEvents: [
            createToolEvent('session_analytics', 'Session analytics sweep', truncateText(text), `${lowest.length} low-performing sessions ranked`),
        ],
    };
}

async function prepareCreateActivity(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const title = parseTitleCandidate(text);
    if (!title) {
        return {
            assistantText: 'I can draft the activity, but I still need a title. Say something like: Create a workshop draft called Leadership Lab.',
            toolEvents: [
                createToolEvent('copilot_router', 'Draft activity intent', truncateText(text), 'Missing activity title', 'mock', 'failed'),
            ],
        };
    }

    const payload: PresidentCopilotActivityDraftPayload = {
        title,
        type: parseActivityType(text),
        description: null,
        category: null,
        maxParticipants: parseMaxParticipants(text),
        hasWaitlist: normalizeText(text).includes('waitlist'),
        waitlistMax: normalizeText(text).includes('waitlist') ? parseMaxParticipants(text) : null,
        priorityDepartments: [],
    };

    const action = createPendingAction(
        'create_activity',
        `Create draft for ${title}`,
        'This adds a new activity draft to Copilot mock state only.',
        [
            `Type: ${payload.type}`,
            `Max participants: ${payload.maxParticipants ?? 'Open'}`,
            `Waitlist: ${payload.hasWaitlist ? `Enabled${payload.waitlistMax ? ` (${payload.waitlistMax})` : ''}` : 'Disabled'}`,
        ],
        payload as unknown as Record<string, unknown>,
    );

    return {
        assistantText: `I prepared a new draft activity for ${title}. Review the mock action card and confirm when ready.`,
        toolEvents: [
            buildActionPreview('create_activity', 'Create activity draft', title, 'Draft preview ready'),
        ],
        pendingAction: action,
    };
}

async function prepareAddSession(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['DRAFT', 'PUBLISHED', 'ACTIVE']);
    if (!activity) {
        return {
            assistantText: 'I need the activity title before I can add a session.',
            toolEvents: [
                createToolEvent('activity_resolver', 'Resolve activity', truncateText(text), 'No activity matched', 'mock', 'failed'),
            ],
        };
    }

    const sessionDate = parseIsoDate(text);
    const times = parseTimes(text);
    if (!sessionDate || !times) {
        return {
            assistantText: 'I can add the session, but I need a date plus start and end times. Example: Add session 2026-04-18 14:00 16:00 at Lecture Hall A.',
            toolEvents: [
                createToolEvent('add_session', 'Prepare session', activity.title, 'Missing session date or time', 'mock', 'failed'),
            ],
        };
    }

    const payload: PresidentCopilotSessionDraftPayload = {
        activityId: activity.id,
        activityTitle: activity.title,
        sessionDate,
        startTime: times.startTime,
        endTime: times.endTime,
        location: parseLocation(text),
    };

    const action = createPendingAction(
        'add_session',
        `Add a session to ${activity.title}`,
        'This appends a new session in Copilot mock state only.',
        [
            `Date: ${payload.sessionDate}`,
            `Time: ${payload.startTime} to ${payload.endTime}`,
            `Location: ${payload.location ?? 'TBD'}`,
        ],
        payload as unknown as Record<string, unknown>,
    );

    return {
        assistantText: `I prepared a new session for ${activity.title}. Confirm to append it in Copilot mock state.`,
        toolEvents: [
            buildActionPreview('add_session', 'Add session', activity.title, 'Session preview ready'),
        ],
        pendingAction: action,
    };
}

async function preparePublishActivity(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['DRAFT', 'PUBLISHED', 'ACTIVE']);
    if (!activity) {
        return {
            assistantText: 'I could not find a draft or live activity to publish.',
            toolEvents: [
                createToolEvent('activity_resolver', 'Resolve activity', truncateText(text), 'No activity matched', 'mock', 'failed'),
            ],
        };
    }

    const record = await getActivityRecordWithOverlay(scope, mockState, activity.id);
    if (!record?.sessions.length) {
        return {
            assistantText: `${activity.title} does not have any sessions yet. Add at least one session before publishing it in Copilot.`,
            toolEvents: [
                createToolEvent('publish_activity', 'Publish activity', activity.title, 'Blocked: no sessions', 'mock', 'failed'),
            ],
        };
    }

    const action = createPendingAction(
        'publish_activity',
        `Publish ${activity.title}`,
        'This marks the activity as published in Copilot mock state only.',
        [
            `Sessions ready: ${record.sessions.length}`,
            `Current status: ${activity.status}`,
        ],
        {
            activityId: activity.id,
            activityTitle: activity.title,
        },
    );

    return {
        assistantText: `${activity.title} is ready for a mock publish action. Confirm if you want Copilot to mark it published.`,
        toolEvents: [
            buildActionPreview('publish_activity', 'Publish activity', activity.title, 'Publish preview ready'),
        ],
        pendingAction: action,
    };
}

async function prepareInviteMutation(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'DRAFT']);
    if (!activity) {
        return {
            assistantText: 'I need an activity before I can generate or revoke an invite.',
            toolEvents: [
                createToolEvent('activity_resolver', 'Resolve activity', truncateText(text), 'No activity matched', 'mock', 'failed'),
            ],
        };
    }

    const revoke = normalizeText(text).includes('revoke');
    const action = createPendingAction(
        revoke ? 'revoke_invite' : 'generate_invite',
        `${revoke ? 'Revoke' : 'Generate'} invite for ${activity.title}`,
        `This ${revoke ? 'removes' : 'creates'} a member invite in Copilot mock state only.`,
        [
            `Activity: ${activity.title}`,
            `Mode: ${revoke ? 'Revoke current invite' : 'Generate or refresh invite'}`,
        ],
        {
            activityId: activity.id,
            activityTitle: activity.title,
        },
    );

    return {
        assistantText: `I prepared the invite change for ${activity.title}. Confirm to run it in Copilot mock state.`,
        toolEvents: [
            buildActionPreview('member_invite', revoke ? 'Revoke invite' : 'Generate invite', activity.title, 'Invite action preview ready'),
        ],
        pendingAction: action,
    };
}

async function prepareAddMember(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const query = parseStudentQuery(text);
    if (!query) {
        return {
            assistantText: 'I can add the member, but I need a student name or university ID in the prompt.',
            toolEvents: [
                createToolEvent('member_search', 'Prepare add member', truncateText(text), 'Missing student query', 'mock', 'failed'),
            ],
        };
    }

    const result = await searchOrganizationStudents(query);
    const target = result.results[0];
    if (!target) {
        return {
            assistantText: `I could not find a student matching "${query}".`,
            toolEvents: [
                createToolEvent('member_search', 'Prepare add member', query, 'No student search results', 'live', 'failed'),
            ],
        };
    }

    const payload: PresidentCopilotMemberDraft = {
        studentId: target.student_id,
        universityId: target.university_id,
        name: target.name,
        email: target.email,
        department: target.department,
        year: target.year,
        role: parseRole(text),
    };

    const action = createPendingAction(
        'add_member',
        `Add ${target.name} to ${scope.orgName}`,
        'This adds the member to Copilot mock state only.',
        [
            `Student ID: ${target.university_id}`,
            `Role: ${payload.role}`,
            `Department: ${target.department}`,
        ],
        payload as unknown as Record<string, unknown>,
    );

    return {
        assistantText: `I found ${target.name} and prepared the membership change. Confirm to add this member in Copilot mock state.`,
        toolEvents: [
            createToolEvent('member_search', 'Search student', query, `${target.name} matched`, 'live'),
            buildActionPreview('add_member', 'Add member', target.name, 'Membership preview ready'),
        ],
        pendingAction: action,
    };
}

function matchMemberByQuery(query: string, members: OrganizationMemberResponse[]): OrganizationMemberResponse | null {
    const normalized = normalizeText(query);

    return members.find((member) => member.student_id === query)
        ?? members.find((member) => normalizeText(member.name) === normalized)
        ?? members.find((member) => normalizeText(member.name).includes(normalized))
        ?? null;
}

async function prepareRemoveMember(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const query = parseStudentQuery(text);
    if (!query) {
        return {
            assistantText: 'I can remove a member, but I need the student name or student ID.',
            toolEvents: [
                createToolEvent('members', 'Prepare remove member', truncateText(text), 'Missing member query', 'mock', 'failed'),
            ],
        };
    }

    const members = await getMembersWithOverlay(scope, mockState);
    const target = matchMemberByQuery(query, members);
    if (!target) {
        return {
            assistantText: `I could not match any current member to "${query}".`,
            toolEvents: [
                createToolEvent('members', 'Prepare remove member', query, 'No member matched', 'live', 'failed'),
            ],
        };
    }

    const action = createPendingAction(
        'remove_member',
        `Remove ${target.name}`,
        'This removes the member from Copilot mock state only.',
        [
            `Student ID: ${target.student_id}`,
            `Current role: ${target.role}`,
        ],
        {
            studentId: target.student_id,
            name: target.name,
        },
    );

    return {
        assistantText: `I prepared a mock removal for ${target.name}. Confirm if you want Copilot to remove this member from mock state.`,
        toolEvents: [
            buildActionPreview('remove_member', 'Remove member', target.name, 'Removal preview ready'),
        ],
        pendingAction: action,
    };
}

function matchRegistrationByQuery(query: string, data: ActivityRegistrationsResponse) {
    const normalized = normalizeText(query);

    return data.registrations.find((registration) => String(registration.student_id) === query)
        ?? data.registrations.find((registration) => registration.student_university_id === query)
        ?? data.registrations.find((registration) => normalizeText(registration.student_name) === normalized)
        ?? data.registrations.find((registration) => normalizeText(registration.student_name).includes(normalized))
        ?? null;
}

async function prepareCancelRegistration(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const activity = await resolveActivityForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'DRAFT']);
    const query = parseStudentQuery(text);

    if (!activity || !query) {
        return {
            assistantText: 'I can cancel a registration, but I need both the activity and the student name or ID.',
            toolEvents: [
                createToolEvent('cancel_registration', 'Prepare registration cancellation', truncateText(text), 'Missing activity or student reference', 'mock', 'failed'),
            ],
        };
    }

    const registrations = await getRegistrationsWithOverlay(scope, mockState, activity);
    const target = matchRegistrationByQuery(query, registrations);

    if (!target) {
        return {
            assistantText: `I could not find a registered student matching "${query}" in ${activity.title}.`,
            toolEvents: [
                createToolEvent('registrations', 'Resolve registration', `${activity.title} / ${query}`, 'No registration matched', 'live', 'failed'),
            ],
        };
    }

    const reason = parseReason(text);
    const action = createPendingAction(
        'cancel_registration',
        `Cancel ${target.student_name} from ${activity.title}`,
        'This removes the registration in Copilot mock state only.',
        [
            `Student: ${target.student_name}`,
            `Reason: ${reason}`,
        ],
        {
            activityId: activity.id,
            activityTitle: activity.title,
            studentId: target.student_id,
            studentName: target.student_name,
            reason,
        },
    );

    return {
        assistantText: `I prepared a registration cancellation for ${target.student_name}. Confirm if you want Copilot to remove that registration from mock state.`,
        toolEvents: [
            buildActionPreview('cancel_registration', 'Cancel registration', target.student_name, 'Cancellation preview ready'),
        ],
        pendingAction: action,
    };
}

async function prepareWindowMutation(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const normalized = normalizeText(text);
    const resolved = await resolveSessionForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'DRAFT']);
    if (!resolved) {
        return {
            assistantText: 'I need the activity and session before I can change attendance windows.',
            toolEvents: [
                createToolEvent('activity_sessions', 'Resolve session', truncateText(text), 'Session could not be resolved', 'mock', 'failed'),
            ],
        };
    }

    if (normalized.includes('create') || normalized.includes('new window')) {
        const durationMinutes = parseDurationMinutes(text, 10);
        const opensAt = parseIsoDate(text) && parseTimes(text)
            ? `${parseIsoDate(text)}T${parseTimes(text)?.startTime}:00`
            : nowIso();
        const closesAt = parseIsoDate(text) && parseTimes(text)
            ? `${parseIsoDate(text)}T${parseTimes(text)?.endTime}:00`
            : new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();

        const payload: PresidentCopilotWindowDraftPayload = {
            sessionId: resolved.session.id,
            activityId: resolved.activity.id,
            activityTitle: resolved.activity.title,
            sessionNumber: resolved.session.session_number,
            mode: normalized.includes('volunteer') ? 'VOLUNTEER' : 'STATIC_QR',
            opensAt,
            closesAt,
            durationMinutes,
        };

        return {
            assistantText: `I prepared a new attendance window for ${resolved.activity.title} session ${resolved.session.session_number}. Confirm to add it in Copilot mock state.`,
            toolEvents: [
                buildActionPreview('create_window', 'Create attendance window', `${resolved.activity.title} session ${resolved.session.session_number}`, 'Window preview ready'),
            ],
            pendingAction: createPendingAction(
                'create_window',
                `Create window for ${resolved.activity.title} session ${resolved.session.session_number}`,
                'This creates a window in Copilot mock state only.',
                [
                    `Mode: ${payload.mode}`,
                    `Opens: ${payload.opensAt}`,
                    `Closes: ${payload.closesAt}`,
                ],
                payload as unknown as Record<string, unknown>,
            ),
        };
    }

    const windows = await getSessionWindowsWithOverlay(resolved.session.id, mockState);
    const requestedWindow = parseWindowNumber(text);
    const targetWindow = requestedWindow
        ? windows.find((window) => window.window_number === requestedWindow)
        : windows[0];

    if (!targetWindow) {
        return {
            assistantText: 'I could not match the attendance window you want to change.',
            toolEvents: [
                createToolEvent('window_summary', 'Resolve window', `${resolved.activity.title} session ${resolved.session.session_number}`, 'No window matched', 'mock', 'failed'),
            ],
        };
    }

    const actionType: PresidentCopilotActionType = normalized.includes('deactivate')
        ? 'deactivate_window'
        : normalized.includes('extend')
            ? 'extend_window'
            : normalized.includes('delete')
                ? 'delete_window'
                : 'activate_window';

    return {
        assistantText: `I prepared the attendance window change for ${resolved.activity.title} session ${resolved.session.session_number}. Confirm to apply it in Copilot mock state.`,
        toolEvents: [
            buildActionPreview('update_window', 'Update attendance window', `Window ${targetWindow.window_number}`, 'Window action preview ready'),
        ],
        pendingAction: createPendingAction(
            actionType,
            `${actionType.replace('_', ' ')} for window ${targetWindow.window_number}`,
            'This updates the window in Copilot mock state only.',
                [
                    `Activity: ${resolved.activity.title}`,
                    `Session: ${resolved.session.session_number}`,
                    `Window: ${targetWindow.window_number}`,
                    actionType === 'extend_window' ? `Extension: ${parseDurationMinutes(text, 10)} minutes` : `Current status: ${targetWindow.is_active ? 'Active' : 'Closed'}`,
            ],
                {
                    sessionId: resolved.session.id,
                    activityId: resolved.activity.id,
                    windowId: targetWindow.id,
                    windowNumber: targetWindow.window_number,
                    minutes: parseDurationMinutes(text, 10),
                    closesAt: targetWindow.closes_at,
                },
            ),
        };
}

function matchVolunteerByQuery(query: string, roster: VolunteerListResponse): VolunteerInfo | null {
    const normalized = normalizeText(query);

    return roster.volunteers.find((volunteer) => String(volunteer.student_id) === query)
        ?? roster.volunteers.find((volunteer) => volunteer.university_student_id === query)
        ?? roster.volunteers.find((volunteer) => normalizeText(volunteer.name) === normalized)
        ?? roster.volunteers.find((volunteer) => normalizeText(volunteer.name).includes(normalized))
        ?? null;
}

async function prepareVolunteerMutation(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const resolved = await resolveSessionForPrompt(scope, mockState, text, ['ACTIVE', 'PUBLISHED', 'DRAFT']);
    const query = parseStudentQuery(text);

    if (!resolved || !query) {
        return {
            assistantText: 'I need the session and the student name or ID before I can change volunteer assignments.',
            toolEvents: [
                createToolEvent('assign_volunteer', 'Prepare volunteer change', truncateText(text), 'Missing session or student reference', 'mock', 'failed'),
            ],
        };
    }

    const removing = normalizeText(text).includes('remove');
    if (removing) {
        const roster = await getVolunteerRosterWithOverlay(scope, mockState, resolved.session.id, resolved.activity.title, resolved.session.session_number);
        const volunteer = matchVolunteerByQuery(query, roster);

        if (!volunteer) {
            return {
                assistantText: `I could not find a volunteer matching "${query}" on session ${resolved.session.session_number}.`,
                toolEvents: [
                    createToolEvent('volunteer_roster', 'Resolve volunteer', query, 'No volunteer matched', 'live', 'failed'),
                ],
            };
        }

        return {
            assistantText: `I prepared a mock volunteer removal for ${volunteer.name}. Confirm to remove them from this session in Copilot.`,
            toolEvents: [
                buildActionPreview('remove_volunteer', 'Remove volunteer', volunteer.name, 'Volunteer removal preview ready'),
            ],
            pendingAction: createPendingAction(
                'remove_volunteer',
                `Remove ${volunteer.name} from session ${resolved.session.session_number}`,
                'This updates the volunteer roster in Copilot mock state only.',
                [
                    `Activity: ${resolved.activity.title}`,
                    `Session: ${resolved.session.session_number}`,
                    `Volunteer: ${volunteer.name}`,
                ],
                {
                    sessionId: resolved.session.id,
                    studentId: volunteer.student_id,
                    name: volunteer.name,
                },
            ),
        };
    }

    const search = await searchStudents(query);
    const student = search.results[0];

    if (!student) {
        return {
            assistantText: `I could not find a student matching "${query}" for volunteer assignment.`,
            toolEvents: [
                createToolEvent('student_search', 'Search student', query, 'No student search results', 'live', 'failed'),
            ],
        };
    }

    return {
        assistantText: `I prepared a volunteer assignment for ${student.name}. Confirm to add them to session ${resolved.session.session_number} in Copilot mock state.`,
        toolEvents: [
            createToolEvent('student_search', 'Search student', query, `${student.name} matched`, 'live'),
            buildActionPreview('assign_volunteer', 'Assign volunteer', student.name, 'Volunteer assignment preview ready'),
        ],
        pendingAction: createPendingAction(
            'assign_volunteer',
            `Assign ${student.name} to session ${resolved.session.session_number}`,
            'This updates the volunteer roster in Copilot mock state only.',
            [
                `Activity: ${resolved.activity.title}`,
                `Session: ${resolved.session.session_number}`,
                `Student ID: ${student.university_id}`,
            ],
            {
                sessionId: resolved.session.id,
                sessionNumber: resolved.session.session_number,
                activityTitle: resolved.activity.title,
                studentId: student.student_id,
                universityId: student.university_id,
                name: student.name,
            },
        ),
    };
}

async function runCopilotTurn(scope: PresidentCopilotScope, mockState: PresidentCopilotMockState, text: string): Promise<TurnResult> {
    const normalized = normalizeText(text);

    const looksLikeCreateActivity = (
        ((normalized.includes('create') || normalized.includes('make') || normalized.includes('new'))
            && (normalized.includes('activity') || normalized.includes('draft')))
        || (normalized.includes('draft')
            && ['activity', 'workshop', 'seminar', 'competition', 'volunteer'].some((token) => normalized.includes(token)))
    );

    if (looksLikeCreateActivity) {
        return prepareCreateActivity(scope, mockState, text);
    }

    if (normalized.includes('add session')) {
        return prepareAddSession(scope, mockState, text);
    }

    if (normalized.includes('publish')) {
        return preparePublishActivity(scope, mockState, text);
    }

    if (normalized.includes('invite') && (normalized.includes('generate') || normalized.includes('revoke') || normalized.includes('refresh'))) {
        return prepareInviteMutation(scope, mockState, text);
    }

    if (normalized.includes('add member')) {
        return prepareAddMember(scope, mockState, text);
    }

    if (normalized.includes('remove member') || normalized.includes('delete member')) {
        return prepareRemoveMember(scope, mockState, text);
    }

    if (normalized.includes('cancel') && normalized.includes('registration')) {
        return prepareCancelRegistration(scope, mockState, text);
    }

    if (normalized.includes('window') && isWritePrompt(text)) {
        return prepareWindowMutation(scope, mockState, text);
    }

    if (normalized.includes('volunteer') && (normalized.includes('assign') || normalized.includes('remove'))) {
        return prepareVolunteerMutation(scope, mockState, text);
    }

    if (normalized.includes('lowest attendance') || normalized.includes('attendance') || normalized.includes('analytics')) {
        return handleSessionAnalytics(scope, mockState, text);
    }

    if (normalized.includes('stamp')) {
        return handleStampReview(scope, mockState, text);
    }

    if (normalized.includes('waitlist') || normalized.includes('registration') || normalized.includes('roster')) {
        return handleRegistrationsOverview(scope, mockState, text);
    }

    if (normalized.includes('window')) {
        return normalized.includes('detail')
            ? handleWindowDetail(scope, mockState, text)
            : handleWindowSummary(scope, mockState, text);
    }

    if (normalized.includes('volunteer')) {
        return handleVolunteerSummary(scope, mockState, text);
    }

    if (normalized.includes('invite')) {
        return handleInviteStatus(scope, mockState, text);
    }

    if (normalized.includes('member')) {
        return handleMembersOverview(scope, mockState, text);
    }

    return handleWorkspaceOverview(scope, mockState, text);
}

function markActionStatus(
    session: PresidentCopilotSession,
    actionId: string,
    status: 'confirmed' | 'cancelled',
): PresidentCopilotSession {
    return {
        ...session,
        timeline: session.timeline.map((item) => {
            if (item.kind === 'action' && item.id === actionId) {
                return {
                    ...item,
                    status,
                };
            }

            return item;
        }),
    };
}

function appendTimeline(
    session: PresidentCopilotSession,
    items: PresidentCopilotTimelineItem[],
    titleFromPrompt?: string,
): PresidentCopilotSession {
    return {
        ...session,
        title: session.title === 'New copilot chat' && titleFromPrompt ? titleFromPrompt : session.title,
        updatedAt: nowIso(),
        timeline: [...session.timeline, ...items],
    };
}

function ensureMockState(mockState?: PresidentCopilotMockState): PresidentCopilotMockState {
    return mockState ?? createPresidentCopilotMockState();
}

export async function listPresidentCopilotSessions(scope: PresidentCopilotScope): Promise<PresidentCopilotSession[]> {
    await delay(80);
    const { sessions } = getPresidentCopilotScopeState(scope);
    return sortSessions(sessions);
}

export async function createPresidentCopilotSession(scope: PresidentCopilotScope): Promise<PresidentCopilotSession> {
    await delay();
    const { sessions, mockState } = getPresidentCopilotScopeState(scope);

    const session: PresidentCopilotSession = {
        id: createId('session'),
        userId: scope.userId,
        orgId: scope.orgId,
        orgName: scope.orgName,
        title: 'New copilot chat',
        createdAt: nowIso(),
        updatedAt: nowIso(),
        timeline: [
            createAssistantMessage(`Ask about activities, members, invites, windows, volunteers, analytics, or draft actions for ${scope.orgName}. I’ll use live reads where available and Copilot mock actions for write flows.`),
        ],
    };

    savePresidentCopilotScopeState(scope, replaceSession(sessions, session), ensureMockState(mockState));
    return session;
}

export async function getPresidentCopilotSession(
    scope: PresidentCopilotScope,
    sessionId: string,
): Promise<PresidentCopilotSession | null> {
    await delay(40);
    const { sessions } = getPresidentCopilotScopeState(scope);
    return sessions.find((session) => session.id === sessionId) ?? null;
}

export async function sendPresidentCopilotMessage(
    scope: PresidentCopilotScope,
    payload: { sessionId: string; text: string },
): Promise<PresidentCopilotSession> {
    await delay();
    const { sessions, mockState } = getPresidentCopilotScopeState(scope);
    const session = findSession(sessions, payload.sessionId);
    const userMessage = createUserMessage(payload.text);
    const titledSession = appendTimeline(session, [userMessage], formatSessionTitle(payload.text));
    const result = await runCopilotTurn(scope, ensureMockState(mockState), payload.text);
    const nextSession = appendTimeline(titledSession, [
        ...result.toolEvents,
        ...(result.pendingAction ? [result.pendingAction] : []),
        createAssistantMessage(result.assistantText),
    ]);

    savePresidentCopilotScopeState(scope, replaceSession(sessions, nextSession), ensureMockState(mockState));
    return nextSession;
}

function requireAction(session: PresidentCopilotSession, actionId: string): PresidentCopilotPendingAction {
    const action = session.timeline.find((item) => item.kind === 'action' && item.id === actionId);

    if (!action || action.kind !== 'action') {
        throw new Error('Copilot action was not found.');
    }

    return action;
}

function upsertActivity(mockState: PresidentCopilotMockState, activity: PresidentCopilotMockActivity): void {
    mockState.createdActivities = [
        activity,
        ...mockState.createdActivities.filter((item) => item.id !== activity.id),
    ];
}

async function executePendingAction(
    scope: PresidentCopilotScope,
    mockState: PresidentCopilotMockState,
    action: PresidentCopilotPendingAction,
): Promise<{ toolEvent: PresidentCopilotToolEvent; assistantText: string }> {
    switch (action.actionType) {
        case 'create_activity': {
            const payload = action.payload as unknown as PresidentCopilotActivityDraftPayload;
            const createdAt = nowIso();
            const activityId = getMockCounter(mockState, 'activityId');
            upsertActivity(mockState, {
                id: activityId,
                org_id: scope.orgId,
                created_by: scope.userId,
                title: payload.title,
                description: payload.description,
                category: payload.category,
                type: payload.type,
                max_participants: payload.maxParticipants,
                has_waitlist: payload.hasWaitlist,
                waitlist_max: payload.waitlistMax,
                registration_open: null,
                registration_close: null,
                start_date: null,
                end_date: null,
                status: 'DRAFT',
                created_at: createdAt,
                updated_at: createdAt,
                published_at: null,
                priority_departments: payload.priorityDepartments,
                is_priority_activity: Boolean(payload.priorityDepartments.length),
                current_participants: 0,
                sessions: [],
            });

            return {
                toolEvent: createToolEvent('create_activity', 'Create activity draft', payload.title, 'Draft stored in Copilot mock state', 'mock'),
                assistantText: `Mock draft created for ${payload.title}. It is now available in Copilot session history and workspace summaries.`,
            };
        }
        case 'add_session': {
            const payload = action.payload as unknown as PresidentCopilotSessionDraftPayload;
            const record = mockState.createdActivities.find((activity) => activity.id === payload.activityId);
            const session: ActivitySession = {
                id: getMockCounter(mockState, 'sessionId'),
                activity_id: payload.activityId,
                session_number: record
                    ? record.sessions.length + 1
                    : (mockState.activitySessionAdds[String(payload.activityId)]?.length ?? 0) + 1,
                session_date: payload.sessionDate,
                start_time: payload.startTime,
                end_time: payload.endTime,
                location: payload.location,
                status: 'SCHEDULED',
                created_at: nowIso(),
            };

            if (record) {
                record.sessions = [...record.sessions, session];
                record.updated_at = nowIso();
                record.start_date = record.start_date ?? `${payload.sessionDate}T${payload.startTime}:00`;
                record.end_date = `${payload.sessionDate}T${payload.endTime}:00`;
            } else {
                mockState.activitySessionAdds[String(payload.activityId)] = [
                    ...(mockState.activitySessionAdds[String(payload.activityId)] ?? []),
                    session,
                ];
            }

            return {
                toolEvent: createToolEvent('add_session', 'Add session', payload.activityTitle, `Session ${session.session_number} stored in Copilot mock state`, 'mock'),
                assistantText: `Mock session ${session.session_number} added to ${payload.activityTitle}.`,
            };
        }
        case 'publish_activity': {
            const activityId = Number(action.payload.activityId);
            const title = String(action.payload.activityTitle ?? 'Activity');
            const created = mockState.createdActivities.find((item) => item.id === activityId);

            if (created) {
                created.status = 'PUBLISHED';
                created.published_at = nowIso();
                created.updated_at = nowIso();
            } else {
                mockState.activityStatusOverrides[String(activityId)] = 'PUBLISHED';
            }

            return {
                toolEvent: createToolEvent('publish_activity', 'Publish activity', title, 'Activity marked published in Copilot mock state', 'mock'),
                assistantText: `${title} is now marked as published inside Copilot mock state.`,
            };
        }
        case 'generate_invite':
        case 'revoke_invite': {
            const activityId = Number(action.payload.activityId);
            const activityTitle = String(action.payload.activityTitle ?? 'Activity');
            const revoke = action.actionType === 'revoke_invite';
            const seed = getMockCounter(mockState, 'inviteSeed');
            mockState.inviteOverrides[String(activityId)] = revoke
                ? {
                    has_invite: false,
                    invite_token: null,
                    invite_url: null,
                    created_at: null,
                    usage_count: 0,
                }
                : {
                    has_invite: true,
                    invite_token: `mock-${activityId}-${seed}`,
                    invite_url: buildMockInviteUrl(activityId, seed),
                    created_at: nowIso(),
                    usage_count: 0,
                };

            return {
                toolEvent: createToolEvent('member_invite', revoke ? 'Revoke invite' : 'Generate invite', activityTitle, revoke ? 'Invite revoked in Copilot mock state' : 'Invite created in Copilot mock state', 'mock'),
                assistantText: revoke
                    ? `${activityTitle} no longer has an active invite in Copilot mock state.`
                    : `${activityTitle} now has a fresh mock invite URL in Copilot state.`,
            };
        }
        case 'add_member': {
            const payload = action.payload as unknown as PresidentCopilotMemberDraft;
            const existing = mockState.memberAdds.find((member) => member.student_id === String(payload.studentId));
            if (!existing) {
                mockState.memberAdds = [
                    {
                        role_id: getMockCounter(mockState, 'roleId'),
                        org_id: scope.orgId,
                        role: payload.role,
                        assigned_at: nowIso(),
                        is_active: true,
                        student_id: String(payload.studentId),
                        department: payload.department,
                        year: payload.year,
                        phone: null,
                        user_id: `mock-user-${payload.studentId}`,
                        name: payload.name,
                        email: payload.email,
                    },
                    ...mockState.memberAdds,
                ];
            }

            return {
                toolEvent: createToolEvent('add_member', 'Add member', payload.name, 'Member added in Copilot mock state', 'mock'),
                assistantText: `${payload.name} is now included in Copilot mock membership state as ${payload.role.replace('_', ' ')}.`,
            };
        }
        case 'remove_member': {
            const studentId = String(action.payload.studentId ?? '');
            const name = String(action.payload.name ?? 'Member');
            if (!mockState.removedMemberStudentIds.includes(studentId)) {
                mockState.removedMemberStudentIds = [...mockState.removedMemberStudentIds, studentId];
            }

            return {
                toolEvent: createToolEvent('remove_member', 'Remove member', name, 'Member removed from Copilot mock state', 'mock'),
                assistantText: `${name} has been removed from Copilot mock membership state.`,
            };
        }
        case 'cancel_registration': {
            const activityId = Number(action.payload.activityId);
            const studentId = Number(action.payload.studentId);
            const studentName = String(action.payload.studentName ?? 'Student');
            const reason = String(action.payload.reason ?? 'Removed by organizer');

            mockState.registrationCancellations = [
                ...mockState.registrationCancellations,
                {
                    activityId,
                    studentId,
                    reason,
                    cancelledAt: nowIso(),
                },
            ];

            return {
                toolEvent: createToolEvent('cancel_registration', 'Cancel registration', studentName, 'Registration removed from Copilot mock state', 'mock'),
                assistantText: `${studentName} has been removed from the registration roster in Copilot mock state.`,
            };
        }
        case 'create_window': {
            const payload = action.payload as unknown as PresidentCopilotWindowDraftPayload;
            const windowsKey = String(payload.sessionId);
            const windowNumber = (mockState.windowCreates[windowsKey]?.length ?? 0) + 1;
            const window: PresidentCopilotWindowOverride = {
                id: getMockCounter(mockState, 'windowId'),
                session_id: payload.sessionId,
                window_number: windowNumber,
                qr_token: `mock-window-${payload.sessionId}-${windowNumber}`,
                opens_at: payload.opensAt,
                closes_at: payload.closesAt,
                is_active: false,
                attendance_mode: payload.mode,
                created_at: nowIso(),
            };

            mockState.windowCreates[windowsKey] = [
                ...(mockState.windowCreates[windowsKey] ?? []),
                window,
            ];

            return {
                toolEvent: createToolEvent('create_window', 'Create attendance window', `${payload.activityTitle} session ${payload.sessionNumber}`, `Window ${window.window_number} added to Copilot mock state`, 'mock'),
                assistantText: `Window ${window.window_number} is ready in Copilot mock state for ${payload.activityTitle} session ${payload.sessionNumber}.`,
            };
        }
        case 'activate_window':
        case 'deactivate_window':
        case 'extend_window':
        case 'delete_window': {
            const windowId = Number(action.payload.windowId);
            const minutes = Number(action.payload.minutes ?? 10);
            const override = mockState.windowOverrides[String(windowId)] ?? {};

            if (action.actionType === 'activate_window') {
                override.is_active = true;
            } else if (action.actionType === 'deactivate_window') {
                override.is_active = false;
            } else if (action.actionType === 'extend_window') {
                const base = typeof override.closes_at === 'string'
                    ? override.closes_at
                    : typeof action.payload.closesAt === 'string'
                        ? action.payload.closesAt
                        : null;
                const parsed = Date.parse(base ?? nowIso());
                override.closes_at = new Date(parsed + minutes * 60 * 1000).toISOString();
            } else {
                override.deleted = true;
            }

            mockState.windowOverrides[String(windowId)] = override;

            return {
                toolEvent: createToolEvent('update_window', 'Update attendance window', `Window ${action.payload.windowNumber ?? windowId}`, 'Attendance window updated in Copilot mock state', 'mock'),
                assistantText: `Attendance window ${action.payload.windowNumber ?? windowId} has been updated in Copilot mock state.`,
            };
        }
        case 'assign_volunteer': {
            const sessionId = Number(action.payload.sessionId);
            const name = String(action.payload.name ?? 'Volunteer');
            const volunteer: VolunteerInfo = {
                volunteer_id: getMockCounter(mockState, 'volunteerId'),
                student_id: Number(action.payload.studentId),
                university_student_id: String(action.payload.universityId ?? ''),
                name,
                is_active: true,
                is_on_shift: false,
                shift_started_at: null,
                total_scans: 0,
            };

            mockState.volunteerAdds[String(sessionId)] = [
                ...(mockState.volunteerAdds[String(sessionId)] ?? []).filter((item) => item.student_id !== volunteer.student_id),
                volunteer,
            ];

            return {
                toolEvent: createToolEvent('assign_volunteer', 'Assign volunteer', name, 'Volunteer added in Copilot mock state', 'mock'),
                assistantText: `${name} is now assigned in Copilot mock state for that session.`,
            };
        }
        case 'remove_volunteer': {
            const sessionId = Number(action.payload.sessionId);
            const studentId = Number(action.payload.studentId);
            const name = String(action.payload.name ?? 'Volunteer');
            mockState.volunteerRemovals[String(sessionId)] = [
                ...(mockState.volunteerRemovals[String(sessionId)] ?? []).filter((id) => id !== studentId),
                studentId,
            ];

            return {
                toolEvent: createToolEvent('remove_volunteer', 'Remove volunteer', name, 'Volunteer removed in Copilot mock state', 'mock'),
                assistantText: `${name} has been removed from the Copilot volunteer roster for that session.`,
            };
        }
    }
}

export async function confirmPresidentCopilotAction(
    scope: PresidentCopilotScope,
    payload: { sessionId: string; actionId: string },
): Promise<PresidentCopilotSession> {
    await delay();
    const { sessions, mockState } = getPresidentCopilotScopeState(scope);
    const session = findSession(sessions, payload.sessionId);
    const action = requireAction(session, payload.actionId);

    if (action.status !== 'pending') {
        return session;
    }

    const state = ensureMockState(mockState);
    const execution = await executePendingAction(scope, state, action);
    const nextSession = appendTimeline(
        markActionStatus(session, action.id, 'confirmed'),
        [
            execution.toolEvent,
            createAssistantMessage(execution.assistantText),
        ],
    );

    savePresidentCopilotScopeState(scope, replaceSession(sessions, nextSession), state);
    return nextSession;
}

export async function cancelPresidentCopilotAction(
    scope: PresidentCopilotScope,
    payload: { sessionId: string; actionId: string },
): Promise<PresidentCopilotSession> {
    await delay(80);
    const { sessions, mockState } = getPresidentCopilotScopeState(scope);
    const session = findSession(sessions, payload.sessionId);
    const action = requireAction(session, payload.actionId);

    if (action.status !== 'pending') {
        return session;
    }

    const nextSession = appendTimeline(
        markActionStatus(session, action.id, 'cancelled'),
        [
            createAssistantMessage(`Cancelled "${action.title}". No mock state was changed.`),
        ],
    );

    savePresidentCopilotScopeState(scope, replaceSession(sessions, nextSession), ensureMockState(mockState));
    return nextSession;
}
