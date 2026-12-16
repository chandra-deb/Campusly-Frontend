import { type AcademicLevel, type ActivityEntryMode, unwrapApiPayload } from '@/app/data/models/activity.models';

export interface OrgRoleSummary { org_id: number; org_name: string; role: string; is_active: boolean; is_acting: boolean }
export interface StudentSearchResult {
    student_id: number;
    university_id: string;
    name: string;
    department?: string;
    year?: number;
}
export interface ActingPresident {
    student_id: number;
    university_id: string;
    name: string;
    assigned_by_user_id: string;
    assigned_at: string;
}
export interface ActingPresidentResponse {
    org_id: number;
    acting_president: ActingPresident | null;
}
export function mapActingPresidentResponse(raw: unknown): ActingPresidentResponse {
    const source = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const rawActing = source.acting_president !== undefined
        ? source.acting_president
        : (source.student_id !== undefined ? source : null);
    let actingPresident: ActingPresident | null = null;
    if (rawActing && typeof rawActing === 'object') {
        const acting = rawActing as Record<string, unknown>;
        actingPresident = {
            student_id: Number(acting.student_id ?? 0),
            university_id: String(acting.university_id ?? ''),
            name: String(acting.name ?? ''),
            assigned_by_user_id: acting.assigned_by_user_id == null ? '' : String(acting.assigned_by_user_id),
            assigned_at: String(acting.assigned_at ?? ''),
        };
    }
    return { org_id: Number(source.org_id ?? 0), acting_president: actingPresident };
}
export interface StudentRegisteredActivity {
    activity_id: number;
    title: string;
    start_date: string;
    total_sessions: number;
    completed_sessions: number;
}
export interface StudentOrganizationActivities {
    student: StudentSearchResult;
    activities: StudentRegisteredActivity[];
    total: number;
}
export function mapStudentOrganizationActivities(raw: unknown): StudentOrganizationActivities {
    const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const studentRaw = (source.student && typeof source.student === 'object' ? source.student : {}) as Record<string, unknown>;
    const items = Array.isArray(source.activities) ? source.activities : [];
    return {
        student: {
            student_id: Number(studentRaw.student_id ?? 0),
            university_id: String(studentRaw.university_id ?? ''),
            name: String(studentRaw.name ?? ''),
            department: studentRaw.department == null ? undefined : String(studentRaw.department),
            year: studentRaw.year == null ? undefined : Number(studentRaw.year),
        },
        activities: items.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')).map((item) => ({
            activity_id: Number(item.activity_id ?? 0),
            title: String(item.title ?? ''),
            start_date: String(item.start_date ?? ''),
            total_sessions: Number(item.total_sessions ?? 0),
            completed_sessions: Number(item.completed_sessions ?? 0),
        })),
        total: Number(source.total ?? items.length),
    };
}
export function getActivePresidentRole(rawRoles: unknown): OrgRoleSummary | null {
    if (!Array.isArray(rawRoles)) return null;
    const role = rawRoles.find((item) => {
        const r = item as Record<string, unknown>;
        return r?.role === 'PRESIDENT' && r?.is_active === true;
    }) as Partial<OrgRoleSummary> | undefined;
    return role && Number.isFinite(Number(role.org_id)) ? {
        org_id: Number(role.org_id), org_name: String(role.org_name ?? ''), role: 'PRESIDENT', is_active: true, is_acting: role.is_acting === true,
    } : null;
}
export type ActivityStatusFilter = 'DRAFT' | 'PUBLISHED' | 'COMPLETED';
export interface PresidentActivitySession { id: number; activity_id: number; session_number: number; session_date: string; start_time: string; end_time: string; location?: string; status: string }
export interface ActivityDetailWithSessions { id: number; title: string; status: string; entry_mode: ActivityEntryMode; registration_open?: string | null; registration_close?: string | null; sessions: PresidentActivitySession[] }
export function mapActivityDetailWithSessions(raw: unknown): ActivityDetailWithSessions {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const sessions = Array.isArray(p.sessions) ? p.sessions.map(mapSession).filter(Boolean) as PresidentActivitySession[] : [];
    return {
        id: Number(p.id ?? 0),
        title: String(p.title ?? ''),
        status: String(p.status ?? ''),
        entry_mode: p.entry_mode === 'WALK_IN' ? 'WALK_IN' : 'REGISTERED',
        registration_open: p.registration_open == null ? null : String(p.registration_open),
        registration_close: p.registration_close == null ? null : String(p.registration_close),
        sessions,
    };
}
function mapSession(raw: unknown): PresidentActivitySession | null {
    if (!raw || typeof raw !== 'object') return null;
    const p = raw as Record<string, unknown>;
    return { id: Number(p.id ?? 0), activity_id: Number(p.activity_id ?? 0), session_number: Number(p.session_number ?? 0), session_date: String(p.session_date ?? ''), start_time: String(p.start_time ?? ''), end_time: String(p.end_time ?? ''), location: p.location == null ? undefined : String(p.location), status: String(p.status ?? 'SCHEDULED') };
}
export type QuestionType = 'text' | 'single_choice' | 'multiple_choice' | 'boolean' | 'url' | 'number';
export interface CreateQuestionPayload { id: string; type: QuestionType; label: string; required: boolean; max_length?: number; options?: string[]; min?: number; max?: number }
export interface CreateActivityPayload { org_id: number; title: string; description?: string; category?: string; type: string; entry_mode?: ActivityEntryMode; required_platform_for_competition?: string; max_participants?: number; has_waitlist?: boolean; waitlist_max?: number; registration_open?: string; registration_close?: string; priority_departments?: string[]; priority_academic_levels?: AcademicLevel[]; requires_approval?: boolean; questionnaire_schema?: { questions: CreateQuestionPayload[] }; reviewer_emails?: string[] }
export interface CreateSessionPayload { session_date: string; start_time: string; end_time: string; location?: string }
export interface SessionMutationResponse { session_id: number; activity_id: number; status?: string; message?: string }
export interface AttendanceRosterSummary { activity_id: number; activity_title: string; total_sessions: number; total_registered: number; sessions: Array<{ session_number: number; date: string; completed_count: number }> }
export function mapAttendanceRosterSummary(raw: unknown): AttendanceRosterSummary {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const sessions = Array.isArray(p.sessions) ? p.sessions.map((s) => { const x = s as Record<string, unknown>; return { session_number: Number(x.session_number ?? 0), date: String(x.date ?? x.session_date ?? ''), completed_count: Number(x.completed_count ?? 0) }; }) : [];
    return { activity_id: Number(p.activity_id ?? 0), activity_title: String(p.activity_title ?? ''), total_sessions: Number(p.total_sessions ?? sessions.length), total_registered: Number(p.total_registered ?? 0), sessions };
}
export interface RosterStudent { student_number: string; name: string; completed_sessions: number }
export function mapRosterStudents(raw: unknown): RosterStudent[] {
    const p = unwrapApiPayload<unknown>(raw); const a = Array.isArray(p) ? p : [];
    return a.map((v) => { const x = v as Record<string, unknown>; return { student_number: String(x.student_number ?? x.university_id ?? ''), name: String(x.name ?? x.student_name ?? ''), completed_sessions: Number(x.completed_sessions ?? 0) }; });
}
export interface SessionAttendanceStats { session_id: number; session_number: number; session_date: string; location?: string; activity_id: number; activity_name: string; total_registered: number; total_windows: number; completion_stats: { completed_all: number; completed_partial: number; completed_none: number }; windows: Array<{ window_id: number; window_number: number; opens_at: string; closes_at?: string; is_active: boolean; is_expired: boolean; total_scanned: number; scan_percentage: number }> }
export function mapSessionAttendanceStats(raw: unknown): SessionAttendanceStats {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {}; const c = (p.completion_stats ?? {}) as Record<string, unknown>;
    const windows = Array.isArray(p.windows) ? p.windows.map((v) => { const x = v as Record<string, unknown>; return { window_id: Number(x.window_id ?? x.id ?? 0), window_number: Number(x.window_number ?? 0), opens_at: String(x.opens_at ?? ''), closes_at: x.closes_at == null ? undefined : String(x.closes_at), is_active: Boolean(x.is_active), is_expired: Boolean(x.is_expired), total_scanned: Number(x.total_scanned ?? 0), scan_percentage: Number(x.scan_percentage ?? 0) }; }) : [];
    return { session_id: Number(p.session_id ?? 0), session_number: Number(p.session_number ?? 0), session_date: String(p.session_date ?? ''), location: p.location == null ? undefined : String(p.location), activity_id: Number(p.activity_id ?? 0), activity_name: String(p.activity_name ?? ''), total_registered: Number(p.total_registered ?? 0), total_windows: Number(p.total_windows ?? windows.length), completion_stats: { completed_all: Number(c.completed_all ?? 0), completed_partial: Number(c.completed_partial ?? 0), completed_none: Number(c.completed_none ?? 0) }, windows };
}
export interface WindowAttendanceStats { window_id: number; window_number: number; opens_at: string; closes_at?: string; is_active: boolean; is_expired: boolean; activity_id: number; activity_name: string; session_number: number; total_registered: number; total_scanned: number; students: Array<{ student_id: number; student_number: string; name: string; scanned: boolean; scanned_at?: string }> }
export function mapWindowAttendanceStats(raw: unknown): WindowAttendanceStats {
    const p = unwrapApiPayload<Record<string, unknown>>(raw) ?? {};
    const students = Array.isArray(p.students) ? p.students.map((v) => { const x = v as Record<string, unknown>; return { student_id: Number(x.student_id ?? 0), student_number: String(x.student_number ?? ''), name: String(x.name ?? x.student_name ?? ''), scanned: Boolean(x.scanned), scanned_at: x.scanned_at == null ? undefined : String(x.scanned_at) }; }) : [];
    return { window_id: Number(p.window_id ?? 0), window_number: Number(p.window_number ?? 0), opens_at: String(p.opens_at ?? ''), closes_at: p.closes_at == null ? undefined : String(p.closes_at), is_active: Boolean(p.is_active), is_expired: Boolean(p.is_expired), activity_id: Number(p.activity_id ?? 0), activity_name: String(p.activity_name ?? ''), session_number: Number(p.session_number ?? 0), total_registered: Number(p.total_registered ?? students.length), total_scanned: Number(p.total_scanned ?? 0), students };
}
export interface AttendanceWindow { id: number; session_id: number; window_number: number; qr_token: string; opens_at: string; closes_at?: string; is_active: boolean; attendance_mode?: string }
export interface CreateAttendanceWindowPayload { is_live: boolean; duration_minutes?: number; opens_at?: string; closes_at?: string; attendance_mode: 'VOLUNTEER' }
export function mapAttendanceWindows(raw: unknown): AttendanceWindow[] {
    const p = unwrapApiPayload<unknown>(raw); return (Array.isArray(p) ? p : []).map((v) => { const x = v as Record<string, unknown>; return { id: Number(x.id ?? 0), session_id: Number(x.session_id ?? 0), window_number: Number(x.window_number ?? 0), qr_token: String(x.qr_token ?? ''), opens_at: String(x.opens_at ?? ''), closes_at: x.closes_at == null ? undefined : String(x.closes_at), is_active: Boolean(x.is_active), attendance_mode: x.attendance_mode == null ? undefined : String(x.attendance_mode) }; });
}
