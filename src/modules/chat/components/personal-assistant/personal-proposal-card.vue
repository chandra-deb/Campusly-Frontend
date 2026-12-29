<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type {
    CreatedRoleActivityResponse,
    GroupDeliveryErrorResponse,
    GroupDeliveryItemResponse,
    HydratedScheduledActionResponse,
    ProposalDecisionOverrides,
    ProposalDetailResponse,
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
} from '../../models/chat.models';
import type { ChatMessage, PersonalAssistantMessage } from '../../models/chat.types';
import {
    computePowerDiff,
    findHydratedGroup,
    friendlyPowerLabel,
    hydratedGroupNameFor,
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
} from '../../utils/personal-proposal-preview';
import {
    announcementPillLabel,
    buildLaunchCardView,
    buildLaunchDecisionOverrides,
    createLaunchState,
    defaultSectionExpanded,
    deliveryCountLabel,
    describeAppliedOverrides,
    formatRoleStatusLabel,
    launchNoticeEffectiveSend,
    launchPublishButtonLabel,
    parseCreatedRoleActivitiesFromResult,
    type LaunchCardState,
    type LaunchCardView,
    type LaunchSectionKey,
    type NoticeGroupFilter,
} from '../../utils/launch-proposal-view';
import {
    formatShanghaiScheduleLabel,
    formatWaitingDelayLabel,
    pauseReasonCopy,
    relativeTriggerRuleLabel,
} from '../../utils/scheduled-actions';
import { formatShortDate, formatTime } from '../../utils/chat-time';
import ChatAvatar from '../chat-avatar.vue';
import LaunchCardSections from './launch-card-sections.vue';
import MarkdownBody from '../markdown-body.vue';

type ProposalPointer = Extract<PersonalAssistantMessage, { kind: 'proposal' }>;

interface DetailRow {
    key: string;
    label: string;
    value: string;
    override: boolean;
}

interface SessionRow {
    key: string;
    index: number;
    date: string;
    time: string;
    location: string;
    override: boolean;
}

interface QuestionPreview {
    key: string;
    label: string;
    typeLabel: string;
    required: boolean;
    options: string[];
}

interface VolunteerRow {
    key: string;
    text: string;
}

interface WindowDetail {
    key: string;
    modeLabel: string;
    modeKind: 'volunteer' | 'static' | 'other';
    timeLabel: string;
    context: string;
}

interface ActionRow {
    key: string;
    title: string;
    lines: string[];
    override: boolean;
}

interface ActionButton {
    key: string;
    label: string;
    decision: 'approve' | 'cancel';
    variant?: ProposalVariant;
    emphasis: boolean;
    tone: 'primary' | 'secondary' | 'ghost';
}

type PreviewBadgeTone = 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'purple';

interface PreviewBadge {
    key: string;
    label: string;
    tone: PreviewBadgeTone;
}

interface PreviewRow {
    key: string;
    label: string;
    value: string;
}

interface PreviewPowerChip {
    power: string;
    label: string;
}

interface PreviewInnerAction {
    title: string;
    lines: string[];
    groups: string[];
    powerChips: PreviewPowerChip[];
    previewLabel: string;
    previewTitle: string;
    previewText: string;
    previewKey: string;
    previewLong: boolean;
    knowledgeLabel: string;
    knowledgeTone: PreviewBadgeTone;
    expiresLabel: string;
    scheduleBadge: string;
    newGroupTarget: string;
}

interface V3ActionCard {
    key: string;
    type: string;
    title: string;
    innerTitle: string;
    innerLines: string[];
    modeLabel: string;
    groups: string[];
    groupSummary: string;
    targetChip: string;
    quoteLabel: string;
    quoteText: string;
    studentText: string;
    studentTitle: string;
    rows: PreviewRow[];
    previewLabel: string;
    previewTitle: string;
    previewText: string;
    previewKey: string;
    previewLong: boolean;
    badges: PreviewBadge[];
    presetLabel: string;
    addedPowers: PreviewPowerChip[];
    removedPowers: PreviewPowerChip[];
    directPowers: PreviewPowerChip[];
    expiresLabel: string;
    noteText: string;
    warningText: string;
    warningTone: 'amber' | 'red' | '';
    inner: PreviewInnerAction | null;
    requestReason: string;
    scheduleStep: string;
    scheduleHeader: string;
    scheduleChain: string;
    scheduleDiffOld: string;
    scheduleDiffNew: string;
}

const V3_ACTION_TYPES = new Set<string>([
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

const SCHEDULE_MANAGEMENT_TYPES = new Set<string>([
    'reschedule_scheduled_action',
    'cancel_scheduled_action',
    'resume_scheduled_action',
]);

const V3_ACTION_TITLES: Record<string, string> = {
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
};

const props = withDefaults(
    defineProps<{
        message: ChatMessage;
        proposal?: ProposalDetailResponse | null;
        loading?: boolean;
        error?: string;
        submitting?: boolean;
        decisionError?: string;
        forbidden?: boolean;
        hideExecutedFollowUps?: boolean;
    }>(),
    {
        proposal: null,
        loading: false,
        error: '',
        submitting: false,
        decisionError: '',
        forbidden: false,
        hideExecutedFollowUps: false,
    },
);

const emit = defineEmits<{
    (
        event: 'decision',
        payload: {
            revision: number;
            decision: 'approve' | 'cancel';
            variant?: ProposalVariant;
            overrides?: ProposalDecisionOverrides | null;
        },
    ): void;
    (event: 'retry'): void;
    (event: 'open-activity', activityId: number): void;
    (event: 'open-group', conversationId: string): void;
    (event: 'open-scheduled', scheduledActionId: string): void;
    (event: 'suggestion', message: string): void;
}>();

const pointer = computed(
    () => props.message.personalAssistant as ProposalPointer | undefined,
);
const pointerRevision = computed(() => pointer.value?.revision ?? 1);
const detail = computed(() => props.proposal);
const isMemberRequest = computed(
    () => (props.proposal?.origin ?? pointer.value?.origin) === 'member_request',
);
const requesterName = computed(() => {
    const fromDetail = asString(props.proposal?.requested_by_name);
    const fromPointer = asString(pointer.value?.requestedByName);
    return fromDetail || fromPointer || 'Org member';
});
const requestReason = computed(() => asString(props.proposal?.request_reason));
const oldRevision = computed(
    () => Boolean(detail.value && detail.value.revision > pointerRevision.value),
);
const effectiveStatus = computed<ProposalStatus>(() => {
    if (oldRevision.value) return 'superseded';
    return detail.value?.status ?? 'pending_approval';
});
const actionable = computed(
    () =>
        Boolean(detail.value) &&
        !props.loading &&
        !props.error &&
        !oldRevision.value &&
        detail.value?.status === 'pending_approval' &&
        detail.value.revision === pointerRevision.value,
);
const missingPowers = computed<string[]>(() => {
    const current = detail.value as (ProposalDetailResponse & { missingPowers?: unknown }) | null;
    if (!current) return [];
    const raw = Array.isArray(current.missing_powers)
        ? current.missing_powers
        : Array.isArray(current.missingPowers)
          ? current.missingPowers
          : [];
    const out: string[] = [];
    for (const item of raw) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
    return out;
});
const hasMissingPowers = computed(() => missingPowers.value.length > 0);
const missingPowersAreEligibility = computed(
    () =>
        missingPowers.value.length > 0 &&
        missingPowers.value.every((power) => isEligibilityPowerSentinel(power)),
);
const missingPowersLabelList = computed(() =>
    missingPowers.value.map((power) => missingPowerLabel(power)).join(', '),
);
const permissionRemovedMessage = computed(
    () =>
        `You no longer have permission to approve this action (${missingPowersLabelList.value}). Ask your organization President to update your access.`,
);
const permissionBannerTitle = computed(() =>
    missingPowersAreEligibility.value ? 'Eligibility changed' : 'Permission removed',
);
const permissionBannerMessage = computed(() =>
    missingPowersAreEligibility.value
        ? `No longer needs a request: ${missingPowersLabelList.value}.`
        : permissionRemovedMessage.value,
);

const supersededLabel = computed(() => {
    const revision = detail.value?.revision ?? pointerRevision.value + 1;
    return `Superseded by revision ${Math.max(revision, pointerRevision.value + 1)}`;
});

const executedLabel = computed(() => {
    const current = detail.value;
    if (!current) return 'Done';
    if (current.kind === 'create_activity_bundle' && current.decision?.decision === 'approve') {
        if (current.decision.variant === 'publish') return 'Approved · Published';
        if (current.decision.variant === 'draft') return 'Approved · Draft saved';
        if (current.decision.variant === 'execute') return 'Request sent';
    }
    return 'Done';
});

const statusLabel = computed(() => {
    switch (effectiveStatus.value) {
        case 'pending_approval':
            if (props.forbidden) return 'Organizer access inactive';
            if (hasMissingPowers.value) {
                return missingPowersAreEligibility.value
                    ? 'Eligibility changed'
                    : 'Permission removed';
            }
            return 'Needs approval';
        case 'executing':
            return 'Applying changes…';
        case 'executed':
            return executedLabel.value;
        case 'cancelled':
            return isMemberRequest.value ? 'Declined' : 'Cancelled';
        case 'expired':
            return 'Expired';
        case 'failed':
            return "Couldn't apply";
        case 'superseded':
            return supersededLabel.value;
        default:
            return '';
    }
});

const statusTone = computed(() => {
    if (effectiveStatus.value === 'superseded') return 'muted';
    if (effectiveStatus.value === 'pending_approval') {
        return props.forbidden || hasMissingPowers.value ? 'danger' : 'pending';
    }
    if (effectiveStatus.value === 'executed') return 'success';
    if (effectiveStatus.value === 'failed') return 'danger';
    if (effectiveStatus.value === 'expired' || effectiveStatus.value === 'cancelled') return 'muted';
    return 'pending';
});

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
        if (typeof item === 'string' && item.trim()) out.push(item.trim());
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
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) return formatLocalDateTime(trimmed);
        return trimmed || 'None';
    }
    if (typeof value === 'number') return String(value);
    return '';
}

const actions = computed<Record<string, unknown>[]>(() =>
    Array.isArray(detail.value?.actions) ? detail.value!.actions : [],
);

const hydratedActivities = computed<Map<number, ProposalHydratedActivityResponse>>(() => {
    const map = new Map<number, ProposalHydratedActivityResponse>();
    const rawActivities: unknown = detail.value?.hydrated_entities?.activities;
    if (!Array.isArray(rawActivities)) return map;
    for (let i = 0; i < rawActivities.length; i += 1) {
        const raw = rawActivities[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const item = raw as Record<string, unknown>;
        const id = asPositiveInt(item.id);
        if (id === null || map.has(id)) continue;
        map.set(id, {
            id,
            title: asString(item.title),
            status: asString(item.status),
        });
    }
    return map;
});

const hydratedSessions = computed<Map<number, ProposalHydratedSessionResponse>>(() => {
    const map = new Map<number, ProposalHydratedSessionResponse>();
    const rawSessions: unknown = detail.value?.hydrated_entities?.sessions;
    if (!Array.isArray(rawSessions)) return map;
    for (let i = 0; i < rawSessions.length; i += 1) {
        const raw = rawSessions[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const item = raw as Record<string, unknown>;
        const id = asPositiveInt(item.id);
        if (id === null || map.has(id)) continue;
        map.set(id, {
            id,
            activity_id: asPositiveInt(item.activity_id) ?? 0,
            session_number: asPositiveInt(item.session_number) ?? 0,
            session_date: asString(item.session_date),
            start_time: asString(item.start_time),
            end_time: asString(item.end_time),
            location: asString(item.location) || null,
        });
    }
    return map;
});

const hydratedStudents = computed<Map<number, ProposalHydratedStudentResponse>>(() => {
    const map = new Map<number, ProposalHydratedStudentResponse>();
    const rawStudents: unknown = detail.value?.hydrated_entities?.students;
    if (!Array.isArray(rawStudents)) return map;
    for (let i = 0; i < rawStudents.length; i += 1) {
        const raw = rawStudents[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const item = raw as Record<string, unknown>;
        const studentId = asPositiveInt(item.student_id);
        if (studentId === null || map.has(studentId)) continue;
        const year =
            typeof item.year === 'number' && Number.isSafeInteger(item.year)
                ? item.year
                : null;
        map.set(studentId, {
            student_id: studentId,
            university_id: asString(item.university_id),
            name: asString(item.name),
            department: asString(item.department),
            year,
        });
    }
    return map;
});

function hydratedActivityTitle(activityId: number | null): string {
    if (activityId === null) return '';
    return hydratedActivities.value.get(activityId)?.title.trim() ?? '';
}

function hydratedActivityLabel(activityId: number | null, includeFallback: boolean): string {
    if (activityId === null) return '';
    const title = hydratedActivityTitle(activityId);
    if (title) return title;
    return includeFallback ? 'Linked activity' : '';
}

function hydratedSessionNumber(sessionId: number | null): number | null {
    if (sessionId === null) return null;
    const number = hydratedSessions.value.get(sessionId)?.session_number ?? 0;
    return number > 0 ? number : null;
}

function hydratedSessionLabel(sessionId: number | null): string {
    if (sessionId === null) return '';
    const number = hydratedSessionNumber(sessionId);
    return number !== null ? `Session ${number}` : 'Session';
}

function hydratedStudentLabel(studentId: number): string {
    const student = hydratedStudents.value.get(studentId);
    if (!student) return 'Student';
    const text = [student.name, student.university_id, student.department]
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
        .join(' · ');
    return text || 'Student';
}

const hydratedGroups = computed<ProposalHydratedGroupResponse[]>(() =>
    parseHydratedGroups(detail.value?.hydrated_entities?.groups),
);

const hydratedEscalations = computed<ProposalHydratedEscalationResponse[]>(() =>
    parseHydratedEscalations(detail.value?.hydrated_entities?.escalations),
);

const hydratedKnowledgeItems = computed<ProposalHydratedKnowledgeResponse[]>(() =>
    parseHydratedKnowledge(detail.value?.hydrated_entities?.knowledge_items),
);

const hydratedOrgMembers = computed<ProposalHydratedOrgMemberResponse[]>(() =>
    parseHydratedOrgMembers(detail.value?.hydrated_entities?.org_members),
);

const hydratedPresets = computed<ProposalHydratedPowerPresetResponse[]>(() =>
    parseHydratedPresets(detail.value?.hydrated_entities?.presets),
);

const hydratedScheduledActions = computed<HydratedScheduledActionResponse[]>(() =>
    parseHydratedScheduledActions(detail.value?.hydrated_entities?.scheduled_actions),
);

function hydratedScheduledActionById(id: string): HydratedScheduledActionResponse | null {
    const trimmed = id.trim();
    if (!trimmed) return null;
    return hydratedScheduledActions.value.find((item) => item.id === trimmed) ?? null;
}

function hydratedGroupName(id: string): string {
    return hydratedGroupNameFor(hydratedGroups.value, id);
}

function hydratedEscalationById(id: number | null): ProposalHydratedEscalationResponse | null {
    if (id === null) return null;
    return hydratedEscalations.value.find((item) => item.id === id) ?? null;
}

function hydratedKnowledgeById(id: number | null): ProposalHydratedKnowledgeResponse | null {
    if (id === null) return null;
    return hydratedKnowledgeItems.value.find((item) => item.id === id) ?? null;
}

function hydratedOrgMemberById(studentId: number | null): ProposalHydratedOrgMemberResponse | null {
    if (studentId === null) return null;
    return hydratedOrgMembers.value.find((item) => item.student_id === studentId) ?? null;
}

function hydratedPresetById(id: string): ProposalHydratedPowerPresetResponse | null {
    if (!id) return null;
    return hydratedPresets.value.find((item) => item.id === id) ?? null;
}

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

function previewIsLong(text: string): boolean {
    return text.length > 180 || text.split('\n').length > 3;
}

function powerChips(powers: string[]): PreviewPowerChip[] {
    const out: PreviewPowerChip[] = [];
    for (const raw of powers) {
        const power = raw.trim();
        if (!power || out.some((chip) => chip.power === power)) continue;
        out.push({ power, label: friendlyPowerLabel(power) });
    }
    return out;
}

function knowledgeLabelForNotice(
    action: Record<string, unknown>,
    title: string,
): { label: string; tone: PreviewBadgeTone } {
    if (action.save_as_knowledge === true) {
        const topic =
            asString(action.knowledge_topic) || title.trim() || 'Announcement';
        return {
            label: `Save to assistant knowledge: On (Topic: ${topic})`,
            tone: 'green',
        };
    }
    return { label: 'Save to assistant knowledge: Off', tone: 'neutral' };
}

const expandedPreviewKeys = ref<Record<string, boolean>>({});

function isPreviewExpanded(key: string): boolean {
    return expandedPreviewKeys.value[key] === true;
}

function togglePreviewExpanded(key: string): void {
    expandedPreviewKeys.value = {
        ...expandedPreviewKeys.value,
        [key]: !expandedPreviewKeys.value[key],
    };
}

function emptyActionCard(key: string, type: string): V3ActionCard {
    return {
        key,
        type,
        title: V3_ACTION_TITLES[type] ?? humanizeKey(type || 'action'),
        innerTitle: '',
        innerLines: [],
        modeLabel: '',
        groups: [],
        groupSummary: '',
        targetChip: '',
        quoteLabel: '',
        quoteText: '',
        studentText: '',
        studentTitle: '',
        rows: [],
        previewLabel: '',
        previewTitle: '',
        previewText: '',
        previewKey: key,
        previewLong: false,
        badges: [],
        presetLabel: '',
        addedPowers: [],
        removedPowers: [],
        directPowers: [],
        expiresLabel: '',
        noteText: '',
        warningText: '',
        warningTone: '',
        inner: null,
        requestReason: '',
        scheduleStep: '',
        scheduleHeader: '',
        scheduleChain: '',
        scheduleDiffOld: '',
        scheduleDiffNew: '',
    };
}

function presetPowerList(presetId: string, explicitPowers: string[]): string[] {
    const preset = hydratedPresetById(presetId);
    if (preset) {
        return preset.effective_powers.length > 0
            ? preset.effective_powers
            : preset.direct_powers;
    }
    return explicitPowers;
}

function describeScheduleTriggerWire(
    trigger: Record<string, unknown> | null,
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
            subject = hydratedSessionLabel(asPositiveInt(trigger.session_id)) || '';
        } else if (anchor === 'activity_start' || anchor === 'activity_end') {
            subject = hydratedActivityTitle(asPositiveInt(trigger.activity_id)) || '';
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

function buildInnerPresidentRequest(
    key: string,
    rawAction: unknown,
): PreviewInnerAction | null {
    if (!rawAction || typeof rawAction !== 'object' || Array.isArray(rawAction)) return null;
    const requested = rawAction as Record<string, unknown>;
    const innerType = asString(requested.type);
    const innerKey = `${key}:inner`;
    const inner: PreviewInnerAction = {
        title: '',
        lines: [],
        groups: [],
        powerChips: [],
        previewLabel: '',
        previewTitle: '',
        previewText: '',
        previewKey: innerKey,
        previewLong: false,
        knowledgeLabel: '',
        knowledgeTone: 'neutral',
        expiresLabel: '',
        scheduleBadge: '',
        newGroupTarget: '',
    };
    if (innerType === 'publish_activity') {
        const activityId = asPositiveInt(requested.activity_id);
        inner.title = `Publish ${hydratedActivityLabel(activityId, true) || 'activity'}`;
        if (requested.create_group === false) inner.lines.push('No activity group');
    } else if (innerType === 'grant_org_member_powers') {
        const presetId = asString(requested.preset_id);
        const preset = hydratedPresetById(presetId);
        const powers = asStringList(requested.powers);
        inner.title = 'Request powers:';
        inner.powerChips = powerChips(presetPowerList(presetId, powers));
        if (preset) inner.lines.push(`Preset: ${preset.label}`);
        else if (presetId) inner.lines.push(`Preset: ${presetId}`);
        inner.expiresLabel = formatExpiryLabel(requested.expires_at);
    } else if (innerType === 'add_org_group_leader') {
        const conversationIds = asStringList(requested.conversation_ids);
        inner.groups = conversationIds.map((id) => hydratedGroupName(id));
        inner.title =
            inner.groups.length > 0
                ? `Request leader access to ${inner.groups.join(', ')}`
                : 'Request leader access';
    } else if (innerType === 'post_group_notice') {
        const conversationIds = asStringList(requested.conversation_ids);
        inner.groups = conversationIds.map((id) => hydratedGroupName(id));
        inner.title =
            inner.groups.length > 0
                ? `Request notice broadcast to ${inner.groups.join(', ')}`
                : 'Request notice broadcast';
        const noticeTitle = asString(requested.title);
        const noticeText = asString(requested.text);
        inner.previewLabel = 'Notice';
        inner.previewTitle = noticeTitle;
        inner.previewText = noticeText;
        inner.previewLong = previewIsLong(noticeText);
        const knowledge = knowledgeLabelForNotice(requested, noticeTitle);
        inner.knowledgeLabel = knowledge.label;
        inner.knowledgeTone = knowledge.tone;
    } else if (innerType === 'schedule_action') {
        const trigger = asRecord(requested.trigger);
        const scheduledAction = asRecord(requested.action);
        const scheduledType = asString(scheduledAction?.type);
        const scheduleTitle = asString(requested.title);
        inner.title =
            scheduledType === 'post_group_notice'
                ? 'Request scheduled notice'
                : 'Request scheduled publish';
        const triggerInfo = describeScheduleTriggerWire(trigger);
        inner.scheduleBadge = triggerInfo.header || triggerInfo.chain;
        if (scheduledType === 'publish_activity') {
            const activityId = asPositiveInt(scheduledAction?.activity_id);
            const target =
                hydratedActivityLabel(activityId, true) || scheduleTitle || 'activity';
            inner.lines.push(`Publish ${target}`);
            if (scheduledAction?.create_group === false) inner.lines.push('No activity group');
        } else if (scheduledType === 'post_group_notice') {
            const conversationIds = asStringList(scheduledAction?.conversation_ids);
            inner.groups = conversationIds.map((id) => hydratedGroupName(id));
            if (scheduledAction?.include_parent_created_group === true) {
                inner.newGroupTarget = '+ New activity group (created on publish)';
            }
            const noticeTitle = asString(scheduledAction?.title);
            const noticeText = asString(scheduledAction?.text);
            inner.previewLabel = 'Notice';
            inner.previewTitle = noticeTitle;
            inner.previewText = noticeText;
            inner.previewLong = previewIsLong(noticeText);
            const knowledge = knowledgeLabelForNotice(scheduledAction ?? {}, noticeTitle);
            inner.knowledgeLabel = knowledge.label;
            inner.knowledgeTone = knowledge.tone;
        } else if (scheduleTitle) {
            inner.lines.push(scheduleTitle);
        }
    }
    return inner;
}

function copyV3PreviewFields(target: V3ActionCard, sourceCard: V3ActionCard): void {
    target.modeLabel = sourceCard.modeLabel;
    target.groups = sourceCard.groups;
    target.groupSummary = sourceCard.groupSummary;
    target.targetChip = sourceCard.targetChip;
    target.quoteLabel = sourceCard.quoteLabel;
    target.quoteText = sourceCard.quoteText;
    target.studentText = sourceCard.studentText;
    target.studentTitle = sourceCard.studentTitle;
    target.rows = sourceCard.rows;
    target.previewLabel = sourceCard.previewLabel;
    target.previewTitle = sourceCard.previewTitle;
    target.previewText = sourceCard.previewText;
    target.previewKey = sourceCard.previewKey;
    target.previewLong = sourceCard.previewLong;
    target.badges = sourceCard.badges;
    target.presetLabel = sourceCard.presetLabel;
    target.addedPowers = sourceCard.addedPowers;
    target.removedPowers = sourceCard.removedPowers;
    target.directPowers = sourceCard.directPowers;
    target.expiresLabel = sourceCard.expiresLabel;
    target.noteText = sourceCard.noteText;
    target.warningText = sourceCard.warningText;
    target.warningTone = sourceCard.warningTone;
    target.inner = sourceCard.inner;
    target.requestReason = sourceCard.requestReason;
}

function scheduleTargetTitle(hydrated: HydratedScheduledActionResponse | null): string {
    if (hydrated) return hydrated.title;
    return 'Scheduled action';
}

function scheduleCurrentTimeLabel(hydrated: HydratedScheduledActionResponse | null): string {
    if (!hydrated) return '';
    if (hydrated.run_at_local_label && hydrated.run_at_local_label.trim()) {
        return hydrated.run_at_local_label.trim();
    }
    const formatted = formatShanghaiScheduleLabel(hydrated.run_at);
    if (formatted) return formatted;
    if (hydrated.trigger_type === 'after_schedule') return 'After previous step';
    return 'Not scheduled yet';
}

function managementNewTimeLabel(action: Record<string, unknown>): string {
    const trigger = asRecord(action.trigger);
    if (trigger) {
        const info = describeScheduleTriggerWire(trigger);
        return info.header || info.chain;
    }
    if (typeof action.delay_minutes === 'number' && Number.isFinite(action.delay_minutes)) {
        return formatWaitingDelayLabel(action.delay_minutes);
    }
    return '';
}

function applyNoticePreview(
    card: V3ActionCard,
    action: Record<string, unknown>,
): boolean {
    const updatedTitle = asString(action.updated_notice_title);
    const updatedText = asString(action.updated_notice_text);
    if (!updatedTitle && !updatedText) return false;
    card.previewLabel = 'Updated notice';
    card.previewTitle = updatedTitle;
    card.previewText = updatedText;
    card.previewLong = previewIsLong(updatedText);
    return true;
}

function buildScheduleActionCard(
    action: Record<string, unknown>,
    key: string,
    index: number,
    depth: number,
): V3ActionCard {
    const innerRaw = asRecord(action.action);
    const innerType = asString(innerRaw?.type);
    const scheduleTitle = asString(action.title);
    const card = emptyActionCard(key, 'schedule_action');
    card.title = scheduleTitle || 'Schedule action';

    const scheduleActions = actions.value.filter(
        (item) => item && asString(item.type) === 'schedule_action',
    );
    const totalSteps = scheduleActions.length;
    const stepIndex = scheduleActions.findIndex((item) => item === action);
    const stepNumber = stepIndex >= 0 ? stepIndex + 1 : index + 1;
    card.scheduleStep = totalSteps > 1 ? `Step ${stepNumber} of ${totalSteps}` : 'Scheduled action';

    if (innerRaw && depth === 0) {
        if (
            V3_ACTION_TYPES.has(innerType) &&
            innerType !== 'schedule_action' &&
            !SCHEDULE_MANAGEMENT_TYPES.has(innerType)
        ) {
            const innerCard = buildV3ActionCardForAction(
                innerRaw,
                `${key}-inner`,
                index,
                depth + 1,
            );
            if (innerCard) {
                card.innerTitle = innerCard.title;
                copyV3PreviewFields(card, innerCard);
            }
        } else if (innerType === 'create_attendance_window') {
            const window = buildWindowDetail(innerRaw, `${key}-inner-window`);
            card.innerTitle = 'Create attendance window';
            card.innerLines = window
                ? [
                      [window.modeLabel, window.timeLabel].filter(Boolean).join(' · '),
                      window.context,
                  ].filter((line) => line.length > 0)
                : [];
        } else if (innerType === 'assign_session_volunteers') {
            card.innerTitle = 'Assign session volunteers';
            card.innerLines = volunteerTextsForAction(innerRaw);
        } else {
            const row = innerRaw ? buildOtherActionRow(innerRaw, `${key}-inner`) : null;
            if (row) {
                card.innerTitle = row.title;
                card.innerLines = row.lines;
            } else if (innerRaw) {
                card.innerTitle =
                    V3_ACTION_TITLES[innerType] ?? humanizeKey(innerType || 'action');
            }
        }
    }

    const trigger = asRecord(action.trigger);
    const triggerType = asString(trigger?.type);
    if (triggerType === 'after_schedule') {
        const dependsRef = asString(trigger?.depends_on_ref);
        const parentIndex = actions.value.findIndex(
            (candidate, candidateIndex) =>
                candidateIndex < index &&
                candidate &&
                asString(candidate.step_ref) === dependsRef,
        );
        const parentAction = parentIndex >= 0 ? actions.value[parentIndex] : null;
        const parentInner = asRecord(parentAction?.action);
        const parentTitle =
            asString(parentAction?.title) ||
            (parentInner
                ? V3_ACTION_TITLES[asString(parentInner.type)] ??
                  humanizeKey(asString(parentInner.type) || 'action')
                : '') ||
            'previous step';
        const parentStep = parentIndex >= 0 ? parentIndex + 1 : Math.max(1, stepNumber - 1);
        const delay =
            typeof trigger?.delay_minutes === 'number' && Number.isFinite(trigger.delay_minutes)
                ? Math.max(0, Math.trunc(trigger.delay_minutes))
                : 0;
        card.scheduleChain =
            delay > 0
                ? `+${delay} min after Step ${parentStep}: ${parentTitle}`
                : `After Step ${parentStep}: ${parentTitle}`;
    } else {
        const info = describeScheduleTriggerWire(trigger);
        card.scheduleHeader = info.header;
        card.scheduleChain = info.chain;
    }
    return card;
}

function buildScheduleManagementCard(
    action: Record<string, unknown>,
    key: string,
    type: string,
): V3ActionCard {
    const card = emptyActionCard(key, type);
    const targetId = asString(action.scheduled_action_id);
    const hydrated = hydratedScheduledActionById(targetId);
    const targetTitle = scheduleTargetTitle(hydrated);
    const oldLabel = scheduleCurrentTimeLabel(hydrated);
    const newLabel = managementNewTimeLabel(action);
    const hasTimeChange = Boolean(newLabel) && newLabel !== oldLabel;

    if (type === 'reschedule_scheduled_action') {
        card.title = `Reschedule ${targetTitle}`;
        card.rows.push({ key: `${key}-action`, label: 'Action', value: targetTitle });
        if (oldLabel || newLabel) {
            card.scheduleDiffOld = oldLabel || 'Not scheduled yet';
            card.scheduleDiffNew = newLabel || 'Unchanged';
        }
        if (hasTimeChange) {
            card.badges.push({ key: `${key}-kind`, label: 'Rescheduled', tone: 'blue' });
        } else if (oldLabel) {
            card.rows.push({
                key: `${key}-time`,
                label: 'Scheduled time',
                value: oldLabel,
            });
        }
        applyNoticePreview(card, action);
        return card;
    }

    if (type === 'cancel_scheduled_action') {
        card.title = `Cancel ${targetTitle}`;
        card.rows.push({ key: `${key}-action`, label: 'Action', value: targetTitle });
        if (oldLabel) {
            card.rows.push({
                key: `${key}-time`,
                label: 'Scheduled time',
                value: oldLabel,
            });
        }
        if (hydrated?.pause_reason) {
            card.rows.push({
                key: `${key}-paused`,
                label: 'Paused because',
                value: pauseReasonCopy(hydrated.pause_reason),
            });
        }
        card.badges.push({
            key: `${key}-cascade`,
            label: 'Waiting steps cancel too',
            tone: 'amber',
        });
        card.warningText = 'Waiting chained steps will also cancel.';
        card.warningTone = 'amber';
        return card;
    }

    card.title = `Resume ${targetTitle}`;
    card.rows.push({ key: `${key}-action`, label: 'Action', value: targetTitle });
    if (hydrated?.pause_reason) {
        card.rows.push({
            key: `${key}-paused`,
            label: 'Paused because',
            value: pauseReasonCopy(hydrated.pause_reason),
        });
    }
    if (hasTimeChange) {
        card.scheduleDiffOld = oldLabel || 'Not scheduled yet';
        card.scheduleDiffNew = newLabel;
    } else if (oldLabel) {
        card.rows.push({
            key: `${key}-time`,
            label: 'Scheduled time',
            value: oldLabel,
        });
    }
    applyNoticePreview(card, action);
    card.badges.push({
        key: `${key}-refresh`,
        label: 'Refreshes activity version',
        tone: 'blue',
    });
    card.noteText = 'Refreshes the activity snapshot and notice facts when resumed.';
    return card;
}

function buildV3ActionCardForAction(
    action: Record<string, unknown>,
    key: string,
    index: number,
    depth = 0,
): V3ActionCard | null {
    const type = asString(action.type);
    if (!V3_ACTION_TYPES.has(type)) return null;
    if (type === 'schedule_action') {
        return buildScheduleActionCard(action, key, index, depth);
    }
    if (SCHEDULE_MANAGEMENT_TYPES.has(type)) {
        return buildScheduleManagementCard(action, key, type);
    }
    const card = emptyActionCard(key, type);
        if (type === 'post_group_notice') {
            const conversationIds = asStringList(action.conversation_ids);
            card.groups = conversationIds.map((id) => hydratedGroupName(id));
            if (action.include_parent_created_group === true) {
                card.targetChip = '+ New activity group (created on publish)';
            }
            const resolved = conversationIds
                .map((id) => findHydratedGroup(hydratedGroups.value, id))
                .filter((item): item is ProposalHydratedGroupResponse => item !== null);
            const counts = resolved
                .map((item) => item.member_count)
                .filter((count): count is number => typeof count === 'number');
            if (counts.length > 0) {
                const total = counts.reduce((sum, count) => sum + count, 0);
                card.groupSummary = `${conversationIds.length} group${
                    conversationIds.length === 1 ? '' : 's'
                } · ~${total} member${total === 1 ? '' : 's'}`;
            }
            const noticeTitle = asString(action.title);
            const noticeText = asString(action.text);
            card.previewLabel = 'Notice';
            card.previewTitle = noticeTitle;
            card.previewText = noticeText;
            card.previewLong = previewIsLong(noticeText);
            const knowledge = knowledgeLabelForNotice(action, noticeTitle);
            card.badges.push({
                key: `${key}-knowledge`,
                label: knowledge.label,
                tone: knowledge.tone,
            });
    return card;
        }
        if (type === 'answer_group_escalation') {
            const groupId = asString(action.group_id);
            if (groupId) card.groups = [hydratedGroupName(groupId)];
            const escalation = hydratedEscalationById(asPositiveInt(action.escalation_id));
            const topic = escalation?.topic ?? '';
            card.quoteLabel = topic ? `Question · ${topic}` : 'Question';
            card.quoteText =
                escalation?.summary ||
                topic ||
                'Question';
            const replyText = asString(action.reply_text);
            card.previewLabel = 'Proposed reply';
            card.previewText = replyText;
            card.previewLong = previewIsLong(replyText);
            const postReply = action.post_reply_to_group !== false;
            const saveKnowledge = action.save_to_knowledge !== false;
            card.badges.push({
                key: `${key}-post`,
                label: postReply ? 'Post in group' : 'No group post',
                tone: postReply ? 'blue' : 'neutral',
            });
            card.badges.push({
                key: `${key}-kb`,
                label: saveKnowledge ? 'Save to knowledge' : 'Knowledge off',
                tone: saveKnowledge ? 'green' : 'neutral',
            });
    return card;
        }
        if (type === 'resolve_group_conflict') {
            const groupId = asString(action.group_id);
            if (groupId) card.groups = [hydratedGroupName(groupId)];
            const conflict = hydratedEscalationById(asPositiveInt(action.conflict_id));
            const topic = conflict?.topic ?? '';
            card.quoteLabel = topic ? `Conflict · ${topic}` : 'Conflict';
            card.quoteText =
                conflict?.summary ||
                topic ||
                'Conflict';
            const resolutionAction = asString(action.resolution_action);
            card.rows.push({
                key: `${key}-resolution`,
                label: 'Resolution',
                value:
                    resolutionAction === 'choose_item'
                        ? 'Keep the selected leader answer'
                        : 'Confirm official activity info',
            });
            const clarification = asString(action.clarification_text);
            if (clarification) {
                card.previewLabel = 'Clarification';
                card.previewText = clarification;
                card.previewLong = previewIsLong(clarification);
            }
            if (action.post_clarification_to_group === true) {
                card.badges.push({
                    key: `${key}-post`,
                    label: 'Post clarification to group',
                    tone: 'blue',
                });
            }
    return card;
        }
        if (type === 'dismiss_group_escalation') {
            const groupId = asString(action.group_id);
            if (groupId) card.groups = [hydratedGroupName(groupId)];
            const escalation = hydratedEscalationById(asPositiveInt(action.escalation_id));
            const topic = escalation?.topic ?? '';
            card.quoteLabel =
                escalation?.kind === 'conflict'
                    ? topic
                        ? `Conflict · ${topic}`
                        : 'Conflict'
                    : topic
                      ? `Question · ${topic}`
                      : 'Question';
            card.quoteText =
                escalation?.summary ||
                topic ||
                'Question';
    return card;
        }
        if (type === 'add_group_knowledge') {
            const groupIds = asStringList(action.group_ids);
            card.groups = groupIds.map((id) => hydratedGroupName(id));
            const topic = asString(action.topic);
            if (topic) {
                card.rows.push({ key: `${key}-topic`, label: 'Topic', value: topic });
            }
            if (asString(action.status) === 'pending') {
                card.badges.push({
                    key: `${key}-status`,
                    label: 'Pending confirmation',
                    tone: 'amber',
                });
            }
            const activityId = asPositiveInt(action.activity_id);
            if (activityId !== null) {
                card.rows.push({
                    key: `${key}-activity`,
                    label: 'Activity',
                    value: hydratedActivityLabel(activityId, true),
                });
            }
            const statement = asString(action.statement);
            card.previewLabel = 'Statement';
            card.previewText = statement;
            card.previewLong = previewIsLong(statement);
    return card;
        }
        if (type === 'update_group_knowledge') {
            const groupId = asString(action.group_id);
            if (groupId) card.groups = [hydratedGroupName(groupId)];
            const itemId = asPositiveInt(action.item_id);
            const existing = hydratedKnowledgeById(itemId);
            if ('topic' in action) {
                const topic = asString(action.topic);
                if (topic) {
                    card.rows.push({ key: `${key}-topic`, label: 'Topic', value: topic });
                }
            } else if (existing?.topic) {
                card.rows.push({
                    key: `${key}-topic`,
                    label: 'Topic',
                    value: existing.topic,
                });
            }
            const statement =
                'statement' in action
                    ? asString(action.statement)
                    : (existing?.statement ?? '');
            if (statement) {
                card.previewLabel = 'Statement';
                card.previewText = statement;
                card.previewLong = previewIsLong(statement);
            }
            if ('status' in action) {
                const status = asString(action.status);
                if (status) {
                    card.rows.push({
                        key: `${key}-status`,
                        label: 'Status',
                        value: status === 'pending' ? 'Pending' : 'Answer',
                    });
                }
            }
            if ('activity_id' in action) {
                const activityId = asPositiveInt(action.activity_id);
                card.rows.push({
                    key: `${key}-activity`,
                    label: 'Activity',
                    value:
                        action.activity_id === null
                            ? 'Cleared'
                            : hydratedActivityLabel(activityId, true) || 'None',
                });
            }
    return card;
        }
        if (type === 'remove_group_knowledge') {
            const groupId = asString(action.group_id);
            if (groupId) card.groups = [hydratedGroupName(groupId)];
            const itemId = asPositiveInt(action.item_id);
            const existing = hydratedKnowledgeById(itemId);
            const topic = existing?.topic || (itemId !== null ? `#${itemId}` : 'Knowledge item');
            card.rows.push({
                key: `${key}-remove`,
                label: 'Item',
                value: `Remove item: ${topic}`,
            });
    return card;
        }
        if (type === 'add_org_member') {
            const studentId = asPositiveInt(action.student_id);
            if (studentId !== null) card.studentText = hydratedStudentLabel(studentId);
            card.studentTitle = asString(action.display_title);
            const presetId = asString(action.preset_id);
            const preset = hydratedPresetById(presetId);
            const explicitPowers = asStringList(action.powers);
            const targetPowers = presetPowerList(presetId, explicitPowers);
            if (preset) card.presetLabel = preset.label;
            else if (presetId) card.presetLabel = presetId;
            card.directPowers = powerChips(targetPowers);
            if (!card.presetLabel && card.directPowers.length === 0) {
                card.badges.push({
                    key: `${key}-member`,
                    label: 'Member · No extra powers',
                    tone: 'neutral',
                });
            }
            card.expiresLabel = formatExpiryLabel(action.expires_at);
    return card;
        }
        if (type === 'update_org_member_powers') {
            const studentId = asPositiveInt(action.student_id);
            if (studentId !== null) card.studentText = hydratedStudentLabel(studentId);
            const mode = normalizePowerMode(action.mode);
            const baselineMember = hydratedOrgMemberById(studentId);
            const diff = computePowerDiff({
                mode,
                presetId: action.preset_id,
                powers: action.powers,
                presets: hydratedPresets.value,
                baseline: baselineMember
                    ? {
                          directPowers: baselineMember.direct_powers,
                          effectivePowers: baselineMember.effective_powers,
                      }
                    : null,
            });
            card.modeLabel = diff.modeLabel;
            card.presetLabel = diff.presetLabel;
            card.addedPowers = diff.hasBaseline ? powerChips(diff.added) : [];
            card.removedPowers = powerChips(diff.removed);
            card.directPowers = powerChips(diff.direct);
            if (
                diff.hasBaseline &&
                card.addedPowers.length === 0 &&
                card.removedPowers.length === 0
            ) {
                card.badges.push({
                    key: `${key}-nochange`,
                    label: 'No power changes',
                    tone: 'neutral',
                });
            }
            card.expiresLabel = formatExpiryLabel(action.expires_at);
    return card;
        }
        if (type === 'update_org_member_title') {
            const studentId = asPositiveInt(action.student_id);
            if (studentId !== null) card.studentText = hydratedStudentLabel(studentId);
            const title = asString(action.display_title);
            card.rows.push({
                key: `${key}-title`,
                label: 'Title',
                value: title || 'Cleared',
            });
    return card;
        }
        if (type === 'remove_org_member') {
            const studentId = asPositiveInt(action.student_id);
            if (studentId !== null) card.studentText = hydratedStudentLabel(studentId);
            card.warningText = 'Revokes org membership and all delegated powers';
            card.warningTone = 'amber';
    return card;
        }
        if (type === 'assign_acting_president') {
            const studentId = asPositiveInt(action.student_id);
            if (studentId !== null) card.studentText = hydratedStudentLabel(studentId);
            card.warningText = 'Grants all current and future operational organization powers';
            card.warningTone = 'amber';
    return card;
        }
        if (type === 'revoke_acting_president') {
            const studentId = asPositiveInt(action.student_id);
            if (studentId !== null) card.studentText = hydratedStudentLabel(studentId);
            card.warningText = 'Revokes temporary acting president access';
            card.warningTone = 'amber';
    return card;
        }
        if (type === 'add_org_group_leader') {
            const studentId = asPositiveInt(action.student_id);
            if (studentId !== null) card.studentText = hydratedStudentLabel(studentId);
            card.groups = asStringList(action.conversation_ids).map((id) =>
                hydratedGroupName(id),
            );
            card.noteText = 'Add/promote as Messaging group leader';
    return card;
        }
        if (type === 'submit_president_request') {
            card.title = 'Send request to Organization President';
            card.requestReason = asString(action.reason);
            card.inner = buildInnerPresidentRequest(key, action.requested_action);
    return card;
        }
    return card;
}

const launchView = computed<LaunchCardView | null>(() => buildLaunchCardView(detail.value));
const isRichLaunchCard = computed(() => Boolean(launchView.value?.isRichLaunchCard));
const launchState = ref<LaunchCardState>(createLaunchState(launchView.value));
const stepExpandedOverrides = ref<Record<string, boolean>>({});
const proposalIdentity = computed(() =>
    detail.value ? `${detail.value.proposal_id}:${detail.value.revision}` : '',
);
watch(proposalIdentity, () => {
    launchState.value = createLaunchState(launchView.value);
    stepExpandedOverrides.value = {};
    expandedPreviewKeys.value = {};
});

const allowedVariantSet = computed<Set<ProposalVariant>>(
    () =>
        new Set<ProposalVariant>(
            Array.isArray(detail.value?.allowed_variants) ? detail.value!.allowed_variants : [],
        ),
);
const isLaunchHandoff = computed(
    () =>
        Boolean(
            launchView.value?.isCreateBundle &&
                launchView.value?.hasNotice &&
                allowedVariantSet.value.has('execute') &&
                !allowedVariantSet.value.has('publish'),
        ),
);
const canToggleLaunch = computed(() => actionable.value && !isLaunchHandoff.value);
const launchLockNote = computed(() =>
    isLaunchHandoff.value
        ? 'Notice preview is read-only — publishing and announcements need Organization President approval.'
        : '',
);
const summaryBadgeLabel = computed(() => {
    if (launchView.value?.badgeLabel) return launchView.value.badgeLabel;
    if (isMultiStepCard.value) return 'Multi-Step Bundle';
    return '';
});
const announcementPillText = computed(() =>
    announcementPillLabel(launchView.value, launchState.value),
);

function isLaunchSectionExpanded(key: LaunchSectionKey): boolean {
    const override = launchState.value.expandedSections[key];
    if (typeof override === 'boolean') return override;
    return defaultSectionExpanded(launchView.value, key);
}

function toggleLaunchSection(key: LaunchSectionKey): void {
    const next = !isLaunchSectionExpanded(key);
    launchState.value = {
        ...launchState.value,
        expandedSections: { ...launchState.value.expandedSections, [key]: next },
    };
}

function toggleSendNotice(): void {
    if (!canToggleLaunch.value) return;
    launchState.value = {
        ...launchState.value,
        sendNotice: !launchState.value.sendNotice,
    };
}

function toggleNoticeGroup(conversationId: string): void {
    if (!canToggleLaunch.value || !launchState.value.sendNotice) return;
    const id = conversationId.trim();
    if (!id) return;
    const selected = launchState.value.selectedNoticeIds.includes(id)
        ? launchState.value.selectedNoticeIds.filter((item) => item !== id)
        : [...launchState.value.selectedNoticeIds, id];
    launchState.value = { ...launchState.value, selectedNoticeIds: selected };
}

function setNoticeFilter(filter: NoticeGroupFilter): void {
    launchState.value = { ...launchState.value, noticeFilter: filter };
}

function toggleSaveKnowledge(): void {
    if (
        !canToggleLaunch.value ||
        !launchNoticeEffectiveSend(launchView.value, launchState.value)
    ) {
        return;
    }
    launchState.value = {
        ...launchState.value,
        saveAsKnowledge: !launchState.value.saveAsKnowledge,
    };
}

function toggleCreateGroup(): void {
    if (!canToggleLaunch.value) return;
    launchState.value = { ...launchState.value, createGroup: !launchState.value.createGroup };
}

function togglePublishChildren(): void {
    if (!canToggleLaunch.value) return;
    launchState.value = {
        ...launchState.value,
        publishChildren: !launchState.value.publishChildren,
    };
}

function toggleNoticePreview(): void {
    launchState.value = {
        ...launchState.value,
        noticePreviewExpanded: !launchState.value.noticePreviewExpanded,
    };
}

const v3ActionCards = computed<V3ActionCard[]>(() => {
    const out: V3ActionCard[] = [];
    const list = actions.value;
    for (let index = 0; index < list.length; index += 1) {
        const action = list[index];
        if (!action) continue;
        const type = asString(action.type);
        if (!V3_ACTION_TYPES.has(type)) continue;
        const key = `v3-${type}-${index}`;
        const card = buildV3ActionCardForAction(action, key, index);
        if (card) out.push(card);
    }
    return out;
});

const isMultiStepCard = computed(() => {
    const scheduleCount = actions.value.filter(
        (action) => action && asString(action.type) === 'schedule_action',
    ).length;
    return scheduleCount >= 3 || v3ActionCards.value.length >= 3;
});
const multiStepTitle = computed(() => {
    const count = v3ActionCards.value.length;
    const scheduleCount = actions.value.filter(
        (action) => action && asString(action.type) === 'schedule_action',
    ).length;
    return scheduleCount > 1 ? `${count} scheduled steps` : `${count} steps`;
});

function isStepExpanded(key: string, index: number): boolean {
    const override = stepExpandedOverrides.value[key];
    if (typeof override === 'boolean') return override;
    return index < 2;
}

function toggleStep(key: string, index: number): void {
    stepExpandedOverrides.value = {
        ...stepExpandedOverrides.value,
        [key]: !isStepExpanded(key, index),
    };
}

const allStepsExpanded = computed(() =>
    v3ActionCards.value.every((card, index) => isStepExpanded(card.key, index)),
);

function toggleAllSteps(): void {
    const expand = !allStepsExpanded.value;
    const next: Record<string, boolean> = { ...stepExpandedOverrides.value };
    for (const card of v3ActionCards.value) {
        next[card.key] = expand;
    }
    stepExpandedOverrides.value = next;
}

const createAction = computed<Record<string, unknown> | null>(() => {
    for (const action of actions.value) {
        if (action && action.type === 'create_activity_bundle') return action;
    }
    return null;
});

const overrideSet = computed(() => {
    const action = createAction.value;
    if (!action) return new Set<string>();
    return new Set<string>([
        ...asStringList(action.overridden_fields),
        ...asStringList(action.highlighted_fields),
    ]);
});

const bundleRows = computed<DetailRow[]>(() => {
    const action = createAction.value;
    if (!action) return [];
    const rows: DetailRow[] = [];
    const add = (key: string, label: string, value: string, overrideKey = key) => {
        if (!value) return;
        rows.push({
            key,
            label,
            value,
            override: overrideSet.value.has(overrideKey),
        });
    };
    const title = asString(action.title);
    const activityType =
        asString(action.activity_type) ||
        asString(action.activityType) ||
        asString(
            (action.activity as Record<string, unknown> | null | undefined)?.type,
        );
    const category = asString(action.category);
    const entryMode = formatEntryMode(action.entry_mode ?? action.entryMode);
    const maxParticipants = asPositiveInt(action.max_participants);
    const hasWaitlist = action.has_waitlist === true;
    const waitlistMax = asPositiveInt(action.waitlist_max);
    const registrationOpen = asString(action.registration_open);
    const registrationClose = asString(action.registration_close);
    const platform = formatPlatform(action.required_platform_for_competition);
    const reviewers = asStringList(action.reviewer_emails);
    const description = asString(action.description);

    add('title', 'Title', title);
    const typeCategory = [formatActivityType(activityType), category]
        .filter((part) => part.length > 0)
        .join(' · ');
    add(
        'type',
        'Type & category',
        typeCategory,
        overrideSet.value.has('type') ? 'type' : 'type',
    );
    add('entry_mode', 'Entry mode', entryMode);
    if (maxParticipants !== null) {
        let capacity = `${maxParticipants} seats`;
        if (hasWaitlist) {
            capacity += waitlistMax ? ` · Waitlist up to ${waitlistMax}` : ' · Waitlist';
        }
        add('max_participants', 'Capacity', capacity);
    } else if (hasWaitlist) {
        add('max_participants', 'Capacity', 'Unlimited · Waitlist');
    }
    if (registrationOpen || registrationClose) {
        const openLabel = registrationOpen ? formatLocalDateTime(registrationOpen) : '';
        const closeLabel = registrationClose ? formatLocalDateTime(registrationClose) : '';
        const value = openLabel && closeLabel
            ? `${openLabel} – ${closeLabel}`
            : openLabel || closeLabel;
        add('registration_window', 'Registration window', value);
    }
    if (platform) add('required_platform_for_competition', 'Competition platform', platform);
    if (reviewers.length > 0) add('reviewer_emails', 'Reviewers', reviewers.join(', '));
    if (action.requires_approval === true) {
        add('requires_approval', 'Approval required', 'Yes — reviewers approve registrations');
    }
    if (description) add('description', 'Description', description);
    return rows;
});

const priorityBadges = computed<Array<{ key: string; label: string; override: boolean }>>(() => {
    const action = createAction.value;
    if (!action) return [];
    const out: Array<{ key: string; label: string; override: boolean }> = [];
    const departments = asStringList(action.priority_departments);
    const levels = asStringList(action.priority_academic_levels);
    const deptOverride = overrideSet.value.has('priority_departments');
    const levelOverride = overrideSet.value.has('priority_academic_levels');
    for (const department of departments) {
        out.push({ key: `dept-${department}`, label: department, override: deptOverride });
    }
    for (const level of levels) {
        out.push({ key: `level-${level}`, label: humanizeKey(level.toLowerCase()), override: levelOverride });
    }
    return out;
});

const questionnaire = computed<QuestionPreview[]>(() => {
    const action = createAction.value;
    if (!action) return [];
    const schema = action.questionnaire_schema;
    const rawQuestions: unknown[] = Array.isArray(action.questionnaire_questions)
        ? (action.questionnaire_questions as unknown[])
        : schema &&
            typeof schema === 'object' &&
            !Array.isArray(schema) &&
            Array.isArray((schema as Record<string, unknown>).questions)
          ? ((schema as Record<string, unknown>).questions as unknown[])
          : [];
    const out: QuestionPreview[] = [];
    for (let i = 0; i < rawQuestions.length; i += 1) {
        const raw = rawQuestions[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const item = raw as Record<string, unknown>;
        out.push({
            key: `q-${asString(item.id) || i}`,
            label: asString(item.label) || `Question ${i + 1}`,
            typeLabel: questionTypeLabel(item.type),
            required: item.required === true,
            options: asStringList(item.options),
        });
    }
    return out;
});

const sessionRows = computed<SessionRow[]>(() => {
    const action = createAction.value;
    if (!action || !Array.isArray(action.sessions)) return [];
    const out: SessionRow[] = [];
    const sessions = action.sessions as unknown[];
    const override = overrideSet.value.has('sessions');
    for (let i = 0; i < sessions.length; i += 1) {
        const raw = sessions[i];
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
        const session = raw as Record<string, unknown>;
        const start = asString(session.start_time);
        const end = asString(session.end_time);
        const dateValue = asString(session.session_date);
        out.push({
            key: `session-${i}`,
            index: i + 1,
            date: dateValue ? formatSessionDate(dateValue) : '',
            time: formatTimeRange(start, end),
            location: asString(session.location) || 'Location to be announced',
            override: override || overrideSet.value.has(`sessions.${i}`),
        });
    }
    return out;
});

const createGroupLabel = computed(() => {
    const action = createAction.value;
    if (!action) return '';
    return action.create_group === false ? 'No activity group' : 'Creates activity group';
});

function buildWindowDetail(
    action: Record<string, unknown>,
    key: string,
): WindowDetail {
    const rawMode = asString(action.attendance_mode).toUpperCase();
    const modeLabel =
        rawMode === 'VOLUNTEER'
            ? 'Volunteer QR'
            : rawMode === 'STATIC_QR'
              ? 'Static QR'
              : rawMode || 'Attendance window';
    const modeKind: WindowDetail['modeKind'] =
        rawMode === 'VOLUNTEER' ? 'volunteer' : rawMode === 'STATIC_QR' ? 'static' : 'other';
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
    if (activityId !== null) {
        contextParts.push(hydratedActivityLabel(activityId, true));
    }
    if (sessionId !== null) {
        contextParts.push(hydratedSessionLabel(sessionId));
    }
    return {
        key,
        modeLabel,
        modeKind,
        timeLabel,
        context: contextParts.join(' · '),
    };
}

const windowDetails = computed<WindowDetail[]>(() => {
    const out: WindowDetail[] = [];
    for (const action of actions.value) {
        if (!action || action.type !== 'create_attendance_window') continue;
        out.push(buildWindowDetail(action, `window-${out.length}`));
    }
    return out;
});

function volunteerTextsForAction(action: Record<string, unknown>): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const studentIds: number[] = Array.isArray(action.student_ids)
        ? action.student_ids
              .map((value) => asPositiveInt(value))
              .filter((id): id is number => id !== null)
        : [];
    for (const studentId of studentIds) {
        const text = hydratedStudentLabel(studentId);
        if (!text || seen.has(text)) continue;
        seen.add(text);
        out.push(text);
    }
    return out;
}

const volunteerRows = computed<VolunteerRow[]>(() => {
    const out: VolunteerRow[] = [];
    const seen = new Set<string>();
    for (const action of actions.value) {
        if (!action || action.type !== 'assign_session_volunteers') continue;
        for (const text of volunteerTextsForAction(action)) {
            if (!text || seen.has(text)) continue;
            seen.add(text);
            out.push({ key: `volunteer-${out.length}`, text });
        }
    }
    return out;
});

function buildOtherActionRow(
    action: Record<string, unknown>,
    key: string,
): ActionRow | null {
    const type = asString(action.type);
    if (
        type === 'create_activity_bundle' ||
        type === 'create_attendance_window' ||
        type === 'assign_session_volunteers' ||
        V3_ACTION_TYPES.has(type)
    ) {
        return null;
    }
    if (type === 'update_activity') {
        const patch =
            action.patch &&
            typeof action.patch === 'object' &&
            !Array.isArray(action.patch)
                ? (action.patch as Record<string, unknown>)
                : {};
        const lines: string[] = [];
        const keys = Object.keys(patch);
        for (const key of keys) {
            const value = formatFieldValue(patch[key]);
            lines.push(`${humanizeKey(key)}: ${value || 'None'}`);
        }
        const activityId = asPositiveInt(action.activity_id);
        const activityTitle = hydratedActivityTitle(activityId);
        return {
            key,
            title: activityTitle ? `Edit ${activityTitle}` : 'Edit activity',
            lines: lines.length > 0 ? lines : ['No field changes listed'],
            override: false,
        };
    }
    if (type === 'add_session' || type === 'update_session') {
        const raw =
            action.session &&
            typeof action.session === 'object' &&
            !Array.isArray(action.session)
                ? (action.session as Record<string, unknown>)
                : action.patch && typeof action.patch === 'object'
                  ? (action.patch as Record<string, unknown>)
                  : {};
        const dateValue = asString(raw.session_date);
        const start = asString(raw.start_time);
        const end = asString(raw.end_time);
        const location = asString(raw.location);
        const lines: string[] = [];
        if (dateValue) lines.push(formatSessionDate(dateValue));
        const range = formatTimeRange(start, end);
        if (range) lines.push(range);
        if (location) lines.push(location);
        const activityId = asPositiveInt(action.activity_id);
        const sessionId = asPositiveInt(action.session_id);
        const activityTitle = hydratedActivityTitle(activityId);
        const sessionNumber = hydratedSessionNumber(sessionId);
        const title =
            type === 'add_session'
                ? activityTitle
                    ? `Add session to ${activityTitle}`
                    : 'Add session'
                : sessionNumber !== null
                  ? `Update Session ${sessionNumber}`
                  : 'Update session';
        return {
            key,
            title,
            lines: lines.length > 0 ? lines : ['Session details updated'],
            override: true,
        };
    }
    if (type === 'delete_session') {
        const sessionId = asPositiveInt(action.session_id);
        return {
            key,
            title: 'Remove session',
            lines: [sessionId ? hydratedSessionLabel(sessionId) : 'Session removal'],
            override: false,
        };
    }
    if (type === 'publish_activity') {
        const activityId = asPositiveInt(action.activity_id);
        const activityTitle = hydratedActivityTitle(activityId);
        return {
            key,
            title: 'Publish activity',
            lines: [
                activityTitle || 'Activity to publish',
                action.create_group === false ? 'No activity group' : 'Creates activity group',
            ],
            override: false,
        };
    }
    if (
        type === 'extend_attendance_window' ||
        type === 'activate_attendance_window' ||
        type === 'deactivate_attendance_window'
    ) {
        const activityId = asPositiveInt(action.activity_id);
        const activityTitle = hydratedActivityTitle(activityId);
        const minutes = asPositiveInt(action.additional_minutes);
        const isExtend = type === 'extend_attendance_window';
        return {
            key,
            title: isExtend
                ? 'Extend attendance window'
                : type === 'activate_attendance_window'
                  ? 'Activate attendance window'
                  : 'Deactivate attendance window',
            lines: [
                activityTitle,
                'Attendance window',
                isExtend && minutes ? `+${minutes} minutes` : '',
            ].filter((line) => line.length > 0),
            override: false,
        };
    }
    if (type === 'remove_session_volunteer') {
        const activityId = asPositiveInt(action.activity_id);
        const sessionId = asPositiveInt(action.session_id);
        const studentId = asPositiveInt(action.student_id);
        const contextParts: string[] = [];
        const activityTitle = hydratedActivityTitle(activityId);
        if (activityTitle) contextParts.push(activityTitle);
        if (sessionId !== null) contextParts.push(hydratedSessionLabel(sessionId));
        return {
            key,
            title: 'Remove session volunteer',
            lines: [
                studentId !== null ? hydratedStudentLabel(studentId) : 'Volunteer',
                contextParts.join(' · '),
            ].filter((line) => line.length > 0),
            override: false,
        };
    }
    return {
        key,
        title: humanizeKey(type || 'action'),
        lines: [],
        override: false,
    };
}

const otherActionRows = computed<ActionRow[]>(() => {
    const out: ActionRow[] = [];
    for (const action of actions.value) {
        if (!action) continue;
        const row = buildOtherActionRow(action, `action-${out.length}`);
        if (row) out.push(row);
    }
    return out;
});

const showDiff = computed(
    () =>
        Boolean(detail.value) &&
        detail.value!.revision >= 2 &&
        detail.value!.changes_from_previous.length > 0,
);
const diffTitle = computed(
    () => `Updated from version ${Math.max(1, (detail.value?.revision ?? 2) - 1)}`,
);

const warningsAndBlockers = computed(() => {
    const current = detail.value;
    if (!current) return { blockers: [] as string[], warnings: [] as string[] };
    return {
        blockers: Array.isArray(current.publish_blockers) ? current.publish_blockers : [],
        warnings: Array.isArray(current.warnings) ? current.warnings : [],
    };
});

const caseStatus = computed(() => {
    if (effectiveStatus.value === 'superseded') return 'superseded';
    if (effectiveStatus.value === 'executing') return 'executing';
    if (effectiveStatus.value === 'executed') return 'executed';
    if (effectiveStatus.value === 'cancelled') return 'cancelled';
    if (effectiveStatus.value === 'expired') return 'expired';
    if (effectiveStatus.value === 'failed') return 'failed';
    return 'pending';
});

const primaryActionType = computed(() => {
    for (const action of actions.value) {
        if (!action) continue;
        const type = asString(action.type);
        if (type) return type;
    }
    return '';
});

const updatePowersAction = computed<Record<string, unknown> | null>(() => {
    for (const action of actions.value) {
        if (action && action.type === 'update_org_member_powers') return action;
    }
    return null;
});

const updatePowersMode = computed(() => normalizePowerMode(updatePowersAction.value?.mode));

const scheduleActionCount = computed(
    () =>
        actions.value.filter((action) => action && asString(action.type) === 'schedule_action')
            .length,
);

const executeApproveLabel = computed(() => {
    switch (primaryActionType.value) {
        case 'submit_president_request':
            return 'Send Request';
        case 'publish_activity':
            return 'Approve & Publish';
        case 'update_org_member_powers':
            if (isMemberRequest.value || updatePowersMode.value === 'add') {
                return 'Grant Permission';
            }
            if (updatePowersMode.value === 'revoke') return 'Revoke Powers';
            return 'Update Powers';
        case 'add_org_group_leader':
            return 'Add as Group Leader';
        case 'post_group_notice':
            return 'Approve & Post Notice';
        case 'schedule_action':
            return scheduleActionCount.value > 1
                ? `Schedule ${scheduleActionCount.value} Actions`
                : 'Schedule Action';
        case 'reschedule_scheduled_action':
            return 'Reschedule Action';
        case 'cancel_scheduled_action':
            return 'Cancel Scheduled Action';
        case 'resume_scheduled_action':
            return 'Resume Action';
        default:
            return 'Approve';
    }
});

const actionButtons = computed<ActionButton[]>(() => {
    const current = detail.value;
    if (!current) return [];
    const allowed = new Set<ProposalVariant>(
        Array.isArray(current.allowed_variants) ? current.allowed_variants : [],
    );
    const preferred = current.preferred_variant;
    const buttons: ActionButton[] = [];
    const launchPublishLabel = (): string => {
        if (isRichLaunchCard.value && launchView.value) {
            return launchPublishButtonLabel(launchView.value, launchState.value);
        }
        return primaryActionType.value === 'publish_activity'
            ? 'Approve & Publish'
            : 'Create & Publish';
    };
    if (isLaunchHandoff.value && launchView.value) {
        if (allowed.has('execute')) {
            buttons.push({
                key: 'handoff',
                label: 'Request President to Publish & Announce',
                decision: 'approve',
                variant: 'execute',
                emphasis: true,
                tone: 'primary',
            });
        }
        if (allowed.has('draft')) {
            buttons.push({
                key: 'draft',
                label: 'Save as Draft',
                decision: 'approve',
                variant: 'draft',
                emphasis: false,
                tone: 'secondary',
            });
        }
        buttons.push({
            key: 'cancel',
            label: isMemberRequest.value ? 'Decline' : 'Cancel',
            decision: 'cancel',
            emphasis: false,
            tone: 'ghost',
        });
        return buttons;
    }
    if (allowed.has('publish') && allowed.has('draft')) {
        const publishLabel = launchPublishLabel();
        buttons.push({
            key: 'publish',
            label: publishLabel,
            decision: 'approve',
            variant: 'publish',
            emphasis: preferred !== 'draft',
            tone: preferred === 'draft' ? 'secondary' : 'primary',
        });
        buttons.push({
            key: 'draft',
            label: 'Save as Draft',
            decision: 'approve',
            variant: 'draft',
            emphasis: preferred === 'draft',
            tone: preferred === 'draft' ? 'primary' : 'secondary',
        });
    } else if (allowed.has('draft')) {
        buttons.push({
            key: 'draft',
            label: 'Save as Draft',
            decision: 'approve',
            variant: 'draft',
            emphasis: true,
            tone: 'primary',
        });
    } else if (allowed.has('publish')) {
        buttons.push({
            key: 'publish',
            label: launchPublishLabel(),
            decision: 'approve',
            variant: 'publish',
            emphasis: true,
            tone: 'primary',
        });
    } else if (allowed.has('execute')) {
        buttons.push({
            key: 'execute',
            label: executeApproveLabel.value,
            decision: 'approve',
            variant: 'execute',
            emphasis: true,
            tone: 'primary',
        });
    } else {
        const variants = current.allowed_variants ?? [];
        const first = variants[0];
        if (first) {
            const label =
                first === 'publish'
                    ? launchPublishLabel()
                    : first === 'draft'
                      ? 'Save as Draft'
                      : executeApproveLabel.value;
            buttons.push({
                key: first,
                label,
                decision: 'approve',
                variant: first,
                emphasis: true,
                tone: 'primary',
            });
        }
    }
    buttons.push({
        key: 'cancel',
        label: isMemberRequest.value ? 'Decline' : 'Cancel',
        decision: 'cancel',
        emphasis: false,
        tone: 'ghost',
    });
    return buttons;
});

const executionResult = computed(() => detail.value?.execution_result ?? null);
const proposalError = computed(() => detail.value?.error ?? null);
const deliveredGroups = computed<GroupDeliveryItemResponse[]>(() =>
    parseDeliveredGroups(executionResult.value?.delivered_groups),
);
const failedGroups = computed<GroupDeliveryErrorResponse[]>(() =>
    parseFailedGroups(executionResult.value?.failed_groups),
);
const createdRoleActivities = computed<CreatedRoleActivityResponse[]>(() =>
    parseCreatedRoleActivitiesFromResult(executionResult.value),
);
const appliedOverrideNotes = computed<string[]>(() =>
    describeAppliedOverrides(executionResult.value),
);
const followUpSuggestions = computed<string[]>(() => {
    if (props.hideExecutedFollowUps) return [];
    const raw = executionResult.value?.follow_up_suggestions;
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    for (const item of raw) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (trimmed && !out.includes(trimmed)) out.push(trimmed);
    }
    return out;
});
const deliverySummaryLabel = computed(() =>
    deliveryCountLabel(deliveredGroups.value.length, failedGroups.value.length),
);

function diffBulletEmphasis(change: string): boolean {
    return /\b(team|role|roles|audience|debat|notice|group|groups|announce|waitlist|seats?)\b/i.test(
        change,
    );
}

function openCreatedRoleActivity(activityId: number): void {
    if (Number.isSafeInteger(activityId) && activityId > 0) {
        emit('open-activity', activityId);
    }
}
const handedOffProposalId = computed(() => {
    const raw = executionResult.value?.handed_off_proposal_id;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : '';
});
const scheduledResultIds = computed<string[]>(() => {
    const result = executionResult.value;
    if (!result) return [];
    const ids: string[] = [];
    for (const list of [
        result.scheduled_action_ids,
        result.resumed_scheduled_action_ids,
        result.cancelled_scheduled_action_ids,
    ]) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
            if (typeof item === 'string' && item.trim() && !ids.includes(item.trim())) {
                ids.push(item.trim());
            }
        }
    }
    return ids;
});
const hasScheduleProposal = computed(() =>
    actions.value.some((action) => {
        const type = action ? asString(action.type) : '';
        return (
            type === 'schedule_action' ||
            type === 'reschedule_scheduled_action' ||
            type === 'cancel_scheduled_action' ||
            type === 'resume_scheduled_action'
        );
    }),
);
const showViewScheduled = computed(
    () => scheduledResultIds.value.length > 0 || hasScheduleProposal.value,
);

function openDeliveredGroup(item: GroupDeliveryItemResponse): void {
    const id = item.conversation_id.trim();
    if (id) emit('open-group', id);
}

function openScheduled(): void {
    emit('open-scheduled', scheduledResultIds.value[0] ?? '');
}

function choose(button: ActionButton) {
    if (props.submitting || props.forbidden) return;
    if (button.decision === 'approve' && hasMissingPowers.value) return;
    if (button.decision === 'cancel') {
        emit('decision', { revision: pointerRevision.value, decision: 'cancel' });
        return;
    }
    let overrides: ProposalDecisionOverrides | null = null;
    if (
        launchView.value &&
        isRichLaunchCard.value &&
        !isLaunchHandoff.value &&
        button.variant !== 'draft' &&
        (button.variant === 'publish' || button.variant === 'execute')
    ) {
        overrides = buildLaunchDecisionOverrides(launchView.value, launchState.value);
    }
    emit('decision', {
        revision: pointerRevision.value,
        decision: 'approve',
        ...(button.variant !== undefined ? { variant: button.variant } : {}),
        ...(overrides ? { overrides } : {}),
    });
}

function retry() {
    emit('retry');
}

function openActivity() {
    const id = executionResult.value?.activity_id;
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
        emit('open-activity', id);
    }
}

function openGroup() {
    const id = executionResult.value?.group_conversation_id;
    if (typeof id === 'string' && id.trim()) {
        emit('open-group', id);
    }
}

function sendSuggestion(message: string) {
    if (!message.trim()) return;
    emit('suggestion', message);
}
</script>

<template>
  <view class="pa-row">
    <ChatAvatar name="Campusly Assistant" :size="30" agent />
    <view class="pa-main">
      <view
        :class="[
          'pa-card',
          `pa-card--${caseStatus}`,
          { 'pa-card--dim': effectiveStatus === 'superseded', 'pa-card--far': effectiveStatus === 'cancelled' || effectiveStatus === 'expired' },
        ]"
      >
        <view class="pa-head">
          <view class="pa-name-row">
            <text class="pa-name">Campusly Assistant</text>
            <text class="pa-ai">AI</text>
          </view>
          <text class="pa-time">{{ formatShortDate(message.createdAt) }} · {{ formatTime(message.createdAt) }}</text>
        </view>
        <view class="pa-top">
          <view class="pa-kicker-row">
            <view class="pa-kicker-dot" />
            <text class="pa-kicker">{{ pointer?.headline || 'Review proposal' }}</text>
          </view>
          <view v-if="detail || loading" :class="['pa-status', `pa-status--${statusTone}`]">
            <view v-if="effectiveStatus === 'executing'" class="pa-mini-spinner" />
            <text>{{ statusLabel }}</text>
          </view>
        </view>

        <view v-if="isMemberRequest" class="pa-request-banner">
          <view class="pa-request-pill">
            <text>Request from {{ requesterName }}</text>
          </view>
          <view v-if="requestReason" class="pa-request-reason-box">
            <text class="pa-request-reason-label">Request reason</text>
            <text class="pa-request-reason-text">{{ requestReason }}</text>
          </view>
        </view>

        <view v-if="!detail" class="pa-placeholder">
          <text class="pa-title">{{ pointer?.summary || 'Proposal' }}</text>
          <view v-if="pointer?.body || message.text" class="pa-body">
            <MarkdownBody :content="pointer?.body || message.text" />
          </view>
          <view v-if="loading" class="pa-loading-row">
            <view class="pa-mini-spinner pa-mini-spinner--dark" />
            <text>Loading live approval details…</text>
          </view>
          <view v-else-if="error" class="pa-load-error">
            <text class="pa-error-text">{{ error }}</text>
            <view
              class="pa-retry"
              role="button"
              tabindex="0"
              aria-label="Retry loading proposal"
              @click="retry"
              @keydown.enter.prevent="retry"
              @keydown.space.prevent="retry"
            ><text>Retry</text></view>
          </view>
        </view>

        <template v-else>
          <view v-if="summaryBadgeLabel" class="pa-card-badge" data-role="card-badge">
            <text>{{ summaryBadgeLabel }}</text>
          </view>
          <text class="pa-title">{{ detail.title || pointer?.summary }}</text>
          <view
            v-if="launchView?.metaLine || launchView?.rolePills?.length || launchView?.notice"
            class="pa-summary-header"
            data-role="summary-header"
          >
            <text v-if="launchView?.metaLine" class="pa-launch-meta" data-role="summary-meta">
              {{ launchView.metaLine }}
            </text>
            <view v-if="launchView?.rolePills?.length || launchView?.notice" class="pa-summary-pills">
              <view
                v-for="pill in launchView?.rolePills || []"
                :key="pill"
                class="pa-role-summary-pill"
                data-role="role-summary-pill"
              >
                <text>{{ pill }}</text>
              </view>
              <view
                v-if="launchView?.notice"
                class="pa-announcement-pill"
                data-role="announcement-pill"
              >
                <text>{{ announcementPillText }}</text>
              </view>
            </view>
          </view>
          <text
            v-if="(oldRevision || !isRichLaunchCard) && (oldRevision ? pointer?.summary : detail.summary)"
            class="pa-summary"
          >{{
            oldRevision ? pointer?.summary : detail.summary
          }}</text>
          <view v-if="detail.cloned_from" class="pa-clone-pill">
            <text>Based on {{ detail.cloned_from.title }}</text>
          </view>

          <view v-if="error" class="pa-load-error">
            <text class="pa-error-text">{{ error }}</text>
            <view
              class="pa-retry"
              role="button"
              tabindex="0"
              aria-label="Retry loading proposal"
              @click="retry"
              @keydown.enter.prevent="retry"
              @keydown.space.prevent="retry"
            ><text>Retry</text></view>
          </view>

          <template v-if="effectiveStatus === 'pending_approval' && !oldRevision">
            <view v-if="hasMissingPowers && !forbidden" class="pa-permission-banner" role="alert">
              <text class="pa-permission-banner-title">{{ permissionBannerTitle }}</text>
              <text class="pa-permission-banner-text">{{ permissionBannerMessage }}</text>
            </view>
            <view v-if="showDiff" class="pa-diff">
              <text class="pa-diff-title">{{ diffTitle }}</text>
              <view
                v-for="(change, index) in detail.changes_from_previous"
                :key="`diff-${index}`"
                :class="['pa-bullet-row', { 'pa-bullet-row--emphasis': diffBulletEmphasis(change) }]"
              >
                <text class="pa-bullet">•</text>
                <text class="pa-bullet-text">{{ change }}</text>
              </view>
            </view>

            <view v-if="isRichLaunchCard && launchView" class="pa-detail-block pa-launch-block">
              <LaunchCardSections
                :view="launchView"
                :state="launchState"
                :interactive="canToggleLaunch"
                :lock-note="launchLockNote"
                @toggle-section="toggleLaunchSection"
                @toggle-send-notice="toggleSendNotice"
                @toggle-notice-group="toggleNoticeGroup"
                @set-notice-filter="setNoticeFilter"
                @toggle-save-knowledge="toggleSaveKnowledge"
                @toggle-create-group="toggleCreateGroup"
                @toggle-publish-children="togglePublishChildren"
                @toggle-notice-preview="toggleNoticePreview"
              />
            </view>

            <view v-else-if="createAction" class="pa-detail-block">
              <view
                v-for="row in bundleRows"
                :key="row.key"
                :class="['pa-field-row', { 'pa-field-row--override': row.override }]"
              >
                <text class="pa-field-label">{{ row.label }}</text>
                <text class="pa-field-value">{{ row.value }}</text>
              </view>

              <view v-if="priorityBadges.length" class="pa-badge-block">
                <text class="pa-field-label">Priority audiences</text>
                <view class="pa-badge-row">
                  <view
                    v-for="badge in priorityBadges"
                    :key="badge.key"
                    :class="['pa-badge', { 'pa-badge--override': badge.override }]"
                  >
                    <text>{{ badge.label }}</text>
                  </view>
                </view>
              </view>

              <view class="pa-inline-badges">
                <view class="pa-feature-badge">
                  <text>{{ createGroupLabel }}</text>
                </view>
              </view>

              <view v-if="questionnaire.length" class="pa-question-block">
                <text class="pa-section-title">Questionnaire preview</text>
                <view
                  v-for="question in questionnaire"
                  :key="question.key"
                  class="pa-question-row"
                >
                  <view class="pa-question-head">
                    <text class="pa-question-label">{{ question.label }}</text>
                    <view class="pa-question-meta">
                      <text>{{ question.typeLabel }}</text>
                      <text v-if="question.required" class="pa-required">Required</text>
                    </view>
                  </view>
                  <view v-if="question.options.length" class="pa-option-row">
                    <view
                      v-for="option in question.options"
                      :key="`${question.key}-${option}`"
                      class="pa-option-chip"
                    >
                      <text>{{ option }}</text>
                    </view>
                  </view>
                </view>
              </view>

              <view v-if="sessionRows.length" class="pa-session-block">
                <text class="pa-section-title">Sessions</text>
                <view
                  v-for="session in sessionRows"
                  :key="session.key"
                  :class="['pa-session-row', { 'pa-field-row--override': session.override }]"
                >
                  <view class="pa-session-index"><text>{{ session.index }}</text></view>
                  <view class="pa-session-copy">
                    <text class="pa-session-date">{{ session.date || 'Date to be announced' }}</text>
                    <text class="pa-session-meta">{{ session.time }} · {{ session.location }}</text>
                  </view>
                </view>
              </view>
            </view>

            <view v-if="windowDetails.length || volunteerRows.length" class="pa-detail-block">
              <view v-for="window in windowDetails" :key="window.key" class="pa-window-card">
                <view class="pa-window-top">
                  <view :class="['pa-mode-badge', `pa-mode-badge--${window.modeKind}`]">
                    <text>{{ window.modeLabel }}</text>
                  </view>
                  <text class="pa-window-time">{{ window.timeLabel }}</text>
                </view>
                <text v-if="window.context" class="pa-window-context">{{ window.context }}</text>
              </view>
              <view v-if="volunteerRows.length" class="pa-volunteer-block">
                <text class="pa-section-title">Volunteers</text>
                <view
                  v-for="volunteer in volunteerRows"
                  :key="volunteer.key"
                  class="pa-volunteer-row"
                >
                  <view class="pa-volunteer-dot" />
                  <text class="pa-volunteer-text">{{ volunteer.text }}</text>
                </view>
              </view>
            </view>

            <view v-for="row in otherActionRows" :key="row.key" class="pa-action-block">
              <text class="pa-action-title">{{ row.title }}</text>
              <view v-for="(line, index) in row.lines" :key="`${row.key}-${index}`" class="pa-field-row">
                <text class="pa-field-value">{{ line }}</text>
              </view>
            </view>

            <view
              v-if="isMultiStepCard && v3ActionCards.length >= 3"
              class="pa-multistep-toolbar"
              data-role="multistep-toolbar"
            >
              <view class="pa-multistep-copy">
                <text class="pa-multistep-title">{{ multiStepTitle }}</text>
                <text class="pa-multistep-note">Steps 3+ start collapsed.</text>
              </view>
              <view
                class="pa-multistep-toggle"
                role="button"
                tabindex="0"
                data-action="toggle-steps"
                :aria-expanded="allStepsExpanded ? 'true' : 'false'"
                :aria-label="allStepsExpanded ? 'Collapse all steps' : 'Expand all steps'"
                @click="toggleAllSteps"
                @keydown.enter.prevent="toggleAllSteps"
                @keydown.space.prevent="toggleAllSteps"
              >
                <text>{{ allStepsExpanded ? 'Collapse all' : 'Expand all' }}</text>
              </view>
            </view>

            <view
              v-for="(card, cardIndex) in v3ActionCards"
              :key="card.key"
              :class="['pa-action-block', 'pa-v3-card', `pa-v3-card--${card.type}`]"
            >
              <view
                v-if="isMultiStepCard"
                class="pa-step-collapse-head"
                role="button"
                tabindex="0"
                :aria-expanded="isStepExpanded(card.key, cardIndex) ? 'true' : 'false'"
                :aria-label="`${card.title} step details`"
                @click="toggleStep(card.key, cardIndex)"
                @keydown.enter.prevent="toggleStep(card.key, cardIndex)"
                @keydown.space.prevent="toggleStep(card.key, cardIndex)"
              >
                <view class="pa-step-collapse-copy">
                  <text class="pa-action-title">{{ card.title }}</text>
                  <text
                    v-if="
                      !isStepExpanded(card.key, cardIndex) &&
                      (card.scheduleStep || card.scheduleHeader || card.scheduleChain)
                    "
                    class="pa-step-collapse-summary"
                  >
                    {{
                      [card.scheduleStep, card.scheduleHeader, card.scheduleChain]
                        .filter((part) => Boolean(part))
                        .join(' · ')
                    }}
                  </text>
                </view>
                <text class="pa-step-chevron">{{ isStepExpanded(card.key, cardIndex) ? '▾' : '▸' }}</text>
              </view>
              <text v-else class="pa-action-title">{{ card.title }}</text>
              <view
                v-show="!isMultiStepCard || isStepExpanded(card.key, cardIndex)"
                class="pa-v3-card-body"
              >

              <view
                v-if="card.scheduleStep || card.scheduleHeader || card.scheduleChain"
                class="pa-schedule-banner"
              >
                <view class="pa-schedule-banner-top">
                  <view v-if="card.scheduleStep" class="pa-v3-pill pa-v3-pill--purple">
                    <text>{{ card.scheduleStep }}</text>
                  </view>
                  <text v-if="card.scheduleHeader" class="pa-schedule-banner-text">
                    {{ card.scheduleHeader }}
                  </text>
                </view>
                <text v-if="card.scheduleChain" class="pa-schedule-chain-text">
                  {{ card.scheduleChain }}
                </text>
              </view>

              <view
                v-if="card.scheduleDiffOld || card.scheduleDiffNew"
                class="pa-schedule-diff"
              >
                <text class="pa-schedule-diff-old">{{ card.scheduleDiffOld }}</text>
                <text class="pa-schedule-diff-arrow">→</text>
                <text class="pa-schedule-diff-new">{{ card.scheduleDiffNew }}</text>
              </view>

              <text v-if="card.innerTitle" class="pa-action-title pa-action-title--inner">
                {{ card.innerTitle }}
              </text>
              <view v-if="card.innerLines.length" class="pa-inner-action-preview">
                <view
                  v-for="(line, lineIndex) in card.innerLines"
                  :key="`${card.key}-inner-line-${lineIndex}`"
                  class="pa-field-row"
                >
                  <text class="pa-field-value">{{ line }}</text>
                </view>
              </view>

              <view v-if="card.modeLabel" class="pa-v3-head-badges">
                <view class="pa-v3-pill pa-v3-pill--purple">
                  <text>{{ card.modeLabel }}</text>
                </view>
              </view>

              <view v-if="card.studentText" class="pa-student-row">
                <view class="pa-student-dot" />
                <text class="pa-student-text">{{ card.studentText }}</text>
                <view v-if="card.studentTitle" class="pa-v3-pill pa-v3-pill--blue">
                  <text>{{ card.studentTitle }}</text>
                </view>
              </view>

              <view
                v-if="card.groups.length || card.groupSummary || card.targetChip"
                class="pa-group-block"
              >
                <view v-if="card.groups.length || card.targetChip" class="pa-group-chips">
                  <view
                    v-for="(groupName, groupIndex) in card.groups"
                    :key="`${card.key}-group-${groupIndex}`"
                    class="pa-group-chip"
                  >
                    <text>{{ groupName }}</text>
                  </view>
                  <view
                    v-if="card.targetChip"
                    class="pa-group-chip pa-group-chip--new"
                  >
                    <text>{{ card.targetChip }}</text>
                  </view>
                </view>
                <text v-if="card.groupSummary" class="pa-group-summary">{{ card.groupSummary }}</text>
              </view>

              <view v-if="card.quoteText" class="pa-quote-box">
                <text v-if="card.quoteLabel" class="pa-quote-label">{{ card.quoteLabel }}</text>
                <text class="pa-quote-text">{{ card.quoteText }}</text>
              </view>

              <view v-for="row in card.rows" :key="row.key" class="pa-field-row">
                <text class="pa-field-label">{{ row.label }}</text>
                <text class="pa-field-value">{{ row.value }}</text>
              </view>

              <view v-if="card.previewText || card.previewTitle" class="pa-notice-preview">
                <text v-if="card.previewLabel" class="pa-preview-label">{{ card.previewLabel }}</text>
                <text v-if="card.previewTitle" class="pa-notice-title">{{ card.previewTitle }}</text>
                <view
                  v-if="card.previewText"
                  :class="[
                    'pa-notice-text',
                    { 'pa-notice-text--clamped': card.previewLong && !isPreviewExpanded(card.previewKey) },
                  ]"
                >
                  <MarkdownBody :content="card.previewText" />
                </view>
                <view
                  v-if="card.previewLong"
                  class="pa-expand-toggle"
                  role="button"
                  tabindex="0"
                  aria-label="Toggle full notice preview"
                  @click.stop="togglePreviewExpanded(card.previewKey)"
                  @keydown.enter.stop.prevent="togglePreviewExpanded(card.previewKey)"
                  @keydown.space.stop.prevent="togglePreviewExpanded(card.previewKey)"
                >
                  <text>{{ isPreviewExpanded(card.previewKey) ? 'Show less' : 'Show more' }}</text>
                </view>
              </view>

              <view v-if="card.badges.length" class="pa-inline-badges pa-v3-badges">
                <view
                  v-for="badge in card.badges"
                  :key="badge.key"
                  :class="['pa-v3-pill', `pa-v3-pill--${badge.tone}`]"
                >
                  <text>{{ badge.label }}</text>
                </view>
              </view>

              <view v-if="card.presetLabel" class="pa-preset-row">
                <view class="pa-v3-pill pa-v3-pill--blue">
                  <text>Preset: {{ card.presetLabel }}</text>
                </view>
              </view>

              <view v-if="card.directPowers.length" class="pa-power-block">
                <text class="pa-power-caption">Target powers</text>
                <view class="pa-power-chips">
                  <view
                    v-for="chip in card.directPowers"
                    :key="`${card.key}-direct-${chip.power}`"
                    class="pa-power-chip"
                  >
                    <text :data-power="chip.power">{{ chip.label }}</text>
                  </view>
                </view>
              </view>

              <view v-if="card.addedPowers.length" class="pa-power-block pa-power-block--added">
                <text class="pa-power-caption pa-power-caption--added">+ Added</text>
                <view class="pa-power-chips">
                  <view
                    v-for="chip in card.addedPowers"
                    :key="`${card.key}-added-${chip.power}`"
                    class="pa-power-chip pa-power-chip--added"
                  >
                    <text :data-power="chip.power">{{ chip.label }}</text>
                  </view>
                </view>
              </view>

              <view v-if="card.removedPowers.length" class="pa-power-block pa-power-block--removed">
                <text class="pa-power-caption pa-power-caption--removed">− Removed</text>
                <view class="pa-power-chips">
                  <view
                    v-for="chip in card.removedPowers"
                    :key="`${card.key}-removed-${chip.power}`"
                    class="pa-power-chip pa-power-chip--removed"
                  >
                    <text :data-power="chip.power">{{ chip.label }}</text>
                  </view>
                </view>
              </view>

              <text v-if="card.expiresLabel" class="pa-expiry">{{ card.expiresLabel }}</text>

              <view v-if="card.noteText" class="pa-v3-note">
                <text>{{ card.noteText }}</text>
              </view>

              <view v-if="card.warningText" :class="['pa-v3-warning', `pa-v3-warning--${card.warningTone || 'amber'}`]">
                <text class="pa-v3-warning-title">{{ card.warningTone === 'red' ? 'Warning' : 'Heads up' }}</text>
                <text class="pa-v3-warning-text">{{ card.warningText }}</text>
              </view>

              <view v-if="card.inner" class="pa-inner-request">
                <text class="pa-inner-title">{{ card.inner.title }}</text>
                <view v-if="card.inner.scheduleBadge" class="pa-inner-schedule-badge">
                  <text>{{ card.inner.scheduleBadge }}</text>
                </view>
                <view
                  v-if="card.inner.groups.length || card.inner.newGroupTarget"
                  class="pa-group-chips"
                >
                  <view
                    v-for="(groupName, groupIndex) in card.inner.groups"
                    :key="`${card.key}-inner-group-${groupIndex}`"
                    class="pa-group-chip"
                  >
                    <text>{{ groupName }}</text>
                  </view>
                  <view
                    v-if="card.inner.newGroupTarget"
                    class="pa-group-chip pa-group-chip--new"
                  >
                    <text>{{ card.inner.newGroupTarget }}</text>
                  </view>
                </view>
                <view v-if="card.inner.powerChips.length" class="pa-power-chips">
                  <view
                    v-for="chip in card.inner.powerChips"
                    :key="`${card.key}-inner-power-${chip.power}`"
                    class="pa-power-chip"
                  >
                    <text :data-power="chip.power">{{ chip.label }}</text>
                  </view>
                </view>
                <view v-for="(line, lineIndex) in card.inner.lines" :key="`${card.key}-inner-line-${lineIndex}`">
                  <text class="pa-inner-line">{{ line }}</text>
                </view>
                <view v-if="card.inner.previewText || card.inner.previewTitle" class="pa-notice-preview pa-notice-preview--inner">
                  <text v-if="card.inner.previewLabel" class="pa-preview-label">{{ card.inner.previewLabel }}</text>
                  <text v-if="card.inner.previewTitle" class="pa-notice-title">{{ card.inner.previewTitle }}</text>
                  <view
                    v-if="card.inner.previewText"
                    :class="[
                      'pa-notice-text',
                      {
                        'pa-notice-text--clamped':
                          card.inner.previewLong && !isPreviewExpanded(card.inner.previewKey),
                      },
                    ]"
                  >
                    <MarkdownBody :content="card.inner.previewText" />
                  </view>
                  <view
                    v-if="card.inner.previewLong"
                    class="pa-expand-toggle"
                    role="button"
                    tabindex="0"
                    aria-label="Toggle full notice preview"
                    @click.stop="togglePreviewExpanded(card.inner.previewKey)"
                    @keydown.enter.stop.prevent="togglePreviewExpanded(card.inner.previewKey)"
                    @keydown.space.stop.prevent="togglePreviewExpanded(card.inner.previewKey)"
                  >
                    <text>{{ isPreviewExpanded(card.inner.previewKey) ? 'Show less' : 'Show more' }}</text>
                  </view>
                </view>
                <view v-if="card.inner.knowledgeLabel" class="pa-inline-badges">
                  <view :class="['pa-v3-pill', `pa-v3-pill--${card.inner.knowledgeTone}`]">
                    <text>{{ card.inner.knowledgeLabel }}</text>
                  </view>
                </view>
                <text v-if="card.inner.expiresLabel" class="pa-expiry">{{ card.inner.expiresLabel }}</text>
              </view>

              <view v-if="card.requestReason" class="pa-request-reason-inline">
                <text class="pa-request-reason-text">Reason: {{ card.requestReason }}</text>
              </view>
              </view>
            </view>

            <view
              v-if="warningsAndBlockers.warnings.length || warningsAndBlockers.blockers.length"
              class="pa-callout"
            >
              <text v-if="warningsAndBlockers.blockers.length" class="pa-callout-title">Before publishing</text>
              <view v-for="(blocker, index) in warningsAndBlockers.blockers" :key="`blocker-${index}`" class="pa-bullet-row">
                <text class="pa-bullet pa-bullet--amber">•</text>
                <text class="pa-bullet-text">{{ blocker }}</text>
              </view>
              <text v-if="warningsAndBlockers.warnings.length" class="pa-callout-title pa-callout-title--warn">Warnings</text>
              <view v-for="(warning, index) in warningsAndBlockers.warnings" :key="`warning-${index}`" class="pa-bullet-row">
                <text class="pa-bullet pa-bullet--amber">•</text>
                <text class="pa-bullet-text">{{ warning }}</text>
              </view>
            </view>
          </template>

          <view v-if="effectiveStatus === 'executing'" class="pa-state-note">
            <view class="pa-mini-spinner pa-mini-spinner--dark" />
            <text class="pa-state-text">Applying your decision…</text>
          </view>

          <view v-else-if="effectiveStatus === 'executed'" class="pa-executed">
            <text v-if="executionResult?.summary" class="pa-executed-summary">{{ executionResult.summary }}</text>
            <view
              v-if="createdRoleActivities.length || executionResult?.group_conversation_id"
              class="pa-receipt-badge-row"
            >
              <view
                v-if="executionResult?.group_conversation_id"
                class="pa-receipt-badge"
                data-role="group-created-badge"
              >
                <text>✓ Group created</text>
              </view>
              <view
                v-if="createdRoleActivities.length"
                class="pa-receipt-badge pa-receipt-badge--soft"
              >
                <text>{{ createdRoleActivities.length }} role{{ createdRoleActivities.length === 1 ? '' : 's' }} created</text>
              </view>
            </view>
            <view v-if="createdRoleActivities.length" class="pa-receipt-roles" data-role="receipt-roles">
              <text class="pa-section-title">Created roles</text>
              <view
                v-for="role in createdRoleActivities"
                :key="`role-receipt-${role.activity_id}-${role.role_label}`"
                class="pa-receipt-role-row"
                role="button"
                tabindex="0"
                :aria-label="`Open ${role.role_label}`"
                @click="openCreatedRoleActivity(role.activity_id)"
                @keydown.enter.prevent="openCreatedRoleActivity(role.activity_id)"
                @keydown.space.prevent="openCreatedRoleActivity(role.activity_id)"
              >
                <view class="pa-receipt-role-copy">
                  <text class="pa-receipt-role-label">{{ role.role_label }}</text>
                  <text class="pa-receipt-role-meta">Role activity · tap to open</text>
                </view>
                <view
                  :class="[
                    'pa-receipt-role-status',
                    {
                      'pa-receipt-role-status--published': role.status.toUpperCase() === 'PUBLISHED',
                      'pa-receipt-role-status--draft': role.status.toUpperCase() === 'DRAFT',
                    },
                  ]"
                >
                  <text>{{ formatRoleStatusLabel(role.status) }}</text>
                </view>
              </view>
            </view>
            <view
              v-if="deliveredGroups.length || failedGroups.length"
              class="pa-delivery-block"
            >
              <text
                v-if="deliverySummaryLabel"
                class="pa-delivery-summary"
                data-role="delivery-summary"
              >{{ deliverySummaryLabel }}</text>
              <view v-if="deliveredGroups.length" class="pa-delivery-list">
                <view
                  v-for="(item, index) in deliveredGroups"
                  :key="`delivered-${item.group_id || item.conversation_id}-${index}`"
                  class="pa-delivered-item"
                  role="button"
                  tabindex="0"
                  :aria-label="`Open ${item.name}`"
                  @click="openDeliveredGroup(item)"
                  @keydown.enter.prevent="openDeliveredGroup(item)"
                  @keydown.space.prevent="openDeliveredGroup(item)"
                >
                  <view class="pa-delivered-head">
                    <text class="pa-delivered-mark">✓</text>
                    <text class="pa-delivered-name">{{ item.name }}</text>
                  </view>
                  <text
                    v-if="item.knowledge_saved === true"
                    class="pa-delivery-tag pa-delivery-tag--saved"
                  >· Knowledge saved</text>
                  <text
                    v-else-if="item.knowledge_saved === false"
                    class="pa-delivery-tag pa-delivery-tag--warn"
                  >· Knowledge not saved</text>
                </view>
              </view>
              <view v-if="failedGroups.length" class="pa-failed-list">
                <view
                  v-for="(item, index) in failedGroups"
                  :key="`failed-${item.group_id || item.conversation_id}-${index}`"
                  class="pa-failed-item"
                >
                  <text class="pa-failed-text">✕ {{ item.name }} — {{ item.error }}</text>
                </view>
              </view>
            </view>
            <view v-if="appliedOverrideNotes.length" class="pa-applied-overrides" data-role="applied-overrides">
              <text class="pa-section-title">Applied choices</text>
              <view class="pa-applied-override-row">
                <view
                  v-for="note in appliedOverrideNotes"
                  :key="note"
                  class="pa-applied-override-pill"
                >
                  <text>{{ note }}</text>
                </view>
              </view>
            </view>
            <view v-if="handedOffProposalId" class="pa-handed-off">
              <text>Sent to President for approval</text>
            </view>
            <view
              v-if="executionResult?.activity_id || executionResult?.group_conversation_id || showViewScheduled"
              class="pa-deeplink-row"
            >
              <view
                v-if="executionResult?.activity_id"
                class="pa-deeplink"
                role="button"
                tabindex="0"
                aria-label="Open Activity"
                @click="openActivity"
                @keydown.enter.prevent="openActivity"
                @keydown.space.prevent="openActivity"
              >
                <text>Open Activity</text>
                <up-icon name="arrow-right" size="13" color="#ffffff" />
              </view>
              <view
                v-if="executionResult?.group_conversation_id"
                class="pa-deeplink pa-deeplink--secondary"
                role="button"
                tabindex="0"
                aria-label="Open Group"
                @click="openGroup"
                @keydown.enter.prevent="openGroup"
                @keydown.space.prevent="openGroup"
              >
                <text>Open Group</text>
              </view>
              <view
                v-if="showViewScheduled"
                class="pa-deeplink pa-deeplink--schedule"
                data-action="view-scheduled"
                role="button"
                tabindex="0"
                aria-label="View Scheduled"
                @click="openScheduled"
                @keydown.enter.prevent="openScheduled"
                @keydown.space.prevent="openScheduled"
              >
                <text>View Scheduled</text>
                <up-icon name="arrow-right" size="13" color="#ffffff" />
              </view>
            </view>
            <view v-if="followUpSuggestions.length" class="pa-followup-row" data-role="follow-up-chips">
              <view
                v-for="suggestion in followUpSuggestions"
                :key="suggestion"
                class="pa-followup-chip"
                role="button"
                tabindex="0"
                :aria-label="suggestion"
                @click="sendSuggestion(suggestion)"
                @keydown.enter.prevent="sendSuggestion(suggestion)"
                @keydown.space.prevent="sendSuggestion(suggestion)"
              >
                <text>{{ suggestion }}</text>
                <up-icon name="arrow-right" size="12" color="#C82333" />
              </view>
            </view>
          </view>

          <view v-else-if="effectiveStatus === 'failed'" class="pa-state-note pa-state-note--danger">
            <text class="pa-state-text">{{ proposalError?.message || 'Could not apply this proposal.' }}</text>
          </view>

          <view v-else-if="effectiveStatus === 'expired'" class="pa-state-note">
            <text class="pa-state-text">Ask the assistant to draft again.</text>
          </view>

          <view v-if="effectiveStatus === 'pending_approval' && !oldRevision && actionable">
            <view v-if="forbidden" class="pa-inline-error">
              <text>Organizer access is no longer active.</text>
            </view>
            <view v-if="decisionError" class="pa-inline-error">
              <text>{{ decisionError }}</text>
            </view>
            <view class="pa-button-row">
              <view
                v-for="button in actionButtons"
                :key="button.key"
                :class="[
                  'pa-btn',
                  `pa-btn--${button.tone}`,
                  {
                    'pa-btn--emphasis': button.emphasis,
                    'pa-btn--locked': submitting || forbidden || (button.decision === 'approve' && hasMissingPowers),
                  },
                ]"
                role="button"
                tabindex="0"
                :aria-label="button.label"
                @click="choose(button)"
                @keydown.enter.prevent="choose(button)"
                @keydown.space.prevent="choose(button)"
              >
                <view v-if="submitting && button.decision === 'approve'" class="pa-btn-spinner" />
                <text>{{ button.label }}</text>
              </view>
            </view>
            <text class="pa-lock-note">{{ submitting ? 'Submitting your decision…' : forbidden ? 'Buttons are disabled for this proposal.' : hasMissingPowers ? (isMemberRequest ? 'Approval is disabled; you can still decline this request.' : 'Approval is disabled; you can still cancel this proposal.') : '' }}</text>
          </view>

          <view v-if="pointer?.suggestions?.length && effectiveStatus === 'pending_approval' && !oldRevision" class="pa-suggestion-row">
            <view
              v-for="suggestion in pointer.suggestions"
              :key="suggestion.label"
              class="pa-suggestion-chip"
              role="button"
              tabindex="0"
              :aria-label="suggestion.label"
              @click="sendSuggestion(suggestion.message)"
              @keydown.enter.prevent="sendSuggestion(suggestion.message)"
              @keydown.space.prevent="sendSuggestion(suggestion.message)"
            >
              <text>{{ suggestion.label }}</text>
              <up-icon name="arrow-right" size="12" color="#C82333" />
            </view>
          </view>
        </template>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.pa-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 0 16px;
  margin-bottom: 12px;
  box-sizing: border-box;
}

.pa-main {
  flex: 1;
  min-width: 0;
}

.pa-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 6px;
}

.pa-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pa-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-ink;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-ai {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.pa-time {
  flex-shrink: 0;
  margin-left: auto;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  white-space: nowrap;
}

.pa-card {
  padding: 12px 14px;
  border-radius: $chat-radius-card;
  background: $chat-surface;
  border: 1px solid $chat-ai-card-border;
  box-shadow: 0 2px 8px rgba(230, 57, 70, 0.04);
  box-sizing: border-box;
  overflow: hidden;
}

.pa-card--dim {
  background: $chat-surface;
  border-color: $chat-border;
  opacity: 0.72;
}

.pa-card--far {
  background: $chat-surface;
  border-color: $chat-border;
}

.pa-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.pa-kicker-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pa-kicker-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $chat-brand-red;
  flex-shrink: 0;
}

.pa-kicker {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-brand-ink;
}

.pa-status {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  white-space: nowrap;
}

.pa-status--pending {
  @include chat-pill-warning;
}

.pa-status--success {
  @include chat-pill-success;
}

.pa-status--danger {
  @include chat-pill-danger;
}

.pa-status--muted {
  @include chat-pill-neutral;
}

.pa-title {
  display: block;
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
  word-break: break-word;
}

.pa-summary {
  display: block;
  margin-top: 4px;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-body {
  display: block;
  margin-top: 6px;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.pa-clone-pill {
  display: inline-flex;
  margin-top: 8px;
  padding: 3px 10px;
  border-radius: $chat-radius-pill;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.pa-placeholder {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pa-loading-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-load-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  box-sizing: border-box;
}

.pa-error-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-err-fg;
  word-break: break-word;
}

.pa-retry {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-pill;
  background: $chat-surface;
  border: 1px solid $chat-err-border;
  font-size: $chat-text-label;
  font-weight: 600;
  color: $chat-err-fg;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-permission-banner {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  box-sizing: border-box;
}

.pa-permission-banner-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-err-fg;
}

.pa-permission-banner-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-err-fg;
  word-break: break-word;
}

.pa-diff {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
}

.pa-diff-title {
  display: block;
  margin-bottom: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-brand-ink;
}

.pa-bullet-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 2px;
}

.pa-bullet {
  flex-shrink: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-brand-ink;
}

.pa-bullet--amber {
  color: $chat-warn-fg;
}

.pa-bullet-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-detail-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid $chat-divider;
}

.pa-field-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 6px 8px;
  border-radius: $chat-radius-sm;
}

.pa-field-row--override,
.pa-session-row.pa-field-row--override {
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  box-shadow: none;
}

.pa-field-label {
  flex-shrink: 0;
  width: 112px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-field-value {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-badge-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 8px;
}

.pa-badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pa-badge {
  padding: 3px 10px;
  border-radius: $chat-radius-pill;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-neu-fg;
}

.pa-badge--override {
  @include chat-pill-warning;
}

.pa-inline-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pa-feature-badge {
  padding: 3px 10px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  @include chat-pill-success;
}

.pa-feature-badge--soft {
  @include chat-pill-neutral;
}

.pa-section-title {
  display: block;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.pa-question-block,
.pa-session-block,
.pa-volunteer-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
}

.pa-question-row {
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
}

.pa-question-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.pa-question-label {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-question-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-required {
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  @include chat-pill-warning;
}

.pa-option-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.pa-option-chip {
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-surface;
  border: 1px solid $chat-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.pa-session-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
}

.pa-session-index {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: $chat-radius-pill;
  background: $chat-blush;
  color: $chat-brand-ink;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.pa-session-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.pa-session-date {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
}

.pa-session-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-window-card {
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
}

.pa-window-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pa-mode-badge {
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.pa-mode-badge--volunteer,
.pa-mode-badge--static,
.pa-mode-badge--other {
  @include chat-pill-neutral;
}

.pa-window-time {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  text-align: right;
}

.pa-window-context {
  display: block;
  margin-top: 4px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.pa-volunteer-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: $chat-radius-sm;
  background: $chat-surface;
  border: 1px solid $chat-divider;
}

.pa-volunteer-dot {
  width: 6px;
  height: 6px;
  margin-top: 6px;
  border-radius: 50%;
  background: $chat-brand-red;
  flex-shrink: 0;
}

.pa-volunteer-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-action-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid $chat-divider;
}

.pa-action-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
}

.pa-action-title--inner {
  margin-top: 2px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-brand-ink;
}

.pa-callout {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  box-sizing: border-box;
}

.pa-callout-title {
  display: block;
  margin-bottom: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-warn-fg;
}

.pa-callout-title--warn {
  margin-top: 8px;
}

.pa-state-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.pa-state-note--danger {
  background: $chat-err-bg;
  border-color: $chat-err-border;
}

.pa-state-text {
  flex: 1;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-state-note--danger .pa-state-text {
  color: $chat-err-fg;
  font-weight: 600;
}

.pa-executed {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pa-executed-summary {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 500;
  color: $chat-ink;
  word-break: break-word;
}

.pa-deeplink-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pa-deeplink {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 48px;
  padding: 0 16px;
  border-radius: $chat-radius-md;
  background: $chat-gradient-cta;
  border: none;
  color: #FFFFFF;
  font-size: $chat-text-body;
  line-height: 1;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-deeplink--secondary {
  background: $chat-surface;
  color: $chat-ink;
  border: 1px solid $chat-border;
  text-shadow: none;
  box-shadow: none;
  font-weight: 600;
}

.pa-deeplink--schedule {
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.pa-inline-error {
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-err-fg;
  word-break: break-word;
  box-sizing: border-box;
}

.pa-button-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.pa-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 48px;
  padding: 0 18px;
  border-radius: $chat-radius-md;
  border: 1px solid transparent;
  font-family: $chat-font;
  font-size: $chat-text-body;
  line-height: 1;
  font-weight: 700;
  box-sizing: border-box;
  flex: 1 1 auto;
  text-align: center;
  @include chat-focus-ring;
}

.pa-btn--primary {
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.pa-btn--secondary {
  background: $chat-surface;
  color: $chat-ink;
  border-color: $chat-border;
  font-weight: 600;
  box-shadow: none;
}

.pa-btn--ghost {
  flex: 0 0 auto;
  padding: 0 14px;
  background: $chat-err-bg;
  color: $chat-err-fg;
  border-color: $chat-err-border;
  font-weight: 600;
  box-shadow: none;
}

.pa-btn--emphasis {
  font-weight: 700;
}

.pa-btn--locked {
  opacity: 0.5;
}

.pa-btn-spinner {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.45);
  border-top-color: #FFFFFF;
  animation: pa-spin 0.8s linear infinite;
}

.pa-lock-note {
  display: block;
  min-height: 16px;
  margin-top: 6px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-suggestion-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  margin-top: 10px;
}

.pa-suggestion-chip {
  @include chat-chip-hit(34px);
  gap: 4px;
  max-width: 100%;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  word-break: break-word;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
  }
}

.pa-suggestion-chip:active {
  &::before {
    background: $chat-blush-subtle;
  }
}

.pa-request-banner {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  box-sizing: border-box;
}

.pa-request-pill {
  align-self: flex-start;
  max-width: 100%;
  padding: 2px 10px;
  border-radius: $chat-radius-pill;
  background: $chat-blush;
  border: 1px solid $chat-blush-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-request-reason-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid $chat-blush-border;
  border-radius: $chat-radius-sm;
  background: rgba(255, 255, 255, 0.62);
  box-sizing: border-box;
}

.pa-request-reason-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: $chat-muted;
}

.pa-request-reason-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink;
  word-break: break-word;
}

.pa-request-reason-inline {
  padding: 8px 10px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.pa-v3-card {
  gap: 8px;
}

.pa-v3-head-badges,
.pa-preset-row,
.pa-inline-badges.pa-v3-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pa-v3-pill {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-neu-fg;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-v3-pill--green {
  @include chat-pill-success;
}

.pa-v3-pill--amber {
  @include chat-pill-warning;
}

.pa-v3-pill--red {
  @include chat-pill-danger;
}

.pa-v3-pill--blue,
.pa-v3-pill--purple {
  background: $chat-blush;
  border-color: $chat-blush-border;
  color: $chat-brand-ink;
}

.pa-student-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.pa-student-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $chat-brand-red;
  flex-shrink: 0;
}

.pa-student-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-group-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pa-group-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pa-group-chip {
  max-width: 100%;
  padding: 2px 8px;
  border-radius: $chat-radius-sm;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-group-summary {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.pa-quote-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid $chat-quote-border;
  border-radius: $chat-radius-control;
  background: $chat-quote-bg;
  box-sizing: border-box;
}

.pa-quote-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: $chat-muted;
}

.pa-quote-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink;
  word-break: break-word;
}

.pa-notice-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
}

.pa-notice-preview--inner {
  background: $chat-surface;
}

.pa-preview-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.pa-notice-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
  word-break: break-word;
}

.pa-notice-text {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.pa-notice-text--clamped {
  max-height: 88px;
  overflow: hidden;
}

.pa-expand-toggle {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  min-height: 44px;
  padding: 0 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-power-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-sizing: border-box;
}

.pa-power-block--added {
  background: $chat-surface;
  border-color: $chat-ok-border;
}

.pa-power-block--removed {
  background: $chat-surface;
  border-color: $chat-err-border;
}

.pa-power-caption {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: $chat-muted;
}

.pa-power-caption--added {
  color: $chat-ok-fg;
}

.pa-power-caption--removed {
  color: $chat-err-fg;
}

.pa-power-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.pa-power-chip {
  max-width: 100%;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-surface;
  border: 1px solid $chat-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-power-chip--added {
  @include chat-pill-success;
}

.pa-power-chip--removed {
  @include chat-pill-danger;
  text-decoration: line-through;
}

.pa-expiry {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-v3-note {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.pa-v3-warning {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  box-sizing: border-box;
}

.pa-v3-warning--red {
  background: $chat-err-bg;
  border-color: $chat-err-border;
}

.pa-v3-warning-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-warn-fg;
}

.pa-v3-warning--red .pa-v3-warning-title {
  color: $chat-err-fg;
}

.pa-v3-warning-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-warn-fg;
  word-break: break-word;
}

.pa-v3-warning--red .pa-v3-warning-text {
  color: $chat-err-fg;
}

.pa-inner-request {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.pa-inner-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
  word-break: break-word;
}

.pa-inner-line {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-inner-schedule-badge {
  align-self: flex-start;
  max-width: 100%;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-blush;
  border: 1px solid $chat-blush-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-delivery-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pa-delivery-list,
.pa-failed-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pa-delivered-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 6px 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-ok-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-delivered-head {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.pa-delivered-mark {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ok-fg;
}

.pa-delivered-name {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-delivery-tag {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.pa-delivery-tag--saved {
  color: $chat-ok-fg;
}

.pa-delivery-tag--warn {
  color: $chat-warn-fg;
}

.pa-failed-item {
  padding: 6px 10px;
  border-radius: $chat-radius-md;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  box-sizing: border-box;
}

.pa-failed-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-err-fg;
  word-break: break-word;
}

.pa-handed-off {
  align-self: flex-start;
  max-width: 100%;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  box-sizing: border-box;
  word-break: break-word;
  @include chat-pill-neutral;
}

.pa-schedule-banner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
}

.pa-schedule-banner-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pa-schedule-banner-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-schedule-chain-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-schedule-diff {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.pa-schedule-diff-old {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
  text-decoration: line-through;
  word-break: break-word;
}

.pa-schedule-diff-arrow {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-brand-ink;
}

.pa-schedule-diff-new {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-inner-action-preview {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pa-group-chip--new {
  @include chat-pill-success;
}

.pa-card-badge {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  max-width: 100%;
  margin-bottom: 6px;
  padding: 2px 10px;
  border-radius: $chat-radius-pill;
  background: $chat-blush;
  border: 1px solid $chat-blush-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: $chat-brand-ink;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-summary-header {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}

.pa-launch-meta {
  display: block;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-summary-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pa-role-summary-pill,
.pa-announcement-pill {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 3px 10px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-role-summary-pill {
  background: $chat-soft;
  border: 1px solid $chat-border;
  color: $chat-ink;
}

.pa-announcement-pill {
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
}

.pa-bullet-row--emphasis {
  margin-top: 4px;
  padding: 4px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  box-sizing: border-box;
}

.pa-diff .pa-bullet-row--emphasis .pa-bullet,
.pa-diff .pa-bullet-row--emphasis .pa-bullet-text {
  color: $chat-warn-fg;
  font-weight: 600;
}

.pa-launch-block {
  gap: 10px;
}

.pa-multistep-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 6px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.pa-multistep-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.pa-multistep-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink;
}

.pa-multistep-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-multistep-toggle {
  @include chat-chip-hit(34px);
  flex-shrink: 0;
  padding: 0 12px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-brand-ink;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
  }
}

.pa-step-collapse-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 6px 8px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-step-collapse-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.pa-step-collapse-summary {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-step-chevron {
  flex-shrink: 0;
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-brand-ink;
  transition: transform 0.16s ease;
}

.pa-v3-card-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.pa-receipt-badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pa-receipt-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  @include chat-pill-success;
}

.pa-receipt-badge--soft {
  @include chat-pill-neutral;
}

.pa-receipt-roles {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pa-receipt-role-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-receipt-role-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
}

.pa-receipt-role-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-receipt-role-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-receipt-role-status {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  @include chat-pill-neutral;
}

.pa-receipt-role-status--published {
  @include chat-pill-success;
}

.pa-receipt-role-status--draft {
  @include chat-pill-warning;
}

.pa-delivery-summary {
  display: block;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink;
}

.pa-applied-overrides {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.pa-applied-override-row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.pa-applied-override-pill {
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  word-break: break-word;
}

.pa-followup-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
}

.pa-followup-chip {
  @include chat-chip-hit(34px);
  gap: 4px;
  max-width: 100%;
  padding: 0 12px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  word-break: break-word;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
  }
}

.pa-mini-spinner {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid $chat-blush-border;
  border-top-color: $chat-brand-red;
  animation: pa-spin 0.8s linear infinite;
  flex-shrink: 0;
}

.pa-mini-spinner--dark {
  border-color: $chat-border;
  border-top-color: $chat-brand-red;
}

@keyframes pa-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
