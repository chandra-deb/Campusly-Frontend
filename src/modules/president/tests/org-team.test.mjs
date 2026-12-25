import test from 'node:test';
import assert from 'node:assert/strict';
import { flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';
import { harness } from '../../student/tests/social-harness.mjs';

const PAGE = 'src/modules/president/pages/org-team.vue';
const shortcut = {
  rememberPresidentShortcut() {},
  removePresidentShortcut() {},
  hasPresidentShortcut: () => true,
};
const allPowers = [
  'activity.read_internal', 'activity.create', 'activity.edit', 'activity.publish',
  'attendance.read_stats', 'attendance.manage', 'volunteer.manage',
  'registration.read', 'registration.review', 'group_assistant.manage',
  'personal_assistant.use',
];
const realPresidentRole = {
  org_id: 12, org_name: 'CESS', role: 'PRESIDENT', is_active: true, is_acting: false,
  powers: allPowers, can_manage_members: true,
};
const actingRole = { ...realPresidentRole, is_acting: true, can_manage_members: false };
const catalog = {
  powers: [
    { id: 'activity.read_internal', category: 'activities', label: 'View internal activities', description: 'View drafts', implies: [], risk_level: 'low' },
    { id: 'activity.create', category: 'activities', label: 'Create draft activities', description: 'Create drafts', implies: ['activity.read_internal'], risk_level: 'medium' },
    { id: 'activity.edit', category: 'activities', label: 'Edit activities & sessions', description: 'Edit', implies: ['activity.read_internal'], risk_level: 'medium' },
    { id: 'activity.publish', category: 'activities', label: 'Publish activities', description: 'Publish', implies: ['activity.read_internal'], risk_level: 'high' },
    { id: 'attendance.read_stats', category: 'attendance', label: 'View attendance stats', description: 'Stats', implies: ['activity.read_internal'], risk_level: 'low' },
    { id: 'attendance.manage', category: 'attendance', label: 'Manage attendance windows', description: 'Windows', implies: ['attendance.read_stats', 'activity.read_internal'], risk_level: 'medium' },
    { id: 'volunteer.manage', category: 'volunteers', label: 'Manage session volunteers', description: 'Volunteers', implies: ['attendance.read_stats', 'activity.read_internal'], risk_level: 'medium' },
    { id: 'registration.read', category: 'registrations', label: 'View applications & roster', description: 'Roster', implies: ['activity.read_internal'], risk_level: 'low' },
    { id: 'registration.review', category: 'registrations', label: 'Review applications', description: 'Review', implies: ['registration.read', 'activity.read_internal'], risk_level: 'high' },
    { id: 'group_assistant.manage', category: 'group_assistant', label: 'Manage group assistant', description: 'Assistant', implies: ['activity.read_internal'], risk_level: 'medium' },
  ],
  presets: [
    { id: 'event_ops', label: 'Event Ops', description: 'Run check-in', direct_powers: ['attendance.manage', 'registration.read', 'volunteer.manage'], effective_powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read', 'volunteer.manage'] },
    { id: 'applications_reviewer', label: 'Applications Reviewer', description: 'Review apps', direct_powers: ['registration.review'], effective_powers: ['activity.read_internal', 'registration.read', 'registration.review'] },
    { id: 'activity_drafter', label: 'Activity Drafter', description: 'Draft', direct_powers: ['activity.create', 'activity.edit'], effective_powers: ['activity.create', 'activity.edit', 'activity.read_internal'] },
    { id: 'event_manager', label: 'Event Manager', description: 'Everything', direct_powers: ['activity.create', 'activity.edit', 'activity.publish', 'attendance.manage', 'volunteer.manage', 'registration.review', 'group_assistant.manage'], effective_powers: allPowers.slice(0, 10) },
  ],
};
const baseMembers = [
  { student_id: 88, university_id: 'STU-88', name: 'Rahim Ahmed', department: 'CST', year: 3, display_title: 'Event Ops Lead', is_also_acting_president: false, assigned_at: '2026-12-25T10:00:00Z', direct_powers: [{ power: 'attendance.manage', granted_at: '2026-12-25T10:00:00Z', expires_at: null }, { power: 'registration.read', granted_at: '2026-12-25T10:00:00Z', expires_at: null }, { power: 'volunteer.manage', granted_at: '2026-12-25T10:00:00Z', expires_at: null }], effective_powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read', 'volunteer.manage'] },
  { student_id: 42, university_id: 'STU-42', name: 'Sarah Lin', department: 'CST', year: 3, display_title: null, is_also_acting_president: true, assigned_at: '2026-12-20T08:00:00Z', direct_powers: [], effective_powers: [] },
  { student_id: 92, university_id: 'STU-92', name: 'Mei Zhang', department: 'AI', year: 3, display_title: 'Applications Lead', is_also_acting_president: false, assigned_at: '2026-12-22T09:00:00Z', direct_powers: [{ power: 'registration.review', granted_at: '2026-12-22T09:00:00Z', expires_at: '2027-01-15T15:59:59Z' }], effective_powers: ['activity.read_internal', 'registration.read', 'registration.review'] },
  { student_id: 93, university_id: 'STU-93', name: 'Tom Chen', department: 'CST', year: 2, display_title: null, is_also_acting_president: false, assigned_at: '2026-12-24T11:00:00Z', direct_powers: [{ power: 'activity.create', granted_at: '2026-12-24T11:00:00Z', expires_at: null }, { power: 'attendance.manage', granted_at: '2026-12-24T11:00:00Z', expires_at: null }], effective_powers: ['activity.create', 'activity.read_internal', 'attendance.manage', 'attendance.read_stats'] },
  { student_id: 94, university_id: 'STU-94', name: 'Arjun Patel', department: 'ME', year: 3, display_title: null, is_also_acting_president: false, assigned_at: '2026-12-23T13:00:00Z', direct_powers: [], effective_powers: [] },
];
const auditEntries = [
  { id: 1, student_id: 88, student_name: 'Rahim Ahmed', university_id: 'STU-88', power: 'attendance.manage', granted_by_user_id: 'u1', granted_by_name: 'Lin Wei', granted_at: '2026-12-25T10:00:00Z', expires_at: '2027-01-15T15:59:59Z', revoked_by_user_id: null, revoked_by_name: null, revoked_at: null, revoke_reason: null },
  { id: 2, student_id: 93, student_name: 'Tom Chen', university_id: 'STU-93', power: 'activity.publish', granted_by_user_id: 'u1', granted_by_name: 'Lin Wei', granted_at: '2026-12-24T11:00:00Z', expires_at: null, revoked_by_user_id: 'u1', revoked_by_name: 'Lin Wei', revoked_at: '2026-12-26T01:12:00Z', revoke_reason: 'member_removed' },
];

function makeHarness(options = {}) {
  const calls = { toasts: [], modals: [], addMember: [], updateMember: [], replacePowers: [], removeMember: [], removeError: options.removeError ?? null };
  let members = [...(options.members ?? baseMembers)];
  const orgTeamApi = {
    getPowerCatalog: async () => catalog,
    getOrgMembers: async (orgId) => ({
      org_id: orgId,
      can_manage_members: options.canManage ?? true,
      president: { student_id: 10, university_id: 'STU-10', name: 'Lin Wei', display_title: null, assigned_at: '2026-09-01T00:00:00Z' },
      acting_presidents: [],
      members: members.map((m) => ({ ...m })),
    }),
    getOrgPowerAudit: async (orgId) => ({ org_id: orgId, entries: auditEntries }),
    addOrgMember: async (orgId, body) => {
      calls.addMember.push([orgId, body]);
      const student = { student_id: body.student_id, university_id: 'STU-88', name: 'Rahim Ahmed', department: 'CST', year: 3 };
      members = [...members, { ...student, display_title: body.display_title ?? null, is_also_acting_president: false, assigned_at: null, direct_powers: [], effective_powers: [] }];
      return members.at(-1);
    },
    updateOrgMember: async (orgId, sid, body) => { calls.updateMember.push([orgId, sid, body]); return { student_id: sid, display_title: body.display_title }; },
    replaceOrgMemberPowers: async (orgId, sid, body) => { calls.replacePowers.push([orgId, sid, body]); return { student_id: sid }; },
    removeOrgMember: async (orgId, sid) => {
      calls.removeMember.push([orgId, sid]);
      if (calls.removeError) throw calls.removeError;
      members = members.filter((m) => m.student_id !== sid);
    },
  };
  const h = pageHarness(PAGE, {
    '@/app/data/api/org-team.api': orgTeamApi,
    '@/modules/chat/data/chat.config': { CHAT_DATA_SOURCE: 'api' },
    '@/app/data/api/president.api': {
      getActingPresident: async () => ({ org_id: 12, acting_presidents: [] }),
      assignActingPresident: async () => ({ org_id: 12, acting_presidents: [] }),
      unassignActingPresident: async () => ({ org_id: 12, acting_presidents: [] }),
      revokeActingPresident: async () => ({ org_id: 12, acting_presidents: [] }),
      searchStudents: async () => [],
    },
    '@/app/data/api/auth.api': { meRequest: async () => ({ id: 'u1', organization_roles: [options.role ?? realPresidentRole] }) },
    '@/app/core/services/president-shortcut.service': shortcut,
    uni: {
      showToast: (opts) => calls.toasts.push(opts.title),
      showModal: (opts) => calls.modals.push(opts),
      navigateTo() {},
      navigateBack() {},
      reLaunch() {},
      stopPullDownRefresh() {},
      setClipboardData() {},
    },
  });
  return { ...h, calls };
}

async function boot(h) {
  await h.fire('onLoad', {});
  await flush();
}

test('Members tab renders president, member count, preset/custom labels, expiry and acting badge', async () => {
  const h = makeHarness();
  await boot(h);
  const html = await h.html();
  assert.match(html, /President/);
  assert.match(html, /Lin Wei/);
  assert.match(html, /5 members/);
  assert.match(html, /\+ Add Member/);
  assert.match(html, /Rahim Ahmed/);
  assert.match(html, /Event Ops/);
  assert.match(html, /Applications Reviewer/);
  assert.match(html, /Expires Jan 15/);
  assert.match(html, /Also Acting President/);
  assert.match(html, /Custom · 2 powers/);
  assert.match(html, /Member · No extra powers/);
});

test('Acting President sees a read-only Team banner and cannot open edit/add controls', async () => {
  const h = makeHarness({ role: actingRole, canManage: false });
  await boot(h);
  const html = await h.html();
  assert.match(html, /Only the organization President can add, remove, or change member permissions\./);
  assert.doesNotMatch(html, /\+ Add Member/);
  h.state.openEditMember(baseMembers[0]);
  await flush();
  assert.equal(h.state.showEditSheet.value, false);
});

test('Acting president stays read-only even when the member payload reports can_manage_members true', async () => {
  const h = makeHarness({ role: actingRole, canManage: true });
  await boot(h);
  const html = await h.html();
  assert.match(html, /Only the organization President can add, remove, or change member permissions\./);
  assert.doesNotMatch(html, /\+ Add Member/);
});

test('Add Member creates a preset member with title and preset payload', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.openAddSheet();
  await flush();
  assert.equal(h.state.showAddSheet.value, true);
  h.state.selectAddStudent({ student_id: 88, university_id: 'STU-88', name: 'Rahim Ahmed', department: 'CST', year: 3 });
  h.state.addDisplayTitle.value = '  Event Ops Lead  ';
  h.state.selectAddPreset('event_ops');
  h.state.addCustomizeOpen.value = true;
  await flush();
  let html = await h.html();
  assert.match(html, /Auto-included/);
  assert.match(html, /View attendance stats/);
  await h.state.submitAddMember();
  await flush();
  assert.deepEqual(h.calls.addMember.at(-1), [12, {
    student_id: 88,
    display_title: 'Event Ops Lead',
    preset_id: 'event_ops',
    powers: null,
    expires_at: null,
  }]);
  assert.equal(h.state.showAddSheet.value, false);
  assert.match(h.calls.toasts.at(-1), /added to Org Team/);
});

test('Add Member supports custom power toggles and 30-day expiry', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.openAddSheet();
  await flush();
  h.state.selectAddStudent({ student_id: 88, university_id: 'STU-88', name: 'Rahim Ahmed' });
  h.state.toggleAddPower('registration.read');
  h.state.toggleAddPower('attendance.manage');
  h.state.selectAddExpiry('30d');
  await flush();
  const before = Date.now();
  await h.state.submitAddMember();
  await flush();
  const payload = h.calls.addMember.at(-1)[1];
  assert.equal(payload.preset_id, null);
  assert.deepEqual(payload.powers, ['attendance.manage', 'registration.read']);
  const expires = Date.parse(payload.expires_at);
  assert.ok(expires >= before + 29 * 86_400_000 && expires <= Date.now() + 31 * 86_400_000);
});

test('Edit Member saves changed title and power preset, and blocks removing acting presidents', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.openEditMember(baseMembers[3]);
  await flush();
  let html = await h.html();
  assert.match(html, /Tom Chen/);
  assert.match(html, /Save Changes/);
  h.state.editDisplayTitle.value = 'Event Coordinator';
  h.state.selectEditPreset('event_manager');
  h.state.selectEditExpiry('none');
  await h.state.submitEditMember();
  await flush();
  assert.deepEqual(h.calls.updateMember.at(-1), [12, 93, { display_title: 'Event Coordinator' }]);
  assert.deepEqual(h.calls.replacePowers.at(-1), [12, 93, {
    preset_id: 'event_manager',
    preset_expires_at: null,
    powers: null,
  }]);
  assert.equal(h.state.showEditSheet.value, false);

  h.state.openEditMember(baseMembers[1]);
  await flush();
  html = await h.html();
  assert.match(html, /Remove Member/);
  assert.match(html, /Revoke acting president status first/);
  assert.match(html, /disabled/);
  h.state.confirmRemoveEditingMember();
  await flush();
  assert.equal(h.calls.modals.length, 0);
});

test('Remove Member confirms and handles 409 acting_president_active cleanly', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.openEditMember(baseMembers[4]);
  await flush();
  h.state.confirmRemoveEditingMember();
  assert.equal(h.calls.modals.length, 1);
  await h.calls.modals[0].success({ confirm: true, cancel: false });
  await flush();
  assert.deepEqual(h.calls.removeMember.at(-1), [12, 94]);
  assert.equal(h.state.showEditSheet.value, false);

  const conflict = Object.assign(new Error('Revoke acting president status before removing this member.'), {
    statusCode: 409,
    code: 'acting_president_active',
    data: { code: 'acting_president_active' },
  });
  const h2 = makeHarness({ removeError: conflict });
  await boot(h2);
  h2.state.openEditMember(baseMembers[4]);
  await flush();
  h2.state.confirmRemoveEditingMember();
  await h2.calls.modals[0].success({ confirm: true, cancel: false });
  await flush();
  assert.match(h2.state.editFeedback.value, /Revoke acting president status before removing this member\./);
});

test('Change History renders Shanghai-local grant and revocation rows', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.selectTab('audit');
  await flush();
  const html = await h.html();
  assert.match(html, /Change History \(Audit\)/);
  assert.match(html, /Lin Wei granted Manage attendance windows to Rahim Ahmed · Dec 25, 18:00 · Expires Jan 15/);
  assert.match(html, /Lin Wei revoked Publish activities from Tom Chen \(member removed\) · Dec 26, 09:12/);
});

test('mock org-team adapter supports search, add, update, power replacement, audit and acting removal guard', async () => {
  const mock = harness().load('modules/president/data/org-team.mock.ts');
  mock.resetOrgTeamMockState();
  const seed = await mock.getOrgMembers(12);
  assert.equal(seed.can_manage_members, true);
  assert.ok(seed.members.some((m) => m.is_also_acting_president));
  assert.ok(seed.members.some((m) => m.direct_powers.length === 0));

  const found = await mock.searchStudents('Rahim', 20);
  assert.ok(found.length >= 2);

  const added = await mock.addOrgMember(12, {
    student_id: 91,
    display_title: 'Event Ops',
    preset_id: 'event_ops',
    powers: null,
    expires_at: '2027-02-01T00:00:00Z',
  });
  assert.equal(added.name, 'Karim Hossain');
  assert.equal(added.direct_powers.length, 3);
  assert.ok(added.effective_powers.includes('personal_assistant.use'));

  const updatedTitle = await mock.updateOrgMember(12, 91, { display_title: 'Media Lead' });
  assert.equal(updatedTitle.display_title, 'Media Lead');
  const updatedPowers = await mock.replaceOrgMemberPowers(12, 91, {
    preset_id: null,
    preset_expires_at: null,
    powers: [{ power: 'registration.review', expires_at: null }],
  });
  assert.deepEqual(updatedPowers.direct_powers.map((g) => g.power), ['registration.review']);

  const audit = await mock.getOrgPowerAudit(12, 50);
  assert.ok(audit.entries.some((e) => e.student_id === 91 && e.power === 'attendance.manage' && e.revoked_at));
  assert.ok(audit.entries.some((e) => e.student_id === 91 && e.power === 'registration.review' && !e.revoked_at));

  await assert.rejects(
    () => mock.removeOrgMember(12, 42),
    (error) => error.statusCode === 409 && error.data.code === 'acting_president_active',
  );
  await mock.unassignActingPresident(12, 42);
  await mock.removeOrgMember(12, 42);
  const after = await mock.getOrgMembers(12);
  assert.equal(after.members.some((m) => m.student_id === 42), false);
});
