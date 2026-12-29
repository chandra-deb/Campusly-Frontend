'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.block-duration-rules',
  title: 'President configures date and activity-count block rules',
  role: 'president',
  route: 'modules/president/pages/president-block-create',
  tags: ['ui', 'president', 'blocks', 'validation'],
  order: 101,
  dependsOn: [],
  description: 'Date preset and activity-count stepper configure both rules and preview explains whichever ends first.',
  run: async ({ page, expect, step }) => {
    await step('Reach Step 3 with a manually added student', async () => {
      await H.nav(page, 'modules/president/pages/president-block-create', 2200);
      await U.waitBody(page, 'Which activities did they register for?', 12000);
      await U.clickText(page, 'Or block specific students by name');
      await U.waitBody(page, 'Who should be blocked?', 10000);
      await U.fillPlaceholder(page, 'Name or university ID', 'Ravan');
      await U.waitBody(page, '202383000020', 12000);
      await page.locator('.result-row').filter({ hasText: 'Ravan' }).first().locator('.add-btn').click();
      await U.waitBody(page, 'ADDED BY NAME · 1', 8000);
      await page.locator('.footer .cta').filter({ hasText: 'Next' }).click();
      await U.waitBody(page, 'Reason & rules', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Turn on one or both. Whichever happens first ends the block.');
    });

    await step('Enable date preset and count stepper and verify preview sentence', async () => {
      expect(await U.toggleSwitchNear(page, 'On a date')).toBe(true);
      await U.sleep(400);
      await U.clickText(page, '1 week');
      await U.sleep(500);
      const bodyAfterDate = await U.bodyText(page);
      expect(bodyAfterDate).toContain('Ends');
      expect(bodyAfterDate).toMatch(/Dec|Jan/);
      expect(await U.toggleSwitchNear(page, 'After a number of activities')).toBe(true);
      await U.sleep(400);
      const plus = page.locator('.step-btn').last();
      await plus.click();
      await U.sleep(400);
      const body = await U.bodyText(page);
      expect(body).toContain('2');
      expect(body).toMatch(/2 activities/);
      expect(body).toContain('whichever comes first');
      expect(body).toMatch(/Blocked until .* or until 2 activities of this organization close registration — whichever comes first\./);
    });
  },
});
