'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.block-confirm-cancel',
  title: 'Cancelling the block confirmation keeps the flow open without creating a block',
  role: 'president',
  route: 'modules/president/pages/president-block-create',
  tags: ['ui', 'president', 'blocks', 'cancel'],
  order: 213,
  dependsOn: [],
  description: 'Block confirmation modal describes the rules, and cancelling leaves the Reason & rules step active with no backend batch created.',
  run: async ({ page, expect, step }) => {
    const reason = `Audit block confirm cancel ${Date.now()}`;
    await F.cleanupBlocksForStudents(['202383000021']);
    try {
      await step('Reach Reason & rules with one manual student and request block', async () => {
        await H.nav(page, 'modules/president/pages/president-block-create', 2200);
        await U.waitBody(page, 'Which activities did they register for?', 12000);
        await U.clickText(page, 'Or block specific students by name');
        await U.waitBody(page, 'Who should be blocked?', 10000);
        await U.fillPlaceholder(page, 'Name or university ID', 'Siddhartha');
        await U.waitBody(page, '202383000021', 12000);
        await page.locator('.result-row').filter({ hasText: 'Siddhartha Goutam' }).first().locator('.add-btn').click();
        await U.waitBody(page, 'ADDED BY NAME · 1', 8000);
        await page.locator('.footer .cta').filter({ hasText: 'Next' }).click();
        await U.waitBody(page, 'Reason & rules', 10000);
        await U.fillPlaceholder(page, 'e.g. No-show at Hackathon 2025', reason);
        expect(await U.toggleSwitchNear(page, 'After a number of activities')).toBe(true);
        await U.sleep(400);
        await page.locator('.footer .cta.danger').click();
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modal = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modal).toContain('Block 1 student?');
        expect(modal).toContain('Blocked until 1 activity of this organization close registration.');
        expect(modal).toContain('This does not cancel any existing registrations.');
      });

      await step('Cancel keeps the form open and creates no backend batch', async () => {
        expect(await U.cancelModal(page, 3000)).toBe(true);
        await U.sleep(700);
        const body = await U.bodyText(page);
        expect(body).toContain('Reason & rules');
        expect(body).not.toContain('Block created');
        expect(body).toContain('Block 1 student');
        const blocks = await api.get('/organizations/1/blocks', 'president');
        expect((blocks.batches || []).some((b) => b.reason === reason)).toBe(false);
      });
    } finally {
      await F.cleanupBlocksForStudents(['202383000021']);
    }
  },
});
