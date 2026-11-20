/**
 * Special Check models — defensive mappers + status → UI helpers.
 *
 * Style follows `volunteer.models.ts`: plain interfaces + `map*` functions with
 * local `asRecord` / `readString` / `readNumber` / `readNullableString` helpers.
 * Every mapper tolerates missing, null and wrong-typed fields so the three
 * Special Check pages can render a stable shape regardless of the backend body.
 *
 * This module is intentionally free of runtime `@/` imports: `.mjs` tests load
 * it directly through Node's TS type stripping, which cannot resolve aliases.
 */

// --- Interfaces ---

export interface SpecialCheckWindow {
    id: number;
    activityId: number;
    isOpen: boolean;
    openedAt: string;
    /** ISO-8601 UTC, or null when the window was never closed. */
    closedAt: string | null;
    openedByUserId: string | null;
    totalMarked: number;
}

export type SpecialCheckWindowPhase = 'never' | 'open' | 'closed';

export interface SpecialCheckListItem {
    specialCheckId: number;
    studentId: number;
    universityId: string;
    name: string;
    department: string;
    year: number;
    method: string;
    markedAt: string;
    markedByName: string | null;
    isValid: boolean;
}

export interface SpecialChecksList {
    activityId: number;
    activityTitle: string;
    windowOpen: boolean;
    total: number;
    checks: SpecialCheckListItem[];
}

export interface ActivateSpecialQr {
    studentId: number;
    activityId: number;
    activityTitle: string;
    /** HMAC secret — memory only, never persisted or logged. */
    secretKey: string;
    rotationIntervalSeconds: number;
    /** Unix seconds, the anchor for the 30s rotation phase. */
    serverTime: number;
    windowOpenedAt: string;
}

export interface MySpecialCheck {
    activityId: number;
    activityTitle: string;
    method: string;
    markedAt: string;
    markedByName: string | null;
}

export interface MySpecialChecksList {
    total: number;
    checks: MySpecialCheck[];
}

export interface SpecialCheckStudent {
    studentId: number;
    universityId: string;
    name: string;
    department: string;
    year: number;
}

export interface SpecialCheckStudentSearch {
    query: string;
    results: SpecialCheckStudent[];
    total: number;
}

/** Same shape as `SpecialCheckStudent`; kept as a distinct name for scan results. */
export interface ScanResultStudent {
    studentId: number;
    universityId: string;
    name: string;
    department: string;
    year: number;
}

export interface ScanResult {
    /** Kept as a plain string so unknown future statuses still map safely. */
    status: 'MARKED' | 'ALREADY_MARKED' | string;
    message: string;
    student: ScanResultStudent;
    method: string;
    markedAt: string;
    markedByName: string | null;
}

/** Per-ID outcome of a president bulk mark. */
export interface BulkMarkResult {
    studentNumber: string;
    status: 'MARKED' | 'ALREADY_MARKED' | 'NOT_FOUND' | 'NOT_REGISTERED' | string;
    message: string;
    student: ScanResultStudent | null;
    markedAt: string | null;
    markedByName: string | null;
}

/** Aggregate counters + per-ID outcomes returned by the bulk-mark endpoint. */
export interface BulkMarkSummary {
    total: number;
    marked: number;
    alreadyMarked: number;
    failed: number;
    results: BulkMarkResult[];
}

export interface VolunteerSpecialStatus {
    isOnShift: boolean;
    windowOpen: boolean;
    activityId: number;
    activityTitle: string;
    /** Unix seconds. */
    serverTime: number;
    totalMarked: number;
}

// --- Local helpers (mirror volunteer.models.ts) ---

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
    if (typeof value === 'object' && value !== null) {
        return value as UnknownRecord;
    }
    return {};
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

// --- Status / message helpers ---

/**
 * Find the student's mark for one activity inside their `/me/special-checks`
 * history. A student can only be marked once per activity, so the first match
 * is authoritative. Returns null for empty history or a missing activity id.
 */
export function findSpecialCheckForActivity(
    history: MySpecialChecksList | null,
    activityId: number | null,
): MySpecialCheck | null {
    if (!history || activityId === null) {
        return null;
    }
    return history.checks.find((check) => check.activityId === activityId) ?? null;
}

/** `MARKED` is the only success tone; duplicates and unknown statuses are neutral info. */
export function scanStatusTone(status: string): 'success' | 'info' {
    return status === 'MARKED' ? 'success' : 'info';
}

/**
 * Read the server message from the CAMS envelope and return it verbatim.
 * Never parse the text — callers branch only on HTTP status / scan `status`.
 */
export function extractSpecialCheckMessage(raw: unknown): string {
    const source = asRecord(raw);
    const direct = source.message;
    if (typeof direct === 'string') {
        return direct;
    }
    return readString(asRecord(source.data).message);
}

// --- Mappers ---

export function mapSpecialCheckWindow(raw: unknown): SpecialCheckWindow {
    const source = asRecord(raw);
    return {
        id: readNumber(source.id),
        activityId: readNumber(source.activity_id),
        isOpen: source.is_open === true,
        openedAt: readString(source.opened_at),
        closedAt: readNullableString(source.closed_at),
        openedByUserId: readNullableString(source.opened_by_user_id),
        totalMarked: readNumber(source.total_marked),
    };
}

/** A record with `id === 0` is the backend's "never opened" sentinel. */
export function windowPhase(window: SpecialCheckWindow): SpecialCheckWindowPhase {
    if (window.id === 0) {
        return 'never';
    }
    return window.isOpen ? 'open' : 'closed';
}

export function mapSpecialCheckListItem(raw: unknown): SpecialCheckListItem {
    const source = asRecord(raw);
    return {
        specialCheckId: readNumber(source.special_check_id),
        studentId: readNumber(source.student_id),
        universityId: readString(source.university_id),
        name: readString(source.name),
        department: readString(source.department),
        year: readNumber(source.year),
        method: readString(source.method),
        markedAt: readString(source.marked_at),
        markedByName: readNullableString(source.marked_by_name),
        isValid: source.is_valid !== false,
    };
}

export function mapSpecialChecksList(raw: unknown): SpecialChecksList {
    const source = asRecord(raw);
    const checks = Array.isArray(source.checks)
        ? source.checks.map(mapSpecialCheckListItem)
        : [];
    return {
        activityId: readNumber(source.activity_id),
        activityTitle: readString(source.activity_title),
        windowOpen: source.window_open === true,
        total: readNumber(source.total, checks.length),
        checks,
    };
}

export function mapActivateSpecialQr(raw: unknown): ActivateSpecialQr {
    const source = asRecord(raw);
    return {
        studentId: readNumber(source.student_id),
        activityId: readNumber(source.activity_id),
        activityTitle: readString(source.activity_title),
        secretKey: readString(source.secret_key),
        rotationIntervalSeconds: readNumber(source.rotation_interval_seconds),
        serverTime: readNumber(source.server_time),
        windowOpenedAt: readString(source.window_opened_at),
    };
}

function mapMySpecialCheck(raw: unknown): MySpecialCheck {
    const source = asRecord(raw);
    return {
        activityId: readNumber(source.activity_id),
        activityTitle: readString(source.activity_title),
        method: readString(source.method),
        markedAt: readString(source.marked_at),
        markedByName: readNullableString(source.marked_by_name),
    };
}

export function mapMySpecialChecks(raw: unknown): MySpecialChecksList {
    const source = asRecord(raw);
    const checks = Array.isArray(source.checks) ? source.checks.map(mapMySpecialCheck) : [];
    return {
        total: readNumber(source.total, checks.length),
        checks,
    };
}

export function mapSpecialCheckStudent(raw: unknown): SpecialCheckStudent {
    const source = asRecord(raw);
    return {
        studentId: readNumber(source.student_id),
        universityId: readString(source.university_id),
        name: readString(source.name),
        department: readString(source.department),
        year: readNumber(source.year),
    };
}

export function mapSpecialCheckStudentSearch(raw: unknown): SpecialCheckStudentSearch {
    // Unwrap only a genuine `{ data: ... }` envelope. The shared
    // `unwrapApiPayload` also treats a top-level `results` key as an envelope,
    // which would discard this endpoint's own `{ query, results, total }` body.
    if (Array.isArray(raw)) {
        const results = raw.map(mapSpecialCheckStudent);
        return { query: '', results, total: results.length };
    }
    const envelope = asRecord(raw);
    const source = asRecord(envelope.data ?? raw);
    const results = Array.isArray(source.results)
        ? source.results.map(mapSpecialCheckStudent)
        : [];
    return {
        query: readString(source.query),
        results,
        total: readNumber(source.total, results.length),
    };
}

export function mapScanResult(raw: unknown): ScanResult {
    const source = asRecord(raw);
    return {
        status: readString(source.status),
        message: readString(source.message),
        student: mapSpecialCheckStudent(source.student),
        method: readString(source.method),
        markedAt: readString(source.marked_at),
        markedByName: readNullableString(source.marked_by_name),
    };
}

export function mapBulkMarkResult(raw: unknown): BulkMarkResult {
    const source = asRecord(raw);
    return {
        studentNumber: readString(source.student_number),
        status: readString(source.status),
        message: readString(source.message),
        student: source.student ? mapSpecialCheckStudent(source.student) : null,
        markedAt: readNullableString(source.marked_at),
        markedByName: readNullableString(source.marked_by_name),
    };
}

export function mapBulkMarkSummary(raw: unknown): BulkMarkSummary {
    const source = asRecord(raw);
    const results = Array.isArray(source.results)
        ? source.results.map(mapBulkMarkResult)
        : [];
    return {
        total: readNumber(source.total, results.length),
        marked: readNumber(source.marked),
        alreadyMarked: readNumber(source.already_marked),
        failed: readNumber(source.failed),
        results,
    };
}

export function mapVolunteerSpecialStatus(raw: unknown): VolunteerSpecialStatus {
    const source = asRecord(raw);
    return {
        isOnShift: source.is_on_shift === true,
        windowOpen: source.window_open === true,
        activityId: readNumber(source.activity_id),
        activityTitle: readString(source.activity_title),
        serverTime: readNumber(source.server_time),
        totalMarked: readNumber(source.total_marked),
    };
}
