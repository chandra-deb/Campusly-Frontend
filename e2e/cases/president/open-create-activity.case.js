'use strict';

const { defineCase } = require('../../lib/define-case');

module.exports = defineCase({
  id: 'president.open-create-activity',
  title: 'President opens the Create Activity form from the dashboard',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity'],
  order: 63,
  description: 'From My Activities the president can open the multi-step Create Activity form (Basic info step).',
  run: async ({ page, nav, expect, step, waitForAny }) => {
    await step('Open My Activities dashboard', async () => {
      await nav(page, 'modules/president/pages/president-activity-list', 1800);
      await expect(page).toHaveURL(/modules\/president\/pages\/president-activity-list/);
      await expect(page.locator('body')).toContainText('President dashboard');
    });

    await step('Tap Create activity and land on the form', async () => {
      const createButton = page.locator('[aria-label="Create activity"]').first();
      await expect(createButton).toBeVisible();
      await createButton.click();
      await waitForAny(page, ['Basic information', 'Activity title'], 15000, 'create activity form');
      await expect(page).toHaveURL(/modules\/president\/pages\/create-activity/);
    });

    await step('Form shows the Basic info step fields', async () => {
      const body = page.locator('body');
      await expect(body).toContainText('Basic information');
      await expect(body).toContainText('Activity title');
      await expect(body).toContainText('Registration');
      await expect(body).toContainText('Next');
    });
  },
});
