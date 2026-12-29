'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const S = require('../../lib/special-check-ui');

module.exports = defineCase({
  id: 'president.special-check-import-invalid-ids',
  title: 'Special Check import skips blank and duplicate student IDs',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'import', 'validation'],
  order: 191,
  dependsOn: [],
  description: 'Blank IDs and duplicate IDs are dropped while unique valid IDs remain, with the first occurrence score kept.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialImportActivity();
    const csv = F.writeCsv('audit-task2-invalid-ids.csv', [
      'Student ID,Student Name,Score',
      ',Blank Row,50',
      '202383000004,Lakshmi,70',
      '202383000004,Lakshmi Duplicate,95',
      '   ,Whitespace Row,60',
      '202383000003,Ganesh,85',
    ]);
    await S.openImportTab(page, fx.id);
    await step('Upload CSV with blank and duplicate IDs', async () => {
      await S.uploadImportFile(page, csv);
      await U.waitBody(page, 'audit-task2-invalid-ids.csv', 12000);
      await U.waitBody(page, '2 IDs', 12000);
      await U.waitBody(page, 'Ganesh', 10000);
      const rows = page.locator('.list-row');
      await expect(rows).toHaveCount(2);
      const lakshmi = U.norm(await S.importRow(page, '202383000004').innerText());
      expect(lakshmi).toContain('Lakshmi');
      expect(lakshmi).toContain('Score 70');
      expect(lakshmi).not.toContain('95');
      const ganesh = U.norm(await S.importRow(page, '202383000003').innerText());
      expect(ganesh).toContain('Ganesh');
      expect(ganesh).toContain('Score 85');
      const body = await U.bodyText(page);
      expect(body).not.toContain('Lakshmi Duplicate');
      expect(body).not.toContain('Blank Row');
      expect(body).not.toContain('Whitespace Row');
    });
  },
});
