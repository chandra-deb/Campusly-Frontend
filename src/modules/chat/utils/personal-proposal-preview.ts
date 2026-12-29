import type {
    CreatedRoleActivityResponse,
    GroupDeliveryErrorResponse,
    GroupDeliveryItemResponse,
    HydratedScheduledActionResponse,
    ProposalDecisionOverrides,
    ProposalHydratedEscalationResponse,
    ProposalHydratedGroupResponse,
    ProposalHydratedKnowledgeResponse,
    ProposalHydratedOrgMemberResponse,
    ProposalHydratedPowerPresetResponse,
    ScheduledActionStatus,
} from '../models/chat.models';

const FRIENDLY_POWER_LABELS: Record<string, string> = {
    'activity.read_internal': 'View internal activities',
    'activity.create': 'Create draft activities',
    'activity.edit': 'Edit activities & sessions',
    'activity.publish': 'Publish activities',
    'attendance.read_stats': 'View attendance stats',
    'attendance.manage': 'Manage attendance windows',
    'volunteer.manage': 'Manage session volunteers',
    'registration.read': 'View applications & roster',
    'registration.review': 'Review applications',
    'group_assistant.manage': 'Manage group assistant',
    'group_notice.send': 'Publish group notices',
    'personal_assistant.use': 'Use Personal Assistant',
    'org.manage_members': 'Organization team management access',
    'org.real_president': 'Real Organization President role',
};

/** Human-friendly power chip label; unknown IDs fall back to a readable form. */
export function friendlyPowerLabel(power: string): string {
    const trimmed = power.trim();
    if (!trimmed) return '';
    const known = FRIENDLY_POWER_LABELS[trimmed];
    if (known) return known;
    const words = trimmed.replace(/[._]/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : trimmed;
}

const ELIGIBILITY_POWER_SENTINELS: ReadonlySet<string> = new Set([
    'already_org_president',
    'already_authorized',
]);

const MISSING_POWER_SENTINEL_LABELS: Record<string, string> = {
    'org.manage_members': 'Organization team management access',
    'org.real_president': 'Real Organization President role',
    'already_org_president': 'Already Organization President (execute directly)',
    'already_authorized': 'Already authorized to execute directly',
};

/** True for Core eligibility sentinels that mean the action already needs no request. */
export function isEligibilityPowerSentinel(power: string): boolean {
    return ELIGIBILITY_POWER_SENTINELS.has(power.trim());
}

/**
 * Missing-power banners translate Core governance and eligibility sentinels
 * and operational power IDs into plain English (never raw dotted/snake keys).
 */
export function missingPowerLabel(power: string): string {
    const trimmed = power.trim();
    if (!trimmed) return '';
    const sentinel = MISSING_POWER_SENTINEL_LABELS[trimmed];
    if (sentinel) return sentinel;
    return friendlyPowerLabel(trimmed);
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

export function parseHydratedGroups(raw: unknown): ProposalHydratedGroupResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedGroupResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const groupId = asString(item.group_id);
        const conversationId = asString(item.conversation_id);
        const name = asString(item.name);
        if (!groupId && !conversationId) continue;
        const activityId = asPositiveInt(item.activity_id);
        const memberCount =
            typeof item.member_count === 'number' &&
            Number.isFinite(item.member_count) &&
            item.member_count >= 0
                ? item.member_count
                : null;
        const rawGroupKind = asString(item.group_kind);
        const groupKind: ProposalHydratedGroupResponse['group_kind'] =
            rawGroupKind === 'activity' || rawGroupKind === 'org'
                ? rawGroupKind
                : activityId !== null
                  ? 'activity'
                  : 'org';
        const activityTitle = asString(item.activity_title) || null;
        const ineligibleReason = asString(item.ineligible_reason) || null;
        const canPostNotice =
            typeof item.can_post_notice === 'boolean'
                ? item.can_post_notice
                : ineligibleReason === null;
        out.push({
            group_id: groupId,
            conversation_id: conversationId,
            name: name || 'Group',
            activity_id: activityId,
            group_kind: groupKind,
            activity_title: activityTitle,
            is_recent_activity_group: item.is_recent_activity_group === true,
            can_post_notice: canPostNotice,
            ineligible_reason: ineligibleReason,
            assistant_enabled: item.assistant_enabled === true,
            member_count: memberCount,
            created_at: asString(item.created_at) || null,
        });
    }
    return out;
}

export function parseHydratedEscalations(raw: unknown): ProposalHydratedEscalationResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedEscalationResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const id = asPositiveInt(item.id);
        if (id === null) continue;
        out.push({
            id,
            group_id: asString(item.group_id),
            conversation_id: asString(item.conversation_id),
            kind: item.kind === 'conflict' ? 'conflict' : 'question',
            topic: asString(item.topic),
            summary: asString(item.summary),
            message_seq: asPositiveInt(item.message_seq),
        });
    }
    return out;
}

export function parseHydratedKnowledge(raw: unknown): ProposalHydratedKnowledgeResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedKnowledgeResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const id = asPositiveInt(item.id);
        if (id === null) continue;
        out.push({
            id,
            group_id: asString(item.group_id),
            conversation_id: asString(item.conversation_id),
            topic: asString(item.topic),
            statement: asString(item.statement),
        });
    }
    return out;
}

export function parseHydratedOrgMembers(raw: unknown): ProposalHydratedOrgMemberResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedOrgMemberResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const studentId = asPositiveInt(item.student_id);
        if (studentId === null) continue;
        const title = asString(item.display_title);
        out.push({
            student_id: studentId,
            display_title: title || null,
            is_acting_president: item.is_acting_president === true,
            direct_powers: asStringList(item.direct_powers),
            effective_powers: asStringList(item.effective_powers),
        });
    }
    return out;
}

export function parseHydratedPresets(raw: unknown): ProposalHydratedPowerPresetResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: ProposalHydratedPowerPresetResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const id = asString(item.id);
        if (!id) continue;
        out.push({
            id,
            label: asString(item.label) || friendlyPowerLabel(id),
            direct_powers: asStringList(item.direct_powers),
            effective_powers: asStringList(item.effective_powers),
        });
    }
    return out;
}

const SCHEDULED_ACTION_STATUSES: ReadonlySet<string> = new Set([
    'waiting_parent',
    'pending',
    'running',
    'paused_stale',
    'succeeded',
    'failed',
    'cancelled',
]);

const SCHEDULED_TRIGGER_TYPES: ReadonlySet<string> = new Set([
    'at_time',
    'relative_to_event',
    'after_schedule',
]);

function scheduledStatus(value: unknown): ScheduledActionStatus | null {
    return typeof value === 'string' && SCHEDULED_ACTION_STATUSES.has(value)
        ? (value as ScheduledActionStatus)
        : null;
}

export function parseHydratedScheduledActions(
    raw: unknown,
): HydratedScheduledActionResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: HydratedScheduledActionResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const id = asString(item.id);
        if (!id) continue;
        const status = scheduledStatus(item.status);
        if (!status) continue;
        const triggerTypeRaw = asString(item.trigger_type);
        if (!SCHEDULED_TRIGGER_TYPES.has(triggerTypeRaw)) continue;
        const editRev = asPositiveInt(item.edit_rev);
        if (editRev === null) continue;
        const runAt = asString(item.run_at);
        const label = asString(item.run_at_local_label);
        const linkedActivityId = asPositiveInt(item.linked_activity_id);
        const pauseReason = asString(item.pause_reason);
        out.push({
            id,
            title: asString(item.title) || 'Scheduled action',
            edit_rev: editRev,
            action_type: asString(item.action_type),
            status,
            trigger_type: triggerTypeRaw as HydratedScheduledActionResponse['trigger_type'],
            run_at: runAt || null,
            run_at_local_label: label || null,
            ...(linkedActivityId !== null ? { linked_activity_id: linkedActivityId } : {}),
            ...(pauseReason ? { pause_reason: pauseReason } : {}),
        });
    }
    return out;
}

/** Parse an already-hydrated group lookup by either canonical ID. */
export function findHydratedGroup(
    groups: ProposalHydratedGroupResponse[],
    id: string,
): ProposalHydratedGroupResponse | null {
    const trimmed = id.trim();
    if (!trimmed) return null;
    for (const group of groups) {
        if (group.conversation_id === trimmed || group.group_id === trimmed) return group;
    }
    return null;
}

export function hydratedGroupNameFor(
    groups: ProposalHydratedGroupResponse[],
    id: string,
): string {
    const trimmed = id.trim();
    if (!trimmed) return 'Group';
    const group = findHydratedGroup(groups, trimmed);
    if (group) return group.name;
    const short = trimmed.length > 8 ? `${trimmed.slice(0, 8)}…` : trimmed;
    return `Group ${short}`;
}

export type PowerDiffMode = 'replace' | 'add' | 'revoke';

const DERIVED_PERSONAL_ASSISTANT_POWER = 'personal_assistant.use';

/**
 * Exact Core `POWER_CATALOG` implication edges for explicit operational
 * `powers` payloads (used when no hydrated preset is supplied). The derived
 * `personal_assistant.use` meta-power is never stored or diffed.
 */
const EXPLICIT_POWER_IMPLIES: Record<string, readonly string[]> = {
    'activity.read_internal': [],
    'activity.create': ['activity.read_internal'],
    'activity.edit': ['activity.read_internal'],
    'activity.publish': ['activity.read_internal'],
    'attendance.read_stats': ['activity.read_internal'],
    'attendance.manage': ['attendance.read_stats', 'activity.read_internal'],
    'volunteer.manage': ['attendance.read_stats', 'activity.read_internal'],
    'registration.read': ['activity.read_internal'],
    'registration.review': ['registration.read', 'activity.read_internal'],
    'group_assistant.manage': ['activity.read_internal'],
    'group_notice.send': ['activity.read_internal'],
};

function operationalPowers(raw: unknown): string[] {
    return asStringList(raw).filter((power) => power !== DERIVED_PERSONAL_ASSISTANT_POWER);
}

function expandExplicitPowers(powers: string[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const visit = (power: string) => {
        if (!power || power === DERIVED_PERSONAL_ASSISTANT_POWER || seen.has(power)) return;
        seen.add(power);
        out.push(power);
        const implied = EXPLICIT_POWER_IMPLIES[power];
        if (!implied) return;
        for (const next of implied) visit(next);
    };
    for (const power of powers) visit(power);
    return out;
}

export interface PowerDiffBaseline {
    directPowers: string[];
    effectivePowers: string[];
}

export interface PowerDiffResult {
    mode: PowerDiffMode;
    modeLabel: string;
    hasBaseline: boolean;
    added: string[];
    removed: string[];
    /** Powers shown directly when no baseline member was hydrated. */
    direct: string[];
    presetLabel: string;
    presetId: string;
}

export function normalizePowerMode(value: unknown): PowerDiffMode {
    if (value === 'add' || value === 'revoke' || value === 'replace') return value;
    return 'replace';
}

export function powerModeLabel(mode: PowerDiffMode): string {
    if (mode === 'add') return 'Add powers';
    if (mode === 'revoke') return 'Revoke powers';
    return 'Replace powers';
}

/**
 * Deterministic power diff for `update_org_member_powers`.
 *
 * - `replace` / `add` expand `preset_id` through hydrated presets (falling
 *   back to raw explicit `powers`) and compare effective powers against the
 *   member's hydrated baseline effective powers.
 * - `revoke` lists the requested powers that the member currently holds.
 * - Legacy payloads without a hydrated baseline display the target powers.
 */
export function computePowerDiff(input: {
    mode?: unknown;
    presetId?: unknown;
    powers?: unknown;
    presets: ProposalHydratedPowerPresetResponse[];
    baseline?: PowerDiffBaseline | null;
}): PowerDiffResult {
    const mode = normalizePowerMode(input.mode);
    const presetId = typeof input.presetId === 'string' ? input.presetId.trim() : '';
    const explicitPowers = operationalPowers(input.powers);
    const preset = presetId ? input.presets.find((item) => item.id === presetId) ?? null : null;

    let targetDirect: string[];
    let targetEffective: string[];
    if (preset) {
        targetDirect = operationalPowers(preset.direct_powers);
        targetEffective =
            preset.effective_powers.length > 0
                ? operationalPowers(preset.effective_powers)
                : expandExplicitPowers(targetDirect);
    } else if (explicitPowers.length > 0) {
        targetDirect = [...explicitPowers];
        targetEffective = expandExplicitPowers(explicitPowers);
    } else {
        targetDirect = [];
        targetEffective = [];
    }
    const presetLabel = preset?.label ?? (presetId || '');

    if (mode === 'revoke') {
        const revokeTargets = explicitPowers.length > 0 ? explicitPowers : targetDirect;
        if (!input.baseline) {
            return {
                mode,
                modeLabel: powerModeLabel(mode),
                hasBaseline: false,
                added: [],
                removed: [...revokeTargets],
                direct: [],
                presetLabel,
                presetId,
            };
        }
        const baseDirect = operationalPowers(input.baseline.directPowers);
        const baseEffective = operationalPowers(
            input.baseline.effectivePowers.length > 0
                ? input.baseline.effectivePowers
                : input.baseline.directPowers,
        );
        const held = revokeTargets.filter(
            (power) => baseDirect.includes(power) || baseEffective.includes(power),
        );
        return {
            mode,
            modeLabel: powerModeLabel(mode),
            hasBaseline: true,
            added: [],
            removed: held.length > 0 ? held : [...revokeTargets],
            direct: [],
            presetLabel,
            presetId,
        };
    }

    const desired = targetEffective.length > 0 ? targetEffective : targetDirect;
    if (!input.baseline) {
        return {
            mode,
            modeLabel: powerModeLabel(mode),
            hasBaseline: false,
            added: [],
            removed: [],
            direct: [...desired],
            presetLabel,
            presetId,
        };
    }

    const baseDirect = operationalPowers(input.baseline.directPowers);
    const baseEffective = operationalPowers(
        input.baseline.effectivePowers.length > 0
            ? input.baseline.effectivePowers
            : input.baseline.directPowers,
    );
    const baseHeld = baseEffective.length > 0 ? baseEffective : baseDirect;
    const added = desired.filter((power) => !baseHeld.includes(power));
    const removed =
        mode === 'replace' ? baseHeld.filter((power) => !desired.includes(power)) : [];
    return {
        mode,
        modeLabel: powerModeLabel(mode),
        hasBaseline: true,
        added,
        removed,
        direct: [],
        presetLabel,
        presetId,
    };
}

export function parseDecisionOverrides(raw: unknown): ProposalDecisionOverrides | null {
    const item = asRecord(raw);
    if (!item) return null;
    const out: ProposalDecisionOverrides = {};
    if (typeof item.send_notice === 'boolean') out.send_notice = item.send_notice;
    if (Array.isArray(item.selected_notice_conversation_ids)) {
        out.selected_notice_conversation_ids = asStringList(item.selected_notice_conversation_ids);
    }
    if (typeof item.save_as_knowledge === 'boolean') out.save_as_knowledge = item.save_as_knowledge;
    if (typeof item.create_group === 'boolean') out.create_group = item.create_group;
    if (typeof item.publish_children === 'boolean') out.publish_children = item.publish_children;
    return Object.keys(out).length > 0 ? out : null;
}

export function parseCreatedRoleActivities(raw: unknown): CreatedRoleActivityResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: CreatedRoleActivityResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const activityId = asPositiveInt(item.activity_id);
        if (activityId === null) continue;
        out.push({
            activity_id: activityId,
            role_label: asString(item.role_label) || 'Role',
            status: asString(item.status) || 'PUBLISHED',
        });
    }
    return out;
}

export function parseDeliveredGroups(raw: unknown): GroupDeliveryItemResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: GroupDeliveryItemResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const groupId = asString(item.group_id);
        const conversationId = asString(item.conversation_id);
        const name = asString(item.name);
        if (!name && !conversationId && !groupId) continue;
        const messageId = asString(item.message_id);
        const knowledgeError = asString(item.knowledge_error);
        const knowledgeSaved =
            item.knowledge_saved === true
                ? true
                : item.knowledge_saved === false
                  ? false
                  : null;
        out.push({
            group_id: groupId,
            conversation_id: conversationId,
            name: name || 'Group',
            message_id: messageId || null,
            seq: asPositiveInt(item.seq),
            knowledge_saved: knowledgeSaved,
            knowledge_item_id: asPositiveInt(item.knowledge_item_id),
            knowledge_error: knowledgeError || null,
        });
    }
    return out;
}

export function parseFailedGroups(raw: unknown): GroupDeliveryErrorResponse[] {
    if (!Array.isArray(raw)) return [];
    const out: GroupDeliveryErrorResponse[] = [];
    for (let i = 0; i < raw.length; i += 1) {
        const item = asRecord(raw[i]);
        if (!item) continue;
        const name = asString(item.name);
        const error = asString(item.error);
        const groupId = asString(item.group_id);
        const conversationId = asString(item.conversation_id);
        if (!name && !conversationId && !groupId) continue;
        out.push({
            group_id: groupId,
            conversation_id: conversationId,
            name: name || 'Group',
            error_code: asString(item.error_code),
            error: error || 'Delivery failed',
        });
    }
    return out;
}
