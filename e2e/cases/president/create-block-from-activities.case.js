'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.create-block-from-activities',
  title: 'President blocks students selected from activity registrations',
  role: 'president',
  route: 'modules/president/pages/president-block-create',
  tags: ['ui', 'president', 'blocks'],
  order: 99,
  dependsOn: [],
  description: 'Three-step block flow selects activities, loads registered candidates, applies reason/rules and lists blocked/skipped with active-block link.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureBlockSourceActivity();
    const reason = `Audit activity block ${F.RUN_TOKEN}`;
    await F.cleanupBlocksForStudents(['202383000003', '202383000004']);
    try {
      await step('Step 1 choose the activity', async () => {
        await H.nav(page, 'modules/president/pages/president-blocks', 2300);
        await U.waitBody(page, 'Student blocks', 12000);
        const createBtn = page.locator('.state-card uni-button, .state-card button, .state-card .primary-btn, .primary-btn').filter({ hasText: /Block/ }).first();
        await createBtn.click();
        await U.waitBody(page, 'Which activities did they register for?', 12000);
        const search = page.locator('input.uni-input-input, input[placeholder="Search activities"]').first();
        await search.click();
        await search.fill(fx.title);
        await U.sleep(600);
        const card = page.locator('.pick-card').filter({ hasText: fx.title }).first();
        await card.click();
        await U.waitBody(page, '1 activity selected', 8000);
        await page.locator('.footer .cta').filter({ hasText: 'Next' }).click();
      });

      await step('Step 2 candidates load with registered students', async () => {
        await U.waitBody(page, 'Who should be blocked?', 12000);
        await U.waitBody(page, 'Ganesh', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Lakshmi');
        expect(body).toContain('Registered in');
        await page.locator('.footer .cta').filter({ hasText: 'Next' }).click();
        await U.waitBody(page, 'Reason & rules', 10000);
      });

      await step('Step 3 reason and count rule create block and show done screen', async () => {
        await U.fillPlaceholder(page, 'e.g. No-show at Hackathon 2025', reason);
        expect(await U.toggleSwitchNear(page, 'After a number of activities')).toBe(true);
        await U.sleep(400);
        await page.locator('.footer .cta.danger').click();
        expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
        await U.waitBody(page, '2 students blocked', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Block created');
        expect(body).toContain('Ganesh');
        expect(body).toContain('Lakshmi');
        expect(body).toContain('View active blocks');
        const blocks = await api.get('/organizations/1/blocks', 'president');
        const batch = (blocks.batches || []).find((b) => b.reason === reason);
        expect(batch).toBeTruthy();
        expect(batch.students.map((s) => s.name).sort()).toEqual(['Ganesh', 'Lakshmi']);
      });
    } finally {
      await F.cleanupBlocksForStudents(['202383000003', '202383000004']);
    }
  },
});
