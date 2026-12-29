'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.review-reject-modal-isolated',
  title: 'President reject confirmation modal is actionable above the review sheet',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'review', 'application', 'modal'],
  order: 207,
  dependsOn: [],
  description: 'Isolates the reject confirmation modal interaction: Reject must open a modal whose primary button can be clicked normally, then persist REJECTED.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureReviewRejectModalActivity();
    await step('Open pending application and request rejection', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Review pending', 15000);
      await U.clickText(page, 'Review pending');
      await U.sleep(400);
      const row = page.locator('.reg-card').filter({ hasText: 'Parvati' }).first();
      await row.waitFor({ state: 'visible', timeout: 12000 });
      await row.click();
      await U.waitBody(page, 'Review application', 12000);
      await page.locator('.review-btn-reject').click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Reject application');
      expect(modal).toContain("Reject Parvati's application?");
    });

    await step('Click the modal confirm button normally and verify REJECTED', async () => {
      try {
        await page.locator('.uni-modal__btn_primary').first().click({ timeout: 3000 });
      } catch (error) {
        throw new Error(
          `Reject confirmation modal is not clickable above the review sheet (z-index layering): ${String(error.message || error).split('\n')[0]}`,
        );
      }
      expect(await U.waitToast(page, 'Application rejected', 7000)).toBe(true);
      await U.waitBodyGone(page, 'Review application', 12000);
      const result = await F.waitForActivityRegistration(fx.id, '202383000006', 'REJECTED', 15000);
      expect(result.registration.status).toBe('REJECTED');
      const mine = await api.get(`/activities/${fx.id}/my-application`, 'parvati');
      expect(mine.status).toBe('REJECTED');
    });
  },
});
