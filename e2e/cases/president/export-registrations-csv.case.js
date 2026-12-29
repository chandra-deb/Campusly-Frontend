'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.export-registrations-csv',
  title: 'President exports registrations as CSV',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations'],
  order: 92,
  dependsOn: [],
  description: 'Export CSV downloads registered-student rows with expected columns.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open registrations and download Export CSV', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Export CSV', 15000);
      const button = page.locator('uni-button, button').filter({ hasText: 'Export CSV' }).first();
      const download = await U.captureDownload(page, () => button.click());
      expect(download.suggested).toMatch(/registered-students\.csv$/i);
      expect(download.text).toContain('S.No,Name,ID,Department');
      expect(download.text).toContain('Arjun,202383000002,CST');
      expect(download.text).toContain('Ganesh,202383000003,AI');
      expect(download.text.trim().split(/\r?\n/).length).toBeGreaterThanOrEqual(21);
    });
  },
});
