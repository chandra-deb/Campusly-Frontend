'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.export-registrations-with-filter',
  title: 'President exports registered students while a registration filter is active',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'export', 'csv', 'filter'],
  order: 210,
  dependsOn: [],
  description: 'Export CSV under an active questionnaire filter downloads every REGISTERED student with header and excludes pending applicants; the filtered UI state stays intact.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureRegistrationExportFilterActivity();
    await step('Apply Beginner filter and verify filtered list', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Filter', 15000);
      await U.waitBody(page, 'Ganesh', 12000);
      await U.clickText(page, 'Filter');
      await U.waitBody(page, 'Filter registrations', 10000);
      const popup = page.locator('.filter-popup').first();
      const group = popup.locator('.filter-group').filter({ hasText: 'Experience level' }).first();
      await group.locator('.filter-option').filter({ hasText: 'Beginner' }).first().click();
      await popup.locator('.filter-apply-btn').click();
      await U.sleep(800);
      await U.waitBody(page, 'Filtered', 8000);
      const body = await U.bodyText(page);
      expect(body).toContain('Lakshmi');
      expect(body).toContain('Parvati');
      expect(body).not.toContain('Ganesh');
    });

    await step('Export CSV includes all registered rows and excludes pending', async () => {
      const backend = await api.get(`/activities/${fx.id}/registrations`, 'president');
      const registered = (backend.registrations || []).filter((r) => r.status === 'REGISTERED');
      expect(registered.map((r) => r.student_name).sort()).toEqual(['Ganesh', 'Lakshmi']);
      const button = page.locator('uni-button, button').filter({ hasText: 'Export CSV' }).first();
      const download = await U.captureDownload(page, () => button.click());
      expect(download.suggested).toMatch(/registered-students\.csv$/i);
      const lines = String(download.text || '').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
      expect(lines[0]).toBe('S.No,Name,ID,Department');
      expect(lines).toHaveLength(3);
      expect(download.text).toContain('Ganesh,202383000003');
      expect(download.text).toContain('Lakshmi,202383000004');
      expect(download.text).not.toContain('Parvati');
      expect(await U.bodyText(page)).toContain('Filtered');
    });
  },
});
