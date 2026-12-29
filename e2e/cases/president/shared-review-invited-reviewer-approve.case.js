'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.shared-review-invited-reviewer-approve',
  title: 'Invited non-president reviewer approves a pending application',
  role: 'none',
  route: 'modules/shared/pages/activity-registrations',
  tags: ['ui', 'president', 'shared', 'registrations', 'review', 'reviewer'],
  order: 145,
  dependsOn: [],
  description: 'A student listed in reviewer_emails opens the shared review page without president context, reviews a pending application and approves it.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureInvitedReviewerActivity();
    await U.loginAs(page, context, '202383000003');

    await step('Invited reviewer opens pending applications on the shared page', async () => {
      await H.nav(page, `modules/shared/pages/activity-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Registrations', 15000);
      await U.waitBody(page, fx.title, 12000);
      await U.waitBody(page, 'Review pending', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('ACTIVITY ROSTER');
      expect(body).toContain('Pending');
      expect(body).toContain('Lakshmi');
      expect(body).toContain('Parvati');
      await U.clickText(page, 'Review pending');
      await U.sleep(500);
    });

    await step('Reviewer opens Lakshmi application and approves it', async () => {
      const row = page.locator('.reg-card').filter({ hasText: 'Lakshmi' }).first();
      await row.waitFor({ state: 'visible', timeout: 12000 });
      expect(await row.getAttribute('role')).toBe('button');
      await row.click();
      await U.waitBody(page, 'Review application', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Why do you want to join?');
      expect(body).toContain(`Reviewer approval target ${F.RUN_TOKEN}.`);
      await page.locator('.review-btn-approve').click();
      const toast = await U.waitToast(page, 'Application approved', 6000);
      expect(toast).toBe(true);
      await U.waitBodyGone(page, 'Review application', 12000);
      const result = await F.waitForActivityRegistration(fx.id, '202383000004', 'REGISTERED', 15000);
      expect(result.registration.used_member_invite).toBe(false);
    });
  },
});
