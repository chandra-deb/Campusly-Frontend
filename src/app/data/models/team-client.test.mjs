import test from 'node:test';
import assert from 'node:assert/strict';
import { mapActivityDetailWithStatus, mapMyRegistrationsResponse } from './activity.models.ts';
import { makeTeamMutation, teamClockOffset, teamRemainingSeconds, mergeTeamRegistrations } from './team-client.ts';

test('older activity payloads retain individual registration mode', () => {
  const detail = mapActivityDetailWithStatus({ id: 1, title: 'Old cached activity' });
  assert.equal(detail.registration_mode, 'INDIVIDUAL');
  assert.equal(detail.capacity_unit, 'PERSON');
  assert.equal(detail.team_size_min, null);
});

test('ambiguous retries preserve the submitted version, roster and key after form edits', () => {
  const body = { expected_version: 5, student_ids: [7, 8] };
  const action = makeTeamMutation('/activities/1/teams/2/members', body);
  const firstAttempt = JSON.stringify(action);
  body.expected_version = 6;
  body.student_ids.push(9);
  assert.equal(JSON.stringify(action), firstAttempt);
  assert.notEqual(makeTeamMutation(action.url, body).key, action.key);
});

test('server-corrected grace countdown crosses midnight and offsets consistently', () => {
  const device = Date.parse('2026-11-10T19:58:00Z');
  const offset = teamClockOffset('2026-11-11T23:59:00+08:00', device);
  assert.equal(teamRemainingSeconds('2026-11-12T00:01:00+08:00', device + offset), 120);
  assert.equal(teamRemainingSeconds('2026-11-11T16:01:00Z', device + offset + 120_000), 0);
  assert.equal(teamRemainingSeconds('2026-11-11T16:01:00Z', device + offset + 121_000), 0);
});

test('current/waiting team memberships override historical projections by activity and student', () => {
  const raw = mapMyRegistrationsResponse({
    registrations: [
      { id: 10, activity_id: 1, student_id: 7, status: 'REGISTERED' },
      { id: 11, activity_id: 2, student_id: 7, status: 'REGISTERED' },
      { id: 12, activity_id: 1, student_id: 8, status: 'REGISTERED' },
    ],
    team_registrations: [
      { team_id: 2, activity_id: 1, student_id: 7, status: 'WAITLISTED' },
      { team_id: 2, activity_id: 1, student_id: 7, status: 'WAITLISTED' },
    ],
  });
  const result = mergeTeamRegistrations(raw);
  assert.deepEqual(result.registrations.map(r => r.id), [11, 12]);
  assert.equal(result.team_registrations.length, 1);
  assert.equal(result.team_registrations[0].status, 'WAITLISTED');
});
