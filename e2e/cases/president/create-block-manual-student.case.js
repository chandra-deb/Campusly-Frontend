'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.create-block-manual-student',
  title: 'President blocks a student added by name search',
  role: 'president',
  route: 'modules/president/pages/president-block-create',
  tags: ['ui', 'president', 'blocks'],
  order: 100,
  dependsOn: [],
  description: 'Student can be found by name search and blocked without selecting activities, ending on the done screen.',
  run: async ({ page, expect, step }) => {
    const reason = `Audit manual block ${F.RUN_TOKEN}`;
    await F.cleanupBlocksForStudents(['202383000012']);
    try {
      await step('Skip to students and add Sita by name', async () => {
        await H.nav(page, 'modules/president/pages/president-block-create', 2200);
        await U.waitBody(page, 'Which activities did they register for?', 12000);
        await U.clickText(page, 'Or block specific students by name');
        await U.waitBody(page, 'Who should be blocked?', 10000);
        await U.fillPlaceholder(page, 'Name or university ID', 'Sita');
        await U.waitBody(page, '202383000012', 12000);
        const row = page.locator('.result-row').filter({ hasText: 'Sita' }).first();
        await row.locator('.add-btn').click();
        await U.waitBody(page, 'ADDED BY NAME · 1', 8000);
        await page.locator('.footer .cta').filter({ hasText: 'Next' }).click();
        await U.waitBody(page, 'Reason & rules', 10000);
      });

      await step('Set reason and date rule then submit', async () => {
        await U.fillPlaceholder(page, 'e.g. No-show at Hackathon 2025', reason);
        expect(await U.toggleSwitchNear(page, 'On a date')).toBe(true);
        await U.sleep(400);
        await U.clickText(page, '1 week');
        await U.sleep(400);
        await page.locator('.footer .cta.danger').click();
        expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
        await U.waitBody(page, '1 student blocked', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Sita');
        expect(body).toContain('Block created');
        const blocks = await api.get('/organizations/1/blocks', 'president');
        const batch = (blocks.batches || []).find((b) => b.reason === reason);
        expect(batch).toBeTruthy();
        expect(batch.students.some((s) => s.name === 'Sita')).toBe(true);
      });
    } finally {
      await F.cleanupBlocksForStudents(['202383000012']);
    }
  },
});
