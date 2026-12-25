import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const M = harness().load('modules/president/models/org-team.models.ts');

const CATALOG = {
  powers: [
    { id: 'activity.read_internal', category: 'activities', label: 'View internal activities', description: '', implies: [], risk_level: 'low' },
    { id: 'activity.create', category: 'activities', label: 'Create draft activities', description: '', implies: ['activity.read_internal'], risk_level: 'medium' },
    { id: 'attendance.read_stats', category: 'attendance', label: 'View attendance stats', description: '', implies: ['activity.read_internal'], risk_level: 'low' },
    { id: 'attendance.manage', category: 'attendance', label: 'Manage attendance windows', description: '', implies: ['attendance.read_stats', 'activity.read_internal'], risk_level: 'medium' },
    { id: 'registration.read', category: 'registrations', label: 'View applications & roster', description: '', implies: ['activity.read_internal'], risk_level: 'low' },
    { id: 'registration.review', category: 'registrations', label: 'Review applications', description: '', implies: ['registration.read', 'activity.read_internal'], risk_level: 'high' },
  ],
  presets: [
    { id: 'event_ops', label: 'Event Ops', description: '', direct_powers: ['attendance.manage', 'registration.read'], effective_powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read'] },
    { id: 'applications_reviewer', label: 'Applications Reviewer', description: '', direct_powers: ['registration.review'], effective_powers: ['activity.read_internal', 'registration.read', 'registration.review'] },
  ],
};

test('power expansion computes the transitive closure and implied-only chips', () => {
  assert.deepEqual(M.expandImpliedPowers(['attendance.manage'], CATALOG.powers), [
    'activity.read_internal',
    'attendance.manage',
    'attendance.read_stats',
  ]);
  assert.deepEqual(M.impliedPowersFor(['attendance.manage'], CATALOG.powers), [
    'activity.read_internal',
    'attendance.read_stats',
  ]);
  assert.deepEqual(M.expandImpliedPowers([], CATALOG.powers), []);
  assert.deepEqual(M.impliedPowersFor(['unknown.power'], CATALOG.powers), []);
});

test('preset matching and member labels cover presets, custom sets and zero powers', () => {
  assert.equal(M.findMatchingPreset(['registration.read', 'attendance.manage'], CATALOG.presets)?.id, 'event_ops');
  assert.equal(M.findMatchingPreset(['attendance.manage'], CATALOG.presets), null);
  assert.equal(M.memberPresetLabel({ direct_powers: [{ power: 'attendance.manage', granted_at: 'x', expires_at: null }, { power: 'registration.read', granted_at: 'x', expires_at: null }] }, CATALOG.presets), 'Event Ops');
  assert.equal(M.memberPresetLabel({ direct_powers: [] }, CATALOG.presets), 'Member · No extra powers');
  assert.equal(M.memberPresetLabel({ direct_powers: [{ power: 'registration.review', granted_at: 'x', expires_at: null }, { power: 'attendance.manage', granted_at: 'x', expires_at: null }] }, CATALOG.presets), 'Custom · 2 powers');
  assert.equal(M.memberPresetLabel({ direct_powers: [{ power: 'registration.review', granted_at: 'x', expires_at: null }] }, CATALOG.presets), 'Applications Reviewer');
});

test('Shanghai date formatting is deterministic for audit rows and expiry badges', () => {
  assert.equal(M.formatShanghaiDateTime('2026-12-25T10:00:00Z'), 'Dec 25, 18:00');
  assert.equal(M.formatShanghaiDateTime('2026-12-25T18:30:00Z'), 'Dec 26, 02:30');
  assert.equal(M.formatShanghaiMonthDay('2027-01-15T15:59:59Z'), 'Jan 15');
  assert.equal(M.memberExpiryLabel({ direct_powers: [
    { power: 'attendance.manage', granted_at: '2026-12-25T10:00:00Z', expires_at: '2027-02-01T00:00:00Z' },
    { power: 'registration.read', granted_at: '2026-12-25T10:00:00Z', expires_at: '2027-01-15T15:59:59Z' },
  ] }), 'Expires Jan 15');
  assert.equal(M.memberExpiryLabel({ direct_powers: [{ power: 'registration.read', granted_at: 'x', expires_at: null }] }), '');
});

test('audit entries describe grants and revocations in readable local time', () => {
  const granted = M.formatAuditEntry({
    id: 1, student_id: 88, student_name: 'Rahim Ahmed', university_id: 'STU-1', power: 'attendance.manage',
    granted_by_user_id: 'u1', granted_by_name: 'Chandra', granted_at: '2026-12-25T10:00:00Z', expires_at: '2027-01-15T15:59:59Z',
    revoked_by_user_id: null, revoked_by_name: null, revoked_at: null, revoke_reason: null,
  }, CATALOG);
  assert.equal(granted.action, 'granted');
  assert.equal(granted.text, 'Chandra granted Manage attendance windows to Rahim Ahmed · Dec 25, 18:00 · Expires Jan 15');

  const revoked = M.formatAuditEntry({
    id: 2, student_id: 88, student_name: 'Rahim Ahmed', university_id: 'STU-1', power: 'attendance.manage',
    granted_by_user_id: 'u1', granted_by_name: 'Chandra', granted_at: '2026-12-25T10:00:00Z', expires_at: null,
    revoked_by_user_id: 'u1', revoked_by_name: 'Chandra', revoked_at: '2026-12-26T01:12:00Z', revoke_reason: 'member_removed',
  }, CATALOG);
  assert.equal(revoked.action, 'revoked');
  assert.equal(revoked.text, 'Chandra revoked Manage attendance windows from Rahim Ahmed (member removed) · Dec 26, 09:12');
});

test('wire mappers tolerate envelopes and nullable members', () => {
  const mapped = M.mapOrgMemberListResponse({
    data: {
      org_id: 12,
      can_manage_members: true,
      president: { student_id: 10, university_id: 'STU-10', name: 'Lin Wei', display_title: null, assigned_at: '2026-09-01T00:00:00Z' },
      acting_presidents: [],
      members: [{ student_id: 88, university_id: 'STU-88', name: 'Rahim', department: 'CST', year: 3, display_title: 'Ops', is_also_acting_president: true, assigned_at: null, direct_powers: [{ power: 'attendance.manage', granted_at: 't', expires_at: null }], effective_powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats'] }],
    },
  });
  assert.equal(mapped.org_id, 12);
  assert.equal(mapped.can_manage_members, true);
  assert.equal(mapped.president?.name, 'Lin Wei');
  assert.equal(mapped.members[0].is_also_acting_president, true);
  assert.equal(mapped.members[0].direct_powers[0].power, 'attendance.manage');
  assert.deepEqual(M.mapOrgMemberListResponse(null), { org_id: 0, can_manage_members: false, president: null, acting_presidents: [], members: [] });
});
