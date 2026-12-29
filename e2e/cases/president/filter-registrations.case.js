'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.filter-registrations',
  title: 'President filters registrations and waitlist',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'filters'],
  order: 91,
  dependsOn: [],
  description: 'Filter sheet exposes available criteria; applying an experience answer filter narrows the list and shows clearable Filtered state.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureRegistrationsFilterActivity();
    await step('Open filter sheet and inspect criteria', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Filter', 15000);
      await U.waitBody(page, 'Ganesh', 12000);
      await U.clickText(page, 'Filter');
      await U.waitBody(page, 'Filter registrations', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Clear all');
      expect(body).toContain('Year');
      expect(body).toContain('Experience level');
      expect(body).toContain('Why do you want to join?');
    });

    await step('Apply Beginner experience filter and verify list update/clear', async () => {
      const popup = page.locator('.filter-popup').first();
      await popup.locator('.filter-question').filter({ hasText: 'Experience level' }).waitFor({ state: 'visible', timeout: 6000 });
      const group = popup.locator('.filter-group').filter({ hasText: 'Experience level' }).first();
      await group.locator('.filter-option').filter({ hasText: 'Beginner' }).first().click();
      await popup.locator('.filter-apply-btn').click();
      await U.sleep(800);
      await U.waitBody(page, 'Filtered', 8000);
      let body = await U.bodyText(page);
      expect(body).toContain('Lakshmi');
      expect(body).not.toContain('Ganesh');
      await U.clickText(page, 'Filtered');
      await U.waitBody(page, 'Filter registrations', 8000);
      await page.locator('.filter-popup').first().locator('.filter-clear').click();
      await U.sleep(400);
      await page.locator('.filter-popup').first().locator('.filter-apply-btn').click();
      await U.sleep(800);
      body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Lakshmi');
    });
  },
});
