'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const S = require('../../lib/special-check-ui');

module.exports = defineCase({
  id: 'president.special-check-import-xlsx',
  title: 'President imports an XLSX workbook for Special Checks',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'import', 'xlsx'],
  order: 189,
  dependsOn: [],
  description: 'An XLSX workbook with header and two student rows is parsed, auto-detects Student ID/Score columns, and imports both rows with names and scores.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialImportActivity();
    const file = F.writeXlsx('audit-task2-special.xlsx', [
      ['Student ID', 'Student Name', 'Score'],
      ['202383000003', 'Ganesh', 85],
      ['202383000004', 'Lakshmi', 72],
    ]);
    await S.openImportTab(page, fx.id);
    await step('Upload XLSX workbook and inspect detected columns and imported rows', async () => {
      await S.uploadImportFile(page, file);
      await U.waitBody(page, 'audit-task2-special.xlsx', 12000);
      await U.waitBody(page, 'ID: Student ID', 12000);
      await U.waitBody(page, 'Lakshmi', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Score: Score');
      expect(body).toContain('2 IDs');
      expect(body).toContain('Ganesh');
      expect(body).toContain('Lakshmi');
      expect(body).toContain('85');
      expect(body).toContain('72');
    });
  },
});
