import type {
    ScheduledActionResponse,
    ScheduledActionStatus,
    ScheduledActionEventResponse,
} from '../models/chat.models';

/**
 * Fixed UTC+8 (Asia/Shanghai) date math shared by the scheduler UI.
 *
 * Android V8 builds vary in their `Intl.DateTimeFormat` timezone tables, so
 * campus-time labels and date picker conversions use explicit UTC+8 offsets.
 */
export const SHANGHAI_OFFSET_MS = 8 * 3_600_000;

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

const SHANGHAI_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ShanghaiDateParts {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    weekday: number;
}

function pad2(value: number): string {
    return `${value}`.padStart(2, '0');
}

function parseIsoMs(value: string | null | undefined): number | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
}

export function shanghaiPartsFromMs(ms: number): ShanghaiDateParts {
    const shifted = new Date(ms + SHANGHAI_OFFSET_MS);
    return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
        hour: shifted.getUTCHours(),
        minute: shifted.getUTCMinutes(),
        weekday: shifted.getUTCDay(),
    };
}

/** e.g. `Mon 28 Dec, 10:00` in fixed Asia/Shanghai time. */
export function formatShanghaiScheduleLabel(value: string | null | undefined): string {
    const ms = parseIsoMs(value);
    if (ms === null) return '';
    const parts = shanghaiPartsFromMs(ms);
    const month = SHANGHAI_MONTHS[parts.month - 1] ?? 'Jan';
    const weekday = SHANGHAI_WEEKDAYS[parts.weekday] ?? '';
    return `${weekday} ${parts.day} ${month}, ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** e.g. `28 Dec 2026, 10:00` in fixed Asia/Shanghai time. */
export function formatShanghaiDateTimeLabel(value: string | null | undefined): string {
    const ms = parseIsoMs(value);
    if (ms === null) return '';
    const parts = shanghaiPartsFromMs(ms);
    const month = SHANGHAI_MONTHS[parts.month - 1] ?? 'Jan';
    return `${parts.day} ${month} ${parts.year}, ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** Picker date value `YYYY-MM-DD` in fixed Asia/Shanghai time. */
export function formatCampusDateValue(value: string | number): string {
    const ms = typeof value === 'number' ? value : parseIsoMs(value);
    if (ms === null || !Number.isFinite(ms)) return '';
    const parts = shanghaiPartsFromMs(ms);
    return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/** Picker time value `HH:mm` in fixed Asia/Shanghai time. */
export function formatCampusTimeValue(value: string | number): string {
    const ms = typeof value === 'number' ? value : parseIsoMs(value);
    if (ms === null || !Number.isFinite(ms)) return '';
    const parts = shanghaiPartsFromMs(ms);
    return `${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

export function campusDatePartsFromIso(
    value: string | null | undefined,
): { date: string; time: string } | null {
    const ms = parseIsoMs(value);
    if (ms === null) return null;
    return {
        date: formatCampusDateValue(ms),
        time: formatCampusTimeValue(ms),
    };
}

/**
 * Convert a campus-time date/time pair (fixed UTC+8) to a UTC ISO string.
 * Returns null for malformed or non-existent calendar values.
 */
export function campusDateTimeToIso(
    dateValue: string,
    timeValue: string,
): string | null {
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeValue.trim());
    if (!dateMatch || !timeMatch) return null;
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    const hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2]);
    if (
        !Number.isInteger(year) ||
        !Number.isInteger(month) ||
        !Number.isInteger(day) ||
        !Number.isInteger(hour) ||
        !Number.isInteger(minute) ||
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > 31 ||
        hour < 0 ||
        hour > 23 ||
        minute < 0 ||
        minute > 59
    ) {
        return null;
    }
    const utcMs = Date.UTC(year, month - 1, day, hour - 8, minute, 0, 0);
    if (!Number.isFinite(utcMs)) return null;
    const check = new Date(utcMs + SHANGHAI_OFFSET_MS);
    if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day ||
        check.getUTCHours() !== hour ||
        check.getUTCMinutes() !== minute
    ) {
        return null;
    }
    return new Date(utcMs).toISOString();
}

/** Mirrors the Core contract bounds: now + 60s <= run_at <= now + 365 days. */
export function isValidScheduledRunAt(iso: string | null | undefined, nowMs: number): boolean {
    const ms = parseIsoMs(iso);
    if (ms === null) return false;
    const min = nowMs + 60_000;
    const max = nowMs + 365 * 86_400_000;
    return ms >= min && ms <= max;
}

export function formatDurationMinutes(minutes: number): string {
    const abs = Math.abs(Math.round(minutes));
    if (abs === 0) return '0 min';
    if (abs % 60 === 0) return `${abs / 60}h`;
    if (abs > 60) return `${Math.floor(abs / 60)}h ${abs % 60}m`;
    return `${abs} min`;
}

const ANCHOR_ACTIONS: Record<string, string> = {
    activity_start: 'starts',
    activity_end: 'ends',
    session_start: 'starts',
    session_end: 'ends',
    registration_open: 'opens',
    registration_close: 'closes',
};

/**
 * Human rule for `relative_to_event` triggers.
 * Example: offset -1440 with `session_start` and subject `Session 1`
 * becomes `24h before Session 1 starts`.
 */
export function relativeTriggerRuleLabel(
    offsetMinutes: number,
    anchor: string,
    subject = '',
): string {
    const action = ANCHOR_ACTIONS[anchor] ?? 'starts';
    let noun = subject.trim();
    if (!noun) {
        if (anchor === 'registration_open' || anchor === 'registration_close') {
            noun = 'registration';
        } else if (anchor === 'session_start' || anchor === 'session_end') {
            noun = 'session';
        } else {
            noun = 'activity';
        }
    }
    const phrase = anchor.startsWith('registration_')
        ? `registration ${action}`
        : `${noun} ${action}`;
    const raw = Number(offsetMinutes);
    const minutes = Number.isFinite(raw) ? Math.trunc(raw) : 0;
    if (minutes === 0) return `When ${phrase}`;
    const duration = formatDurationMinutes(minutes);
    return minutes < 0
        ? `${duration} before ${phrase}`
        : `${duration} after ${phrase}`;
}

export function formatWaitingDelayLabel(delayMinutes: number): string {
    const minutes = Number.isFinite(delayMinutes) ? Math.max(0, Math.trunc(delayMinutes)) : 0;
    if (minutes === 0) return 'Right after previous step';
    return `+${minutes} min after previous step`;
}

export const PAUSE_REASON_COPY: Record<string, string> = {
    activity_changed: 'Activity draft was edited after scheduling.',
    activity_facts_changed:
        'Activity venue or schedule changed — review notice text before sending.',
    anchor_session_deleted: 'The linked session was deleted — pick a new time.',
    trigger_time_passed:
        "The event moved and this reminder's time has already passed.",
};

export function pauseReasonCopy(reason: string | null | undefined): string {
    if (!reason) return 'Paused for review.';
    return PAUSE_REASON_COPY[reason] ?? 'Paused for review.';
}

export function requiresResumeTrigger(
    item: Pick<ScheduledActionResponse, 'pause_reason' | 'run_at'>,
    nowMs: number,
): boolean {
    if (
        item.pause_reason === 'trigger_time_passed' ||
        item.pause_reason === 'anchor_session_deleted'
    ) {
        return true;
    }
    const ms = parseIsoMs(item.run_at);
    return ms !== null && ms <= nowMs + 60_000;
}

export type ScheduledStatusTone =
    | 'blue'
    | 'slate'
    | 'teal'
    | 'amber'
    | 'green'
    | 'red'
    | 'neutral';

export interface ScheduledStatusMeta {
    label: string;
    tone: ScheduledStatusTone;
    running?: boolean;
}

export function scheduledStatusMeta(status: ScheduledActionStatus): ScheduledStatusMeta {
    switch (status) {
        case 'pending':
            return { label: 'Scheduled', tone: 'blue' };
        case 'waiting_parent':
            return { label: 'Waiting for previous step', tone: 'slate' };
        case 'running':
            return { label: 'Running…', tone: 'teal', running: true };
        case 'paused_stale':
            return { label: 'Paused · Review needed', tone: 'amber' };
        case 'succeeded':
            return { label: 'Completed', tone: 'green' };
        case 'failed':
            return { label: 'Failed', tone: 'red' };
        case 'cancelled':
            return { label: 'Cancelled', tone: 'neutral' };
        default:
            return { label: 'Scheduled', tone: 'neutral' };
    }
}

export function isScheduledActiveStatus(status: ScheduledActionStatus): boolean {
    return (
        status === 'waiting_parent' ||
        status === 'pending' ||
        status === 'running' ||
        status === 'paused_stale'
    );
}

export function isScheduledHistoryStatus(status: ScheduledActionStatus): boolean {
    return status === 'succeeded' || status === 'failed' || status === 'cancelled';
}

const ACTION_TYPE_LABELS: Record<string, string> = {
    post_group_notice: 'Group notice',
    publish_activity: 'Publish activity',
    update_activity: 'Update activity',
    add_session: 'Add session',
    update_session: 'Update session',
    create_attendance_window: 'Create attendance window',
    extend_attendance_window: 'Extend attendance window',
    activate_attendance_window: 'Activate attendance window',
    deactivate_attendance_window: 'Deactivate attendance window',
    assign_session_volunteers: 'Assign session volunteers',
    remove_session_volunteer: 'Remove session volunteer',
    add_group_knowledge: 'Add group knowledge',
    update_group_knowledge: 'Update group knowledge',
    remove_group_knowledge: 'Remove group knowledge',
};

export function scheduledActionTypeLabel(actionType: string): string {
    const key = actionType.trim();
    if (!key) return 'Scheduled action';
    if (ACTION_TYPE_LABELS[key]) return ACTION_TYPE_LABELS[key];
    const words = key.replace(/_/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Honest delivery summary for notice execution results,
 * e.g. `2/3 delivered · 1 failed`.
 */
export function scheduledDeliverySummary(item: ScheduledActionResponse): string {
    const result = item.execution_result;
    if (!result) return '';
    const delivered = Array.isArray(result.delivered_groups)
        ? result.delivered_groups.length
        : 0;
    const failed = Array.isArray(result.failed_groups)
        ? result.failed_groups.length
        : 0;
    const total = delivered + failed;
    if (total === 0) return '';
    return `${delivered}/${total} delivered${failed > 0 ? ` · ${failed} failed` : ''}`;
}

export function scheduledRuleLabel(item: ScheduledActionResponse): string {
    if (item.trigger_type !== 'relative_to_event') return '';
    const anchor = item.relative_anchor ?? '';
    const offset = typeof item.offset_minutes === 'number' ? item.offset_minutes : 0;
    let subject = '';
    if (anchor === 'session_start' || anchor === 'session_end') {
        subject = item.linked_session_id ? `Session ${item.linked_session_id}` : '';
    } else {
        subject = item.linked_activity_title ?? '';
    }
    return relativeTriggerRuleLabel(offset, anchor, subject);
}

export function scheduledRunLabel(item: ScheduledActionResponse): string {
    if (item.run_at_local_label && item.run_at_local_label.trim()) {
        return item.run_at_local_label.trim();
    }
    return formatShanghaiScheduleLabel(item.run_at);
}

export function scheduledEventLabel(event: ScheduledActionEventResponse): string {
    switch (event.event_type) {
        case 'created':
            return 'Created';
        case 'rescheduled':
            return 'Rescheduled';
        case 'edited':
            return 'Edited';
        case 'paused_stale':
            return 'Paused for review';
        case 'resumed':
            return 'Resumed';
        case 'attempted':
            return 'Attempted';
        case 'succeeded':
            return 'Completed';
        case 'failed':
            return 'Failed';
        case 'cancelled':
            return 'Cancelled';
        default:
            return 'Updated';
    }
}

export interface UiErrorInfo {
    status: number;
    code: string;
    message: string;
}

export function readUiError(error: unknown): UiErrorInfo {
    if (!error || typeof error !== 'object') {
        return { status: 0, code: '', message: '' };
    }
    const record = error as Record<string, unknown>;
    const data =
        record.data && typeof record.data === 'object' && !Array.isArray(record.data)
            ? (record.data as Record<string, unknown>)
            : null;
    const status =
        typeof record.statusCode === 'number'
            ? record.statusCode
            : typeof record.status === 'number'
              ? record.status
              : 0;
    const code =
        typeof record.code === 'string' && record.code.trim()
            ? record.code.trim()
            : data && typeof data.error === 'string'
              ? data.error.trim()
              : data && typeof data.code === 'string'
                ? data.code.trim()
                : '';
    const rawMessage = typeof record.message === 'string' ? record.message.trim() : '';
    const dataMessage =
        data && typeof data.message === 'string' ? data.message.trim() : '';
    const message =
        dataMessage ||
        (rawMessage && rawMessage !== 'Request failed' ? rawMessage : '');
    return { status, code, message };
}
