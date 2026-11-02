import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blockProgress,
  buildCreateBlocksPayload,
  describeBlockRules,
  excludedCandidateIds,
  expiryPreset,
  initialsOf,
  joinActivityTitles,
  matchesStudentQuery,
  suggestReason,
  timeLeftLabel,
  validateBlockForm,
} from './student-blocks.ts';
import {
  attendanceReason,
  describeStudentAttendance,
  hasUpcomingSessions,
  isUsableHandoff,
  selectAttendanceStudents,
} from './block-handoff.ts';
import {
  extractBlockReason,
  mapActiveBlocksResponse,
  mapBlockCandidatesResponse,
  mapUnblockResponse,
  parseBlockApiError,
} from '../../../app/data/models/student-blocks.models.ts';

const NOW = new Date(2026, 10, 3, 10, 0, 0).getTime();
const FUTURE = new Date(2026, 11, 31, 23, 59, 0).toISOString();
const PAST = new Date(2026, 10, 1, 10, 0, 0).toISOString();

test('validateBlockForm requires reason, a rule, and students', () => {
  const empty = validateBlockForm({ reason: ' ab ', expiresAt: null, maxActivities: null, studentCount: 0 }, NOW);
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.reason);
  assert.ok(empty.errors.rules);
  assert.ok(empty.errors.students);

  assert.equal(validateBlockForm({ reason: 'No-show', expiresAt: FUTURE, maxActivities: null, studentCount: 2 }, NOW).valid, true);
  assert.equal(validateBlockForm({ reason: 'No-show', expiresAt: null, maxActivities: 2, studentCount: 1 }, NOW).valid, true);
});

test('validateBlockForm rejects past dates, bad counts, and over-long reasons', () => {
  assert.ok(validateBlockForm({ reason: 'abc', expiresAt: PAST, maxActivities: null, studentCount: 1 }, NOW).errors.expiresAt);
  assert.ok(validateBlockForm({ reason: 'abc', expiresAt: null, maxActivities: 0, studentCount: 1 }, NOW).errors.maxActivities);
  assert.ok(validateBlockForm({ reason: 'abc', expiresAt: null, maxActivities: 51, studentCount: 1 }, NOW).errors.maxActivities);
  assert.ok(validateBlockForm({ reason: 'x'.repeat(501), expiresAt: null, maxActivities: 1, studentCount: 1 }, NOW).errors.reason);
  assert.ok(validateBlockForm({ reason: 'abc', expiresAt: null, maxActivities: 1, studentCount: 3, excludedCount: 501 }, NOW).errors.students);
});

test('buildCreateBlocksPayload omits empty optional fields and trims the reason', () => {
  const payload = buildCreateBlocksPayload({
    sourceActivityIds: [1, 2, 2],
    excludeStudentIds: [22],
    manualStudentIds: [],
    reason: '  No-show  ',
    expiresAt: null,
    maxActivities: 2,
  });
  assert.deepEqual(payload, { reason: 'No-show', source_activity_ids: [1, 2], exclude_student_ids: [22], max_activities: 2 });

  const manualOnly = buildCreateBlocksPayload({
    sourceActivityIds: [],
    excludeStudentIds: [5],
    manualStudentIds: [31, 32],
    reason: 'Misconduct',
    expiresAt: FUTURE,
    maxActivities: null,
  });
  assert.deepEqual(manualOnly, { reason: 'Misconduct', student_ids: [31, 32], expires_at: FUTURE });
});

test('excludedCandidateIds leaves already-blocked students to the server', () => {
  const candidates = [
    { student_id: 1, already_blocked: false },
    { student_id: 2, already_blocked: false },
    { student_id: 3, already_blocked: true },
  ];
  assert.deepEqual(excludedCandidateIds(candidates, new Set([1])), [2]);
});

test('reason suggestions list activity titles naturally', () => {
  assert.equal(joinActivityTitles(['A']), 'A');
  assert.equal(joinActivityTitles(['A', 'B']), 'A and B');
  assert.equal(joinActivityTitles(['A', 'B', 'C']), 'A, B and C');
  assert.equal(joinActivityTitles(['A', 'B', 'C', 'D', 'E']), 'A, B and 3 other activities');
  assert.equal(suggestReason(['Hackathon 2025', 'Robotics Workshop']), 'No-show at Hackathon 2025 and Robotics Workshop');
  assert.equal(suggestReason([]), '');
});

test('describeBlockRules explains date, count, or both', () => {
  assert.match(describeBlockRules({ expires_at: null, max_activities: 2 }), /2 activities/);
  assert.match(describeBlockRules({ expires_at: null, max_activities: 1 }), /1 activity /);
  assert.match(describeBlockRules({ expires_at: FUTURE, max_activities: null }), /^Blocked until /);
  assert.match(describeBlockRules({ expires_at: FUTURE, max_activities: 2 }), /whichever comes first/);
  assert.equal(describeBlockRules({ expires_at: null, max_activities: null }), 'Choose when the block ends.');
});

test('blockProgress and timeLeftLabel', () => {
  assert.equal(blockProgress({ max_activities: null, activities_served: 0 }), null);
  assert.deepEqual(blockProgress({ max_activities: 2, activities_served: 1 }), { served: 1, total: 2, remaining: 1, percent: 50 });
  assert.equal(blockProgress({ max_activities: 2, activities_served: 5 }).served, 2);

  assert.equal(timeLeftLabel(null, NOW), '');
  assert.equal(timeLeftLabel(PAST, NOW), 'Ending now');
  assert.equal(timeLeftLabel(new Date(NOW + 30 * 60 * 1000).toISOString(), NOW), 'Less than an hour left');
  assert.equal(timeLeftLabel(new Date(NOW + 5 * 60 * 60 * 1000).toISOString(), NOW), '5h left');
  assert.equal(timeLeftLabel(new Date(NOW + 3 * 24 * 60 * 60 * 1000 + 1000).toISOString(), NOW), '3d left');
});

test('expiryPreset returns 23:59 local time in the future', () => {
  const date = expiryPreset(7, NOW);
  assert.equal(date.getHours(), 23);
  assert.equal(date.getMinutes(), 59);
  assert.ok(date.getTime() > NOW + 6 * 24 * 60 * 60 * 1000);
});

test('student display helpers', () => {
  assert.equal(initialsOf('Amina Yusuf'), 'AY');
  assert.equal(initialsOf('Li'), 'LI');
  assert.equal(initialsOf('   '), '?');
  const student = { name: 'Amina Yusuf', university_id: '20240117', department: 'Computer Science' };
  assert.equal(matchesStudentQuery(student, 'amina'), true);
  assert.equal(matchesStudentQuery(student, '2024'), true);
  assert.equal(matchesStudentQuery(student, 'physics'), false);
  assert.equal(matchesStudentQuery(student, '  '), true);
});

test('extractBlockReason only matches the 403 block marker', () => {
  const blocked = { statusCode: 403, data: { error: 'Authorization Error', message: 'x', details: { block_reason: 'No-show' } } };
  assert.equal(extractBlockReason(blocked), 'No-show');
  assert.equal(extractBlockReason({ statusCode: 403, data: { message: 'Forbidden' } }), null);
  assert.equal(extractBlockReason({ statusCode: 409, data: { details: { block_reason: 'x' } } }), null);
  assert.equal(extractBlockReason(new Error('boom')), null);
  assert.equal(extractBlockReason(null), null);
});

test('parseBlockApiError handles business errors and FastAPI 422s', () => {
  assert.equal(parseBlockApiError({ statusCode: 409, message: 'All selected students are already blocked', data: { message: 'All selected students are already blocked' } }), 'All selected students are already blocked');
  assert.equal(
    parseBlockApiError({ statusCode: 422, message: 'Request failed', data: { detail: [{ loc: ['body', 'reason'], msg: 'String should have at least 3 characters' }] } }),
    'reason: String should have at least 3 characters',
  );
  assert.equal(
    parseBlockApiError({ statusCode: 422, message: 'Request failed', data: { detail: [{ loc: ['body'], msg: 'Value error, Provide expires_at and/or max_activities' }] } }),
    'Provide expires_at and/or max_activities',
  );
  assert.equal(parseBlockApiError({ statusCode: 500, message: 'Request failed', data: null }, 'fallback'), 'fallback');
});

test('response mappers tolerate nulls and missing fields', () => {
  const candidates = mapBlockCandidatesResponse({
    source_activity_ids: [1, 2],
    total: 1,
    candidates: [{ student_id: 17, university_id: '20240117', name: 'Amina', department: null, year: 3, registered_activity_ids: [1, 2], already_blocked: true }],
  });
  assert.equal(candidates.candidates[0].already_blocked, true);
  assert.equal(candidates.candidates[0].department, null);
  assert.deepEqual(candidates.candidates[0].registered_activity_ids, [1, 2]);

  const active = mapActiveBlocksResponse({
    total_students: 1,
    batches: [{ batch_id: 5, reason: 'r', expires_at: null, max_activities: 2, activities_served: 1, source_activity_ids: [1], created_by: 'usr', created_at: 'x', students: [{ block_id: 41, student_id: 17, name: 'A', university_id: '1' }] }],
  });
  assert.equal(active.batches[0].expires_at, null);
  assert.equal(active.batches[0].students[0].block_id, 41);
  assert.equal(mapActiveBlocksResponse(null).total_students, 0);

  assert.deepEqual(mapUnblockResponse({ batch_id: null, lifted_student_ids: [1, 2], lifted_count: 2 }), { batch_id: null, lifted_student_ids: [1, 2], lifted_count: 2 });
});

test('selectAttendanceStudents splits no-shows from partial attendance and ignores full / unknown / session-less rows', () => {
  const rows = [
    { student_id: 1, completed: 3, total: 3, category: 'full' },
    { student_id: 2, completed: 1, total: 3, category: 'partial' },
    { student_id: 3, completed: 0, total: 3, category: 'none' },
    { student_id: 4, completed: 0, total: 0, category: 'none' },
    { student_id: 5, completed: 0, total: 3, category: null },
  ];
  assert.deepEqual(selectAttendanceStudents(rows, 'none').map((s) => s.id), [3]);
  assert.deepEqual(selectAttendanceStudents(rows, 'partial').map((s) => s.id), [2]);
  assert.deepEqual(selectAttendanceStudents(rows, 'both').map((s) => s.id), [2, 3]);
});

test('attendance reason and description copy', () => {
  assert.equal(attendanceReason('none', 'Hackathon'), 'No-show at Hackathon');
  assert.equal(attendanceReason('partial', 'Hackathon'), 'Partial attendance at Hackathon');
  assert.equal(attendanceReason('both', ' '), 'Did not complete attendance at this activity');
  assert.equal(describeStudentAttendance({ completed: 0, total: 3 }), 'No attendance');
  assert.equal(describeStudentAttendance({ completed: 1, total: 3 }), 'Attended 1/3 sessions');
});

test('isUsableHandoff rejects stale, mismatched, or empty hand-offs', () => {
  const now = Date.now();
  const good = { activityId: 7, activityTitle: 'x', kind: 'none', students: [{ id: 1, completed: 0, total: 2 }], createdAt: now };
  assert.equal(isUsableHandoff(good, 7, now), true);
  assert.equal(isUsableHandoff(good, 8, now), false);
  assert.equal(isUsableHandoff({ ...good, createdAt: now - 16 * 60 * 1000 }, 7, now), false);
  assert.equal(isUsableHandoff({ ...good, students: [] }, 7, now), false);
  assert.equal(isUsableHandoff({ ...good, kind: 'weird' }, 7, now), false);
  assert.equal(isUsableHandoff(null, 7, now), false);
});

test('hasUpcomingSessions flags activities that have not finished', () => {
  const now = new Date(2026, 10, 3, 10).getTime();
  assert.equal(hasUpcomingSessions([{ end_time: new Date(2026, 10, 3, 9).toISOString() }], now), false);
  assert.equal(hasUpcomingSessions([{ end_time: new Date(2026, 10, 3, 9).toISOString() }, { end_time: new Date(2026, 10, 4, 9).toISOString() }], now), true);
  assert.equal(hasUpcomingSessions([], now), false);
});
