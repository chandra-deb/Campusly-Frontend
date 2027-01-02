import type {
    HydratedScheduledActionResponse,
    ProposalDetailResponse,
    ProposalExecutionResultResponse,
    ProposalHydratedActivityResponse,
    ProposalHydratedEscalationResponse,
    ProposalHydratedGroupResponse,
    ProposalHydratedKnowledgeResponse,
    ProposalHydratedOrgMemberResponse,
    ProposalHydratedPowerPresetResponse,
    ProposalHydratedSessionResponse,
    ProposalHydratedStudentResponse,
    ProposalStatus,
    ProposalVariant,
} from '../models/chat.models';
import type {
    AssistantSuggestion,
    ChatMessage,
    PersonalAssistantMessage,
} from '../models/chat.types';
import { formatShortDate, formatTime } from './chat-time';
import {
    buildLaunchCardView,
    deliveryCountLabel,
    describeAppliedOverrides,
    formatRoleStatusLabel,
    parseCreatedRoleActivitiesFromResult,
    type LaunchCardView,
} from './launch-proposal-view';
import {
    computePowerDiff,
    friendlyPowerLabel,
    isEligibilityPowerSentinel,
    missingPowerLabel,
    normalizePowerMode,
    parseDeliveredGroups,
    parseFailedGroups,
    parseHydratedEscalations,
    parseHydratedGroups,
    parseHydratedKnowledge,
    parseHydratedOrgMembers,
    parseHydratedPresets,
    parseHydratedScheduledActions,
} from './personal-proposal-preview';
import {
    formatShanghaiScheduleLabel,
    formatWaitingDelayLabel,
    pauseReasonCopy,
    relativeTriggerRuleLabel,
} from './scheduled-actions';

export type ProposalStatusTone = 'pending' | 'success' | 'danger' | 'muted';

export interface ProposalActionButton {
    key: string;
    label: string;
    style: 'primary' | 'secondary' | 'tertiary';
    decision?: 'approve' | 'cancel';
    variant?: ProposalVariant;
    action?: 'save-draft-edit';
    locked: boolean;
}

export interface ProposalReceiptGroup {
    name: string;
    conversationId: string;
    line: string;
}

export interface ProposalFailedGroup {
    name: string;
    error: string;
    line: string;
}

export interface ProposalProseView {
    headline: string;
    introText: string;
    memberRequestNote: string;
    summaryLines: string[];
    noticePreview: string;
    statusTone: ProposalStatusTone;
    statusLabel: string;
    receiptLines: string[];
    permissionNote: string;
    blockerLines: string[];
    stateNote: string;
    isSuperseded: boolean;
    actions: ProposalActionButton[];
    deliveredGroups: ProposalReceiptGroup[];
    failedGroups: ProposalFailedGroup[];
    appliedOverrideNotes: string[];
    followUpSuggestions: string[];
    loading: boolean;
    showRetry: boolean;
    fetchError: string;
    decisionError: string;
    submitting: boolean;
    forbidden: boolean;
}

type ProposalPointer = Extract<PersonalAssistantMessage, { kind: 'proposal' }>;

export interface BuildProposalProseInput {
    message: ChatMessage;
    proposal?: ProposalDetailResponse | null;
    loading?: boolean;
    error?: string;
    submitting?: boolean;
    decisionError?: string;
    forbidden?: boolean;
    hideExecutedFollowUps?: boolean;
}

const V3_ACTION_TYPES: ReadonlySet<string> = new Set([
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
    'submit_president_request',
    'schedule_action',
    'reschedule_scheduled_action',
    'cancel_scheduled_action',
    'resume_scheduled_action',
]);

const SCHEDULE_MANAGEMENT_TYPES: ReadonlySet<string> = new Set([
    'reschedule_scheduled_action',
    'cancel_scheduled_action',
    'resume_scheduled_action',
]);

const ACTION_TITLES: Record<string, string> = {
    post_group_notice: 'Group notice',
    answer_group_escalation: 'Answer group question',
    resolve_group_conflict: 'Resolve group conflict',
    dismiss_group_escalation: 'Dismiss group escalation',
    add_group_knowledge: 'Add group knowledge',
    update_group_knowledge: 'Update group knowledge',
    remove_group_knowledge: 'Remove group knowledge',
    add_org_member: 'Add organization member',
    update_org_member_powers: 'Update member powers',
    update_org_member_title: 'Update member title',
    remove_org_member: 'Remove organization member',
    assign_acting_president: 'Assign acting president',
    revoke_acting_president: 'Revoke acting president',
    add_org_group_leader: 'Add group leader',
    submit_president_request: 'Send request to Organization President',
    schedule_action: 'Schedule action',
    reschedule_scheduled_action: 'Reschedule scheduled action',
    cancel_scheduled_action: 'Cancel scheduled action',
    resume_scheduled_action: 'Resume scheduled action',
    publish_activity: 'Publish activity',
    create_activity_bundle: 'Create activity',
    update_activity: 'Edit activity',
    add_session: 'Add session',
    update_session: 'Update session',
    delete_session: 'Remove session',
    create_attendance_window: 'Create attendance window',
    extend_attendance_window: 'Extend attendance window',
    activate_attendance_window: 'Activate attendance window',
    deactivate_attendance_window: 'Deactivate attendance window',
    assign_session_volunteers: 'Assign session volunteers',
    remove_session_volunteer: 'Remove session volunteer',
};

const SHANGHAI_OFFSET_MS = 8 * 3_600_000;
const SHANGHAI_MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
];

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

function humanizeKey(key: string): string {
    const spaced = key.replace(/_/g, ' ').trim();
    return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

function formatLocalDateTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${formatShortDate(date)} · ${formatTime(date)}`;
}

function formatShanghaiDateTime(value: string): string {
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return '';
    const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
    const month = SHANGHAI_MONTHS[shifted.getUTCMonth()] ?? '';
    const day = shifted.getUTCDate();
    const year = shifted.getUTCFullYear();
    const hh = `${shifted.getUTCHours()}`.padStart(2, '0');
    const mm = `${shifted.getUTCMinutes()}`.padStart(2, '0');
    return `${month} ${day}, ${year}, ${hh}:${mm}`;
}

function formatExpiryLabel(value: unknown): string {
    const raw = asString(value);
    if (!raw) return '';
    const formatted = formatShanghaiDateTime(raw);
    return formatted ? `Expires ${formatted} (Asia/Shanghai)` : '';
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

function formatEntryMode(value: unknown): string {
    const raw = asString(value).toUpperCase();
    if (raw === 'REGISTERED') return 'Registered';
    if (raw === 'WALK_IN') return 'Walk-in';
    if (!raw) return '';
    return humanizeKey(raw.toLowerCase());
}

function formatActivityType(value: unknown): string {
    const raw = asString(value).toUpperCase();
    if (!raw) return '';
    return raw.charAt(0) + raw.slice(1).toLowerCase();
}

function formatPlatform(value: unknown): string {
    const raw = asString(value).toUpperCase();
    const labels: Record<string, string> = {
        HACKERRANK: 'HackerRank',
        LEETCODE: 'LeetCode',
        CODEFORCES: 'Codeforces',
        CODECHEF: 'CodeChef',
        CUSTOM: 'Custom platform',
    };
    return labels[raw] ?? (raw ? humanizeKey(raw.toLowerCase()) : '');
}

function questionTypeLabel(value: unknown): string {
    const raw = asString(value).toLowerCase();
    const labels: Record<string, string> = {
        text: 'Text',
        single_choice: 'Single choice',
        multiple_choice: 'Multiple choice',
        boolean: 'Yes / No',
        url: 'URL',
        number: 'Number',
    };
    return labels[raw] ?? (raw ? humanizeKey(raw) : 'Text');
}

function formatFieldValue(value: unknown): string {
    if (value === null || value === undefined) return 'None';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (Array.isArray(value)) {
        const items = value
            .map((item) => (typeof item === 'string' ? item : String(item ?? '')))
            .filter((item) => item.trim().length > 0);
        return items.length > 0 ? items.join(', ') : 'None';
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
            return formatLocalDateTime(trimmed) || 'Scheduled';
        }
        return trimmed || 'None';
    }
    if (typeof value === 'number') return String(value);
    return '';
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

function parseHydratedSessions(raw: unknown): ProposalHydratedSessionResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedSessionResponse[] = [];
    for (const item of raw) {
        const record = asRecord(item);
        if (!record) continue;
        const id = asPositiveInt(record.id);
        if (id === null) continue;
        out.push({
            id,
            activity_id: asPositiveInt(record.activity_id) ?? 0,
            session_number: asPositiveInt(record.session_number) ?? 0,
            session_date: asString(record.session_date),
            start_time: asString(record.start_time),
            end_time: asString(record.end_time),
            location: asString(record.location) || null,
        });
    }
    return out;
}

function parseHydratedStudents(raw: unknown): ProposalHydratedStudentResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedStudentResponse[] = [];
    for (const item of raw) {
        const record = asRecord(item);
        if (!record) continue;
        const studentId = asPositiveInt(record.student_id);
        if (studentId === null) continue;
        const year =
            typeof record.year === 'number' && Number.isSafeInteger(record.year)
                ? record.year
                : null;
        out.push({
            student_id: studentId,
            university_id: asString(record.university_id),
            name: asString(record.name),
            department: asString(record.department),
            year,
        });
    }
    return out;
}

interface HydratedContext {
    activities: Map<number, ProposalHydratedActivityResponse>;
    sessions: Map<number, ProposalHydratedSessionResponse>;
    students: Map<number, ProposalHydratedStudentResponse>;
    groups: ProposalHydratedGroupResponse[];
    escalations: ProposalHydratedEscalationResponse[];
    knowledge: ProposalHydratedKnowledgeResponse[];
    orgMembers: ProposalHydratedOrgMemberResponse[];
    presets: ProposalHydratedPowerPresetResponse[];
    scheduled: HydratedScheduledActionResponse[];
    activityTitle: (activityId: number | null) => string;
    activityLabel: (activityId: number | null) => string;
    sessionNumber: (sessionId: number | null) => number | null;
    sessionLabel: (sessionId: number | null) => string;
    studentLabel: (studentId: number) => string;
    groupName: (id: string) => string;
    escalationById: (id: number | null) => ProposalHydratedEscalationResponse | null;
    knowledgeById: (id: number | null) => ProposalHydratedKnowledgeResponse | null;
    orgMemberById: (studentId: number | null) => ProposalHydratedOrgMemberResponse | null;
    presetById: (id: string) => ProposalHydratedPowerPresetResponse | null;
    scheduledById: (id: string) => HydratedScheduledActionResponse | null;
}

function buildHydratedContext(detail: ProposalDetailResponse): HydratedContext {
    const activities = new Map<number, ProposalHydratedActivityResponse>();
    for (const activity of parseHydratedActivities(detail.hydrated_entities?.activities)) {
        if (!activities.has(activity.id)) activities.set(activity.id, activity);
    }
    const sessions = new Map<number, ProposalHydratedSessionResponse>();
    for (const session of parseHydratedSessions(detail.hydrated_entities?.sessions)) {
        if (!sessions.has(session.id)) sessions.set(session.id, session);
    }
    const students = new Map<number, ProposalHydratedStudentResponse>();
    for (const student of parseHydratedStudents(detail.hydrated_entities?.students)) {
        if (!students.has(student.student_id)) students.set(student.student_id, student);
    }
    const groups = parseHydratedGroups(detail.hydrated_entities?.groups);
    const escalations = parseHydratedEscalations(detail.hydrated_entities?.escalations);
    const knowledge = parseHydratedKnowledge(detail.hydrated_entities?.knowledge_items);
    const orgMembers = parseHydratedOrgMembers(detail.hydrated_entities?.org_members);
    const presets = parseHydratedPresets(detail.hydrated_entities?.presets);
    const scheduled = parseHydratedScheduledActions(detail.hydrated_entities?.scheduled_actions);

    const activityTitle = (activityId: number | null): string => {
        if (activityId === null) return '';
        return activities.get(activityId)?.title.trim() ?? '';
    };
    const activityLabel = (activityId: number | null): string => {
        if (activityId === null) return '';
        return activityTitle(activityId) || 'Linked activity';
    };
    const sessionNumber = (sessionId: number | null): number | null => {
        if (sessionId === null) return null;
        const number = sessions.get(sessionId)?.session_number ?? 0;
        return number > 0 ? number : null;
    };
    const sessionLabel = (sessionId: number | null): string => {
        if (sessionId === null) return '';
        const number = sessionNumber(sessionId);
        return number !== null ? `Session ${number}` : 'Session';
    };
    const studentLabel = (studentId: number): string => {
        const student = students.get(studentId);
        if (!student) return 'Student';
        const text = [student.name, student.university_id, student.department]
            .map((part) => part.trim())
            .filter((part) => part.length > 0)
            .join(' · ');
        return text || 'Student';
    };
    const groupName = (id: string): string => {
        const group = groups.find(
            (item) => item.conversation_id === id || item.group_id === id,
        );
        if (group) return group.name;
        return 'Group';
    };

    return {
        activities,
        sessions,
        students,
        groups,
        escalations,
        knowledge,
        orgMembers,
        presets,
        scheduled,
        activityTitle,
        activityLabel,
        sessionNumber,
        sessionLabel,
        studentLabel,
        groupName,
        escalationById: (id) =>
            id === null ? null : escalations.find((item) => item.id === id) ?? null,
        knowledgeById: (id) =>
            id === null ? null : knowledge.find((item) => item.id === id) ?? null,
        orgMemberById: (studentId) =>
            studentId === null
                ? null
                : orgMembers.find((item) => item.student_id === studentId) ?? null,
        presetById: (id) => (id ? presets.find((item) => item.id === id) ?? null : null),
        scheduledById: (id) => {
            const trimmed = id.trim();
            if (!trimmed) return null;
            return scheduled.find((item) => item.id === trimmed) ?? null;
        },
    };
}

interface SummaryState {
    lines: string[];
    noticePreview: string;
}

function pushLine(state: SummaryState, value: string): void {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (state.lines.includes(trimmed)) return;
    state.lines.push(trimmed);
}

function pushWarning(state: SummaryState, value: string): void {
    const trimmed = value.trim();
    if (!trimmed) return;
    pushLine(state, trimmed.startsWith('Warning:') ? trimmed : `Warning: ${trimmed}`);
}

function setNoticePreview(
    state: SummaryState,
    title: string,
    text: string,
    force = false,
): void {
    const cleanTitle = title.trim();
    const cleanText = text.trim();
    if (!cleanTitle && !cleanText) return;
    if (state.noticePreview && !force) return;
    const parts: string[] = [];
    if (cleanTitle) parts.push(`**${cleanTitle}**`);
    if (cleanText) parts.push(cleanText);
    state.noticePreview = parts.join('\n\n');
}

function knowledgeLabelForNotice(
    saveAsKnowledge: boolean,
    topic: string,
    title: string,
    hasKnowledgeDetails: boolean,
): string {
    if (!saveAsKnowledge) {
        return hasKnowledgeDetails
            ? 'Save to assistant knowledge: Off'
            : 'Save to assistant knowledge: Off · Uses notice title & text';
    }
    const resolved = topic.trim() || title.trim() || 'Announcement';
    return `Save to assistant knowledge: On (Topic: ${resolved})`;
}

function translatePowerTokens(text: string): string {
    return text.replace(/\b[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+\b/g, (token) => {
        const label = missingPowerLabel(token);
        return label || token;
    });
}

function translateBlockerLine(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const missing = /^missing\s+([a-z][a-z0-9_.]*)\s+permission\.?$/i.exec(trimmed);
    if (missing && missing[1]) {
        return `Missing permission: ${missingPowerLabel(missing[1])}.`;
    }
    return translatePowerTokens(trimmed);
}

function powerLabelList(powers: string[]): string[] {
    const out: string[] = [];
    for (const raw of powers) {
        const power = raw.trim();
        if (!power) continue;
        const label = friendlyPowerLabel(power);
        if (label && !out.includes(label)) out.push(label);
    }
    return out;
}

function presetPowerList(ctx: HydratedContext, presetId: string, explicitPowers: string[]): string[] {
    const preset = ctx.presetById(presetId);
    if (preset) {
        return preset.effective_powers.length > 0
            ? preset.effective_powers
            : preset.direct_powers;
    }
    return explicitPowers;
}

function describeScheduleTriggerWire(
    trigger: Record<string, unknown> | null,
    ctx: HydratedContext,
): { header: string; chain: string } {
    if (!trigger) return { header: '', chain: '' };
    const type = asString(trigger.type);
    if (type === 'at_time') {
        const label = formatShanghaiScheduleLabel(asString(trigger.run_at));
        if (!label) return { header: 'Scheduled', chain: '' };
        return { header: `Scheduled · ${label}`, chain: '' };
    }
    if (type === 'relative_to_event') {
        const anchor = asString(trigger.anchor);
        const rawOffset = trigger.offset_minutes;
        const offset =
            typeof rawOffset === 'number' && Number.isFinite(rawOffset)
                ? rawOffset
                : Number(rawOffset) || 0;
        let subject = '';
        if (anchor === 'session_start' || anchor === 'session_end') {
            subject = ctx.sessionLabel(asPositiveInt(trigger.session_id)) || '';
        } else if (anchor === 'activity_start' || anchor === 'activity_end') {
            subject = ctx.activityTitle(asPositiveInt(trigger.activity_id)) || '';
        }
        const rule = relativeTriggerRuleLabel(offset, anchor, subject);
        const resolved = formatShanghaiScheduleLabel(
            asString(trigger.expected_resolved_run_at),
        );
        return {
            header: resolved ? `${rule} · ${resolved}` : rule,
            chain: '',
        };
    }
    if (type === 'after_schedule') {
        const delay =
            typeof trigger.delay_minutes === 'number' && Number.isFinite(trigger.delay_minutes)
                ? Math.max(0, Math.trunc(trigger.delay_minutes))
                : 0;
        return {
            header: '',
            chain:
                delay > 0
                    ? `+${delay} min after previous step`
                    : 'After previous step',
        };
    }
    return { header: '', chain: '' };
}

function managementNewTimeLabel(
    action: Record<string, unknown>,
    ctx: HydratedContext,
): string {
    const trigger = asRecord(action.trigger);
    if (trigger) {
        const type = asString(trigger.type);
        if (type === 'at_time') {
            return formatShanghaiScheduleLabel(asString(trigger.run_at));
        }
        const info = describeScheduleTriggerWire(trigger, ctx);
        return info.header || info.chain;
    }
    if (typeof action.delay_minutes === 'number' && Number.isFinite(action.delay_minutes)) {
        return formatWaitingDelayLabel(action.delay_minutes);
    }
    return '';
}

function buildWindowDetail(
    action: Record<string, unknown>,
    ctx: HydratedContext,
): { modeLabel: string; timeLabel: string; context: string } {
    const rawMode = asString(action.attendance_mode).toUpperCase();
    const modeLabel =
        rawMode === 'VOLUNTEER'
            ? 'Volunteer QR'
            : rawMode === 'STATIC_QR'
              ? 'Static QR'
              : rawMode || 'Attendance window';
    const opensAt = asString(action.opens_at);
    const closesAt = asString(action.closes_at);
    const duration = asPositiveInt(action.duration_minutes);
    let timeLabel = '';
    if (action.is_live === true || (duration !== null && !opensAt && !closesAt)) {
        timeLabel = `Live · ${duration ?? 30} min`;
    } else if (opensAt && closesAt) {
        timeLabel = `${formatLocalDateTime(opensAt)} – ${formatTime(closesAt)}`;
    } else if (opensAt) {
        timeLabel = `Opens ${formatLocalDateTime(opensAt)}`;
    } else {
        timeLabel = 'Scheduled';
    }
    const activityId = asPositiveInt(action.activity_id);
    const sessionId = asPositiveInt(action.session_id);
    const contextParts: string[] = [];
    if (activityId !== null) contextParts.push(ctx.activityLabel(activityId));
    if (sessionId !== null) contextParts.push(ctx.sessionLabel(sessionId));
    return {
        modeLabel,
        timeLabel,
        context: contextParts.join(' · '),
    };
}

function volunteerLabelsForAction(
    action: Record<string, unknown>,
    ctx: HydratedContext,
): string[] {
    const out: string[] = [];
    const rawIds = Array.isArray(action.student_ids) ? action.student_ids : [];
    for (const raw of rawIds) {
        const studentId = asPositiveInt(raw);
        if (studentId === null) continue;
        const label = ctx.studentLabel(studentId);
        if (label && !out.includes(label)) out.push(label);
    }
    return out;
}

function appendActionTitle(state: SummaryState, detailTitle: string, type: string): void {
    const title = ACTION_TITLES[type] ?? humanizeKey(type || 'action');
    if (!title) return;
    const detailLower = detailTitle.toLowerCase();
    if (detailLower && (detailLower === title.toLowerCase() || detailLower.includes(title.toLowerCase()))) {
        return;
    }
    pushLine(state, title);
}

function appendCreateBundleExtras(
    state: SummaryState,
    action: Record<string, unknown>,
    ctx: HydratedContext,
    options: {
        includeSessions: boolean;
        includeRoleCapacity?: boolean;
        includeRelatedRoles?: boolean;
        detailTitle?: string;
    },
): void {
    const includeRoleCapacity = options.includeRoleCapacity !== false;
    const includeRelatedRoles = options.includeRelatedRoles !== false;
    const title = asString(action.title);
    const detailTitle = (options.detailTitle ?? '').trim().toLowerCase();
    if (title && !(detailTitle && detailTitle.includes(title.toLowerCase()))) {
        pushLine(state, `Title: ${title}`);
    }
    const activityTypeRaw =
        asString(action.activity_type) ||
        asString(action.activityType) ||
        asString(asRecord(action.activity)?.type);
    const category = asString(action.category);
    const typeCategory = [formatActivityType(activityTypeRaw), category]
        .filter((part) => part.length > 0)
        .join(' · ');
    if (typeCategory) pushLine(state, `Type & category: ${typeCategory}`);
    const entryMode = formatEntryMode(action.entry_mode ?? action.entryMode);
    if (entryMode) pushLine(state, `Entry mode: ${entryMode}`);
    if (includeRoleCapacity) {
        const registrationMode = asString(action.registration_mode).toUpperCase();
        if (registrationMode === 'TEAM') {
            const maxTeams = asPositiveInt(action.max_teams);
            const sizeMin = asPositiveInt(action.team_size_min);
            const sizeMax = asPositiveInt(action.team_size_max);
            const sizeLabel =
                sizeMin !== null && sizeMax !== null && sizeMin !== sizeMax
                    ? `${sizeMin}–${sizeMax}`
                    : sizeMax !== null
                      ? `${sizeMax}`
                      : sizeMin !== null
                        ? `${sizeMin}`
                        : '';
            const parts: string[] = [];
            if (maxTeams !== null) parts.push(`${maxTeams} team${maxTeams === 1 ? '' : 's'}`);
            if (sizeLabel) parts.push(`teams of ${sizeLabel}`);
            if (parts.length) pushLine(state, `Team registration: ${parts.join(' · ')}`);
        }
        const maxParticipants = asPositiveInt(action.max_participants);
        const hasWaitlist = action.has_waitlist === true;
        const waitlistMax = asPositiveInt(action.waitlist_max);
        if (maxParticipants !== null) {
            let capacity = `${maxParticipants} seats`;
            if (hasWaitlist) {
                capacity += waitlistMax ? ` · Waitlist up to ${waitlistMax}` : ' · Waitlist';
            }
            pushLine(state, `Capacity: ${capacity}`);
        } else if (hasWaitlist) {
            pushLine(state, 'Capacity: Unlimited · Waitlist');
        }
    }
    const registrationOpen = asString(action.registration_open);
    const registrationClose = asString(action.registration_close);
    if (registrationOpen || registrationClose) {
        const openLabel = registrationOpen ? formatLocalDateTime(registrationOpen) : '';
        const closeLabel = registrationClose ? formatLocalDateTime(registrationClose) : '';
        const value =
            openLabel && closeLabel
                ? `${openLabel} – ${closeLabel}`
                : openLabel || closeLabel;
        if (value) pushLine(state, `Registration window: ${value}`);
    }
    const platform = formatPlatform(action.required_platform_for_competition);
    if (platform) pushLine(state, `Competition platform: ${platform}`);
    const reviewers = asStringList(action.reviewer_emails);
    if (reviewers.length > 0) pushLine(state, `Reviewers: ${reviewers.join(', ')}`);
    if (action.requires_approval === true) {
        pushLine(state, 'Approval required: Yes — reviewers approve registrations');
    }
    const departments = asStringList(action.priority_departments);
    const levels = asStringList(action.priority_academic_levels).map((level) => {
        const spaced = level.replace(/_/g, ' ');
        return spaced ? spaced.charAt(0) + spaced.slice(1).toLowerCase() : level;
    });
    const priority = [...departments, ...levels];
    if (priority.length > 0) pushLine(state, `Priority audiences: ${priority.join(', ')}`);
    const description = asString(action.description);
    if (description) pushLine(state, `Description: ${description}`);

    const schema = asRecord(action.questionnaire_schema);
    const rawQuestions: unknown[] = Array.isArray(action.questionnaire_questions)
        ? (action.questionnaire_questions as unknown[])
        : schema && Array.isArray(schema.questions)
          ? (schema.questions as unknown[])
          : [];
    if (rawQuestions.length > 0) {
        pushLine(state, 'Questionnaire preview');
        for (let index = 0; index < rawQuestions.length; index += 1) {
            const item = asRecord(rawQuestions[index]);
            if (!item) continue;
            const label = asString(item.label) || `Question ${index + 1}`;
            const typeLabel = questionTypeLabel(item.type);
            const required = item.required === true;
            pushLine(
                state,
                `Question ${index + 1}: ${label} (${typeLabel}${required ? ' · Required' : ''})`,
            );
            const options = asStringList(item.options);
            if (options.length > 0) pushLine(state, `Options: ${options.join(', ')}`);
        }
    }

    if (options.includeSessions && Array.isArray(action.sessions)) {
        const sessions = action.sessions as unknown[];
        for (let index = 0; index < sessions.length; index += 1) {
            const session = asRecord(sessions[index]);
            if (!session) continue;
            const dateValue = asString(session.session_date);
            const date = dateValue ? formatSessionDate(dateValue) : '';
            const time = formatTimeRange(
                asString(session.start_time),
                asString(session.end_time),
            );
            const location = asString(session.location) || 'Location to be announced';
            const parts = [date || 'Date to be announced', time, location].filter(Boolean);
            pushLine(state, `Session ${index + 1}: ${parts.join(' · ')}`);
        }
    }
    if (includeRelatedRoles && Array.isArray(action.related_roles)) {
        for (const raw of action.related_roles) {
            const role = asRecord(raw);
            if (!role) continue;
            const label = asString(role.role_label) || 'Role';
            const parts: string[] = [label];
            const mode = asString(role.registration_mode).toUpperCase();
            if (mode === 'TEAM') {
                const maxTeams = asPositiveInt(role.max_teams);
                const sizeMin = asPositiveInt(role.team_size_min);
                const sizeMax = asPositiveInt(role.team_size_max);
                const size =
                    sizeMin !== null && sizeMax !== null && sizeMin !== sizeMax
                        ? `${sizeMin}–${sizeMax}`
                        : sizeMax !== null
                          ? `${sizeMax}`
                          : sizeMin !== null
                            ? `${sizeMin}`
                            : '';
                if (maxTeams !== null) parts.push(`${maxTeams}×${size || '?'} Teams`);
                else if (size) parts.push(`Teams of ${size}`);
            } else {
                const maxParticipants = asPositiveInt(role.max_participants);
                if (maxParticipants !== null) parts.push(`${maxParticipants} seats`);
            }
            pushLine(state, parts.join(' · '));
        }
    }
}

function appendLaunchLines(
    state: SummaryState,
    launchView: LaunchCardView,
    ctx: HydratedContext,
): void {
    if (launchView.badgeLabel) pushLine(state, launchView.badgeLabel);
    if (launchView.isPublishActivity) {
        if (launchView.eventSummary) pushLine(state, launchView.eventSummary);
    } else if (launchView.metaLine) {
        pushLine(state, launchView.metaLine);
    }
    for (const pill of launchView.rolePills) pushLine(state, pill);
    for (const role of launchView.roles) {
        if (role.teamGraceLabel) pushLine(state, `Team grace: ${role.teamGraceLabel}`);
        if (role.sessionPills.length > 0) {
            pushLine(state, `${role.roleLabel} sessions: ${role.sessionPills.join(', ')}`);
        }
        if (role.registrationWindow) {
            pushLine(state, `${role.roleLabel} applications: ${role.registrationWindow}`);
        }
    }
    if (launchView.teamGraceNote && launchView.roles.length > 1) {
        // Already shown per role; keep the combined note only when roles differ.
        if (!state.lines.some((line) => line.includes(launchView.teamGraceNote))) {
            pushLine(state, `Team grace: ${launchView.teamGraceNote}`);
        }
    }
    if (launchView.registrationWindow) {
        pushLine(state, `Registration window: ${launchView.registrationWindow}`);
    }
    for (const session of launchView.sessions) {
        const parts = [
            session.date || 'Date to be announced',
            session.time,
            session.location,
        ].filter((part) => part.length > 0);
        pushLine(state, `Session ${session.index}: ${parts.join(' · ')}`);
    }
    if (launchView.notice) {
        const notice = launchView.notice;
        const names = notice.eligibleGroups.map((group) => group.name);
        const count = notice.eligibleGroups.length;
        if (names.length > 0) {
            pushLine(
                state,
                `Notice to ${count} group${count === 1 ? '' : 's'}: ${names.join(', ')}`,
            );
        } else {
            pushLine(state, `Notice to ${count} group${count === 1 ? '' : 's'}`);
        }
        const counts = notice.eligibleGroups
            .map((group) => group.memberCount)
            .filter((value): value is number => typeof value === 'number');
        if (counts.length > 0) {
            const total = counts.reduce((sum, value) => sum + value, 0);
            pushLine(
                state,
                `${count} group${count === 1 ? '' : 's'} · ~${total} member${
                    total === 1 ? '' : 's'
                }`,
            );
        }
        if (notice.skippedGroups.length > 0) {
            pushLine(
                state,
                `Skipped notice groups: ${notice.skippedGroups
                    .map((group) => group.name)
                    .join(', ')}`,
            );
        }
        if (notice.includeCreatedGroup && launchView.createGroup) {
            pushLine(state, 'New activity group (created on publish)');
        }
        pushLine(
            state,
            knowledgeLabelForNotice(
                notice.saveAsKnowledge,
                notice.knowledgeTopic,
                notice.title,
                notice.hasKnowledgeDetails,
            ),
        );
        setNoticePreview(state, notice.title, notice.text);
    }
    if (launchView.isPublishActivity) {
        pushLine(
            state,
            launchView.createGroup ? 'Create activity group' : 'No activity group',
        );
    } else {
        pushLine(
            state,
            launchView.createGroup ? 'Creates activity group' : 'No activity group',
        );
    }
    if (launchView.canTogglePublishChildren || launchView.roles.length > 1) {
        pushLine(
            state,
            launchView.publishChildren
                ? 'Publish child roles together'
                : 'Child roles saved as drafts',
        );
    }
    void ctx;
}

function appendPublishActionLines(
    state: SummaryState,
    action: Record<string, unknown>,
    ctx: HydratedContext,
    detail: ProposalDetailResponse,
    launchView: LaunchCardView | null,
): void {
    if (launchView && launchView.isPublishActivity) {
        appendLaunchLines(state, launchView, ctx);
        return;
    }
    const activityId = asPositiveInt(action.activity_id);
    const label = ctx.activityLabel(activityId) || 'Linked activity';
    pushLine(state, `Activity: ${label}`);
    pushLine(
        state,
        action.create_group === false ? 'No activity group' : 'Create activity group',
    );
    if (action.publish_children === true) pushLine(state, 'Publish child roles together');
    const noticeRaw = asRecord(action.post_publish_notice);
    if (noticeRaw) {
        const conversationIds = asStringList(noticeRaw.conversation_ids);
        const names = conversationIds.map((id) => ctx.groupName(id));
        if (names.length > 0) {
            pushLine(
                state,
                `Notice to ${names.length} group${names.length === 1 ? '' : 's'}: ${names.join(', ')}`,
            );
        }
        if (noticeRaw.include_created_group === true && action.create_group !== false) {
            pushLine(state, 'New activity group (created on publish)');
        }
        const title = asString(noticeRaw.title);
        const text = asString(noticeRaw.text);
        pushLine(
            state,
            knowledgeLabelForNotice(
                noticeRaw.save_as_knowledge === true,
                asString(noticeRaw.knowledge_topic),
                title,
                Boolean(
                    title ||
                        text ||
                        asString(noticeRaw.knowledge_topic) ||
                        asString(noticeRaw.knowledge_statement),
                ),
            ),
        );
        setNoticePreview(state, title, text);
    }
    void detail;
}

function appendActionLines(
    state: SummaryState,
    action: Record<string, unknown>,
    ctx: HydratedContext,
    detail: ProposalDetailResponse,
    launchView: LaunchCardView | null,
    depth = 0,
    scheduleInfo?: { index: number; total: number },
): void {
    const type = asString(action.type);
    if (!type) return;

    if (type === 'create_activity_bundle') {
        if (launchView) {
            appendLaunchLines(state, launchView, ctx);
            appendCreateBundleExtras(state, action, ctx, {
                includeSessions: false,
                includeRoleCapacity: false,
                includeRelatedRoles: false,
                detailTitle: detail.title,
            });
        } else {
            appendCreateBundleExtras(state, action, ctx, {
                includeSessions: true,
                detailTitle: detail.title,
            });
            pushLine(
                state,
                action.create_group === false ? 'No activity group' : 'Creates activity group',
            );
            if (action.publish_children === true) {
                pushLine(state, 'Publish child roles together');
            }
        }
        return;
    }

    if (type === 'publish_activity') {
        appendActionTitle(state, detail.title, type);
        appendPublishActionLines(state, action, ctx, detail, launchView);
        return;
    }

    if (type === 'update_activity') {
        appendActionTitle(state, detail.title, type);
        const activityId = asPositiveInt(action.activity_id);
        const title = ctx.activityTitle(activityId);
        pushLine(state, title ? `Edit ${title}` : 'Edit activity');
        const patch = asRecord(action.patch) ?? {};
        for (const key of Object.keys(patch)) {
            const value = formatFieldValue(patch[key]);
            pushLine(state, `${humanizeKey(key)}: ${value || 'None'}`);
        }
        return;
    }

    if (type === 'add_session' || type === 'update_session') {
        const raw =
            asRecord(action.session) ?? asRecord(action.patch) ?? {};
        const activityId = asPositiveInt(action.activity_id);
        const sessionId = asPositiveInt(action.session_id);
        const activityTitle = ctx.activityTitle(activityId);
        const sessionNumber = ctx.sessionNumber(sessionId);
        pushLine(
            state,
            type === 'add_session'
                ? activityTitle
                    ? `Add session to ${activityTitle}`
                    : 'Add session'
                : sessionNumber !== null
                  ? `Update Session ${sessionNumber}`
                  : 'Update session',
        );
        const dateValue = asString(raw.session_date);
        if (dateValue) pushLine(state, formatSessionDate(dateValue));
        const range = formatTimeRange(asString(raw.start_time), asString(raw.end_time));
        if (range) pushLine(state, range);
        const location = asString(raw.location);
        if (location) pushLine(state, location);
        if (!dateValue && !range && !location) pushLine(state, 'Session details updated');
        return;
    }

    if (type === 'delete_session') {
        pushLine(state, 'Remove session');
        const sessionId = asPositiveInt(action.session_id);
        pushLine(state, ctx.sessionLabel(sessionId) || 'Session removal');
        return;
    }

    if (
        type === 'extend_attendance_window' ||
        type === 'activate_attendance_window' ||
        type === 'deactivate_attendance_window'
    ) {
        const activityId = asPositiveInt(action.activity_id);
        const activityTitle = ctx.activityTitle(activityId);
        pushLine(
            state,
            type === 'extend_attendance_window'
                ? 'Extend attendance window'
                : type === 'activate_attendance_window'
                  ? 'Activate attendance window'
                  : 'Deactivate attendance window',
        );
        if (activityTitle) pushLine(state, activityTitle);
        pushLine(state, 'Attendance window');
        const minutes = asPositiveInt(action.additional_minutes);
        if (type === 'extend_attendance_window' && minutes !== null) {
            pushLine(state, `+${minutes} minutes`);
        }
        return;
    }

    if (type === 'create_attendance_window') {
        const window = buildWindowDetail(action, ctx);
        pushLine(state, `Attendance window: ${window.modeLabel} · ${window.timeLabel}`);
        if (window.context) pushLine(state, window.context);
        return;
    }

    if (type === 'assign_session_volunteers') {
        pushLine(state, 'Assign session volunteers');
        const activityId = asPositiveInt(action.activity_id);
        const sessionId = asPositiveInt(action.session_id);
        const contextParts: string[] = [];
        if (activityId !== null) contextParts.push(ctx.activityLabel(activityId));
        if (sessionId !== null) contextParts.push(ctx.sessionLabel(sessionId));
        if (contextParts.length > 0) pushLine(state, contextParts.join(' · '));
        for (const label of volunteerLabelsForAction(action, ctx)) {
            pushLine(state, label);
        }
        return;
    }

    if (type === 'remove_session_volunteer') {
        pushLine(state, 'Remove session volunteer');
        const activityId = asPositiveInt(action.activity_id);
        const sessionId = asPositiveInt(action.session_id);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        const contextParts: string[] = [];
        if (activityId !== null) contextParts.push(ctx.activityLabel(activityId));
        if (sessionId !== null) contextParts.push(ctx.sessionLabel(sessionId));
        if (contextParts.length > 0) pushLine(state, contextParts.join(' · '));
        return;
    }

    if (type === 'post_group_notice') {
        appendActionTitle(state, detail.title, type);
        const conversationIds = asStringList(action.conversation_ids);
        const names = conversationIds.map((id) => ctx.groupName(id));
        if (names.length > 0) {
            pushLine(state, `Groups: ${names.join(', ')}`);
        }
        const resolvedIds = conversationIds
            .map((id) => ctx.groups.find((g) => g.conversation_id === id || g.group_id === id))
            .filter((group): group is ProposalHydratedGroupResponse => Boolean(group));
        const counts = resolvedIds
            .map((group) => group.member_count)
            .filter((value): value is number => typeof value === 'number');
        if (counts.length > 0) {
            const total = counts.reduce((sum, value) => sum + value, 0);
            pushLine(
                state,
                `${conversationIds.length} group${
                    conversationIds.length === 1 ? '' : 's'
                } · ~${total} member${total === 1 ? '' : 's'}`,
            );
        }
        if (action.include_parent_created_group === true) {
            pushLine(state, '+ New activity group (created on publish)');
        }
        const title = asString(action.title);
        const text = asString(action.text);
        const topic = asString(action.knowledge_topic);
        const statement = asString(action.knowledge_statement);
        pushLine(
            state,
            knowledgeLabelForNotice(
                action.save_as_knowledge === true,
                topic,
                title,
                Boolean(topic || statement || action.save_as_knowledge === true),
            ),
        );
        setNoticePreview(state, title, text);
        return;
    }

    if (type === 'answer_group_escalation') {
        appendActionTitle(state, detail.title, type);
        const groupId = asString(action.group_id);
        if (groupId) pushLine(state, `Group: ${ctx.groupName(groupId)}`);
        const escalation = ctx.escalationById(asPositiveInt(action.escalation_id));
        const topic = escalation?.topic ?? '';
        const summary = escalation?.summary || topic;
        if (summary) {
            pushLine(state, topic ? `Question · ${topic}: ${summary}` : `Question: ${summary}`);
        }
        const replyText = asString(action.reply_text);
        if (replyText) pushLine(state, `Proposed reply: ${replyText}`);
        pushLine(state, action.post_reply_to_group !== false ? 'Post in group' : 'No group post');
        pushLine(state, action.save_to_knowledge !== false ? 'Save to knowledge' : 'Knowledge off');
        return;
    }

    if (type === 'resolve_group_conflict') {
        appendActionTitle(state, detail.title, type);
        const groupId = asString(action.group_id);
        if (groupId) pushLine(state, `Group: ${ctx.groupName(groupId)}`);
        const conflict = ctx.escalationById(asPositiveInt(action.conflict_id));
        const topic = conflict?.topic ?? '';
        const summary = conflict?.summary || topic;
        if (summary) {
            pushLine(state, topic ? `Conflict · ${topic}: ${summary}` : `Conflict: ${summary}`);
        }
        const resolutionAction = asString(action.resolution_action);
        pushLine(
            state,
            resolutionAction === 'choose_item'
                ? 'Keep the selected leader answer'
                : 'Confirm official activity info',
        );
        const clarification = asString(action.clarification_text);
        if (clarification) pushLine(state, `Clarification: ${clarification}`);
        if (action.post_clarification_to_group === true) {
            pushLine(state, 'Post clarification to group');
        }
        return;
    }

    if (type === 'dismiss_group_escalation') {
        appendActionTitle(state, detail.title, type);
        const groupId = asString(action.group_id);
        if (groupId) pushLine(state, `Group: ${ctx.groupName(groupId)}`);
        const escalation = ctx.escalationById(asPositiveInt(action.escalation_id));
        const topic = escalation?.topic ?? '';
        const summary = escalation?.summary || topic;
        if (summary) {
            pushLine(
                state,
                escalation?.kind === 'conflict'
                    ? topic
                        ? `Conflict · ${topic}: ${summary}`
                        : `Conflict: ${summary}`
                    : topic
                      ? `Question · ${topic}: ${summary}`
                      : `Question: ${summary}`,
            );
        }
        return;
    }

    if (type === 'add_group_knowledge') {
        appendActionTitle(state, detail.title, type);
        const groupIds = asStringList(action.group_ids);
        if (groupIds.length > 0) {
            pushLine(state, `Groups: ${groupIds.map((id) => ctx.groupName(id)).join(', ')}`);
        }
        const topic = asString(action.topic);
        if (topic) pushLine(state, `Topic: ${topic}`);
        if (asString(action.status) === 'pending') pushLine(state, 'Pending confirmation');
        const activityId = asPositiveInt(action.activity_id);
        if (activityId !== null) pushLine(state, `Activity: ${ctx.activityLabel(activityId)}`);
        const statement = asString(action.statement);
        if (statement) pushLine(state, `Statement: ${statement}`);
        return;
    }

    if (type === 'update_group_knowledge') {
        appendActionTitle(state, detail.title, type);
        const groupId = asString(action.group_id);
        if (groupId) pushLine(state, `Group: ${ctx.groupName(groupId)}`);
        const itemId = asPositiveInt(action.item_id);
        const existing = ctx.knowledgeById(itemId);
        const topic = 'topic' in action ? asString(action.topic) : existing?.topic ?? '';
        if (topic) pushLine(state, `Topic: ${topic}`);
        const statement =
            'statement' in action ? asString(action.statement) : existing?.statement ?? '';
        if (statement) pushLine(state, `Statement: ${statement}`);
        if ('status' in action) {
            const status = asString(action.status);
            if (status) pushLine(state, `Status: ${status === 'pending' ? 'Pending' : 'Answer'}`);
        }
        if ('activity_id' in action) {
            const activityId = asPositiveInt(action.activity_id);
            pushLine(
                state,
                action.activity_id === null
                    ? 'Activity: Cleared'
                    : `Activity: ${ctx.activityLabel(activityId) || 'None'}`,
            );
        }
        return;
    }

    if (type === 'remove_group_knowledge') {
        appendActionTitle(state, detail.title, type);
        const groupId = asString(action.group_id);
        if (groupId) pushLine(state, `Group: ${ctx.groupName(groupId)}`);
        const itemId = asPositiveInt(action.item_id);
        const existing = ctx.knowledgeById(itemId);
        const topic = existing?.topic || 'Knowledge item';
        pushLine(state, `Remove item: ${topic}`);
        return;
    }

    if (type === 'add_org_member') {
        appendActionTitle(state, detail.title, type);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        const displayTitle = asString(action.display_title);
        if (displayTitle) pushLine(state, `Title: ${displayTitle}`);
        const presetId = asString(action.preset_id);
        const preset = ctx.presetById(presetId);
        const explicitPowers = asStringList(action.powers);
        const targetPowers = presetPowerList(ctx, presetId, explicitPowers);
        if (preset) pushLine(state, `Preset: ${preset.label}`);
        else if (presetId) pushLine(state, `Preset: ${presetId}`);
        const labels = powerLabelList(targetPowers);
        if (labels.length > 0) pushLine(state, `Target powers: ${labels.join(', ')}`);
        if (!preset && labels.length === 0) pushLine(state, 'Member · No extra powers');
        const expires = formatExpiryLabel(action.expires_at);
        if (expires) pushLine(state, expires);
        return;
    }

    if (type === 'update_org_member_powers') {
        appendActionTitle(state, detail.title, type);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        const mode = normalizePowerMode(action.mode);
        const baselineMember = ctx.orgMemberById(studentId);
        const diff = computePowerDiff({
            mode,
            presetId: action.preset_id,
            powers: action.powers,
            presets: ctx.presets,
            baseline: baselineMember
                ? {
                      directPowers: baselineMember.direct_powers,
                      effectivePowers: baselineMember.effective_powers,
                  }
                : null,
        });
        pushLine(state, diff.modeLabel);
        if (diff.presetLabel) pushLine(state, `Preset: ${diff.presetLabel}`);
        if (diff.hasBaseline) {
            const added = powerLabelList(diff.added);
            const removed = powerLabelList(diff.removed);
            if (added.length > 0) pushLine(state, `+ Added: ${added.join(', ')}`);
            if (removed.length > 0) pushLine(state, `− Removed: ${removed.join(', ')}`);
            if (added.length === 0 && removed.length === 0) {
                pushLine(state, 'No power changes');
            }
        } else {
            const direct = powerLabelList(diff.direct);
            if (direct.length > 0) pushLine(state, `Target powers: ${direct.join(', ')}`);
        }
        const expires = formatExpiryLabel(action.expires_at);
        if (expires) pushLine(state, expires);
        return;
    }

    if (type === 'update_org_member_title') {
        appendActionTitle(state, detail.title, type);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        const displayTitle = asString(action.display_title);
        pushLine(state, `Title: ${displayTitle || 'Cleared'}`);
        return;
    }

    if (type === 'remove_org_member') {
        appendActionTitle(state, detail.title, type);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        pushWarning(state, 'Revokes org membership and all delegated powers');
        return;
    }

    if (type === 'assign_acting_president') {
        appendActionTitle(state, detail.title, type);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        pushWarning(state, 'Grants all current and future operational organization powers');
        return;
    }

    if (type === 'revoke_acting_president') {
        appendActionTitle(state, detail.title, type);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        pushWarning(state, 'Revokes temporary acting president access');
        return;
    }

    if (type === 'add_org_group_leader') {
        appendActionTitle(state, detail.title, type);
        const studentId = asPositiveInt(action.student_id);
        if (studentId !== null) pushLine(state, ctx.studentLabel(studentId));
        const conversationIds = asStringList(action.conversation_ids);
        if (conversationIds.length > 0) {
            pushLine(
                state,
                `Groups: ${conversationIds.map((id) => ctx.groupName(id)).join(', ')}`,
            );
        }
        pushLine(state, 'Add/promote as Messaging group leader');
        return;
    }

    if (type === 'submit_president_request') {
        appendActionTitle(state, detail.title, type);
        const reason = asString(action.reason);
        if (reason) pushLine(state, `Reason: ${reason}`);
        appendPresidentRequestInner(state, asRecord(action.requested_action), ctx);
        return;
    }

    if (type === 'schedule_action') {
        const index = scheduleInfo?.index ?? 1;
        const total = scheduleInfo?.total ?? 1;
        if (total > 1) pushLine(state, `Step ${index} of ${total}`);
        const scheduleTitle = asString(action.title);
        if (scheduleTitle) pushLine(state, scheduleTitle);
        const trigger = asRecord(action.trigger);
        const triggerType = asString(trigger?.type);
        if (triggerType === 'after_schedule') {
            const dependsRef = asString(trigger?.depends_on_ref);
            const parentIndex = detail.actions.findIndex(
                (candidate) => asString(asRecord(candidate)?.step_ref) === dependsRef,
            );
            const parentAction = parentIndex >= 0 ? asRecord(detail.actions[parentIndex]) : null;
            const parentInner = asRecord(parentAction?.action);
            const parentInnerType = asString(parentInner?.type);
            const parentTitle =
                asString(parentAction?.title) ||
                ACTION_TITLES[parentInnerType] ||
                'previous step';
            const parentStep = parentIndex >= 0 ? parentIndex + 1 : Math.max(1, index - 1);
            const delay =
                typeof trigger?.delay_minutes === 'number' &&
                Number.isFinite(trigger.delay_minutes)
                    ? Math.max(0, Math.trunc(trigger.delay_minutes))
                    : 0;
            pushLine(
                state,
                delay > 0
                    ? `+${delay} min after Step ${parentStep}: ${parentTitle}`
                    : `After Step ${parentStep}: ${parentTitle}`,
            );
        } else {
            const info = describeScheduleTriggerWire(trigger, ctx);
            if (info.header) pushLine(state, info.header);
            if (info.chain) pushLine(state, info.chain);
        }
        const inner = asRecord(action.action);
        if (inner) appendScheduledInnerLines(state, inner, ctx, detail, launchView, depth);
        return;
    }

    if (SCHEDULE_MANAGEMENT_TYPES.has(type)) {
        appendScheduleManagementLines(state, action, ctx, type);
        return;
    }

    // Fallback for any action type not explicitly described.
    appendActionTitle(state, detail.title, type);
}

function appendPresidentRequestInner(
    state: SummaryState,
    requested: Record<string, unknown> | null,
    ctx: HydratedContext,
): void {
    if (!requested) return;
    const innerType = asString(requested.type);
    if (innerType === 'publish_activity') {
        const activityId = asPositiveInt(requested.activity_id);
        pushLine(state, `Publish ${ctx.activityLabel(activityId) || 'activity'}`);
        if (requested.create_group === false) pushLine(state, 'No activity group');
        return;
    }
    if (innerType === 'grant_org_member_powers') {
        const presetId = asString(requested.preset_id);
        const preset = ctx.presetById(presetId);
        const powers = asStringList(requested.powers);
        pushLine(state, 'Request powers:');
        const labels = powerLabelList(presetPowerList(ctx, presetId, powers));
        if (labels.length > 0) pushLine(state, `Powers: ${labels.join(', ')}`);
        if (preset) pushLine(state, `Preset: ${preset.label}`);
        else if (presetId) pushLine(state, `Preset: ${presetId}`);
        const expires = formatExpiryLabel(requested.expires_at);
        if (expires) pushLine(state, expires);
        return;
    }
    if (innerType === 'add_org_group_leader') {
        const conversationIds = asStringList(requested.conversation_ids);
        const names = conversationIds.map((id) => ctx.groupName(id));
        pushLine(
            state,
            names.length > 0
                ? `Request leader access to ${names.join(', ')}`
                : 'Request leader access',
        );
        return;
    }
    if (innerType === 'post_group_notice') {
        const conversationIds = asStringList(requested.conversation_ids);
        const names = conversationIds.map((id) => ctx.groupName(id));
        pushLine(
            state,
            names.length > 0
                ? `Request notice broadcast to ${names.join(', ')}`
                : 'Request notice broadcast',
        );
        if (requested.include_parent_created_group === true) {
            pushLine(state, '+ New activity group (created on publish)');
        }
        const title = asString(requested.title);
        const text = asString(requested.text);
        const topic = asString(requested.knowledge_topic);
        const statement = asString(requested.knowledge_statement);
        pushLine(
            state,
            knowledgeLabelForNotice(
                requested.save_as_knowledge === true,
                topic,
                title,
                Boolean(topic || statement || requested.save_as_knowledge === true),
            ),
        );
        setNoticePreview(state, title, text);
        return;
    }
    if (innerType === 'schedule_action') {
        const scheduled = asRecord(requested.action);
        const scheduledType = asString(scheduled?.type);
        pushLine(
            state,
            scheduledType === 'post_group_notice'
                ? 'Request scheduled notice'
                : 'Request scheduled publish',
        );
        const trigger = asRecord(requested.trigger);
        const info = describeScheduleTriggerWire(trigger, ctx);
        if (info.header) pushLine(state, info.header);
        if (info.chain) pushLine(state, info.chain);
        const scheduleTitle = asString(requested.title);
        if (scheduledType === 'publish_activity') {
            const activityId = asPositiveInt(scheduled?.activity_id);
            const target = ctx.activityLabel(activityId) || scheduleTitle || 'activity';
            pushLine(state, `Publish ${target}`);
            if (scheduled?.create_group === false) pushLine(state, 'No activity group');
        } else if (scheduledType === 'post_group_notice') {
            const conversationIds = asStringList(scheduled?.conversation_ids);
            const names = conversationIds.map((id) => ctx.groupName(id));
            if (names.length > 0) {
                pushLine(state, `Groups: ${names.join(', ')}`);
            }
            if (scheduled?.include_parent_created_group === true) {
                pushLine(state, '+ New activity group (created on publish)');
            }
            const title = asString(scheduled?.title);
            const text = asString(scheduled?.text);
            const topic = asString(scheduled?.knowledge_topic);
            const statement = asString(scheduled?.knowledge_statement);
            pushLine(
                state,
                knowledgeLabelForNotice(
                    scheduled?.save_as_knowledge === true,
                    topic,
                    title,
                    Boolean(topic || statement || scheduled?.save_as_knowledge === true),
                ),
            );
            setNoticePreview(state, title, text);
        } else if (scheduleTitle) {
            pushLine(state, scheduleTitle);
        }
    }
}

function appendScheduledInnerLines(
    state: SummaryState,
    inner: Record<string, unknown>,
    ctx: HydratedContext,
    detail: ProposalDetailResponse,
    launchView: LaunchCardView | null,
    depth: number,
): void {
    const innerType = asString(inner.type);
    if (!innerType) return;
    if (innerType === 'publish_activity') {
        const activityId = asPositiveInt(inner.activity_id);
        pushLine(state, 'Publish activity');
        pushLine(state, ctx.activityLabel(activityId) || 'Linked activity');
        pushLine(
            state,
            inner.create_group === false ? 'No activity group' : 'Creates activity group',
        );
        return;
    }
    if (innerType === 'post_group_notice') {
        const conversationIds = asStringList(inner.conversation_ids);
        const names = conversationIds.map((id) => ctx.groupName(id));
        if (names.length > 0) pushLine(state, `Groups: ${names.join(', ')}`);
        if (inner.include_parent_created_group === true) {
            pushLine(state, '+ New activity group (created on publish)');
        }
        const title = asString(inner.title);
        const text = asString(inner.text);
        const topic = asString(inner.knowledge_topic);
        const statement = asString(inner.knowledge_statement);
        pushLine(
            state,
            knowledgeLabelForNotice(
                inner.save_as_knowledge === true,
                topic,
                title,
                Boolean(topic || statement || inner.save_as_knowledge === true),
            ),
        );
        setNoticePreview(state, title, text);
        return;
    }
    if (innerType === 'create_attendance_window') {
        const window = buildWindowDetail(inner, ctx);
        pushLine(state, `Create attendance window · ${window.modeLabel} · ${window.timeLabel}`);
        if (window.context) pushLine(state, window.context);
        return;
    }
    if (innerType === 'assign_session_volunteers') {
        pushLine(state, 'Assign session volunteers');
        for (const label of volunteerLabelsForAction(inner, ctx)) {
            pushLine(state, label);
        }
        return;
    }
    if (
        depth < 2 &&
        V3_ACTION_TYPES.has(innerType) &&
        innerType !== 'schedule_action' &&
        !SCHEDULE_MANAGEMENT_TYPES.has(innerType)
    ) {
        appendActionLines(state, inner, ctx, detail, launchView, depth + 1);
        return;
    }
    const title = asString(inner.title);
    if (title) pushLine(state, title);
}

function appendScheduleManagementLines(
    state: SummaryState,
    action: Record<string, unknown>,
    ctx: HydratedContext,
    type: string,
): void {
    const targetId = asString(action.scheduled_action_id);
    const hydrated = ctx.scheduledById(targetId);
    const targetTitle = hydrated?.title || 'Scheduled action';
    let oldLabel = '';
    if (hydrated) {
        if (hydrated.run_at_local_label && hydrated.run_at_local_label.trim()) {
            oldLabel = hydrated.run_at_local_label.trim();
        } else {
            oldLabel = formatShanghaiScheduleLabel(hydrated.run_at);
            if (!oldLabel && hydrated.trigger_type === 'after_schedule') {
                oldLabel = 'After previous step';
            }
            if (!oldLabel) oldLabel = 'Not scheduled yet';
        }
    }
    const newLabel = managementNewTimeLabel(action, ctx);
    const hasTimeChange = Boolean(newLabel) && newLabel !== oldLabel;

    if (type === 'reschedule_scheduled_action') {
        pushLine(state, `Reschedule ${targetTitle}`);
        pushLine(state, `Action: ${targetTitle}`);
        if (oldLabel || newLabel) {
            pushLine(
                state,
                `${oldLabel || 'Not scheduled yet'} → ${newLabel || 'Unchanged'}`,
            );
        }
        if (!hasTimeChange && oldLabel) pushLine(state, `Scheduled time: ${oldLabel}`);
        const updatedTitle = asString(action.updated_notice_title);
        const updatedText = asString(action.updated_notice_text);
        if (updatedTitle || updatedText) {
            pushLine(state, `Updated notice${updatedTitle ? `: ${updatedTitle}` : ''}`);
            setNoticePreview(state, updatedTitle, updatedText, true);
        }
        return;
    }

    if (type === 'cancel_scheduled_action') {
        pushLine(state, `Cancel ${targetTitle}`);
        pushLine(state, `Action: ${targetTitle}`);
        if (oldLabel) pushLine(state, `Scheduled time: ${oldLabel}`);
        if (hydrated?.pause_reason) {
            pushLine(state, `Paused because: ${pauseReasonCopy(hydrated.pause_reason)}`);
        }
        pushLine(state, 'Waiting steps cancel too');
        pushWarning(state, 'Waiting chained steps will also cancel.');
        return;
    }

    pushLine(state, `Resume ${targetTitle}`);
    pushLine(state, `Action: ${targetTitle}`);
    if (hydrated?.pause_reason) {
        pushLine(state, `Paused because: ${pauseReasonCopy(hydrated.pause_reason)}`);
    }
    if (hasTimeChange) {
        pushLine(state, `${oldLabel || 'Not scheduled yet'} → ${newLabel}`);
    } else if (oldLabel) {
        pushLine(state, `Scheduled time: ${oldLabel}`);
    }
    const updatedTitle = asString(action.updated_notice_title);
    const updatedText = asString(action.updated_notice_text);
    if (updatedTitle || updatedText) {
        pushLine(state, `Updated notice${updatedTitle ? `: ${updatedTitle}` : ''}`);
        setNoticePreview(state, updatedTitle, updatedText, true);
    }
    pushLine(state, 'Refreshes activity version');
    pushLine(state, 'Refreshes the activity snapshot and notice facts when resumed.');
}

function buildSummaryLines(
    detail: ProposalDetailResponse,
    ctx: HydratedContext,
    launchView: LaunchCardView | null,
): { lines: string[]; noticePreview: string } {
    const state: SummaryState = { lines: [], noticePreview: '' };
    pushLine(state, detail.title);
    if (detail.cloned_from) {
        pushLine(state, `Based on ${detail.cloned_from.title}`);
    }
    if (
        detail.revision >= 2 &&
        Array.isArray(detail.changes_from_previous) &&
        detail.changes_from_previous.length > 0
    ) {
        pushLine(state, `Updated from version ${Math.max(1, detail.revision - 1)}`);
        for (const change of detail.changes_from_previous) {
            pushLine(state, change);
        }
    }
    if (detail.origin === 'member_request' && detail.request_reason) {
        pushLine(state, `Request reason: ${detail.request_reason}`);
    }

    const actions = Array.isArray(detail.actions) ? detail.actions : [];
    const scheduleActions = actions.filter(
        (item) => asString(asRecord(item)?.type) === 'schedule_action',
    );
    let scheduleIndex = 0;
    for (const raw of actions) {
        const action = asRecord(raw);
        if (!action) continue;
        const type = asString(action.type);
        if (type === 'schedule_action') {
            scheduleIndex += 1;
            appendActionLines(state, action, ctx, detail, launchView, 0, {
                index: scheduleIndex,
                total: scheduleActions.length,
            });
        } else {
            appendActionLines(state, action, ctx, detail, launchView, 0);
        }
    }

    const warnings = Array.isArray(detail.warnings) ? detail.warnings : [];
    for (const warning of warnings) {
        if (typeof warning !== 'string' || !warning.trim()) continue;
        pushWarning(state, translatePowerTokens(warning));
    }

    return { lines: state.lines, noticePreview: state.noticePreview };
}

function getMissingPowers(detail: ProposalDetailResponse | null | undefined): string[] {
    if (!detail) return [];
    const record = detail as ProposalDetailResponse & { missingPowers?: unknown };
    const raw = Array.isArray(detail.missing_powers)
        ? detail.missing_powers
        : Array.isArray(record.missingPowers)
          ? record.missingPowers
          : [];
    const out: string[] = [];
    for (const item of raw) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
    return out;
}

function buildPermissionNote(
    detail: ProposalDetailResponse | null,
    missingPowers: string[],
    forbidden: boolean,
): string {
    if (forbidden) {
        return 'Organizer access is no longer active. Buttons are disabled for this proposal.';
    }
    if (missingPowers.length === 0) return '';
    const labels = missingPowers.map((power) => missingPowerLabel(power)).join(', ');
    const allEligibility = missingPowers.every((power) => isEligibilityPowerSentinel(power));
    if (allEligibility) {
        return `Eligibility changed — No longer needs a request: ${labels}.`;
    }
    void detail;
    return `Permission removed — You no longer have permission to approve this action (${labels}). Ask your organization President to update your access.`;
}

function effectiveStatusOf(
    detail: ProposalDetailResponse,
    pointerRevision: number,
): ProposalStatus {
    if (detail.status === 'superseded' || detail.revision > pointerRevision) {
        return 'superseded';
    }
    return detail.status;
}

function executedStatusLabel(detail: ProposalDetailResponse): string {
    const variant = detail.decision?.variant ?? null;
    if (detail.kind === 'create_activity_bundle' || detail.kind === 'publish_activity') {
        if (variant === 'draft') return 'Saved as draft';
        if (variant === 'publish') return 'Published';
        return 'Approved';
    }
    if (detail.kind === 'post_group_notice' && variant === 'execute') return 'Published';
    return 'Approved';
}

function buildStatus(
    detail: ProposalDetailResponse | null,
    pointerRevision: number,
    pointer: ProposalPointer | null,
    missingPowers: string[],
    forbidden: boolean,
    loading: boolean,
): { status: ProposalStatus | null; statusLabel: string; statusTone: ProposalStatusTone; isSuperseded: boolean } {
    if (!detail) {
        return {
            status: null,
            statusLabel: loading ? 'Loading…' : '',
            statusTone: 'pending',
            isSuperseded: false,
        };
    }
    const status = effectiveStatusOf(detail, pointerRevision);
    const isSuperseded = status === 'superseded';
    const isMemberRequest = (detail.origin ?? pointer?.origin) === 'member_request';
    switch (status) {
        case 'pending_approval': {
            if (forbidden) {
                return {
                    status,
                    statusLabel: 'Organizer access inactive',
                    statusTone: 'danger',
                    isSuperseded: false,
                };
            }
            if (missingPowers.length > 0) {
                const eligibilityOnly = missingPowers.every((power) =>
                    isEligibilityPowerSentinel(power),
                );
                return {
                    status,
                    statusLabel: eligibilityOnly ? 'Eligibility changed' : 'Permission removed',
                    statusTone: 'danger',
                    isSuperseded: false,
                };
            }
            return {
                status,
                statusLabel: 'Waiting for confirmation',
                statusTone: 'pending',
                isSuperseded: false,
            };
        }
        case 'executing':
            return {
                status,
                statusLabel: 'Applying changes…',
                statusTone: 'pending',
                isSuperseded: false,
            };
        case 'executed':
            return {
                status,
                statusLabel: executedStatusLabel(detail),
                statusTone: 'success',
                isSuperseded: false,
            };
        case 'cancelled':
            return {
                status,
                statusLabel: isMemberRequest ? 'Declined' : 'Cancelled',
                statusTone: 'muted',
                isSuperseded: false,
            };
        case 'expired':
            return {
                status,
                statusLabel: 'Expired',
                statusTone: 'muted',
                isSuperseded: false,
            };
        case 'failed':
            return {
                status,
                statusLabel: 'Could not apply',
                statusTone: 'danger',
                isSuperseded: false,
            };
        case 'superseded':
            return {
                status,
                statusLabel: 'Superseded',
                statusTone: 'muted',
                isSuperseded,
            };
        default:
            return {
                status,
                statusLabel: '',
                statusTone: 'pending',
                isSuperseded: false,
            };
    }
}

function executeApproveLabel(detail: ProposalDetailResponse): string {
    const actions = Array.isArray(detail.actions) ? detail.actions : [];
    let primaryType = '';
    for (const raw of actions) {
        const action = asRecord(raw);
        const type = asString(action?.type);
        if (type) {
            primaryType = type;
            break;
        }
    }
    const isMemberRequest = detail.origin === 'member_request';
    const updatePowersAction = actions.find(
        (raw) => asRecord(raw)?.type === 'update_org_member_powers',
    );
    const powersMode = normalizePowerMode(asRecord(updatePowersAction)?.mode);
    const scheduleCount = actions.filter(
        (raw) => asRecord(raw)?.type === 'schedule_action',
    ).length;
    switch (primaryType) {
        case 'submit_president_request':
            return 'Send Request';
        case 'publish_activity':
            return 'Approve & Publish';
        case 'update_org_member_powers':
            if (isMemberRequest || powersMode === 'add') return 'Grant Permission';
            if (powersMode === 'revoke') return 'Revoke Powers';
            return 'Update Powers';
        case 'add_org_group_leader':
            return 'Add as Group Leader';
        case 'post_group_notice':
            return 'Approve & Post Notice';
        case 'schedule_action':
            return scheduleCount > 1
                ? `Schedule ${scheduleCount} Actions`
                : 'Schedule Action';
        case 'reschedule_scheduled_action':
            return 'Reschedule Action';
        case 'cancel_scheduled_action':
            return 'Cancel Scheduled Action';
        case 'resume_scheduled_action':
            return 'Resume Action';
        case 'resolve_group_conflict':
        case 'dismiss_group_escalation':
            return 'Confirm';
        default:
            return 'Approve';
    }
}

function buildActionButtons(
    detail: ProposalDetailResponse | null,
    status: ProposalStatus | null,
    isSuperseded: boolean,
    missingPowers: string[],
    submitting: boolean,
    forbidden: boolean,
    loading: boolean,
    fetchError: string,
): ProposalActionButton[] {
    if (
        !detail ||
        status !== 'pending_approval' ||
        isSuperseded ||
        loading ||
        fetchError
    ) {
        return [];
    }
    const actions = Array.isArray(detail.actions) ? detail.actions : [];
    const createAction = actions.find(
        (raw) => asRecord(raw)?.type === 'create_activity_bundle',
    );
    const isCreateBundle = Boolean(createAction);
    const isMemberRequest = detail.origin === 'member_request';
    const allowed = new Set<ProposalVariant>(
        Array.isArray(detail.allowed_variants) ? detail.allowed_variants : [],
    );
    const preferred = detail.preferred_variant;
    const hasMissingPowers = missingPowers.length > 0;
    const lockedApprove = submitting || forbidden || hasMissingPowers;
    const lockedAny = submitting || forbidden;
    const buttons: ProposalActionButton[] = [];
    const tertiary: ProposalActionButton = {
        key: 'cancel',
        label: isMemberRequest ? 'Decline' : 'Cancel',
        style: 'tertiary',
        decision: 'cancel',
        locked: lockedAny,
    };

    if (isCreateBundle) {
        const hasPublish = allowed.has('publish');
        const hasDraft = allowed.has('draft');
        if (hasPublish && hasDraft) {
            buttons.push({
                key: 'publish',
                label: 'Publish Now',
                style: 'primary',
                decision: 'approve',
                variant: 'publish',
                locked: lockedApprove,
            });
            buttons.push({
                key: 'draft',
                label: 'Save Draft & Edit ↗',
                style: 'secondary',
                action: 'save-draft-edit',
                locked: lockedApprove,
            });
        } else if (hasDraft && !hasPublish) {
            buttons.push({
                key: 'draft',
                label: 'Save Draft & Edit ↗',
                style: 'primary',
                action: 'save-draft-edit',
                locked: lockedApprove,
            });
            if (allowed.has('execute')) {
                buttons.push({
                    key: 'execute',
                    label: 'Request President to Publish & Announce',
                    style: 'secondary',
                    decision: 'approve',
                    variant: 'execute',
                    locked: lockedApprove,
                });
            }
        } else if (hasPublish) {
            buttons.push({
                key: 'publish',
                label: 'Publish Now',
                style: 'primary',
                decision: 'approve',
                variant: 'publish',
                locked: lockedApprove,
            });
        } else if (allowed.has('execute')) {
            buttons.push({
                key: 'execute',
                label: executeApproveLabel(detail),
                style: 'primary',
                decision: 'approve',
                variant: 'execute',
                locked: lockedApprove,
            });
        }
        buttons.push(tertiary);
        return buttons;
    }

    let variant: ProposalVariant | undefined;
    if (preferred && allowed.has(preferred)) variant = preferred;
    else if (allowed.size > 0) variant = detail.allowed_variants[0];
    else {
        const first = Array.isArray(detail.allowed_variants) ? detail.allowed_variants[0] : undefined;
        if (first) variant = first;
    }
    if (variant) {
        buttons.push({
            key: variant,
            label: executeApproveLabel(detail),
            style: 'primary',
            decision: 'approve',
            variant,
            locked: lockedApprove,
        });
    }
    buttons.push(tertiary);
    return buttons;
}

function buildReceipt(
    detail: ProposalDetailResponse,
    context: {
        hideExecutedFollowUps: boolean;
        submitting: boolean;
        forbidden: boolean;
        missingPowers: string[];
    },
): {
    receiptLines: string[];
    deliveredGroups: ProposalReceiptGroup[];
    failedGroups: ProposalFailedGroup[];
    appliedOverrideNotes: string[];
    followUpSuggestions: string[];
} {
    const result: ProposalExecutionResultResponse | null = detail.execution_result ?? null;
    const lines: string[] = [];
    const deliveredGroups: ProposalReceiptGroup[] = [];
    const failedGroups: ProposalFailedGroup[] = [];
    const appliedOverrideNotes: string[] = [];
    const followUpSuggestions: string[] = [];
    void context;

    if (!result) {
        return {
            receiptLines: lines,
            deliveredGroups,
            failedGroups,
            appliedOverrideNotes,
            followUpSuggestions,
        };
    }

    const push = (line: string) => {
        const trimmed = line.trim();
        if (trimmed && !lines.includes(trimmed)) lines.push(trimmed);
    };

    if (result.summary) push(result.summary);

    const createdRoles = parseCreatedRoleActivitiesFromResult(result);
    if (createdRoles.length > 0) {
        const roleText = createdRoles
            .map((role) => `${role.role_label} (${formatRoleStatusLabel(role.status)})`)
            .join(', ');
        push(
            `✓ ${createdRoles.length} role${createdRoles.length === 1 ? '' : 's'} created — Created roles: ${roleText}`,
        );
    }
    if (result.group_conversation_id) {
        push('✓ Group created');
    }

    const delivered = parseDeliveredGroups(result.delivered_groups);
    const failed = parseFailedGroups(result.failed_groups);
    const deliverySummary = deliveryCountLabel(delivered.length, failed.length);
    if (deliverySummary) push(`✓ ${deliverySummary}`);
    for (const item of delivered) {
        const line =
            item.knowledge_saved === true
                ? `✓ ${item.name} · Knowledge saved`
                : item.knowledge_saved === false
                  ? `✓ ${item.name} · Knowledge not saved`
                  : `✓ ${item.name}`;
        deliveredGroups.push({
            name: item.name,
            conversationId: item.conversation_id,
            line,
        });
        push(line);
    }
    for (const item of failed) {
        const line = `✕ ${item.name} — ${item.error}`;
        failedGroups.push({ name: item.name, error: item.error, line });
        push(line);
    }
    const knowledgeIds = Array.isArray(result.knowledge_item_ids)
        ? result.knowledge_item_ids
        : [];
    if (
        knowledgeIds.length > 0 &&
        !delivered.some((item) => item.knowledge_saved === true)
    ) {
        push('✓ Knowledge saved');
    }

    const overrideNotes = describeAppliedOverrides(result);
    for (const note of overrideNotes) {
        appliedOverrideNotes.push(note);
        push(`✓ ${note}`);
    }
    if (result.handed_off_proposal_id) {
        push('✓ Sent to President for approval');
    }

    if (!context.hideExecutedFollowUps) {
        const raw = Array.isArray(result.follow_up_suggestions)
            ? result.follow_up_suggestions
            : [];
        for (const item of raw) {
            if (typeof item !== 'string') continue;
            const trimmed = item.trim();
            if (trimmed && !followUpSuggestions.includes(trimmed)) {
                followUpSuggestions.push(trimmed);
            }
        }
    }

    return {
        receiptLines: lines,
        deliveredGroups,
        failedGroups,
        appliedOverrideNotes,
        followUpSuggestions,
    };
}

export function buildProposalProse(input: BuildProposalProseInput): ProposalProseView {
    const pointer =
        input.message.personalAssistant?.kind === 'proposal'
            ? (input.message.personalAssistant as ProposalPointer)
            : null;
    const detail = input.proposal ?? null;
    const loading = input.loading === true;
    const fetchError = (input.error ?? '').trim();
    const decisionError = (input.decisionError ?? '').trim();
    const submitting = input.submitting === true;
    const forbidden = input.forbidden === true;
    const hideExecutedFollowUps = input.hideExecutedFollowUps === true;

    const headline = pointer?.headline ?? '';
    const introText = pointer?.body || input.message.text || '';
    const pointerRevision = pointer?.revision ?? detail?.revision ?? 1;
    const isMemberRequest = (detail?.origin ?? pointer?.origin) === 'member_request';
    const requesterName =
        asString(detail?.requested_by_name) ||
        asString(pointer?.requestedByName) ||
        'Org member';
    const memberRequestNote = isMemberRequest ? `Request from ${requesterName}` : '';

    if (!detail) {
        const summaryLines: string[] = [];
        if (pointer?.summary) summaryLines.push(pointer.summary);
        return {
            headline,
            introText,
            memberRequestNote,
            summaryLines,
            noticePreview: '',
            statusTone: fetchError ? 'danger' : 'pending',
            statusLabel: loading ? 'Loading…' : '',
            receiptLines: [],
            permissionNote: '',
            blockerLines: [],
            stateNote: loading ? 'Loading live approval details…' : '',
            isSuperseded: false,
            actions: [],
            deliveredGroups: [],
            failedGroups: [],
            appliedOverrideNotes: [],
            followUpSuggestions: [],
            loading,
            showRetry: Boolean(fetchError) && !loading,
            fetchError,
            decisionError,
            submitting,
            forbidden,
        };
    }

    const missingPowers = getMissingPowers(detail);
    const status = buildStatus(
        detail,
        pointerRevision,
        pointer,
        missingPowers,
        forbidden,
        loading,
    );
    const ctx = buildHydratedContext(detail);
    const launchView = buildLaunchCardView(detail);
    const { lines: summaryLines, noticePreview } = status.isSuperseded
        ? { lines: [], noticePreview: '' }
        : buildSummaryLines(detail, ctx, launchView);
    const receipt = status.isSuperseded
        ? {
              receiptLines: [],
              deliveredGroups: [],
              failedGroups: [],
              appliedOverrideNotes: [],
              followUpSuggestions: [],
          }
        : buildReceipt(detail, {
              hideExecutedFollowUps,
              submitting,
              forbidden,
              missingPowers,
          });

    const blockerLines = status.isSuperseded
        ? []
        : (Array.isArray(detail.publish_blockers) ? detail.publish_blockers : [])
              .map((item) => (typeof item === 'string' ? translateBlockerLine(item) : ''))
              .filter((line) => line.length > 0);

    let stateNote = '';
    if (!status.isSuperseded) {
        if (status.status === 'executing') stateNote = 'Applying your decision…';
        else if (status.status === 'expired') stateNote = 'Ask the assistant to draft again.';
        else if (status.status === 'failed') {
            stateNote = detail.error?.message || 'Could not apply this proposal.';
        }
    }

    const permissionNote = status.isSuperseded
        ? ''
        : buildPermissionNote(detail, missingPowers, forbidden);
    const actions = buildActionButtons(
        detail,
        status.status,
        status.isSuperseded,
        missingPowers,
        submitting,
        forbidden,
        loading,
        fetchError,
    );

    return {
        headline,
        introText,
        memberRequestNote,
        summaryLines,
        noticePreview,
        statusTone: status.statusTone,
        statusLabel: status.statusLabel,
        receiptLines: receipt.receiptLines,
        permissionNote,
        blockerLines,
        stateNote,
        isSuperseded: status.isSuperseded,
        actions,
        deliveredGroups: receipt.deliveredGroups,
        failedGroups: receipt.failedGroups,
        appliedOverrideNotes: receipt.appliedOverrideNotes,
        followUpSuggestions: receipt.followUpSuggestions,
        loading,
        showRetry: Boolean(fetchError) && !loading,
        fetchError,
        decisionError,
        submitting,
        forbidden,
    };
}

/** Alias with an explicit view-model name for callers and tests. */
export const buildProposalProseView = buildProposalProse;

const TWEAK_SUGGESTION_START =
    /^(?:change|move|add|remove|extend|set|update|edit|delete|make|open|close|schedule|assign|create|publish|cancel|grant|revoke|promote|dismiss|resolve|send)\b/i;

/**
 * Disambiguation-only suggestion filter.
 *
 * Never surfaces AI tweak suggestions (`Change seats to 80`, `Extend window
 * 15m`, etc.) on proposals, reports or ordinary replies. Only true
 * disambiguation replies return their entity choices.
 */
export function filterDisambiguationSuggestions(
    pointer: PersonalAssistantMessage | null | undefined,
): AssistantSuggestion[] {
    if (!pointer || pointer.kind !== 'reply') return [];
    const suggestions = Array.isArray(pointer.suggestions) ? pointer.suggestions : [];
    if (suggestions.length === 0) return [];
    const headline = asString(pointer.headline);
    const body = asString(pointer.body);
    const hasEntityChoiceLabels = suggestions.some((suggestion) => {
        const label = asString(suggestion?.label);
        return label.includes(' · ') || label.includes('·');
    });
    const isWhichHeadline = /^Which .+\?$/i.test(headline);
    const isWhichBody = /which\s+(?:one|student|organization|activity|session)/i.test(body);
    if (!isWhichHeadline && !isWhichBody && !hasEntityChoiceLabels) return [];
    const out: AssistantSuggestion[] = [];
    for (const suggestion of suggestions) {
        if (!suggestion) continue;
        const label = asString(suggestion.label);
        const message = asString(suggestion.message);
        if (!label || !message) continue;
        if (TWEAK_SUGGESTION_START.test(label)) continue;
        out.push({ label, message });
    }
    return out;
}
