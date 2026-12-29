'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.member-invite-priority-register',
  title: 'Org member registers for a priority activity with a member invite',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'invite', 'priority', 'registration'],
  order: 149,
  dependsOn: [],
  description: 'Using a valid invite on a priority activity applies for allocation, shows Member priority applied, clears the invite banner, and persists used_member_invite/PENDING_PRIORITY.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureMemberInviteFixture(
      'invitePriorityRegister',
      'Invite Priority Register Event',
      {
        maxParticipants: 1,
        hasWaitlist: true,
        waitlistMax: 2,
        priorityDepartments: ['AI'],
        memberAccount: 'student',
      },
    );

    await step('Apply for allocation from the invite detail page', async () => {
      await page.goto(
        `${H.BASE}/activities/${fx.id}/register?invite=${encodeURIComponent(fx.inviteToken)}`,
        { waitUntil: 'domcontentloaded' },
      );
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Member Invite', 10000);
      await U.waitBody(page, 'Apply for allocation', 10000);
      await U.clickText(page, 'Apply for allocation');
      expect(await U.waitToast(page, 'Member priority applied', 6000)).toBe(true);
      await U.waitBody(page, 'Application pending allocation', 12000);
      expect(await U.bodyText(page)).not.toContain('Member Invite');
    });

    await step('Backend persists PENDING_PRIORITY with used_member_invite', async () => {
      const result = await F.waitForActivityRegistration(
        fx.id,
        '202383000002',
        'PENDING_PRIORITY',
        15000,
      );
      expect(result.registration.used_member_invite).toBe(true);
      const mine = await api.get('/me/registrations', 'student');
      const row = (mine.registrations || []).find((item) => Number(item.activity_id) === fx.id);
      expect(row).toBeTruthy();
      expect(row.status).toBe('PENDING_PRIORITY');
      expect(row.used_member_invite).toBe(true);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('PENDING_PRIORITY');
    });
  },
});
