// Hand-off from the attendance roster to the "Block students" flow: the roster already knows who
// skipped or only partly attended, so it passes that list along instead of refetching it.

export type AttendanceBlockKind = 'none' | 'partial' | 'both';

export const BLOCK_HANDOFF_KEY = 'president.block-handoff';
const HANDOFF_MAX_AGE_MS = 15 * 60 * 1000;

export interface HandoffStudent {
  id: number;
  completed: number;
  total: number;
}

export interface AttendanceBlockHandoff {
  activityId: number;
  activityTitle: string;
  kind: AttendanceBlockKind;
  students: HandoffStudent[];
  createdAt: number;
}

export interface RosterAttendanceRow {
  student_id: number;
  completed: number;
  total: number;
  category: 'full' | 'partial' | 'none' | null;
}

/** Roster rows that match the requested kind. Activities without sessions never produce "no-shows". */
export function selectAttendanceStudents(rows: RosterAttendanceRow[], kind: AttendanceBlockKind): HandoffStudent[] {
  return rows
    .filter((row) => row.category !== null && row.category !== 'full' && row.total > 0)
    .filter((row) => kind === 'both' || row.category === kind)
    .map((row) => ({ id: row.student_id, completed: row.completed, total: row.total }));
}

export function attendanceReason(kind: AttendanceBlockKind, activityTitle: string): string {
  const title = activityTitle.trim() || 'this activity';
  const text = kind === 'none'
    ? `No-show at ${title}`
    : kind === 'partial'
      ? `Partial attendance at ${title}`
      : `Did not complete attendance at ${title}`;
  return text.slice(0, 500);
}

export function describeStudentAttendance(student: { completed: number; total: number }): string {
  if (student.completed <= 0) return 'No attendance';
  return `Attended ${student.completed}/${student.total} sessions`;
}

export function attendanceKindLabel(kind: AttendanceBlockKind): string {
  if (kind === 'none') return "didn't attend";
  if (kind === 'partial') return 'only partly attended';
  return "didn't fully attend";
}

/** Rejects stale or mismatched hand-offs (e.g. an old tab, or a different activity). */
export function isUsableHandoff(value: unknown, activityId: number, nowMs: number): value is AttendanceBlockHandoff {
  if (!value || typeof value !== 'object') return false;
  const handoff = value as Partial<AttendanceBlockHandoff>;
  return handoff.activityId === activityId
    && Array.isArray(handoff.students)
    && handoff.students.length > 0
    && typeof handoff.createdAt === 'number'
    && nowMs - handoff.createdAt <= HANDOFF_MAX_AGE_MS
    && (handoff.kind === 'none' || handoff.kind === 'partial' || handoff.kind === 'both');
}

/** True when any session has not ended yet — students may still attend, so "no-show" would be premature. */
export function hasUpcomingSessions(sessions: Array<{ end_time?: string | null }>, nowMs: number): boolean {
  return sessions.some((session) => {
    const end = session.end_time ? new Date(session.end_time).getTime() : NaN;
    return !Number.isNaN(end) && end > nowMs;
  });
}
