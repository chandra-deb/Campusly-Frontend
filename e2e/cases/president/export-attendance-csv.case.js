'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.export-attendance-csv',
  title: 'President exports attendance as CSV',
  role: 'president',
  route: 'modules/president/pages/president-roster',
  tags: ['ui', 'president', 'roster'],
  order: 82,
  dependsOn: [],
  description: 'Export Attendance offers Default and Current filter scopes and downloads a CSV with expected attendance columns.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open roster and Export Attendance options', async () => {
      await H.nav(page, `modules/president/pages/president-roster?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Registered students', 15000);
      await U.waitBodyGone(page, 'Loading attendance', 40000);
      await U.sleep(700);
      await U.clickText(page, 'Export Attendance');
      await U.waitBody(page, 'Export attendance', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Default');
      expect(body).toContain('Current filter');
      expect(body).toContain('Full attendance first, then partial');
    });

    await step('Default export downloads CSV with expected columns and rows', async () => {
      const option = page.locator('.export-option').filter({ hasText: 'Default' }).first();
      const download = await U.captureDownload(page, () => option.click());
      expect(download.suggested).toMatch(/\.csv$/i);
      expect(download.text).toContain('S.No,Name,ID,Department,Attendance,Completed Sessions,Total Sessions,Attendance %');
      expect(download.text).toContain('Arjun');
      expect(download.text).toContain('202383000002');
      const lines = download.text.trim().split(/\r?\n/);
      expect(lines.length).toBeGreaterThan(5);
    });
  },
});
