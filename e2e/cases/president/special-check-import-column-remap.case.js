'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const S = require('../../lib/special-check-ui');

module.exports = defineCase({
  id: 'president.special-check-import-column-remap',
  title: 'President remaps import columns and filters by the remapped score',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'import', 'columns'],
  order: 190,
  dependsOn: [],
  description: 'A CSV without recognized headers opens Map columns; selecting an empty column reports no IDs, remapping Student ID/Score restores rows, and score filtering uses the remapped column.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialImportActivity();
    const csv = F.writeCsv('audit-task2-remap.csv', [
      'Registration Code,Email,Points,Notes',
      '202383000003,ganesh@x,85,',
      '202383000004,lakshmi@x,72,',
      '202383000005,vishnu@x,91,',
    ]);

    await step('Unrecognized headers auto-open Map columns with clear guidance', async () => {
      await S.openImportTab(page, fx.id);
      await S.uploadImportFile(page, csv);
      await U.waitBody(page, 'audit-task2-remap.csv', 12000);
      await U.waitBody(page, 'Map columns', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('No student ID column found. Pick the right column below.');
      expect(body).toContain('ID: Not detected');
    });

    await step('Selecting an empty ID column reports no student IDs', async () => {
      await S.selectColumnOption(page, 'Student ID column', 'Notes');
      await S.closeColumnsSheet(page);
      await U.waitBody(page, 'No student IDs found in the selected column.', 10000);
    });

    await step('Remapping Student ID and Score restores the candidate list and score filter', async () => {
      await S.openColumnsSheet(page);
      await S.selectColumnOption(page, 'Student ID column', 'Registration Code');
      await S.selectColumnOption(page, 'Score column', 'Points');
      await S.closeColumnsSheet(page);
      await U.waitBody(page, 'ID: Registration Code', 10000);
      await U.waitBody(page, 'Score: Points', 10000);
      await U.waitBody(page, 'Lakshmi', 10000);
      await U.waitBody(page, 'Vishnu', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Lakshmi');
      expect(body).toContain('Score 72');
      expect(body).toContain('Vishnu');
      expect(body).toContain('Score 91');
      await U.clickText(page, 'Score');
      await U.waitBody(page, 'Score filter', 10000);
      await U.clickText(page, '80+');
      const apply = page.locator('.sheet:visible uni-button, .sheet:visible button').filter({ hasText: 'Apply' }).last();
      await apply.click();
      await U.sleep(600);
      const rows = page.locator('.list-row');
      await expect(rows).toHaveCount(1);
      expect(U.norm(await rows.first().innerText())).toContain('Vishnu');
      expect(U.norm(await rows.first().innerText())).not.toContain('Lakshmi');
    });
  },
});
