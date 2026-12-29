'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.view-blocks',
  title: 'President views active student blocks',
  role: 'president',
  route: 'modules/president/pages/president-blocks',
  tags: ['ui', 'president', 'blocks'],
  order: 95,
  dependsOn: [],
  description: 'Student blocks groups active blocks by reason batch with student rows, expiry/count progress and Unblock actions.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureBlocksListFixture();
    await step('Open Student blocks and inspect grouped batches', async () => {
      await H.nav(page, 'modules/president/pages/president-blocks', 2400);
      await U.waitBody(page, 'Student blocks', 15000);
      await U.waitBody(page, 'Audit block batch alpha', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('10');
      expect(body).toContain('students blocked');
      expect(body).toContain('2');
      expect(body).toContain('batches');
      expect(body).toContain('Audit block batch alpha');
      expect(body).toContain('Audit block batch beta');
      expect(body).toContain('Ganesh');
      expect(body).toContain('3 activities passed');
      expect(body).toContain('2 activities passed');
      expect(body).toContain('Unblock');
      expect(body).toContain('Unblock all 8');
      expect(body).toContain('Search blocked students');
    });
  },
});
