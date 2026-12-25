import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const M = harness().load('app/data/models/president.models.ts');

test('getManageableOrgRoles filters, normalizes and deterministically sorts manageable organizations', () => {
  const roles = [
    { org_id: 9, org_name: 'Debate', role: 'MEMBER', is_active: true, is_acting: false, powers: ['activity.read_internal', 'group_assistant.manage'], can_manage_members: false, display_title: 'Media Lead' },
    { org_id: 4, org_name: 'Robotics', role: 'PRESIDENT', is_active: true, is_acting: true, powers: ['activity.read_internal'], can_manage_members: false },
    { org_id: 2, org_name: 'Student Union', role: 'PRESIDENT', is_active: true, is_acting: false, powers: ['activity.read_internal', 'attendance.manage'], can_manage_members: true, display_title: '  President  ' },
    { org_id: 7, org_name: 'Chess', role: 'MEMBER', is_active: true, is_acting: false, powers: [], can_manage_members: false },
    { org_id: 8, org_name: 'Old Club', role: 'MEMBER', is_active: false, is_acting: false, powers: ['activity.create'] },
    { org_id: 10, org_name: 'Art', role: 'MEMBER', is_active: true, is_acting: false, powers: ['attendance.read_stats'], can_manage_members: false, display_title: null },
  ];
  assert.deepEqual(M.getManageableOrgRoles(roles), [
    { orgId: 2, orgName: 'Student Union', role: 'PRESIDENT', isActing: false, isRealPresident: true, displayTitle: 'President', powers: ['activity.read_internal', 'attendance.manage'], canManageMembers: true },
    { orgId: 4, orgName: 'Robotics', role: 'PRESIDENT', isActing: true, isRealPresident: false, displayTitle: null, powers: ['activity.read_internal'], canManageMembers: false },
    { orgId: 9, orgName: 'Debate', role: 'MEMBER', isActing: false, isRealPresident: false, displayTitle: 'Media Lead', powers: ['activity.read_internal', 'group_assistant.manage'], canManageMembers: false },
    { orgId: 10, orgName: 'Art', role: 'MEMBER', isActing: false, isRealPresident: false, displayTitle: null, powers: ['attendance.read_stats'], canManageMembers: false },
  ]);

  // Within the same tier, order by orgId ascending.
  const twoMembers = M.getManageableOrgRoles([
    { org_id: 10, org_name: 'B', role: 'MEMBER', is_active: true, is_acting: false, powers: ['registration.read'] },
    { org_id: 5, org_name: 'A', role: 'MEMBER', is_active: true, is_acting: false, powers: ['registration.read'] },
  ]);
  assert.deepEqual(twoMembers.map((org) => org.orgId), [5, 10]);
  assert.deepEqual(M.getManageableOrgRoles(null), []);
});

test('getManageableOrgRoles supports legacy presidents without powers or can_manage_members', () => {
  const [legacy] = M.getManageableOrgRoles([
    { org_id: 1, org_name: 'Legacy Club', role: 'PRESIDENT', is_active: true },
  ]);
  assert.equal(legacy.isRealPresident, true);
  assert.equal(legacy.isActing, false);
  assert.deepEqual(legacy.powers, []);
  assert.equal(legacy.canManageMembers, true);
  assert.equal(M.hasPower(legacy, 'activity.publish'), true);
  assert.equal(M.hasPower(legacy, 'attendance.manage'), true);
  assert.equal(M.canManageTeam(legacy), true);
  assert.equal(M.canViewTeam(legacy), true);

  const [legacyActing] = M.getManageableOrgRoles([
    { org_id: 1, org_name: 'Legacy Club', role: 'PRESIDENT', is_active: true, is_acting: true },
  ]);
  assert.equal(legacyActing.canManageMembers, false);
  assert.equal(M.hasPower(legacyActing, 'registration.review'), true);
  assert.equal(M.canViewTeam(legacyActing), true);
});

test('power helpers respect explicit Core powers and governance flags', () => {
  const [member] = M.getManageableOrgRoles([
    { org_id: 12, org_name: 'CESS', role: 'MEMBER', is_active: true, is_acting: false, powers: ['activity.create', 'personal_assistant.use'], can_manage_members: false, display_title: 'Drafter' },
  ]);
  assert.equal(M.hasPower(member, 'activity.create'), true);
  assert.equal(M.hasPower(member, 'activity.publish'), false);
  assert.equal(M.canManageTeam(member), false);
  assert.equal(M.canViewTeam(member), false);

  const [presidentWithExplicitFalse] = M.getManageableOrgRoles([
    { org_id: 12, org_name: 'CESS', role: 'PRESIDENT', is_active: true, is_acting: false, powers: ['activity.read_internal'], can_manage_members: false },
  ]);
  assert.equal(M.hasPower(presidentWithExplicitFalse, 'activity.publish'), false);
  assert.equal(M.canManageTeam(presidentWithExplicitFalse), false);
  assert.equal(M.canViewTeam(presidentWithExplicitFalse), true);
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
