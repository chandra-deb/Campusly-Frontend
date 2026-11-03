// Pure helpers for the president "student blocks" screens (validation, payloads, copy).
// Type-only imports keep this file runnable under `node --test`.
import type { BlockCandidate, CreateBlocksPayload } from '@/app/data/models/student-blocks.models';

export const REASON_MIN = 3;
export const REASON_MAX = 500;
export const MAX_ACTIVITIES_MIN = 1;
export const MAX_ACTIVITIES_MAX = 50;
export const SOURCE_ACTIVITIES_LIMIT = 20;
export const STUDENT_IDS_LIMIT = 500;

/** Small safety margin so a datetime picked "right now" is still in the future when it reaches the server. */
const EXPIRY_MARGIN_MS = 60 * 1000;

export interface BlockFormInput {
  reason: string;
  expiresAt: string | null;
  maxActivities: number | null;
  /** Students that will actually be blocked (ticked candidates + manual additions). */
  studentCount: number;
  manualCount?: number;
  excludedCount?: number;
}

export interface BlockFormErrors {
  reason?: string;
  rules?: string;
  expiresAt?: string;
  maxActivities?: string;
  students?: string;
}

export function validateBlockForm(input: BlockFormInput, nowMs: number): { valid: boolean; errors: BlockFormErrors } {
  const errors: BlockFormErrors = {};
  const reason = input.reason.trim();

  if (reason.length < REASON_MIN) errors.reason = `Give a reason of at least ${REASON_MIN} characters.`;
  else if (reason.length > REASON_MAX) errors.reason = `Keep the reason under ${REASON_MAX} characters.`;

  const hasDate = Boolean(input.expiresAt);
  const hasCount = input.maxActivities !== null;
  if (!hasDate && !hasCount) errors.rules = 'Choose when the block ends: a date, a number of activities, or both.';

  if (hasDate) {
    const expiry = new Date(input.expiresAt as string).getTime();
    if (Number.isNaN(expiry)) errors.expiresAt = 'Pick a valid end date.';
    else if (expiry <= nowMs + EXPIRY_MARGIN_MS) errors.expiresAt = 'The end date must be in the future.';
  }

  if (hasCount) {
    const count = input.maxActivities as number;
    if (!Number.isInteger(count) || count < MAX_ACTIVITIES_MIN || count > MAX_ACTIVITIES_MAX) {
      errors.maxActivities = `Enter a whole number from ${MAX_ACTIVITIES_MIN} to ${MAX_ACTIVITIES_MAX}.`;
    }
  }

  if (input.studentCount < 1) errors.students = 'Select at least one student.';
  else if ((input.manualCount ?? 0) > STUDENT_IDS_LIMIT) errors.students = `You can add up to ${STUDENT_IDS_LIMIT} students by name per batch.`;
  else if ((input.excludedCount ?? 0) > STUDENT_IDS_LIMIT) errors.students = `Too many students are un-ticked (max ${STUDENT_IDS_LIMIT}). Pick fewer activities or un-tick fewer students.`;

  return { valid: Object.keys(errors).length === 0, errors };
}

function unique(ids: number[]): number[] {
  return Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)));
}

export interface BuildPayloadInput {
  sourceActivityIds: number[];
  /** Candidates the president un-ticked. */
  excludeStudentIds: number[];
  /** Students added by search who are not part of the candidate list. */
  manualStudentIds: number[];
  reason: string;
  expiresAt: string | null;
  maxActivities: number | null;
}

/** Omits empty optional fields instead of sending null/[] (the API rejects some of those). */
export function buildCreateBlocksPayload(input: BuildPayloadInput): CreateBlocksPayload {
  const payload: CreateBlocksPayload = { reason: input.reason.trim() };
  const sources = unique(input.sourceActivityIds);
  const manual = unique(input.manualStudentIds);
  const excluded = unique(input.excludeStudentIds);

  if (sources.length) payload.source_activity_ids = sources;
  if (manual.length) payload.student_ids = manual;
  if (excluded.length && sources.length) payload.exclude_student_ids = excluded;
  if (input.expiresAt) payload.expires_at = new Date(input.expiresAt).toISOString();
  if (input.maxActivities !== null) payload.max_activities = input.maxActivities;
  return payload;
}

/** Candidates who can still be blocked (not blocked already). */
export function selectableCandidates(candidates: BlockCandidate[]): BlockCandidate[] {
  return candidates.filter((candidate) => !candidate.already_blocked);
}

/** Un-ticked, still-blockable candidates. Already-blocked ones are left to the server so they show up as "skipped". */
export function excludedCandidateIds(candidates: BlockCandidate[], selectedIds: Set<number>): number[] {
  return selectableCandidates(candidates)
    .filter((candidate) => !selectedIds.has(candidate.student_id))
    .map((candidate) => candidate.student_id);
}

/** "A", "A and B", "A, B and C", "A, B and 3 other activities". */
export function joinActivityTitles(titles: string[], maxNamed = 3): string {
  const clean = titles.map((title) => title.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? '';
  if (clean.length <= maxNamed) return `${clean.slice(0, -1).join(', ')} and ${clean[clean.length - 1]}`;
  const rest = clean.length - (maxNamed - 1);
  return `${clean.slice(0, maxNamed - 1).join(', ')} and ${rest} other activities`;
}

export function suggestReason(titles: string[]): string {
  const joined = joinActivityTitles(titles);
  if (!joined) return '';
  return `No-show at ${joined}`.slice(0, REASON_MAX);
}

export interface BlockRules {
  expires_at: string | null;
  max_activities: number | null;
}

export function formatBlockDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatBlockDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** One sentence describing when a block ends, used in the form preview and the confirmation dialog. */
export function describeBlockRules(rules: BlockRules): string {
  const parts: string[] = [];
  if (rules.expires_at) {
    const when = formatBlockDateTime(rules.expires_at);
    if (when) parts.push(`until ${when}`);
  }
  if (rules.max_activities !== null) {
    parts.push(`until ${pluralize(rules.max_activities, 'activity', 'activities')} of this organization close registration`);
  }
  if (!parts.length) return 'Choose when the block ends.';
  return parts.length === 2 ? `Blocked ${parts[0]}, or ${parts[1]} — whichever comes first.` : `Blocked ${parts[0]}.`;
}

export interface BlockProgress {
  served: number;
  total: number;
  remaining: number;
  percent: number;
}

/** Count-rule progress; `null` when the batch has no count rule. */
export function blockProgress(rules: { max_activities: number | null; activities_served: number }): BlockProgress | null {
  if (rules.max_activities === null || rules.max_activities <= 0) return null;
  const served = Math.min(Math.max(rules.activities_served, 0), rules.max_activities);
  return {
    served,
    total: rules.max_activities,
    remaining: rules.max_activities - served,
    percent: Math.round((served / rules.max_activities) * 100),
  };
}

/** Friendly "time left" label for a block's date rule. */
export function timeLeftLabel(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return '';
  const end = new Date(expiresAt).getTime();
  if (Number.isNaN(end)) return '';
  const diff = end - nowMs;
  if (diff <= 0) return 'Ending now';
  const hours = diff / (60 * 60 * 1000);
  if (hours < 1) return 'Less than an hour left';
  if (hours < 24) return `${Math.floor(hours)}h left`;
  const days = Math.floor(hours / 24);
  return `${days}d left`;
}

/** End-of-day (23:59 local) `days` days from now — used for the quick presets. */
export function expiryPreset(days: number, nowMs: number): Date {
  const date = new Date(nowMs);
  date.setDate(date.getDate() + days);
  date.setHours(23, 59, 0, 0);
  return date;
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function studentMeta(student: { university_id: string; department: string | null; year: number | null }): string {
  return [student.university_id, student.department, student.year ? `Year ${student.year}` : null].filter(Boolean).join(' · ');
}

export function matchesStudentQuery(student: { name: string; university_id: string; department: string | null }, query: string): boolean {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  return `${student.name} ${student.university_id} ${student.department ?? ''}`.toLowerCase().includes(term);
}
