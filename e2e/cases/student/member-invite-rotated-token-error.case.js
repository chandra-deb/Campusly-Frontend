'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.member-invite-rotated-token-error',
  title: 'Rotated-out member invite token is rejected as expired',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'invite', 'expired', 'error'],
  order: 152,
  dependsOn: [],
  description: 'After regenerating the invite link, opening the old token shows the invite banner but registering fails with the expired-invite error and no registration.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureMemberInviteFixture(
      'inviteRotatedToken',
      'Invite Rotated Token Event',
      { maxParticipants: 5, memberAccount: 'student' },
    );

    await step('UI rejects the rotated-out token as expired', async () => {
      await api.post(`/activities/${fx.id}/member-invite`, 'president', {});
      await H.nav(
        page,
        `modules/student/pages/activity-detail?id=${fx.id}&invite=${encodeURIComponent(fx.inviteToken)}`,
        2200,
      );
      await U.waitBody(page, fx.title, 12000);
      await U.waitBody(page, 'Member Invite', 10000);
      await U.clickText(page, 'Register with Priority');
      expect(await U.waitToast(page, 'This invite link has expired', 6000)).toBe(true);
    });

    await step('Backend rejects the old token while the new token stays active', async () => {
      const result = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/register?invite=${encodeURIComponent(fx.inviteToken)}`,
        'student',
        {},
      );
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
      const info = await api.get(`/activities/${fx.id}/member-invite`, 'president');
      expect(info.has_invite).toBe(true);
      expect(info.invite_token).not.toBe(fx.inviteToken);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('NOT_REGISTERED');
    });
  },
});
