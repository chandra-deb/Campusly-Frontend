import test from 'node:test';
import assert from 'node:assert/strict';
import { mapVolunteerShiftInfo } from './volunteer.models.ts';

test('shift info exposes the session activity id for activity-scoped special checks', () => {
  assert.equal(mapVolunteerShiftInfo({ activity_id: 789, session_id: 12 }).activityId, 789);
  assert.equal(mapVolunteerShiftInfo({}).activityId, 0);
});
