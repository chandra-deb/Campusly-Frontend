/**
 * Volunteer-display models (uni-app port of Flutter `volunteer_models.dart`).
 *
 * Style follows `activity.models.ts`: plain interfaces + `map*` functions.
 * Time-based behavior lives in pure predicate helpers taking an explicit
 * `nowMs` (default `Date.now()`), which keeps them deterministic and testable.
 *
 * ID rule: QR/HMAC always use `studentId` (the volunteer's student id),
 * never `assignmentId` (the session-volunteer record id).
 */

export interface ActiveWindow {
    id: number;
    windowNumber: number;
    /** ISO-8601 UTC, as sent by the backend. */
    opensAt: string;
    /** ISO-8601 UTC, as sent by the backend. */
    closesAt: string;
}

export interface VolunteerShiftInfo {
    /** DB record id of the assignment — NOT for QR codes. */
    assignmentId: number;
    /** Volunteer student id — USE THIS for QR/HMAC. */
    studentId: number;
    /** HMAC secret — memory only, never persisted or logged. */
    secretKey: string;
    sessionId: number;
    sessionNumber: number;
    activityTitle: string;
    activeWindows: ActiveWindow[];
    /** ISO-8601 UTC server time at shift start, or null when absent. */
    serverTime: string | null;
}

export interface VolunteerQRPayload {
    windowId: number;
    /** Actually the volunteer's student_id (backend contract). */
    volunteerId: number;
    token: string;
    /** Unix seconds when generated (informational only). */
    timestamp: number;
}

export interface VolunteerScan {
    studentName: string;
    universityStudentId: string;
    /** ISO-8601 UTC. */
    scannedAt: string;
    windowNumber: number;
    matchedActivityId: number | null;
    roleLabel: string | null;
}

export type VolunteerWindowStatus = 'ready' | 'upcoming' | 'none';

export interface VolunteerWindowInfo {
    id: number;
    startsAt: string;
    endsAt: string;
}

export interface VolunteerHomeWindowResponse {
    status: VolunteerWindowStatus;
    sessionId: number | null;
    studentId: number | null;
    activityTitle: string | null;
    orgName: string | null;
    sessionNumber: number | null;
    window: VolunteerWindowInfo | null;
    message: string | null;
}

export interface ClockDriftInfo {
    driftSeconds: number;
    isSevere: boolean;
    deviceAhead: boolean;
}

/** Warn at 10s (token lifetime), severe at 60s — matches Flutter. */
export const CLOCK_DRIFT_WARN_SECONDS = 10;
export const CLOCK_DRIFT_SEVERE_SECONDS = 60;

export interface ShiftEndResponse {
    message: string;
    durationMinutes: number;
    totalScans: number;
}

export interface VolunteerScansResponse {
    scans: VolunteerScan[];
    totalCount: number;
    serverTime: string;
}

export interface RegisteredStudent {
    /** Internal Student id — display/selection only. */
    studentId: number;
    /** University student number — this is what the mark endpoint takes. */
    universityId: string;
    name: string;
    department: string;
    year: number;
    activityId: number | null;
    roleLabel: string | null;
    isWalkInCandidate: boolean;
}

export interface RegisteredStudentsResponse {
    query: string;
    results: RegisteredStudent[];
    total: number;
}

export interface ManualMarkResponse {
    success: boolean;
    markedAt: string;
    message: string;
    /** Name of the volunteer who marked it, or null. */
    verifiedBy: string | null;
    matchedActivityId: number | null;
    roleLabel: string | null;
}

/** A volunteer assigned to a session (president management view). */
export interface VolunteerAssignment {
    /** DB record id of the assignment — NOT used by QR codes. */
    volunteerId: number;
    /** Volunteer's student id — the id assign/remove endpoints take. */
    studentId: number;
    universityStudentId: string;
    name: string;
    isActive: boolean;
    isOnShift: boolean;
    /** ISO-8601 UTC, or null when the volunteer never started a shift. */
    shiftStartedAt: string | null;
    totalScans: number;
}

// --- Window predicates ---

function toTime(value: string): number {
    return Date.parse(value);
}

export function isWindowOpen(window: ActiveWindow, nowMs: number = Date.now()): boolean {
    const now = nowMs;
    return now >= toTime(window.opensAt) && now <= toTime(window.closesAt);
}

export function isWindowExpired(window: ActiveWindow, nowMs: number = Date.now()): boolean {
    return nowMs > toTime(window.closesAt);
}

export function isWindowUpcoming(window: ActiveWindow, nowMs: number = Date.now()): boolean {
    return nowMs < toTime(window.opensAt);
}

/**
 * Display rule (ported from Flutter `ActiveWindow.shouldDisplay`):
 * show the active window, plus only the earliest upcoming one.
 */
export function shouldDisplayWindow(
    window: ActiveWindow,
    allWindows: ActiveWindow[],
    nowMs: number = Date.now(),
): boolean {
    if (isWindowOpen(window, nowMs)) {
        return true;
    }
    if (isWindowExpired(window, nowMs)) {
        return false;
    }
    const upcoming = allWindows
        .filter((w) => isWindowUpcoming(w, nowMs))
        .sort((a, b) => toTime(a.opensAt) - toTime(b.opensAt));
    return upcoming.length > 0 && upcoming[0].id === window.id;
}

/**
 * Close-countdown copy for a live window — same wording/rounding as the
 * president dashboard's `windowCountdownLabel`. Returns '' when `closesAt`
 * is unparseable so callers can hide the label.
 */
export function windowCloseCountdownLabel(closesAt: string, nowMs: number = Date.now()): string {
    const closesMs = Date.parse(closesAt);
    if (!Number.isFinite(closesMs)) {
        return '';
    }
    const remaining = closesMs - nowMs;
    if (remaining <= 0) {
        return 'Closing now';
    }
    const minutes = Math.ceil(remaining / 60000);
    return minutes <= 1 ? 'Closes in under a minute' : `Closes in ${minutes} min`;
}

// --- Home-window helpers ---

export function isVolunteerWindowReady(response: VolunteerHomeWindowResponse): boolean {
    return response.status === 'ready';
}

export function isVolunteerWindowUpcoming(response: VolunteerHomeWindowResponse): boolean {
    return response.status === 'upcoming';
}

export function hasActiveVolunteerWindow(response: VolunteerHomeWindowResponse): boolean {
    return response.status === 'ready' || response.status === 'upcoming';
}

// --- Clock drift ---

/**
 * Compare device clock against server time + elapsed local time.
 * Returns null when drift is within tolerance or server time is unknown.
 */
export function detectClockDrift(
    serverTimeIso: string | null | undefined,
    localTimeAtSyncMs: number | null | undefined,
    nowMs: number = Date.now(),
): ClockDriftInfo | null {
    if (!serverTimeIso || localTimeAtSyncMs == null) {
        return null;
    }
    const serverTimeMs = Date.parse(serverTimeIso);
    if (!Number.isFinite(serverTimeMs)) {
        return null;
    }
    const expectedServerNow = serverTimeMs + (nowMs - localTimeAtSyncMs);
    const driftSeconds = Math.abs(Math.round((nowMs - expectedServerNow) / 1000));
    if (driftSeconds <= CLOCK_DRIFT_WARN_SECONDS) {
        return null;
    }
    return {
        driftSeconds,
        isSevere: driftSeconds > CLOCK_DRIFT_SEVERE_SECONDS,
        deviceAhead: nowMs > expectedServerNow,
    };
}

// --- Mappers ---

export function unwrapApiPayload<T>(raw: unknown): T {
    if (Array.isArray(raw)) {
        return raw as T;
    }
    const source = asRecord(raw);
    if ('data' in source) {
        return source.data as T;
    }
    if ('result' in source) {
        return source.result as T;
    }
    if ('results' in source) {
        return source.results as T;
    }
    if ('item' in source) {
        return source.item as T;
    }
    return raw as T;
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
    if (typeof value === 'object' && value !== null) {
        return value as UnknownRecord;
    }
    return {};
}

/**
 * Stable machine-readable error code from an API error body.
 * The backend has used both a nested `{ details: { error_code } }` envelope
 * and a flat `{ error_code }`; accept either, preferring the nested form.
 */
export function extractErrorCode(data: unknown): string {
    const source = asRecord(data);
    const details = asRecord(source.details);
    const candidates = [
        details.error_code,
        details.code,
        source.error_code,
        source.code,
    ];
    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate) {
            return candidate;
        }
    }
    return '';
}

/** Error `details` object from an API error body, or an empty object. */
export function extractErrorDetails(data: unknown): Record<string, unknown> {
    return asRecord(asRecord(data).details);
}

function readString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function readNullableString(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
}

function readNumber(value: unknown, fallback = 0): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === 'string') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }
    return fallback;
}

function readNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined) {
        return null;
    }
    return readNumber(value);
}

export function mapActiveWindow(raw: unknown): ActiveWindow {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        windowNumber: readNumber(source.window_number),
        opensAt: readString(source.opens_at),
        closesAt: readString(source.closes_at),
    };
}

export function mapVolunteerShiftInfo(raw: unknown): VolunteerShiftInfo {
    const source = asRecord(raw);
    const windows = Array.isArray(source.active_windows)
        ? source.active_windows.map(mapActiveWindow)
        : [];
    const serverTime = source.server_time;
    return {
        // Backend has used both `assignment_id` and legacy `volunteer_id` here.
        assignmentId: readNumber(source.assignment_id ?? source.volunteer_id),
        studentId: readNumber(source.student_id),
        secretKey: readString(source.secret_key),
        sessionId: readNumber(source.session_id),
        sessionNumber: readNumber(source.session_number),
        activityTitle: readString(source.activity_title, 'Activity'),
        activeWindows: windows,
        serverTime:
            typeof serverTime === 'number'
                ? new Date(serverTime * 1000).toISOString()
                : readNullableString(serverTime),
    };
}

/**
 * High-water mark for incremental scan polling.
 * Uses max(scannedAt) — ISO-8601 UTC strings sort lexicographically —
 * instead of assuming the backend returns newest-first.
 */
export function latestScanTimestamp(scans: VolunteerScan[]): string | null {
    let latest: string | null = null;
    for (const scan of scans) {
        if (typeof scan.scannedAt === 'string' && scan.scannedAt) {
            if (latest === null || scan.scannedAt > latest) {
                latest = scan.scannedAt;
            }
        }
    }
    return latest;
}

export function mapVolunteerScan(raw: unknown): VolunteerScan {
    const source = asRecord(raw);
    return {
        studentName: readString(source.student_name, 'Unknown'),
        universityStudentId: readString(source.university_student_id, 'N/A'),
        scannedAt: readString(source.scanned_at),
        windowNumber: readNumber(source.window_number),
        matchedActivityId: readNullableNumber(source.matched_activity_id),
        roleLabel: readNullableString(source.role_label)?.trim() || null,
    };
}

export function mapVolunteerHomeWindowResponse(raw: unknown): VolunteerHomeWindowResponse {
    const source = asRecord(raw);
    const status = readString(source.status);
    const windowRaw = asRecord(source.window);
    return {
        status: status === 'ready' || status === 'upcoming' ? status : 'none',
        sessionId: readNullableNumber(source.session_id),
        studentId: readNullableNumber(source.student_id),
        activityTitle: readNullableString(source.activity_title),
        orgName: readNullableString(source.org_name),
        sessionNumber: readNullableNumber(source.session_number),
        window:
            source.window == null
                ? null
                : {
                    id: readNumber(windowRaw.id),
                    startsAt: readString(windowRaw.starts_at),
                    endsAt: readString(windowRaw.ends_at),
                },
        message: readNullableString(source.message),
    };
}

export function mapShiftEndResponse(raw: unknown): ShiftEndResponse {
    const source = asRecord(raw);
    const stats = asRecord(source.stats);
    return {
        message: readString(source.message),
        durationMinutes: readNumber(stats.duration_minutes),
        totalScans: readNumber(stats.total_scans),
    };
}

export function mapVolunteerScansResponse(raw: unknown): VolunteerScansResponse {
    const source = asRecord(raw);
    return {
        scans: Array.isArray(source.scans) ? source.scans.map(mapVolunteerScan) : [],
        totalCount: readNumber(source.total_count),
        serverTime: readString(source.server_time),
    };
}

export function mapRegisteredStudent(raw: unknown): RegisteredStudent {
    const source = asRecord(raw);
    return {
        studentId: readNumber(source.student_id),
        universityId: readString(source.university_id),
        name: readString(source.name, 'Unknown'),
        department: readString(source.department),
        year: readNumber(source.year),
        activityId: readNullableNumber(source.activity_id),
        roleLabel: readNullableString(source.role_label)?.trim() || null,
        isWalkInCandidate: source.is_walk_in_candidate === true,
    };
}

export function mapRegisteredStudentsResponse(raw: unknown): RegisteredStudentsResponse {
    // Unwrap only a genuine `{ data: ... }` envelope here. The shared
    // `unwrapApiPayload` also treats a top-level `results` key as an envelope,
    // which would discard this endpoint's own `{ query, results, total }` body
    // and leave `query`/`total` unrecoverable.
    if (Array.isArray(raw)) {
        const bare = raw.map(mapRegisteredStudent);
        return { query: '', results: bare, total: bare.length };
    }
    const envelope = asRecord(raw);
    const source = asRecord(envelope.data ?? raw);
    const results = Array.isArray(source.results) ? source.results.map(mapRegisteredStudent) : [];
    return {
        query: readString(source.query),
        results,
        total: readNumber(source.total, results.length),
    };
}

export function mapVolunteerAssignment(raw: unknown): VolunteerAssignment {
    const source = asRecord(raw);
    return {
        volunteerId: readNumber(source.volunteer_id),
        studentId: readNumber(source.student_id),
        universityStudentId: readString(source.university_student_id),
        name: readString(source.name, 'Unknown'),
        isActive: source.is_active !== false,
        isOnShift: source.is_on_shift === true,
        shiftStartedAt: readNullableString(source.shift_started_at),
        totalScans: readNumber(source.total_scans),
    };
}

export function mapSessionVolunteers(raw: unknown): VolunteerAssignment[] {
    // Same envelope caveat as mapRegisteredStudentsResponse: unwrap only a
    // genuine `{ data: ... }` wrapper, since the endpoint body has its own
    // top-level `volunteers` key (and `session_id`/`activity_title` siblings).
    if (Array.isArray(raw)) {
        return raw.map(mapVolunteerAssignment);
    }
    const envelope = asRecord(raw);
    const source = asRecord(envelope.data ?? raw);
    return Array.isArray(source.volunteers)
        ? source.volunteers.map(mapVolunteerAssignment)
        : [];
}

export function mapManualMarkResponse(raw: unknown): ManualMarkResponse {
    const source = asRecord(raw);
    return {
        success: source.success === true,
        markedAt: readString(source.marked_at),
        message: readString(source.message),
        verifiedBy: readNullableString(source.verified_by),
        matchedActivityId: readNullableNumber(source.matched_activity_id),
        roleLabel: readNullableString(source.role_label)?.trim() || null,
    };
}
