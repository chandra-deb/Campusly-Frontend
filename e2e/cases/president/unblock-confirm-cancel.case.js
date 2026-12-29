'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

async function activeBatch(reason) {
  const blocks = await api.get('/organizations/1/blocks', 'president');
  return (blocks.batches || []).find((b) => b.reason === reason) || null;
}

module.exports = defineCase({
  id: 'president.unblock-confirm-cancel',
  title: 'Cancelling unblock confirmations keeps students blocked',
  role: 'president',
  route: 'modules/president/pages/president-blocks',
  tags: ['ui', 'president', 'blocks', 'unblock', 'cancel'],
  order: 212,
  dependsOn: [],
  description: 'Cancelling row unblock, selected unblock and whole-batch unblock confirmations leaves the batch and both students blocked in UI and backend.',
  run: async ({ page, expect, step }) => {
    const { reason } = await F.ensureBlockCancelFixture();
    try {
      await step('Open blocks and cancel row Unblock', async () => {
        await H.nav(page, 'modules/president/pages/president-blocks', 2400);
        await U.waitBody(page, 'Student blocks', 15000);
        await U.waitBody(page, reason, 12000);
        const row = page.locator('.student').filter({ hasText: 'Raam Chandra' }).first();
        await row.waitFor({ state: 'visible', timeout: 10000 });
        await row.locator('.row-action').filter({ hasText: 'Unblock' }).click();
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modal = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modal).toContain('Unblock Raam Chandra?');
        expect(await U.cancelModal(page, 3000)).toBe(true);
        await U.sleep(500);
        await row.waitFor({ state: 'visible', timeout: 5000 });
        const batch = await activeBatch(reason);
        expect(batch?.students.length).toBe(2);
      });

      await step('Cancel Unblock all batch confirmation', async () => {
        const card = page.locator('.batch-card').filter({ hasText: reason }).first();
        await card.locator('.danger-link').filter({ hasText: 'Unblock all 2' }).click();
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modal = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modal).toContain('Unblock everyone in this batch?');
        expect(await U.cancelModal(page, 3000)).toBe(true);
        await U.sleep(500);
        await U.waitBody(page, reason, 5000);
        const batch = await activeBatch(reason);
        expect(batch?.students.length).toBe(2);
      });

      await step('Cancel selected-student batch unblock', async () => {
        await U.clickText(page, 'Select');
        await U.waitBody(page, 'Tap students to select', 8000);
        const row = page.locator('.student').filter({ hasText: 'Raam Chandra' }).first();
        await row.click();
        await U.waitBody(page, '1 student selected', 8000);
        await page.locator('.select-bar .bar-btn').click();
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modal = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modal).toContain('Unblock 1 student?');
        expect(await U.cancelModal(page, 3000)).toBe(true);
        await U.sleep(500);
        expect(await U.bodyText(page)).toContain('1 student selected');
        const batch = await activeBatch(reason);
        expect(batch?.students.length).toBe(2);
        expect(batch.students.some((s) => s.name === 'Raam Chandra')).toBe(true);
      });
    } finally {
      await F.cleanupBlocksForStudents(['202383000019', '202383000021']);
    }
  },
});
