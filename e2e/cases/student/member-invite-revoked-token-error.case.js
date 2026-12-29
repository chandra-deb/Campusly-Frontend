'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.member-invite-revoked-token-error',
  title: 'Revoked member invite token is rejected with the inactive-link error',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'invite', 'revoked', 'error'],
  order: 153,
  dependsOn: [],
  description: 'After revoking the invite link, opening the old token shows the invite banner but registering fails with the no-active-link error and no registration.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureMemberInviteFixture('inviteRevokedToken', 'Invite Revoked Token Event', {
      maxParticipants: 5,
      memberAccount: 'student',
    });
    await api.del(`/activities/${fx.id}/member-invite`, 'president');

    await step('UI rejects the revoked token', async () => {
      await H.nav(
        page,
        `modules/student/pages/activity-detail?id=${fx.id}&invite=${encodeURIComponent(fx.inviteToken)}`,
        2200,
      );
      await U.waitBody(page, fx.title, 12000);
      await U.waitBody(page, 'Member Invite', 10000);
      await U.clickText(page, 'Register with Priority');
      expect(await U.waitToast(page, 'does not have an active invite link', 6000)).toBe(true);
    });

    await step('Backend reports no active invite and keeps the student unregistered', async () => {
      const result = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/register?invite=${encodeURIComponent(fx.inviteToken)}`,
        'student',
        {},
      );
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
      expect(String(result.data?.message || '')).toMatch(/does not have an active invite link/i);
      const info = await api.get(`/activities/${fx.id}/member-invite`, 'president');
      expect(info.has_invite).toBe(false);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('NOT_REGISTERED');
    });
  },
});
