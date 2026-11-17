import test from 'node:test';
import assert from 'node:assert/strict';
import { mapVolunteerShiftInfo } from './volunteer.models.ts';

test('shift info preserves session identity without inventing an activity id absent from StartShiftResponse', () => {
  const shift = mapVolunteerShiftInfo({ assignment_id: 3, student_id: 456, session_id: 12,
    session_number: 1, activity_title: 'Activity', secret_key: 'secret', active_windows: [], server_time: 1731790000 });
  assert.equal(shift.sessionId, 12);
  assert.equal('activityId' in shift, false);
});
