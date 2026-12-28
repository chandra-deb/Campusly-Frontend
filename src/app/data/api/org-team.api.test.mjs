import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

function loadApi() {
  const requests = [];
  const responses = [];
  const h = harness({
    '@/app/data/api/http.client': {
      request: async (options) => {
        requests.push(options);
        return responses.shift();
      },
    },
  });
  return { api: h.load('app/data/api/org-team.api.ts'), requests, responses };
}

test('org-team API matches the frozen V3 contracts verbatim', async () => {
  const { api, requests, responses } = loadApi();

  responses.push({ powers: [{ id: 'activity.read_internal', category: 'activities', label: 'View', description: 'd', implies: [], risk_level: 'low' }], presets: [] });
  const catalog = await api.getPowerCatalog();
  assert.deepEqual(requests.at(-1), { url: '/organizations/power-catalog', method: 'GET', data: undefined });
  assert.equal(catalog.powers[0].id, 'activity.read_internal');

  responses.push({ org_id: 12, can_manage_members: true, president: null, acting_presidents: [], members: [] });
  const members = await api.getOrgMembers(12);
  assert.deepEqual(requests.at(-1), { url: '/organizations/12/members', method: 'GET', data: undefined });
  assert.equal(members.org_id, 12);

  const addBody = { student_id: 88, display_title: 'Event Ops Lead', preset_id: 'event_ops', powers: null, expires_at: null };
  responses.push({ student_id: 88, university_id: 'STU-88', name: 'Krishna', department: 'CST', year: 3, display_title: 'Event Ops Lead', is_also_acting_president: false, assigned_at: null, direct_powers: [], effective_powers: [] });
  const added = await api.addOrgMember(12, addBody);
  assert.deepEqual(requests.at(-1), { url: '/organizations/12/members', method: 'POST', data: addBody });
  assert.equal(added.student_id, 88);

  responses.push({ student_id: 88, university_id: 'STU-88', name: 'Krishna', department: 'CST', year: 3, display_title: 'Media Lead', is_also_acting_president: false, assigned_at: null, direct_powers: [], effective_powers: [] });
  await api.updateOrgMember(12, 88, { display_title: 'Media Lead' });
  assert.deepEqual(requests.at(-1), { url: '/organizations/12/members/88', method: 'PATCH', data: { display_title: 'Media Lead' } });

  const powersBody = { preset_id: null, preset_expires_at: null, powers: [{ power: 'attendance.manage', expires_at: null }] };
  responses.push({ student_id: 88, university_id: 'STU-88', name: 'Krishna', department: 'CST', year: 3, display_title: 'Media Lead', is_also_acting_president: false, assigned_at: null, direct_powers: [{ power: 'attendance.manage', granted_at: 't', expires_at: null }], effective_powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats'] });
  await api.replaceOrgMemberPowers(12, 88, powersBody);
  assert.deepEqual(requests.at(-1), { url: '/organizations/12/members/88/powers', method: 'PUT', data: powersBody });

  responses.push(undefined);
  await api.removeOrgMember(12, 88);
  assert.deepEqual(requests.at(-1), { url: '/organizations/12/members/88', method: 'DELETE', data: undefined });

  responses.push({ org_id: 12, entries: [{ id: 1, student_id: 88, student_name: 'Krishna', university_id: 'STU-88', power: 'attendance.manage', granted_by_user_id: 'u1', granted_by_name: 'Chandra', granted_at: '2026-12-25T10:00:00Z', expires_at: null, revoked_by_user_id: null, revoked_by_name: null, revoked_at: null, revoke_reason: null }] });
  const audit = await api.getOrgPowerAudit(12, 50);
  assert.deepEqual(requests.at(-1), { url: '/organizations/12/power-audit?limit=50', method: 'GET', data: undefined });
  assert.equal(audit.entries[0].student_name, 'Krishna');
});
