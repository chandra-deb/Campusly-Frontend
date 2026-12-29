'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.batch-unblock',
  title: 'President batch-unblocks students or whole batches',
  role: 'president',
  route: 'modules/president/pages/president-blocks',
  tags: ['ui', 'president', 'blocks'],
  order: 98,
  dependsOn: [],
  description: 'Select mode tracks counts and unblocks selected students; Unblock all removes an entire batch after confirmation.',
  run: async ({ page, expect, step }) => {
    await F.ensureBatchUnblockFixtures();
    await step('Select mode unblocks selected students', async () => {
      await H.nav(page, 'modules/president/pages/president-blocks', 2400);
      await U.waitBody(page, 'Audit block batch selected', 15000);
      await U.clickText(page, 'Select');
      await U.waitBody(page, 'Tap students to select', 8000);
      for (const name of ['Kartikeya', 'Durga']) {
        const row = page.locator('.student').filter({ hasText: name }).first();
        await row.waitFor({ state: 'visible', timeout: 8000 });
        await row.click();
      }
      await U.waitBody(page, '2 students selected', 8000);
      await U.clickText(page, 'Unblock selected');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Unblock 2 students?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBodyGone(page, 'Kartikeya', 12000);
      await U.sleep(700);
      const body = await U.bodyText(page);
      expect(body).not.toContain('Kartikeya');
      expect(body).not.toContain('Durga');
    });

    await step('Unblock all removes a whole batch after confirmation', async () => {
      // After unblocking selected students the page stays in select mode; exit via Cancel.
      if (await page.locator('.select-bar').count()) {
        await page.locator('.topbar .ghost-btn').filter({ hasText: 'Cancel' }).click();
        await U.sleep(500);
      }
      const batch = page.locator('.batch-card').filter({ hasText: 'Audit block batch all' }).first();
      await batch.waitFor({ state: 'visible', timeout: 10000 });
      await batch.locator('.danger-link').filter({ hasText: 'Unblock all 2' }).click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Unblock everyone in this batch?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBodyGone(page, 'Audit block batch all', 12000);
      await U.sleep(700);
      const blocks = await api.get('/organizations/1/blocks', 'president');
      expect((blocks.batches || []).some((b) => b.reason === 'Audit block batch all')).toBe(false);
      const body = await U.bodyText(page);
      expect(body).not.toContain('Audit block batch all');
    });
  },
});
