// Student blocks: presidents can block students from registering for their
// organization's activities. See the "Student Blocks — Frontend Integration Guide".
// NOTE: keep this file free of `@/` runtime imports so it stays unit-testable with node.

type UnknownRecord = Record<string, unknown>;

export interface BlockStudentInfo {
    student_id: number;
    university_id: string;
    name: string;
    department: string | null;
    year: number | null;
}

export interface BlockCandidate extends BlockStudentInfo {
    registered_activity_ids: number[];
    already_blocked: boolean;
}

export interface BlockCandidatesResponse {
    source_activity_ids: number[];
    total: number;
    candidates: BlockCandidate[];
}

export interface CreateBlocksPayload {
    source_activity_ids?: number[];
    student_ids?: number[];
    exclude_student_ids?: number[];
    reason: string;
    expires_at?: string;
    max_activities?: number;
}

export interface CreateBlocksResponse {
    batch_id: number;
    blocked: BlockStudentInfo[];
    skipped_already_blocked: BlockStudentInfo[];
}

export interface ActiveBlockStudent extends BlockStudentInfo {
    block_id: number;
    blocked_at: string;
}

export interface BlockBatch {
    batch_id: number;
    reason: string;
    expires_at: string | null;
    max_activities: number | null;
    activities_served: number;
    source_activity_ids: number[];
    created_by: string;
    created_at: string;
    students: ActiveBlockStudent[];
}

export interface ActiveBlocksResponse {
    total_students: number;
    batches: BlockBatch[];
}

export interface UnblockResponse {
    batch_id: number | null;
    lifted_student_ids: number[];
    lifted_count: number;
}

function asRecord(value: unknown): UnknownRecord {
    return typeof value === 'object' && value !== null ? (value as UnknownRecord) : {};
}

function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

function readNumber(value: unknown, fallback = 0): number {
    const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
}

function readString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function readNullableString(value: unknown): string | null {
    return typeof value === 'string' && value !== '' ? value : null;
}

function readNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function readNumberArray(value: unknown): number[] {
    return asArray(value).map((item) => Number(item)).filter((item) => Number.isFinite(item));
}

export function mapBlockStudentInfo(raw: unknown): BlockStudentInfo {
    const source = asRecord(raw);
    return {
        student_id: readNumber(source.student_id),
        university_id: readString(source.university_id),
        name: readString(source.name),
        department: readNullableString(source.department),
        year: readNullableNumber(source.year),
    };
}

export function mapBlockCandidatesResponse(raw: unknown): BlockCandidatesResponse {
    const source = asRecord(raw);
    const candidates = asArray(source.candidates).map((item) => ({
        ...mapBlockStudentInfo(item),
        registered_activity_ids: readNumberArray(asRecord(item).registered_activity_ids),
        already_blocked: asRecord(item).already_blocked === true,
    }));
    return {
        source_activity_ids: readNumberArray(source.source_activity_ids),
        total: readNumber(source.total, candidates.length),
        candidates,
    };
}

export function mapCreateBlocksResponse(raw: unknown): CreateBlocksResponse {
    const source = asRecord(raw);
    return {
        batch_id: readNumber(source.batch_id),
        blocked: asArray(source.blocked).map(mapBlockStudentInfo),
        skipped_already_blocked: asArray(source.skipped_already_blocked).map(mapBlockStudentInfo),
    };
}

export function mapActiveBlocksResponse(raw: unknown): ActiveBlocksResponse {
    const source = asRecord(raw);
    const batches: BlockBatch[] = asArray(source.batches).map((item) => {
        const batch = asRecord(item);
        return {
            batch_id: readNumber(batch.batch_id),
            reason: readString(batch.reason),
            expires_at: readNullableString(batch.expires_at),
            max_activities: readNullableNumber(batch.max_activities),
            activities_served: readNumber(batch.activities_served),
            source_activity_ids: readNumberArray(batch.source_activity_ids),
            created_by: readString(batch.created_by),
            created_at: readString(batch.created_at),
            students: asArray(batch.students).map((student) => ({
                ...mapBlockStudentInfo(student),
                block_id: readNumber(asRecord(student).block_id),
                blocked_at: readString(asRecord(student).blocked_at),
            })),
        };
    });
    return {
        total_students: readNumber(source.total_students, batches.reduce((sum, batch) => sum + batch.students.length, 0)),
        batches,
    };
}

export function mapUnblockResponse(raw: unknown): UnblockResponse {
    const source = asRecord(raw);
    const lifted = readNumberArray(source.lifted_student_ids);
    return {
        batch_id: readNullableNumber(source.batch_id),
        lifted_student_ids: lifted,
        lifted_count: readNumber(source.lifted_count, lifted.length),
    };
}

/**
 * Detects the "you are blocked" 403 returned by register / register-application.
 * 403 is also used for other permission errors, so the `details.block_reason`
 * marker is required.
 */
export function extractBlockReason(error: unknown): string | null {
    const failure = asRecord(error);
    if (failure.statusCode !== 403) return null;
    const body = asRecord(failure.data);
    const details = asRecord(body.details ?? asRecord(body.detail).details);
    const reason = details.block_reason;
    return typeof reason === 'string' && reason.trim() ? reason : null;
}

/** Turns any API failure (business error or FastAPI 422) into one displayable sentence. */
export function parseBlockApiError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
    const failure = asRecord(error);
    const body = asRecord(failure.data);

    if (Array.isArray(body.detail)) {
        const messages = body.detail
            .map((item) => {
                const entry = asRecord(item);
                const msg = readString(entry.msg);
                const loc = asArray(entry.loc).filter((part) => part !== 'body');
                if (!msg) return '';
                return loc.length ? `${loc.join(' › ')}: ${msg}` : msg.replace(/^Value error, /, '');
            })
            .filter(Boolean);
        if (messages.length) return messages.join('\n');
    }

    const message = readString(body.message) || readString(failure.message);
    return message && message !== 'Request failed' ? message : fallback;
}
