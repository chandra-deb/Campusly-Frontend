'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

function csvLines(text) {
  return String(text || '').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
}

module.exports = defineCase({
  id: 'president.export-attendance-current-filter',
  title: 'President exports attendance with Default and Current filter scopes',
  role: 'president',
  route: 'modules/president/pages/president-roster',
  tags: ['ui', 'president', 'roster', 'export', 'csv', 'filter'],
  order: 209,
  dependsOn: [],
  description: 'Applying None attendance and exporting Current filter downloads only the four non-attendees with None counts, while Default exports full/partial attendees only.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const noneNames = ['Kali', 'Raam Chandra', 'Ravan', 'Siddhartha Goutam'];
    await step('Apply None attendance filter and inspect filtered roster', async () => {
      await H.nav(page, `modules/president/pages/president-roster?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Registered students', 15000);
      await page.waitForFunction(
        () => {
          const chips = [...document.querySelectorAll('.filter-chip')];
          const all = chips.find((c) => /All/.test(c.textContent || ''));
          const none = chips.find((c) => /None/.test(c.textContent || ''));
          return Boolean(all && none && /20/.test(all.textContent || '') && /4/.test(none.textContent || ''));
        },
        null,
        { timeout: 40000 },
      );
      const noneChip = page.locator('.filter-chip').filter({ hasText: 'None' }).first();
      await noneChip.click();
      await U.waitBody(page, '4 of 20', 10000);
      const body = await U.bodyText(page);
      for (const name of noneNames) expect(body).toContain(name);
      expect(body).not.toContain('Arjun');
    });

    await step('Default export contains attendees and excludes non-attendees', async () => {
      await U.clickText(page, 'Export Attendance');
      await U.waitBody(page, 'Export attendance', 10000);
      let text = await U.bodyText(page);
      expect(text).toContain('Full attendance first, then partial');
      expect(text).toContain('None attendance');
      expect(text).toContain('4 students');
      const defaultOption = page.locator('.export-option').filter({ hasText: 'Default' }).first();
      const download = await U.captureDownload(page, () => defaultOption.click());
      expect(download.suggested).toMatch(/\.csv$/i);
      const lines = csvLines(download.text);
      expect(lines[0]).toBe('S.No,Name,ID,Department,Attendance,Completed Sessions,Total Sessions,Attendance %');
      expect(lines.length).toBeGreaterThan(10);
      expect(download.text).toContain('Arjun');
      for (const name of noneNames) expect(download.text).not.toContain(`${name},`);
    });

    await step('Current filter export contains exactly the four None rows', async () => {
      await U.clickText(page, 'Export Attendance');
      await U.waitBody(page, 'Export attendance', 10000);
      const currentOption = page.locator('.export-option').filter({ hasText: 'Current filter' }).first();
      const download = await U.captureDownload(page, () => currentOption.click());
      expect(download.suggested).toMatch(/attendance-none\.csv$/i);
      const lines = csvLines(download.text);
      expect(lines[0]).toBe('S.No,Name,ID,Department,Attendance,Completed Sessions,Total Sessions,Attendance %');
      expect(lines).toHaveLength(5);
      for (const name of noneNames) {
        expect(lines.some((line) => line.includes(`,${name},`))).toBe(true);
      }
      for (const row of lines.slice(1)) {
        const cols = row.split(',');
        expect(cols[4]).toBe('None');
        expect(cols[5]).toBe('0');
        expect(cols[7]).toBe('0%');
      }
      expect(download.text).not.toContain('Arjun,');
    });
  },
});
