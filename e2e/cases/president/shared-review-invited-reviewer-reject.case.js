'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.shared-review-invited-reviewer-reject',
  title: 'Invited non-president reviewer rejects a pending application',
  role: 'none',
  route: 'modules/shared/pages/activity-registrations',
  tags: ['ui', 'president', 'shared', 'registrations', 'review', 'reviewer'],
  order: 146,
  dependsOn: [],
  description: 'A non-president reviewer opens a pending application, confirms Reject in the modal, and the backend status becomes REJECTED with feedback.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureInvitedReviewerActivity();
    const issues = [];
    await U.loginAs(page, context, '202383000003');

    await step('Reviewer opens Parvati application and requests rejection', async () => {
      await H.nav(page, `modules/shared/pages/activity-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Review pending', 15000);
      await U.clickText(page, 'Review pending');
      await U.sleep(500);
      const row = page.locator('.reg-card').filter({ hasText: 'Parvati' }).first();
      await row.waitFor({ state: 'visible', timeout: 12000 });
      await row.click();
      await U.waitBody(page, 'Review application', 12000);
      await page.locator('.review-btn-reject').click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Reject application');
      expect(modal).toContain("Reject Parvati's application?");
      try {
        await page.locator('.uni-modal__btn_primary').first().click({ timeout: 2500 });
      } catch {
        issues.push('Reject confirmation modal is rendered underneath the open review sheet and cannot be clicked normally');
        await page.evaluate(() => {
          const btn = document.querySelector('.uni-modal__btn_primary');
          if (btn) btn.click();
        });
      }
      await U.sleep(500);
    });

    await step('Rejection persists and refreshes the review sheet', async () => {
      const toast = await U.waitToast(page, 'Application rejected', 6000);
      expect(toast).toBe(true);
      await U.waitBodyGone(page, 'Review application', 12000);
      const result = await F.waitForActivityRegistration(fx.id, '202383000006', 'REJECTED', 15000);
      expect(result.registration.status).toBe('REJECTED');
      expect(issues).toEqual([]);
    });
  },
});
