'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.special-check-mark-student',
  title: 'President marks one student special from the import list',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check'],
  order: 105,
  dependsOn: [],
  description: 'Marking a filtered import candidate with confirmation marks them special and shows them in Special students.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const csv = F.writeCsv('audit-mark-one.csv', [
      'Student ID,Score',
      '202383000004,60',
      '202383000003,88',
    ]);
    await F.openSpecialWindow(boot.id);
    await step('Import list and mark Ganesh special', async () => {
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Special Check', 15000);
      await U.clickText(page, 'Import list');
      await U.setFileForPicker(page, () => U.clickText(page, 'Choose'), csv);
      await U.waitBody(page, 'audit-mark-one.csv', 12000);
      await U.waitBody(page, 'Ganesh', 12000);
      const row = page.locator('.list-row').filter({ hasText: 'Ganesh' }).first();
      await row.waitFor({ state: 'visible', timeout: 10000 });
      await row.locator('.row-action').filter({ hasText: 'Mark' }).click();
      await U.waitBody(page, 'Mark as Special?', 10000);
      const sheet = page.locator('.sheet').filter({ hasText: 'Mark as Special?' }).last();
      await sheet.locator('uni-button, button').filter({ hasText: /^Mark$/ }).last().click();
      await U.waitBody(page, 'Marked', 12000);
      await U.sleep(700);
      const body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Marked');
    });

    await step('Special students tab lists Ganesh and backend records mark', async () => {
      await U.clickText(page, 'Special students');
      await U.waitBody(page, 'Ganesh', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('202383000003');
      expect(body).toContain('AI');
      expect(body).toContain('MANUAL');
      const checks = await api.get(`/activities/${boot.id}/special-checks`, 'president');
      const mark = (checks.checks || []).find((c) => c.university_id === '202383000003');
      expect(mark).toBeTruthy();
      expect(mark.method).toBe('MANUAL');
      expect(mark.marked_by_name).toBe('Shiva');
    });
  },
});
