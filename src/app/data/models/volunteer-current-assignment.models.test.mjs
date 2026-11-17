import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapCurrentVolunteerAssignmentResponse as map,
  currentServerNowMs,
  hasCurrentAttendanceWindow,
  currentAssignmentIdentity,
} from './volunteer-current-assignment.models.ts';

const payload = (over = {}) => ({
  server_time: '2026-11-17T10:00:00Z',
  assignment: {
    activity_id: 789, activity_title: 'Hackathon', org_name: 'Green Club',
    session_id: 12, session_number: 1, activity_ends_at: '2026-11-17T12:00:00Z',
    attendance: {
      status: 'ready',
      window: { id: 45, starts_at: '2026-11-17T09:55:00Z', ends_at: '2026-11-17T10:30:00Z' },
    },
    special_check: { window_open: true },
  },
  ...over,
});

test('maps a full payload and normalizes window/context fields', () => {
  const r = map(payload());
  assert.equal(r.assignment.activityId, 789);
  assert.equal(r.assignment.sessionId, 12);
  assert.equal(r.assignment.attendance.status, 'ready');
  assert.equal(r.assignment.attendance.window.id, 45);
  assert.equal(r.assignment.specialCheckWindowOpen, true);
  assert.equal(currentAssignmentIdentity(r.assignment), '789:12');
  assert.equal(hasCurrentAttendanceWindow(r.assignment), true);
});

test('server_time as Unix seconds is normalized, and a bare { data } envelope is unwrapped', () => {
  const r = map({ data: { ...payload(), server_time: 1763378400 } });
  assert.equal(r.serverTime, new Date(1763378400 * 1000).toISOString());
});

test('null assignment keeps server_time; malformed ids and unknown status fail closed', () => {
  const none = map({ server_time: '2026-11-17T10:00:00Z', assignment: null });
  assert.equal(none.assignment, null);
  assert.equal(none.serverTime, '2026-11-17T10:00:00Z');
  const bad = map({ ...payload(), assignment: { ...payload().assignment, session_id: 0,
    attendance: { status: 'weird', window: null } } });
  assert.equal(bad.assignment, null);
  const noWindow = map({ ...payload(), assignment: { ...payload().assignment,
    attendance: { status: 'none', window: { id: 9, starts_at: 'x', ends_at: 'y' } } } });
  assert.equal(noWindow.assignment.attendance.window, null);
  assert.equal(hasCurrentAttendanceWindow(noWindow.assignment), false);
});

test('currentServerNowMs uses server time plus local elapsed, and falls back when unavailable', () => {
  const r = map(payload());
  const syncedAt = 1_000_000;
  assert.equal(currentServerNowMs(r, syncedAt, syncedAt + 60_000),
    Date.parse(r.serverTime) + 60_000);
  assert.equal(currentServerNowMs(null, syncedAt, 42), 42);
  assert.equal(currentServerNowMs({ serverTime: null, assignment: null }, syncedAt, 42), 42);
});
