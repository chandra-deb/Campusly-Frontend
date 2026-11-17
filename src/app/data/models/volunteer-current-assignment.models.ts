/**
 * Current volunteer assignment (Home discovery).
 *
 * Self-contained on purpose: the .mjs tests import this file directly, so no
 * alias or extension-less imports are used. All payloads are mapped defensively
 * following the conventions in volunteer.models.ts.
 */

export type CurrentAttendanceStatus = 'ready' | 'upcoming' | 'none';

export interface CurrentAssignmentWindow {
  id: number;
  startsAt: string;
  endsAt: string;
}

export interface CurrentAssignmentAttendance {
  status: CurrentAttendanceStatus;
  window: CurrentAssignmentWindow | null;
}

export interface CurrentAssignment {
  activityId: number;
  activityTitle: string;
  orgName: string;
  sessionId: number;
  sessionNumber: number;
  activityEndsAt: string | null;
  attendance: CurrentAssignmentAttendance;
  specialCheckWindowOpen: boolean;
}

export interface CurrentVolunteerAssignmentResponse {
  /** ISO-8601 UTC, or null when the server did not provide a usable time. */
  serverTime: string | null;
  assignment: CurrentAssignment | null;
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : {};
}

function unwrap(raw: unknown): UnknownRecord {
  if (Array.isArray(raw)) return {};
  const source = asRecord(raw);
  for (const key of ['data', 'result', 'item']) {
    if (key in source) return asRecord(source[key]);
  }
  return source;
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function readNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function readNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeServerTime(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value * 1000).toISOString();
  }
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) {
    return value;
  }
  return null;
}

function readWindow(raw: unknown): CurrentAssignmentWindow | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source = asRecord(raw);
  return {
    id: readNumber(source.id),
    startsAt: readString(source.starts_at),
    endsAt: readString(source.ends_at),
  };
}

export function mapCurrentVolunteerAssignmentResponse(raw: unknown): CurrentVolunteerAssignmentResponse {
  const source = unwrap(raw);
  const serverTime = normalizeServerTime(source.server_time);
  const rawAssignment = source.assignment;
  if (rawAssignment == null || typeof rawAssignment !== 'object' || Array.isArray(rawAssignment)) {
    return { serverTime, assignment: null };
  }
  const a = asRecord(rawAssignment);
  const activityId = readNumber(a.activity_id);
  const sessionId = readNumber(a.session_id);
  if (!(Number.isFinite(activityId) && activityId > 0) || !(Number.isFinite(sessionId) && sessionId > 0)) {
    return { serverTime, assignment: null };
  }

  const attendanceRaw = asRecord(a.attendance);
  const rawStatus = readString(attendanceRaw.status);
  const status: CurrentAttendanceStatus =
    rawStatus === 'ready' || rawStatus === 'upcoming' ? rawStatus : 'none';

  return {
    serverTime,
    assignment: {
      activityId,
      activityTitle: readString(a.activity_title, 'Activity'),
      orgName: readString(a.org_name),
      sessionId,
      sessionNumber: readNumber(a.session_number),
      activityEndsAt: readNullableString(a.activity_ends_at),
      attendance: {
        status,
        window: status === 'none' ? null : readWindow(attendanceRaw.window),
      },
      specialCheckWindowOpen: asRecord(a.special_check).window_open === true,
    },
  };
}

export function currentServerNowMs(
  response: CurrentVolunteerAssignmentResponse | null,
  syncedAtMs: number,
  nowMs: number = Date.now(),
): number {
  const serverTime = response?.serverTime;
  if (!serverTime || !(syncedAtMs > 0)) return nowMs;
  const serverMs = Date.parse(serverTime);
  if (!Number.isFinite(serverMs)) return nowMs;
  return serverMs + (nowMs - syncedAtMs);
}

export function hasCurrentAttendanceWindow(assignment: CurrentAssignment | null): boolean {
  if (!assignment) return false;
  return (assignment.attendance.status === 'ready' || assignment.attendance.status === 'upcoming') &&
    assignment.attendance.window !== null;
}

export function currentAssignmentIdentity(assignment: CurrentAssignment): string {
  return `${assignment.activityId}:${assignment.sessionId}`;
}
