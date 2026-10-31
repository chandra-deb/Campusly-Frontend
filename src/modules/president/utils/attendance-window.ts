import type { CreateAttendanceWindowPayload } from '@/app/data/models/president.models';

export type SessionPhase = 'upcoming' | 'live' | 'past';
export type WindowMode = 'live' | 'scheduled';
export type WindowPhase = 'live' | 'scheduled' | 'stopped' | 'closed';

export interface SessionTiming {
  start_time: string;
  end_time: string;
}

export interface WindowSchedule {
  window_number?: number;
  opens_at: string;
  closes_at?: string | null;
  is_active: boolean;
}

export function sessionPhase(session: SessionTiming, nowMs: number): SessionPhase {
  const startAt = new Date(session.start_time).getTime();
  const endAt = new Date(session.end_time).getTime();
  if (!Number.isNaN(endAt) && nowMs >= endAt) return 'past';
  if (!Number.isNaN(startAt) && !Number.isNaN(endAt) && nowMs >= startAt) return 'live';
  return 'upcoming';
}

export function windowPhase(windowItem: WindowSchedule, nowMs: number): WindowPhase {
  const opensAt = new Date(windowItem.opens_at).getTime();
  const closesAt = windowItem.closes_at ? new Date(windowItem.closes_at).getTime() : NaN;
  if (!Number.isNaN(closesAt) && nowMs >= closesAt) return 'closed';
  if (!windowItem.is_active) return 'stopped';
  return !Number.isNaN(opensAt) && nowMs < opensAt ? 'scheduled' : 'live';
}

/**
 * Combines the local calendar date of the session with an HH:mm time.
 * Scheduled attendance windows always belong to the session's date.
 */
export function combineSessionDateAndTime(sessionStart: string, timeValue: string): Date | null {
  const sessionStartAt = new Date(sessionStart);
  const timeParts = timeValue.split(':').map(Number);
  if (Number.isNaN(sessionStartAt.getTime()) || timeParts.length !== 2) return null;

  const [hours, minutes] = timeParts;
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  const result = new Date(
    sessionStartAt.getFullYear(),
    sessionStartAt.getMonth(),
    sessionStartAt.getDate(),
    hours,
    minutes,
    0,
    0,
  );
  return Number.isNaN(result.getTime()) ? null : result;
}

export function defaultScheduledStart(session: SessionTiming, nowMs: number): string {
  const phase = sessionPhase(session, nowMs);
  const candidate = phase === 'upcoming' ? new Date(session.start_time) : new Date(nowMs + 5 * 60_000);
  if (Number.isNaN(candidate.getTime())) return '';
  return `${String(candidate.getHours()).padStart(2, '0')}:${String(candidate.getMinutes()).padStart(2, '0')}`;
}

export function findOverlappingWindow(
  opensAt: Date,
  closesAt: Date,
  windows: WindowSchedule[],
): WindowSchedule | null {
  const start = opensAt.getTime();
  const end = closesAt.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;

  for (const windowItem of windows) {
    const existingStart = new Date(windowItem.opens_at).getTime();
    if (Number.isNaN(existingStart)) continue;

    const existingEnd = windowItem.closes_at ? new Date(windowItem.closes_at).getTime() : NaN;
    // A window without a usable close time is still active into the future.
    if (Number.isNaN(existingEnd)) {
      if (end > existingStart) return windowItem;
      continue;
    }

    if (start < existingEnd && end > existingStart) return windowItem;
  }

  return null;
}

export function validateScheduledWindow(input: {
  opensAt: Date;
  closesAt: Date;
  nowMs: number;
  windows: WindowSchedule[];
}): string {
  const { opensAt, closesAt, nowMs, windows } = input;
  if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) {
    return 'Choose a valid start time and duration.';
  }
  if (closesAt.getTime() <= opensAt.getTime()) return 'End time must be later than start time.';
  if (opensAt.getTime() <= nowMs) return 'Start time must be in the future.';

  const overlap = findOverlappingWindow(opensAt, closesAt, windows);
  if (!overlap) return '';

  const label = overlap.window_number ? `Window ${overlap.window_number}` : 'an existing window';
  return `Overlaps ${label}. Choose a different start time.`;
}

export function buildAttendanceWindowPayload(input: {
  mode: WindowMode;
  durationMinutes: number;
  opensAt?: Date;
  closesAt?: Date;
}): CreateAttendanceWindowPayload {
  if (input.mode === 'live') {
    return {
      is_live: true,
      duration_minutes: input.durationMinutes,
      attendance_mode: 'VOLUNTEER',
    };
  }

  if (!input.opensAt || !input.closesAt) {
    throw new Error('Scheduled attendance windows need start and end times.');
  }

  return {
    is_live: false,
    opens_at: input.opensAt.toISOString(),
    closes_at: input.closesAt.toISOString(),
    attendance_mode: 'VOLUNTEER',
  };
}
