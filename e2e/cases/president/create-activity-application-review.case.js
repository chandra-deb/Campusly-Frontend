'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.create-activity-application-review',
  title: 'President configures application-based registration with questions and reviewers',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'application'],
  order: 66,
  dependsOn: [],
  description: 'Application step supports adding questions and reviewer chips; review summary reports question and reviewer counts.',
  run: async ({ page, expect, step }) => {
    const title = `Audit Application Setup ${Date.now()}`;
    await step('Enable application registration and add a question', async () => {
      await H.nav(page, 'modules/president/pages/create-activity', 2000);
      await U.fillPlaceholder(page, 'e.g. Annual Hackathon 2026', title);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Application process', 10000);
      expect(await U.toggleSwitchNear(page, 'Application-based registration')).toBe(true);
      await U.sleep(500);
      await U.clickText(page, 'Add question');
      await U.waitBody(page, 'Add question', 8000);
      await U.fillPlaceholder(page, 'e.g. Why do you want to join?', 'Audit motivation question');
      const sheet = page.locator('.question-sheet').first();
      await sheet.locator('uni-button, button').filter({ hasText: 'Add question' }).last().click();
      await U.waitBody(page, 'Audit motivation question', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Audit motivation question');
      expect(body).toContain('text · Required');
    });

    await step('Find and add a reviewer chip', async () => {
      await U.clickText(page, 'Find reviewer');
      await U.waitBody(page, 'Find a reviewer', 8000);
      await U.fillPlaceholder(page, 'Search by name or student ID...', 'Ganesh');
      await U.waitBody(page, 'Ganesh', 10000);
      const result = page.locator('.reviewer-result').filter({ hasText: 'Ganesh' }).first();
      await result.click();
      await U.waitBody(page, '202383000003@nuist.edu.cn', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('202383000003@nuist.edu.cn');
    });

    await step('Review summary shows application, question and reviewer counts', async () => {
      // close reviewer sheet via its close icon or click outside
      const closeIcon = page.locator('.reviewer-sheet .u-icon, .reviewer-sheet [class*="close"]').first();
      if (await closeIcon.count()) await closeIcon.click({ force: true }).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
      await U.sleep(500);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Capacity settings', 10000);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Registration schedule', 10000);
      await page.locator('.date-card').nth(0).click();
      await U.pickerConfirm(page);
      await page.locator('.date-card').nth(1).click();
      await U.pickerWheel(page, 2, 1);
      await U.pickerConfirm(page);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Review and create', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Application-based · 1 question(s)');
      expect(body).toContain('1 reviewer(s)');
      expect(body).toContain(title);
    });
  },
});
