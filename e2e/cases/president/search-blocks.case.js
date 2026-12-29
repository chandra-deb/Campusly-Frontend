'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.search-blocks',
  title: 'President searches blocked students',
  role: 'president',
  route: 'modules/president/pages/president-blocks',
  tags: ['ui', 'president', 'blocks', 'search'],
  order: 96,
  dependsOn: [],
  description: 'Search narrows block batches to matching students and shows a no-match state for unknown queries.',
  run: async ({ page, expect, step }) => {
    await F.ensureBlocksListFixture();
    try {
      await step('Search blocked students by name and student ID', async () => {
        await H.nav(page, 'modules/president/pages/president-blocks', 2400);
        await U.waitBody(page, 'Audit block batch alpha', 15000);
        const search = page.locator('input.uni-input-input, input[placeholder="Search blocked students"]').first();
        await search.click();
        await search.fill('Ganesh');
        await U.sleep(700);
        let body = await U.bodyText(page);
        expect(body).toContain('Ganesh');
        expect(body).not.toContain('Lakshmi');
        expect(body).not.toContain('Audit block batch beta');
        await search.fill('202383000012');
        await U.sleep(700);
        body = await U.bodyText(page);
        expect(body).toContain('Sita');
        await search.fill('NoSuchBlockedStudent');
        await U.sleep(700);
        body = await U.bodyText(page);
        expect(body).toContain('No blocked student matches');
      });
    } finally {
      await F.cleanupBlocksListFixture();
    }
  },
});
