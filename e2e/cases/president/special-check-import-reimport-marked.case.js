'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const S = require('../../lib/special-check-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.special-check-import-reimport-marked',
  title: 'Special Check import detects already-marked students before and after re-import',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'import', 'reimport'],
  order: 193,
  dependsOn: [],
  description: 'An already-marked student shows Marked and is excluded from Not marked yet; marking another student and re-importing the same file marks both as already marked and leaves only the unmarked candidate ready.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialImportActivity();
    await F.openSpecialWindow(fx.id);
    await F.bulkMarkSpecial(fx.id, ['202383000012']);
    const csv = F.writeCsv('audit-task2-reimport.csv', [
      'Student ID,Student Name,Score',
      '202383000012,Sita,90',
      '202383000012,Sita,90',
      '202383000003,Ganesh,85',
      '202383000004,Lakshmi,78',
    ]);
    try {
      await S.openImportTab(page, fx.id);
      await step('Upload list with an already-marked student and inspect status filters', async () => {
        await S.uploadImportFile(page, csv);
        await U.waitBody(page, 'audit-task2-reimport.csv', 12000);
        await U.waitBody(page, '3 IDs', 12000);
        await U.waitBody(page, 'Ganesh', 10000);
        // Default Not marked yet filter hides the already-marked Sita.
        await expect(page.locator('.list-row')).toHaveCount(2);
        expect(await page.locator('.list-row').filter({ hasText: 'Sita' }).count()).toBe(0);

        await S.setMarkStatusFilter(page, 'Already marked');
        await expect(page.locator('.list-row')).toHaveCount(1);
        const sita = S.importRow(page, '202383000012');
        await sita.waitFor({ state: 'visible', timeout: 10000 });
        await expect(sita.locator('.tag-green')).toHaveCount(1);
        expect(U.norm(await sita.innerText())).toContain('Marked');

        await S.setMarkStatusFilter(page, 'Not marked yet');
        await expect(page.locator('.list-row')).toHaveCount(2);
        const unmarkedText = await page.locator('.list-wrap').innerText();
        expect(unmarkedText).toContain('Ganesh');
        expect(unmarkedText).toContain('Lakshmi');
        expect(unmarkedText).not.toContain('Sita');

        await S.setMarkStatusFilter(page, 'Everyone');
        await expect(page.locator('.list-row')).toHaveCount(3);
        const allText = await page.locator('.list-wrap').innerText();
        expect(allText).toContain('Sita');
        expect(await S.importRow(page, '202383000003').locator('.tag-green').count()).toBe(0);
      });

      await step('Mark Ganesh, then re-import the same file and detect both marked students', async () => {
        await S.takeImportRowAction(page, 'Ganesh', 'Mark');
        await U.waitBody(page, 'Mark as Special?', 10000);
        const sheet = page.locator('.sheet:visible').filter({ hasText: 'Mark as Special?' }).last();
        await sheet.locator('uni-button, button').filter({ hasText: /^Mark$/ }).last().click();
        await U.waitBodyGone(page, 'Mark as Special?', 12000);
        await expect(S.importRow(page, '202383000003').locator('.tag-green')).toHaveCount(1);
        const checks = await api.get(`/activities/${fx.id}/special-checks`, 'president');
        expect((checks.checks || []).some((c) => c.university_id === '202383000003')).toBe(true);
        expect((checks.checks || []).some((c) => c.university_id === '202383000012')).toBe(true);

        await S.uploadImportFile(page, csv, { change: true });
        await U.waitBody(page, '1 shown', 12000);
        await U.waitBody(page, '1 ready to mark', 10000);
        await expect(page.locator('.list-row')).toHaveCount(1);
        const remainingText = U.norm(await page.locator('.list-row').first().innerText());
        expect(remainingText).toContain('Lakshmi');
        expect(await page.locator('.list-row').filter({ hasText: 'Ganesh' }).count()).toBe(0);
        expect(await page.locator('.list-row').filter({ hasText: 'Sita' }).count()).toBe(0);
      });
    } finally {
      await F.closeSpecialWindow(fx.id).catch(() => {});
    }
  },
});
