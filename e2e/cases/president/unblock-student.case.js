'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.unblock-student',
  title: 'President unblocks one student',
  role: 'president',
  route: 'modules/president/pages/president-blocks',
  tags: ['ui', 'president', 'blocks'],
  order: 97,
  dependsOn: [],
  description: 'Unblock on a student row asks for confirmation, removes the student and updates batch counts/backend.',
  run: async ({ page, expect, step }) => {
    await F.ensureUnblockOneBlock();
    await step('Unblock Saraswati with confirmation', async () => {
      await H.nav(page, 'modules/president/pages/president-blocks', 2400);
      await U.waitBody(page, 'Audit block unblock one', 15000);
      const row = page.locator('.student').filter({ hasText: 'Saraswati' }).first();
      await row.waitFor({ state: 'visible', timeout: 10000 });
      await row.locator('.row-action').filter({ hasText: 'Unblock' }).click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Unblock Saraswati?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBodyGone(page, 'Saraswati', 12000);
      await U.sleep(700);
      const body = await U.bodyText(page);
      expect(body).toContain('No active blocks');
      const blocks = await api.get('/organizations/1/blocks', 'president');
      expect((blocks.batches || []).some((b) => b.students.some((s) => s.name === 'Saraswati'))).toBe(false);
    });
  },
});
