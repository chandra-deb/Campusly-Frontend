'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.create-activity-validation',
  title: 'Create Activity blocks invalid or incomplete steps',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'validation'],
  order: 64,
  dependsOn: [],
  description: 'Empty/short titles and application approval without questions are blocked with field-specific validation while staying on the current step.',
  run: async ({ page, expect, step }) => {
    await step('Empty and short titles block Next with validation toast', async () => {
      await H.nav(page, 'modules/president/pages/create-activity', 2000);
      await U.waitBody(page, 'Basic information', 12000);
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Enter a title with at least 3 characters', 4000)).toBe(true);
      await U.fillPlaceholder(page, 'e.g. Annual Hackathon 2026', 'AB');
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Enter a title with at least 3 characters', 4000)).toBe(true);
      await expect(page.locator('body')).toContainText('Basic information');
    });

    await step('Application approval without questions blocks Next on Application step', async () => {
      await U.fillPlaceholder(page, 'e.g. Annual Hackathon 2026', `Audit Validation ${Date.now()}`);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Application process', 10000);
      const toggled = await U.toggleSwitchNear(page, 'Application-based registration');
      expect(toggled).toBe(true);
      await U.sleep(500);
      await expect(page.locator('body')).toContainText('Application questionnaire');
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Add at least one application question', 4000)).toBe(true);
      const body = await U.bodyText(page);
      expect(body).toContain('Application process');
      expect(body).not.toContain('Capacity settings');
    });
  },
});
