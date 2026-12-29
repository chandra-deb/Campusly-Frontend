'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const S = require('../../lib/special-check-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.special-check-import-unregistered-empty',
  title: 'Special Check import shows unregistered IDs with no mark action',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'import', 'empty'],
  order: 194,
  dependsOn: [],
  description: 'A valid imported ID that is not registered for the activity is listed as Unregistered with no row Mark action and no bulk-mark bar.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialImportActivity();
    const csv = F.writeCsv('audit-task2-unregistered.csv', [
      'Student ID,Student Name,Score',
      '999999999999,Ghost One,80',
      '999999999999,Ghost Two,90',
    ]);
    await S.openImportTab(page, fx.id);
    await step('Upload unknown student IDs and inspect the unregistered candidate state', async () => {
      await S.uploadImportFile(page, csv);
      await U.waitBody(page, 'audit-task2-unregistered.csv', 12000);
      await U.waitBody(page, '1 IDs', 12000);
      const row = S.importRow(page, '999999999999');
      await row.waitFor({ state: 'visible', timeout: 10000 });
      const rowText = U.norm(await row.innerText());
      expect(rowText).toContain('999999999999');
      expect(rowText).toContain('Unregistered');
      expect(await row.locator('.row-action').count()).toBe(0);
      expect(await page.locator('.bulk-bar').count()).toBe(0);
      const body = await U.bodyText(page);
      expect(body).not.toContain('ready to mark');
      expect(body).not.toContain('Mark all');
      const checks = await api.get(`/activities/${fx.id}/special-checks`, 'president');
      expect((checks.checks || []).some((c) => c.university_id === '999999999999')).toBe(false);
    });
  },
});
