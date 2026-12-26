import type {
    ActivityEntryMode,
    ActivityRegistrationMode,
    ActivitySummary,
    CreateActivityRoleRequest,
    LinkActivityRoleRequest,
    SetSessionRolesRequest,
} from '@/app/data/models/activity.models';
import {
    extractActivityErrorCode,
    extractActivityErrorDetails,
    extractActivityErrorMessage,
} from '@/app/data/models/activity.models';

export interface CreateRoleFormValues {
    roleLabel: string;
    hostRoleLabel?: string;
    hostHasRoleLabel: boolean;
    title?: string;
    description?: string;
    entryMode: ActivityEntryMode;
    registrationMode: ActivityRegistrationMode;
    teamSizeMin?: string;
    teamSizeMax?: string;
    maxTeams?: string;
    maxWaitlistedTeams?: string;
    maxParticipants?: string;
    hasWaitlist: boolean;
    waitlistMax?: string;
    requiresApproval: boolean;
    eligibleSessionIds: number[];
    hostRegistrationOpen?: string | null;
    hostRegistrationClose?: string | null;
}

export interface LinkRoleFormValues {
    childActivityId: number | null;
    roleLabel: string;
    hostRoleLabel?: string;
    hostHasRoleLabel: boolean;
    eligibleSessionIds: number[];
}

export interface RoleActionErrorInfo {
    code: string;
    message: string;
    overlapCount: number | null;
    conflictingStudentIds: number[];
    activeActivityId: number | null;
    activeRoleLabel: string | null;
}

function parsePositiveInt(value?: string | null): number | null {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isInteger(parsed)) return null;
    return parsed;
}

function validateOptionalPositiveInt(value: string | undefined, label: string): string {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (!trimmed) return '';
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isInteger(parsed)) {
        return `${label} must be a positive whole number.`;
    }
    return '';
}

export function validateCreateRoleForm(form: CreateRoleFormValues): string {
    const roleLabel = form.roleLabel.trim();
    if (!roleLabel) return 'Role label is required.';
    if (roleLabel.length > 60) return 'Role label must be 60 characters or fewer.';

    if (!form.hostHasRoleLabel) {
        const hostRoleLabel = (form.hostRoleLabel ?? '').trim();
        if (hostRoleLabel.length > 60) return 'Host role label must be 60 characters or fewer.';
    }

    const title = (form.title ?? '').trim();
    if (title && title.length < 3) return 'Title must be at least 3 characters.';
    if (title.length > 255) return 'Title must be 255 characters or fewer.';

    const numericFields: Array<[string | undefined, string]> = [
        [form.teamSizeMin, 'Minimum team size'],
        [form.teamSizeMax, 'Maximum team size'],
        [form.maxTeams, 'Maximum teams'],
        [form.maxWaitlistedTeams, 'Maximum waitlisted teams'],
        [form.maxParticipants, 'Maximum participants'],
    ];
    if (form.hasWaitlist) {
        numericFields.push([form.waitlistMax, 'Waitlist size']);
    }
    for (const [value, label] of numericFields) {
        const error = validateOptionalPositiveInt(value, label);
        if (error) return error;
    }

    if (form.entryMode === 'WALK_IN') return '';

    if (form.registrationMode === 'TEAM') {
        const min = parsePositiveInt(form.teamSizeMin);
        const max = parsePositiveInt(form.teamSizeMax);
        if (min === null) return 'Minimum team size is required.';
        if (max === null) return 'Maximum team size is required.';
        if (min > max) {
            return 'Team size minimum cannot be greater than maximum.';
        }
        if (!form.hasWaitlist && (form.maxWaitlistedTeams ?? '').trim()) {
            return 'Enable the waitlist before setting its team limit.';
        }
    }
    return '';
}

export function validateHostSessionSelection(
    selectedIds: number[],
    hostSessionIds: number[],
): string {
    if (!hostSessionIds.length) return '';
    const allowed = new Set(hostSessionIds);
    if (!selectedIds.some((id) => allowed.has(id))) {
        return 'Select at least one Host session.';
    }
    return '';
}

export function buildCreateActivityRolePayload(form: CreateRoleFormValues): CreateActivityRoleRequest {
    const entryMode: ActivityEntryMode = form.entryMode === 'WALK_IN' ? 'WALK_IN' : 'REGISTERED';
    const registrationMode: ActivityRegistrationMode = entryMode === 'WALK_IN'
        ? 'INDIVIDUAL'
        : form.registrationMode === 'TEAM' ? 'TEAM' : 'INDIVIDUAL';
    const isWalkIn = entryMode === 'WALK_IN';
    const isTeam = !isWalkIn && registrationMode === 'TEAM';
    const waitlistEnabled = !isWalkIn && form.hasWaitlist === true;
    const title = (form.title ?? '').trim();
    const description = (form.description ?? '').trim();
    const eligibleSessionIds = form.eligibleSessionIds.length
        ? [...form.eligibleSessionIds]
        : null;

    const payload: CreateActivityRoleRequest = {
        role_label: form.roleLabel.trim(),
        entry_mode: entryMode,
        registration_mode: registrationMode,
        team_size_min: isTeam ? parsePositiveInt(form.teamSizeMin) : null,
        team_size_max: isTeam ? parsePositiveInt(form.teamSizeMax) : null,
        max_teams: isTeam ? parsePositiveInt(form.maxTeams) : null,
        max_waitlisted_teams: isTeam && waitlistEnabled ? parsePositiveInt(form.maxWaitlistedTeams) : null,
        max_participants: !isWalkIn && !isTeam ? parsePositiveInt(form.maxParticipants) : null,
        has_waitlist: waitlistEnabled,
        waitlist_max: !isWalkIn && !isTeam && waitlistEnabled
            ? parsePositiveInt(form.waitlistMax)
            : null,
        requires_approval: isWalkIn || isTeam ? false : form.requiresApproval === true,
        questionnaire_schema: {},
        reviewer_emails: [],
        registration_open: isWalkIn ? null : (form.hostRegistrationOpen ?? null),
        registration_close: isWalkIn ? null : (form.hostRegistrationClose ?? null),
        priority_departments: [],
        priority_academic_levels: [],
        required_platform_for_competition: null,
        eligible_session_ids: eligibleSessionIds,
        description: description || null,
    };

    if (!form.hostHasRoleLabel) {
        payload.host_role_label = (form.hostRoleLabel ?? '').trim() || 'Participant';
    }
    if (title) payload.title = title;

    return payload;
}

export function buildLinkActivityRolePayload(form: LinkRoleFormValues): LinkActivityRoleRequest {
    const payload: LinkActivityRoleRequest = {
        child_activity_id: Number(form.childActivityId),
        role_label: form.roleLabel.trim(),
        eligible_session_ids: form.eligibleSessionIds.length ? [...form.eligibleSessionIds] : null,
    };
    if (!form.hostHasRoleLabel) {
        payload.host_role_label = (form.hostRoleLabel ?? '').trim() || 'Participant';
    }
    return payload;
}

export function buildSetSessionRolesPayload(
    appliesToAllRoles: boolean,
    activityIds: number[],
): SetSessionRolesRequest {
    return {
        applies_to_all_roles: appliesToAllRoles,
        activity_ids: appliesToAllRoles ? [] : [...activityIds],
    };
}

export function filterLinkableActivities(
    activities: ActivitySummary[],
    hostActivityId: number,
    orgId: number | null | undefined,
): ActivitySummary[] {
    return activities.filter((activity) =>
        activity.id !== hostActivityId &&
        (orgId == null || activity.org_id === orgId) &&
        activity.parent_activity_id == null &&
        (activity.related_roles?.length ?? 0) === 0 &&
        (activity.status === 'DRAFT' || activity.status === 'PUBLISHED'),
    );
}

function readNumber(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return null;
}

export function parseRoleActionError(error: unknown, fallback = 'Request failed'): RoleActionErrorInfo {
    const failure = error && typeof error === 'object' ? error as { data?: unknown; message?: string } : null;
    const data = failure && 'data' in failure ? failure.data : error;
    const code = extractActivityErrorCode(data);
    const details = extractActivityErrorDetails(data);
    const overlapCount = readNumber(details.overlap_count);
    const conflictingStudentIds = Array.isArray(details.conflicting_student_ids)
        ? details.conflicting_student_ids.map((item) => Number(item)).filter((item) => Number.isFinite(item))
        : [];
    const activeActivityId = readNumber(details.active_activity_id);
    const activeRoleLabel = typeof details.active_role_label === 'string'
        ? details.active_role_label.trim() || null
        : null;

    let message: string;
    switch (code) {
        case 'OVERLAPPING_REGISTRATIONS': {
            const countText = overlapCount !== null
                ? `${overlapCount} student${overlapCount === 1 ? '' : 's'}`
                : 'Some students';
            const idText = conflictingStudentIds.length
                ? ` (IDs: ${conflictingStudentIds.join(', ')})`
                : '';
            message = `${countText} ${overlapCount === 1 ? 'is' : 'are'} already registered in both activities${idText}. Ask them to withdraw from one activity before linking.`;
            break;
        }
        case 'DUPLICATE_ROLE_LABEL':
            message = 'That role label is already used in this event. Choose a different label.';
            break;
        case 'WALK_IN_ROLE_ALREADY_EXISTS':
            message = 'This event already has a walk-in role. Only one walk-in role is allowed.';
            break;
        case 'CHILD_SESSIONS_MANAGED_ON_HOST':
            message = 'Sessions for this role are managed on the Host activity.';
            break;
        default:
            message = extractActivityErrorMessage(error, fallback);
            break;
    }

    return {
        code,
        message,
        overlapCount,
        conflictingStudentIds,
        activeActivityId,
        activeRoleLabel,
    };
}
