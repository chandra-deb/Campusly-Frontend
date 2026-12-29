'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.special-check-bulk-mark',
  title: 'President bulk-marks filtered import candidates',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check'],
  order: 106,
  dependsOn: [],
  description: 'Score/status filters narrow candidates; Mark all confirms the count, marks eligible students and reports results.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const csv = F.writeCsv('audit-bulk-mark.csv', [
      'Student ID,Score',
      '202383000010,10',
      '202383000005,90',
      '202383000006,55',
      '202383000007,30',
    ]);
    await step('Import list and filter by score >= 60', async () => {
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Special Check', 15000);
      await U.clickText(page, 'Import list');
      await U.setFileForPicker(page, () => U.clickText(page, 'Choose'), csv);
      await U.waitBody(page, 'audit-bulk-mark.csv', 12000);
      await U.waitBody(page, 'Vishnu', 12000);
      await U.clickText(page, 'Score');
      await U.waitBody(page, 'Score filter', 10000);
      await U.clickText(page, '60+');
      const apply = page.locator('.sheet uni-button, .sheet button').filter({ hasText: 'Apply' }).last();
      await apply.click();
      await U.sleep(700);
      const body = await U.bodyText(page);
      expect(body).toContain('Vishnu');
      expect(body).not.toContain('Parvati');
      expect(body).not.toContain('Hanuman');
      expect(body).toContain('1 shown');
      expect(body).toContain('1 ready to mark');
    });

    await step('Mark all filtered and confirm results', async () => {
      await U.clickText(page, 'Mark all');
      await U.waitBody(page, 'Mark all filtered', 10000);
      const sheetText = await page.locator('.sheet').last().innerText();
      expect(sheetText).toContain('Mark 1 student special for this activity.');
      const confirmBtn = page.locator('.sheet').last().locator('uni-button, button').filter({ hasText: /^Mark all$/ }).last();
      await confirmBtn.click();
      await U.waitBody(page, 'processed', 12000);
      await U.sleep(700);
      const body = await U.bodyText(page);
      expect(body).toMatch(/1 marked/);
      const checks = await api.get(`/activities/${boot.id}/special-checks`, 'president');
      expect((checks.checks || []).some((c) => c.university_id === '202383000005')).toBe(true);
      // The result sheet must report the server-confirmed count against the
      // candidate set the user chose to mark, not a post-refresh zero denominator.
      const progress = (body.match(/\d+\/\d+ processed/) || [''])[0];
      expect(progress).toBe('1/1 processed');
    });
  },
});
