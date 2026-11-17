import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from './special-check.models.ts';

test('every mapper tolerates missing, null and wrong-typed fields', () => {
  assert.deepEqual(M.mapSpecialCheckWindow(null), {
    id: 0, activityId: 0, isOpen: false, openedAt: '', closedAt: null,
    openedByUserId: null, totalMarked: 0,
  });
  assert.equal(M.windowPhase({ id: 0 }), 'never');
  assert.equal(M.windowPhase({ id: 7, isOpen: true }), 'open');
  assert.deepEqual(M.mapSpecialCheckStudentSearch(null), { query: '', results: [], total: 0 });
  assert.deepEqual(M.mapMySpecialChecks({ checks: null }), { total: 0, checks: [] });
});
test('findSpecialCheckForActivity matches only the requested activity and tolerates empty input', () => {
  const campus = { activityId: 789, activityTitle: 'Campus', method: 'QR', markedAt: '2026-11-17', markedByName: 'Vol' };
  const history = {
    total: 2,
    checks: [
      { activityId: 11, activityTitle: 'Other', method: 'MANUAL', markedAt: '2026-01-01', markedByName: null },
      campus,
    ],
  };
  assert.equal(M.findSpecialCheckForActivity(history, 789), campus);
  assert.equal(M.findSpecialCheckForActivity(history, 999), null);
  assert.equal(M.findSpecialCheckForActivity(null, 789), null);
  assert.equal(M.findSpecialCheckForActivity(history, null), null);
});
test('search mapper keeps its own top-level results/query/total', () => {
  const body = { query: 'STU-2023', results: [{ student_id: 42, university_id: 'STU-2023-0042', name: 'John Doe', department: 'CS', year: 3 }], total: 1 };
  assert.deepEqual(M.mapSpecialCheckStudentSearch(body).results, [{
    studentId: 42, universityId: 'STU-2023-0042', name: 'John Doe', department: 'CS', year: 3,
  }]);
  assert.equal(M.mapSpecialCheckStudentSearch(body).query, 'STU-2023');
  assert.equal(M.mapSpecialCheckStudentSearch({ data: body }).total, 1);
});
test('duplicate status uses the neutral tone and messages are shown verbatim', () => {
  assert.equal(M.scanStatusTone('MARKED'), 'success');
  assert.equal(M.scanStatusTone('ALREADY_MARKED'), 'info');
  const original = 'QR code has expired (rotates every 30 seconds). Ask the student to show the refreshed code.';
  assert.equal(M.extractSpecialCheckMessage({ error: 'Validation Error', message: original }), original);
  assert.equal(M.extractSpecialCheckMessage({ data: { message: original } }), original);
  assert.equal(M.extractSpecialCheckMessage(null), '');
});
