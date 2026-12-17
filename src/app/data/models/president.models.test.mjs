import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const M = harness().load('app/data/models/president.models.ts');

test('getActivePresidentRole preserves the acting-president flag', () => {
  const acting = M.getActivePresidentRole([
    { org_id: 4, org_name: 'Robotics', role: 'PRESIDENT', is_active: true, is_acting: true },
  ]);
  assert.equal(acting?.org_id, 4);
  assert.equal(acting?.is_acting, true);

  const real = M.getActivePresidentRole([
    { org_id: 4, org_name: 'Robotics', role: 'PRESIDENT', is_active: true, is_acting: false },
  ]);
  assert.equal(real?.is_acting, false);

  const legacy = M.getActivePresidentRole([
    { org_id: 4, org_name: 'Robotics', role: 'PRESIDENT', is_active: true },
  ]);
  assert.equal(legacy?.is_acting, false);

  assert.equal(M.getActivePresidentRole([
    { org_id: 4, org_name: 'Robotics', role: 'PRESIDENT', is_active: false, is_acting: true },
  ]), null);
});

test('mapActingPresidentResponse maps acting presidents list, nullable details, and empty state', () => {
  assert.deepEqual(M.mapActingPresidentResponse({
    org_id: 7,
    acting_presidents: [
      {
        student_id: 42,
        university_id: 'STU-42',
        name: 'Alice Zhang',
        assigned_by_user_id: 'user-9',
        assigned_at: '2026-12-16T08:30:00Z',
      },
      {
        student_id: 43,
        university_id: 'STU-43',
        name: 'Bob Li',
        assigned_by_user_id: null,
        assigned_at: null,
      },
    ],
  }), {
    org_id: 7,
    acting_presidents: [
      {
        student_id: 42,
        university_id: 'STU-42',
        name: 'Alice Zhang',
        assigned_by_user_id: 'user-9',
        assigned_at: '2026-12-16T08:30:00Z',
      },
      {
        student_id: 43,
        university_id: 'STU-43',
        name: 'Bob Li',
        assigned_by_user_id: null,
        assigned_at: null,
      },
    ],
  });

  assert.deepEqual(M.mapActingPresidentResponse({ org_id: 7, acting_presidents: [] }), {
    org_id: 7,
    acting_presidents: [],
  });
  assert.deepEqual(M.mapActingPresidentResponse(null), { org_id: 0, acting_presidents: [] });
});
