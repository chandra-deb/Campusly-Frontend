'use strict';

const { defineCase } = require('../../lib/define-case');

module.exports = defineCase({
  id: 'student.view-progress',
  title: 'Student views progress for a registered activity',
  role: 'student',
  route: 'modules/student/pages/progress-list',
  tags: ['ui', 'student', 'progress'],
  order: 36,
  description: 'My Progress lists the seeded AI & Python Bootcamp with 1/2 sessions completed (50%).',
  run: async ({ page, nav, expect, step }) => {
    await step('Open My Progress', async () => {
      await nav(page, 'modules/student/pages/progress-list', 1800);
      await expect(page).toHaveURL(/modules\/student\/pages\/progress-list/);
    });

    await step('Registered activity and 1/2 progress are visible', async () => {
      const body = page.locator('body');
      await expect(body).toContainText('My Progress');
      await expect(body).toContainText('AI & Python Bootcamp');
      await expect(body).toContainText('Progress: 1/2 (50%)');
      await expect(body.getByText('Open Progress', { exact: true }).first()).toBeVisible();
    });
  },
});
