import type { MyRegistrationsResponse } from './activity.models';
import {
    extractActivityErrorCode,
    extractActivityErrorDetails,
    extractActivityErrorMessage,
} from './activity.models';
import type {
    StudentTeam,
    Team,
    TeamScheduleCorrection,
    TeamScheduleOperation,
} from './team.models';

export interface TeamMutation {
    url: string;
    body: Record<string, unknown>;
    key: string;
}

export interface TeamScheduleCorrectionInput {
    reason: string;
    operation: TeamScheduleOperation;
    session_id?: number | string | null;
    session_date?: string;
    start_time?: string;
    end_time?: string;
    location?: string | null;
    registration_open?: string | null;
    registration_close?: string | null;
}

export interface TeamErrorInfo {
    code: string;
    message: string;
    details: Record<string, unknown>;
}

let idempotencySequence = 0;

/**
 * Android V8 has no guaranteed `crypto.randomUUID`, so keys are generated from
 * a monotonic counter plus multiple Math.random segments and the clock. Pure JS
 * keeps retries stable across H5 and app-plus without browser globals.
 */
export function createIdempotencyKey(): string {
    idempotencySequence = (idempotencySequence + 1) % 1_000_000;
    const randomSegment = () => Math.random().toString(36).slice(2, 10);
    const stamp = Date.now().toString(36);
    return `team-${stamp}-${idempotencySequence.toString(36)}-${randomSegment()}-${randomSegment()}`;
}

/** Backwards-compatible alias for callers ported from the earlier team branch. */
export function newTeamRequestKey(): string {
    return createIdempotencyKey();
}

/** Freeze the submitted payload against subsequent form edits, including arrays. */
export function makeTeamMutation(
    url: string,
    body: Record<string, unknown>,
    key: string = createIdempotencyKey(),
): TeamMutation {
    return {
        url,
        body: JSON.parse(JSON.stringify(body)) as Record<string, unknown>,
        key,
    };
}

export function teamClockOffset(serverTime: string, deviceTime = Date.now()): number {
    const parsed = Date.parse(serverTime);
    return Number.isFinite(parsed) ? parsed - deviceTime : 0;
}

export function teamRemainingSeconds(deadline: string, serverNow: number): number {
    const parsed = Date.parse(deadline);
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(0, Math.ceil((parsed - serverNow) / 1000));
}

export function formatTeamCountdown(seconds: number): string {
    const safe = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
    return `${minutes}m ${secs}s`;
}

/** Team memberships win over their per-person compatibility projections. */
export function mergeTeamRegistrations(response: MyRegistrationsResponse): MyRegistrationsResponse {
    const teams = new Map<string, StudentTeam>(
        response.team_registrations.map((team) => [`${team.activity_id}:${team.student_id}`, team]),
    );
    return {
        ...response,
        registrations: response.registrations.filter(
            (registration) => !teams.has(`${registration.activity_id}:${registration.student_id}`),
        ),
        team_registrations: [...teams.values()],
    };
}

const TEAM_OUTCOME_MESSAGES: Record<string, string> = {
    SELF_WITHDRAWAL: 'You left the team.',
    LEADER_REMOVAL: 'The leader removed you from the team.',
    TEAM_WITHDRAWAL: 'The leader withdrew the whole team.',
    ADMINISTRATIVE_REMOVAL: 'An organizer ended this membership.',
    GRACE_CANCELLATION: 'The team remained incomplete when its grace period ended.',
    BOUNDARY_CANCELLATION: 'The team was incomplete at the membership deadline.',
    WAITLIST_EXPIRATION: 'The waiting team did not receive a place before the deadline.',
    ACTIVITY_CANCELLED: 'The activity was cancelled.',
};

export function teamOutcomeText(reason: string | null | undefined): string {
    const key = typeof reason === 'string' ? reason : '';
    return TEAM_OUTCOME_MESSAGES[key] || 'This membership has ended.';
}

export function teamErrorData(error: unknown): unknown {
    if (typeof error !== 'object' || error === null) return undefined;
    if ('data' in error) return (error as { data?: unknown }).data;
    return undefined;
}

export function teamHttpStatus(error: unknown): number {
    if (typeof error !== 'object' || error === null) return -1;
    const status = (error as { statusCode?: unknown }).statusCode;
    return typeof status === 'number' ? status : -1;
}

export function teamErrorCode(error: unknown): string {
    return extractActivityErrorCode(teamErrorData(error));
}

export function teamErrorDetails(error: unknown): Record<string, unknown> {
    return extractActivityErrorDetails(teamErrorData(error));
}

export function ambiguousTeamFailure(error: unknown): boolean {
    const status = teamHttpStatus(error);
    const code = teamErrorCode(error);
    return status === 0
        || status >= 500
        || code === 'TEAM_RETRY_REQUIRED'
        || code === 'TEAM_SERVICE_UNAVAILABLE'
        || code === 'TEAM_RECONCILIATION_UNAVAILABLE';
}

const TEAM_ERROR_MESSAGES: Record<string, string> = {
    TEAM_REGISTRATION_DISABLED: 'New team registration is disabled.',
    CANCELLED_FROM_EVENT: 'You were removed from this event by an organizer and can\'t register for a team.',
    TEAM_REGISTRATION_CLOSED: 'Team registration is closed.',
    TEAM_ACTIVITY_UNAVAILABLE: 'This activity is not accepting team registration right now.',
    TEAM_MODE_REQUIRED: 'This activity uses individual registration.',
    TEAM_VERSION_CONFLICT: 'The team changed. Refresh the roster and retry.',
    TEAM_CAPACITY_FULL: 'All team places are occupied.',
    TEAM_WAITLIST_FULL: 'The team waitlist is full.',
    TEAM_SIZE_INVALID: 'Check the team size and selected students.',
    STUDENT_ALREADY_IN_TEAM: 'One of the selected students already belongs to a team.',
    MEMBER_INELIGIBLE: 'One of the selected students is not eligible for this team.',
    TEAM_PROJECTION_CONFLICT: 'Team registration is temporarily unavailable. Please retry later.',
    TEAM_RETRY_REQUIRED: 'Team registration is busy. Retry the same action.',
    TEAM_SERVICE_UNAVAILABLE: 'Team registration is temporarily unavailable. Please retry.',
    TEAM_RECONCILIATION_UNAVAILABLE: 'Team registration is temporarily unavailable. Please retry.',
    MEMBERSHIP_LOCKED: 'Team memberships are locked.',
    LEADER_MUST_WITHDRAW_TEAM: 'The team leader must withdraw the whole team.',
    TEAM_LEADER_REQUIRED: 'Only the team leader can perform this action.',
    TEAM_AUTHORITY_REQUIRED: 'Only the organization president can manage teams.',
    TEAM_MINIMUM_WAIVER_REQUIRED: 'Choose whether to retain or cancel a team below the minimum size.',
    TEAM_MINIMUM_WAIVER_NOT_AVAILABLE: 'Waivers are only available at the membership boundary. Repair the team during grace or cancel it.',
    TEAM_SEARCH_QUERY_INVALID: 'Enter at least two characters to search students.',
    TEAM_SEARCH_UNAVAILABLE: 'Student search is temporarily unavailable.',
    TEAM_NOT_ACTIVE: 'The team is no longer active.',
    TEAM_NOT_WAITLISTED: 'Only a waiting team may be confirmed.',
    TEAM_ALREADY_ACTIVE: 'Only an ended team can be reinstated.',
    TEAM_NO_CHANGE: 'This change would not modify the team.',
    TEAM_MEMBER_NOT_FOUND: 'That student is no longer on the team.',
    TEAM_NOT_FOUND: 'Team not found.',
    TEAM_SCHEDULE_REQUIRED: 'Set the session schedule before managing this team activity.',
    TEAM_SCHEDULE_INVALID: 'Enter a valid session date, start time and end time.',
    TEAM_SESSION_NOT_FOUND: 'The selected session does not belong to this activity.',
    CHILD_SESSIONS_MANAGED_ON_HOST: 'Sessions and schedule corrections are managed on the Host activity.',
};

export function parseTeamError(error: unknown, fallback = 'Team request failed'): TeamErrorInfo {
    const code = teamErrorCode(error);
    const details = teamErrorDetails(error);
    if (code === 'ALREADY_IN_OTHER_ROLE') {
        const roleLabel = typeof details.active_role_label === 'string'
            ? details.active_role_label.trim()
            : '';
        return {
            code,
            message: roleLabel
                ? `You are already in the ${roleLabel} role for this event.`
                : 'You are already in another role for this event.',
            details,
        };
    }
    if (code && TEAM_ERROR_MESSAGES[code]) {
        return { code, message: TEAM_ERROR_MESSAGES[code], details };
    }
    return {
        code,
        message: extractActivityErrorMessage(error, fallback),
        details,
    };
}

export function teamErrorMessage(error: unknown, fallback = 'Team request failed'): string {
    return parseTeamError(error, fallback).message;
}

export function readTeamConflictRole(details: Record<string, unknown>): {
    activity_id: number;
    role_label: string;
} | null {
    const activityId = Number(details.active_activity_id);
    const roleLabel = typeof details.active_role_label === 'string'
        ? details.active_role_label.trim()
        : '';
    if (!Number.isFinite(activityId) || activityId <= 0 || !roleLabel) return null;
    return { activity_id: activityId, role_label: roleLabel };
}

function isPositiveInteger(value: number): boolean {
    return Number.isInteger(value) && value > 0;
}

export function validateTeamScheduleCorrection(input: TeamScheduleCorrectionInput): string {
    if (!input.reason || !input.reason.trim()) return 'Enter a reason for this schedule correction.';
    if (input.reason.trim().length > 1000) return 'Reason must be 1000 characters or fewer.';
    if (!['create', 'update', 'delete'].includes(input.operation)) return 'Choose a schedule operation.';

    if (input.operation === 'update' || input.operation === 'delete') {
        const sessionId = Number(input.session_id);
        if (!isPositiveInteger(sessionId)) return 'Choose the session to update or delete.';
    }

    if (input.operation === 'delete') return '';

    const sessionDate = (input.session_date ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) return 'Choose a valid session date.';
    const startRaw = (input.start_time ?? '').trim();
    const endRaw = (input.end_time ?? '').trim();
    const start = Date.parse(startRaw);
    const end = Date.parse(endRaw);
    if (!startRaw || !endRaw || !Number.isFinite(start) || !Number.isFinite(end)) {
        return 'Enter valid session start and end times.';
    }
    if (end <= start) return 'Session end time must be after the start time.';
    if (startRaw.slice(0, 10) !== sessionDate) {
        return 'Session date must match the start date.';
    }
    if ((input.location ?? '').trim().length > 500) return 'Location must be 500 characters or fewer.';

    const registrationOpen = (input.registration_open ?? '').trim();
    const registrationClose = (input.registration_close ?? '').trim();
    if (registrationOpen && !Number.isFinite(Date.parse(registrationOpen))) return 'Enter a valid registration opening time.';
    if (registrationClose && !Number.isFinite(Date.parse(registrationClose))) return 'Enter a valid registration closing time.';
    if (registrationOpen && registrationClose && Date.parse(registrationOpen) >= Date.parse(registrationClose)) {
        return 'Registration opening must be before closing.';
    }
    return '';
}

/**
 * Build the exact `TeamScheduleCorrection` body. `Command` forbids extra
 * fields: create must omit `session_id`, and delete must omit session fields.
 */
export function buildTeamScheduleCorrection(input: TeamScheduleCorrectionInput): TeamScheduleCorrection {
    const validation = validateTeamScheduleCorrection(input);
    if (validation) throw new Error(validation);
    const reason = input.reason.trim();
    if (input.operation === 'delete') {
        return {
            reason,
            operation: 'delete',
            session_id: Number(input.session_id),
        };
    }
    const payload: TeamScheduleCorrection = {
        reason,
        operation: input.operation,
        session_date: (input.session_date ?? '').trim(),
        start_time: (input.start_time ?? '').trim(),
        end_time: (input.end_time ?? '').trim(),
        location: (input.location ?? '').trim() || null,
    };
    if (input.operation === 'update') {
        payload.session_id = Number(input.session_id);
    }
    const registrationOpen = (input.registration_open ?? '').trim();
    const registrationClose = (input.registration_close ?? '').trim();
    if (registrationOpen) payload.registration_open = registrationOpen;
    if (registrationClose) payload.registration_close = registrationClose;
    return payload;
}

export type { Team };
