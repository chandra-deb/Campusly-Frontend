import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness } from '../../../modules/volunteer/tests/special-check-harness.mjs';

const h = pageHarness('src/modules/student/pages/attendance-entry.vue');
const { mapActivitySummary } = h.load('src/app/data/models/activity.models.ts');
const { mapActivityDetailWithSessions } = h.load('src/app/data/models/president.models.ts');

const baseRow = {
  id: 7,
  org_id: 2,
  title: 'Saturday match',
  type: 'GENERAL',
  status: 'PUBLISHED',
  has_waitlist: false,
};

test('activity summary keeps the walk-in entry mode from the backend', () => {
  const mapped = mapActivitySummary({ ...baseRow, entry_mode: 'WALK_IN' });
  assert.equal(mapped.entry_mode, 'WALK_IN');
});

test('activity summary defaults older responses to registered entry', () => {
  assert.equal(mapActivitySummary(baseRow).entry_mode, 'REGISTERED');
});

test('president activity detail keeps the walk-in entry mode', () => {
  const mapped = mapActivityDetailWithSessions({
    id: 7,
    title: 'Saturday match',
    status: 'DRAFT',
    entry_mode: 'WALK_IN',
    sessions: [],
  });
  assert.equal(mapped.entry_mode, 'WALK_IN');
});
