'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.block-from-lookup',
  title: 'President starts a block from student lookup',
  role: 'president',
  route: 'modules/president/pages/president-student-lookup',
  tags: ['ui', 'president', 'lookup', 'blocks'],
  order: 86,
  dependsOn: [],
  description: 'Block this student opens the block creation flow with the selected student pre-filled.',
  run: async ({ page, expect, step }) => {
    const name = `Ravan ${Date.now() % 10000}`;
    await step('Select a student in lookup and click Block this student', async () => {
      await H.nav(page, 'modules/president/pages/president-student-lookup', 2000);
      await U.fillPlaceholder(page, 'Name or university student ID', 'Ravan');
      await U.waitBody(page, '202383000020', 12000);
      // A single result is selected automatically; click explicitly only when a list is shown.
      await U.sleep(800);
      const result = page.locator('.student-card').filter({ hasText: 'Ravan' }).first();
      if (await result.count()) await result.click();
      await U.waitBody(page, 'Block this student', 12000);
      await U.clickText(page, 'Block this student');
      await U.waitBody(page, 'Who should be blocked?', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Block students');
      expect(body).toContain('Ravan');
      expect(body).toContain('202383000020');
      expect(body).toMatch(/added by name · 1/i);
      expect(await H.currentHash(page)).toContain('president-block-create');
    });
  },
});
