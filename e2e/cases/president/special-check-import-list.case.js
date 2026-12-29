'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.special-check-import-list',
  title: 'President imports a student list for Special Checks',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check'],
  order: 104,
  dependsOn: [],
  description: 'Import tab accepts a CSV, detects ID/score columns, shows import stats/attendance and reports invalid files.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const validCsv = F.writeCsv('audit-special-list.csv', [
      'Student ID,Student Name,Score',
      '202383000003,Ganesh,85',
      '202383000004,Lakshmi,72',
    ]);
    const invalidCsv = F.writeCsv('audit-special-invalid.csv', [
      'Student Name,Score',
      'Ganesh,85',
    ]);
    await step('Open Import list tab and upload valid CSV', async () => {
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Special Check', 15000);
      await U.clickText(page, 'Import list');
      await U.waitBody(page, 'Import student list', 10000);
      await U.setFileForPicker(page, () => U.clickText(page, 'Choose'), validCsv);
      await U.waitBody(page, 'audit-special-list.csv', 12000);
      await U.waitBody(page, 'ID: Student ID', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('2 IDs');
      expect(body).toContain('ID: Student ID');
      expect(body).toContain('Score: Score');
      expect(body).toContain('Imported');
      expect(body).toContain('To mark');
      expect(body).toContain('Ganesh');
      expect(body).toContain('85');
      expect(body).toContain('Lakshmi');
    });

    await step('Invalid file without student ID column reports an error', async () => {
      await U.setFileForPicker(page, () => U.clickText(page, 'Change'), invalidCsv);
      await U.waitBody(page, 'audit-special-invalid.csv', 12000);
      await U.waitBody(page, 'No student ID column found', 10000).catch(async () => {
        await U.waitBody(page, 'No student IDs found', 8000);
      });
      const body = await U.bodyText(page);
      expect(body).toMatch(/No student ID column found|No student IDs found/);
    });
  },
});
