'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const S = require('../../lib/special-check-ui');

module.exports = defineCase({
  id: 'president.special-check-import-score-edge',
  title: 'Special Check import handles malformed and empty scores with empty filter state',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'import', 'validation'],
  order: 192,
  dependsOn: [],
  description: 'Non-numeric and empty scores render without a score value, decimal scores parse correctly, score filtering excludes missing scores, and 80+ shows the No matches empty state.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialImportActivity();
    const csv = F.writeCsv('audit-task2-score-edge.csv', [
      'Student ID,Student Name,Score',
      '202383000012,Sita,60',
      '202383000004,Lakshmi,not-a-number',
      '202383000003,Ganesh,72.5',
      '202383000005,Vishnu,',
    ]);
    await S.openImportTab(page, fx.id);
    await step('Upload CSV with malformed, decimal and empty scores', async () => {
      await S.uploadImportFile(page, csv);
      await U.waitBody(page, 'audit-task2-score-edge.csv', 12000);
      await U.waitBody(page, 'Lakshmi', 12000);
      await U.waitBody(page, 'Ganesh', 12000);
      await U.waitBody(page, 'Vishnu', 12000);
      const lakshmi = U.norm(await S.importRow(page, '202383000004').innerText());
      expect(lakshmi).toContain('Lakshmi');
      expect(lakshmi).not.toContain('Score');
      const ganesh = U.norm(await S.importRow(page, '202383000003').innerText());
      expect(ganesh).toContain('Score 72.5');
      const vishnu = U.norm(await S.importRow(page, '202383000005').innerText());
      expect(vishnu).toContain('Vishnu');
      expect(vishnu).not.toContain('Score');
      expect(await U.bodyText(page)).not.toContain('NaN');
    });

    await step('Score threshold 70+ keeps only the decimal score', async () => {
      await U.clickText(page, 'Score');
      await U.waitBody(page, 'Score filter', 10000);
      await U.clickText(page, '70+');
      const apply = page.locator('.sheet:visible uni-button, .sheet:visible button').filter({ hasText: 'Apply' }).last();
      await apply.click();
      await U.sleep(600);
      const rows = page.locator('.list-row');
      await expect(rows).toHaveCount(1);
      expect(U.norm(await rows.first().innerText())).toContain('Ganesh');
      expect(U.norm(await rows.first().innerText())).toContain('72.5');
    });

    await step('Score threshold 80+ shows the No matches empty state', async () => {
      await U.clickText(page, 'Score');
      await U.waitBody(page, 'Score filter', 10000);
      await U.clickText(page, '80+');
      const apply = page.locator('.sheet:visible uni-button, .sheet:visible button').filter({ hasText: 'Apply' }).last();
      await apply.click();
      await U.waitBody(page, 'No matches', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Try another attendance, status or score filter.');
    });
  },
});
