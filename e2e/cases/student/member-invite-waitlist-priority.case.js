'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.member-invite-waitlist-priority',
  title: 'Org member joins a full activity waitlist with priority from a member invite',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'invite', 'waitlist', 'priority'],
  order: 150,
  dependsOn: [],
  description: 'Full activity with waitlist shows Join Waitlist with Priority; submitting shows Waitlisted, returns a WAITLIST receipt with used_member_invite, and persists the waitlist entry.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureMemberInviteFixture(
      'inviteWaitlistPriority',
      'Invite Waitlist Priority Event',
      {
        maxParticipants: 1,
        hasWaitlist: true,
        waitlistMax: 3,
        memberAccount: 'student',
        fillWith: 'hanuman',
      },
    );

    await step('Join waitlist with priority from the invite detail page', async () => {
      await page.goto(
        `${H.BASE}/activities/${fx.id}/register?invite=${encodeURIComponent(fx.inviteToken)}`,
        { waitUntil: 'domcontentloaded' },
      );
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Member Invite', 10000);
      await U.waitBody(page, 'Join Waitlist with Priority', 10000);
      await U.clickText(page, 'Join Waitlist with Priority');
      expect(await U.waitToast(page, 'Member priority applied', 6000)).toBe(true);
      await U.waitBody(page, 'Waitlisted', 12000);
      const body = await U.bodyText(page);
      expect(body).not.toContain('Member Invite');
    });

    await step('Backend keeps used_member_invite on the waitlist receipt and entry', async () => {
      const retry = await api.post(
        `/activities/${fx.id}/register?invite=${encodeURIComponent(fx.inviteToken)}`,
        'student',
        {},
      );
      expect(retry.status).toBe('WAITLIST');
      expect(retry.used_member_invite).toBe(true);
      const result = await F.waitForActivityRegistration(
        fx.id,
        '202383000002',
        'WAITLISTED',
        15000,
      );
      expect(result.waitlistEntry.status).toBe('WAITING');
      expect(result.waitlistEntry.position).toBe(1);
      const mine = await api.get('/me/registrations', 'student');
      expect(
        (mine.waitlist_entries || []).some((entry) => Number(entry.activity_id) === fx.id),
      ).toBe(true);
    });
  },
});
