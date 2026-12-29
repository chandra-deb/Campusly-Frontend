'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.member-invite-invalid-token-error',
  title: 'Invalid member invite token is rejected with an invite error',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'invite', 'error'],
  order: 151,
  dependsOn: [],
  description: 'Opening detail with a bogus invite token shows Member Invite banner, but registering fails with an invite/expiry error and does not register the student.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureMemberInviteFixture('inviteInvalidToken', 'Invite Invalid Token Event', {
      maxParticipants: 5,
      memberAccount: 'student',
    });
    const bogus = `invalid-${F.RUN_TOKEN}`;

    await step('UI rejects the invalid token', async () => {
      await H.nav(
        page,
        `modules/student/pages/activity-detail?id=${fx.id}&invite=${encodeURIComponent(bogus)}`,
        2200,
      );
      await U.waitBody(page, fx.title, 12000);
      await U.waitBody(page, 'Member Invite', 10000);
      await U.clickText(page, 'Register with Priority');
      expect(await U.waitToast(page, 'This invite link', 6000)).toBe(true);
      const body = await U.bodyText(page);
      expect(body).toContain('Registration Open');
      expect(body).not.toContain('Registered');
    });

    await step('Backend rejects the invalid token and keeps the student unregistered', async () => {
      const result = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/register?invite=${encodeURIComponent(bogus)}`,
        'student',
        {},
      );
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
      expect(String(result.data?.message || '')).toMatch(/invalid|expired/i);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('NOT_REGISTERED');
    });
  },
});
