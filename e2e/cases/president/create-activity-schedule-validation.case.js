'use strict';
const { defineCase } = require('../../lib/define-case');
const U = require('../../lib/ui');
const A = require('../../lib/authoring-ui');

module.exports = defineCase({
  id: 'president.create-activity-schedule-validation',
  title: 'Create Activity validates registration schedule ordering',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'validation', 'schedule'],
  order: 198,
  dependsOn: [],
  description: 'Missing registration dates and open-after-close combinations block Next with specific toasts on Schedule; correcting the close date advances to Review.',
  run: async ({ page, expect, step }) => {
    const title = `Audit Schedule Validation ${Date.now()}`;
    await step('Missing dates block advancing to Review', async () => {
      await A.startCreateWizard(page, title);
      await A.nextToCapacity(page);
      await A.nextToSchedule(page);
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Set both registration dates', 4000)).toBe(true);
      let body = await U.bodyText(page);
      expect(body).toContain('Registration schedule');
      expect(body).not.toContain('Review and create');
    });

    await step('Open after close is rejected while dates stay editable', async () => {
      const base = new Date();
      base.setHours(12, 0, 0, 0);
      const tomorrow = new Date(base);
      tomorrow.setDate(tomorrow.getDate() + 1);
      await page.locator('.date-card').nth(0).click();
      await A.choosePickerDate(page, tomorrow);
      await U.pickerConfirm(page);
      await page.locator('.date-card').nth(1).click();
      await A.choosePickerDate(page, base);
      await U.pickerConfirm(page);
      await U.sleep(300);
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Registration open must be before close', 4000)).toBe(true);
      const body = await U.bodyText(page);
      expect(body).toContain('Registration schedule');
      expect(body).toContain('Registration timeline');
      expect(body).not.toContain('Review and create');
    });

    await step('Valid close date advances to Review with the timeline summary', async () => {
      const base = new Date();
      base.setHours(12, 0, 0, 0);
      const dayAfter = new Date(base);
      dayAfter.setDate(dayAfter.getDate() + 2);
      await page.locator('.date-card').nth(1).click();
      await A.choosePickerDate(page, dayAfter);
      await U.pickerConfirm(page);
      await U.sleep(300);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Review and create', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain(title);
      expect(body).toContain('Schedule');
      expect(body).not.toContain('Select date and time');
    });
  },
});
