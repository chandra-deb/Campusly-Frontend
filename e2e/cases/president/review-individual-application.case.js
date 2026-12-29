'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.review-individual-application',
  title: 'President reviews and approves or rejects an application',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'review'],
  order: 90,
  dependsOn: [],
  description: 'Review sheet shows questionnaire answers; Reject asks for confirmation; Approve submits and refreshes the list with updated status.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureReviewApplicationActivity();
    const issues = [];
    await step('Open pending application review sheet', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Review pending', 15000);
      await U.clickText(page, 'Review pending');
      await U.sleep(400);
      const row = page.locator('.reg-card').filter({ hasText: 'Ganesh' }).first();
      await row.waitFor({ state: 'visible', timeout: 12000 });
      await row.click();
      await U.waitBody(page, 'Review application', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Questionnaire answers');
      expect(body).toContain('Why do you want to join?');
      expect(body).toContain(`I want to contribute to the audit workshop ${F.RUN_TOKEN}.`);
      expect(body).toContain('Experience level');
      expect(body).toContain('Intermediate');
      expect(body).toContain('Approve');
      expect(body).toContain('Reject');
      expect(body).toContain('Review note');
    });

    await step('Reject asks for confirmation and can be cancelled', async () => {
      await U.clickText(page, 'Reject');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Reject application');
      expect(modal).toContain("Reject Ganesh's application?");
      // The confirmation modal should be clickable above the review sheet.
      try {
        await page.locator('.uni-modal__btn_default').first().click({ timeout: 2000 });
      } catch {
        issues.push('Reject confirmation modal is rendered underneath the review sheet (z-index layering) and cannot be clicked');
        await page.evaluate(() => {
          const btn = document.querySelector('.uni-modal__btn_default');
          if (btn) btn.click();
        });
      }
      await U.sleep(500);
    });

    await step('Approve submits and refreshes status', async () => {
      await U.clickText(page, 'Approve');
      if (await U.modalVisible(page, 1500)) {
        await page.locator('.uni-modal__btn_primary').click();
      }
      await U.waitBodyGone(page, 'Review application', 12000);
      await U.sleep(800);
      let ganesh = null;
      for (let i = 0; i < 20; i++) {
        const detail = await api.get(`/activities/${fx.id}/registrations`, 'president');
        const regs = detail.registrations || [];
        ganesh = regs.find((r) => r.student_name === 'Ganesh');
        if (ganesh?.status === 'REGISTERED') break;
        await U.sleep(300);
      }
      expect(ganesh?.status).toBe('REGISTERED');
      expect(issues).toEqual([]);
    });
  },
});
