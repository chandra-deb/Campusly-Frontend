'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.member-invite-org-member-only-error',
  title: 'Non-organization student cannot use an organization member invite',
  role: 'none',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'invite', 'permission', 'error'],
  order: 154,
  dependsOn: [],
  description: 'A non-member student opening a valid invite banner is rejected on registration with the organization-members-only message and remains unregistered.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureMemberInviteFixture(
      'inviteOrgOnly',
      'Invite Org Member Only Event',
      { maxParticipants: 5 },
    );
    await F.ensureNotOrgMember('202383000006');
    await U.loginAs(page, context, '202383000006');

    await step('UI rejects a non-member using the invite', async () => {
      await H.nav(
        page,
        `modules/student/pages/activity-detail?id=${fx.id}&invite=${encodeURIComponent(fx.inviteToken)}`,
        2200,
      );
      await U.waitBody(page, fx.title, 12000);
      await U.waitBody(page, 'Member Invite', 10000);
      await U.clickText(page, 'Register with Priority');
      expect(await U.waitToast(page, 'only for organization members', 6000)).toBe(true);
    });

    await step('Backend rejects the non-member invite registration', async () => {
      const result = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/register?invite=${encodeURIComponent(fx.inviteToken)}`,
        'parvati',
        {},
      );
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
      expect(String(result.data?.message || '')).toMatch(/only for organization members/i);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'parvati');
      expect(detail.registration_status.user_state).toBe('NOT_REGISTERED');
    });
  },
});
