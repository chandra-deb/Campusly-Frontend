'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.block-validation',
  title: 'Block creation validates reason and end rules',
  role: 'president',
  route: 'modules/president/pages/president-block-create',
  tags: ['ui', 'president', 'blocks', 'validation'],
  order: 102,
  dependsOn: [],
  description: 'Submitting Step 3 without a reason or end rule shows inline validation errors and keeps the flow from submitting.',
  run: async ({ page, expect, step }) => {
    await step('Reach Step 3 with a student and submit empty reason/rules', async () => {
      await H.nav(page, 'modules/president/pages/president-block-create', 2200);
      await U.waitBody(page, 'Which activities did they register for?', 12000);
      await U.clickText(page, 'Or block specific students by name');
      await U.waitBody(page, 'Who should be blocked?', 10000);
      await U.fillPlaceholder(page, 'Name or university ID', 'Indra');
      await U.waitBody(page, '202383000013', 12000);
      await page.locator('.result-row').filter({ hasText: 'Indra' }).first().locator('.add-btn').click();
      await U.waitBody(page, 'ADDED BY NAME · 1', 8000);
      await page.locator('.footer .cta').filter({ hasText: 'Next' }).click();
      await U.waitBody(page, 'Reason & rules', 10000);
      await page.locator('.footer .cta.danger').click();
      await U.sleep(600);
      const body = await U.bodyText(page);
      expect(body).toContain('Give a reason of at least 3 characters.');
      expect(body).toContain('Choose when the block ends: a date, a number of activities, or both.');
      expect(body).not.toContain('Block created');
    });
  },
});
