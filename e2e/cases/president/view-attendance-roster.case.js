'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.view-attendance-roster',
  title: 'President views the attendance roster and searches students',
  role: 'president',
  route: 'modules/president/pages/president-roster',
  tags: ['ui', 'president', 'roster'],
  order: 81,
  dependsOn: [],
  description: 'Attendance roster loads registered students with attendance badges/counts and supports search and attendance filters.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const issues = [];
    await step('Open attendance roster and wait for progress', async () => {
      await H.nav(page, `modules/president/pages/president-roster?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Registered students', 15000);
      await U.waitBodyGone(page, 'Loading attendance', 40000);
      await U.sleep(700);
      const initial = await U.bodyText(page);
      expect(initial).toContain('AI & Python Bootcamp');
      expect(initial).toContain('Export Attendance');
      expect(initial).toContain('All');
      expect(initial).toContain('Full');
      expect(initial).toContain('Partial');
      expect(initial).toContain('None');
      if (!initial.includes('20 registered') || !initial.includes('Arjun')) {
        issues.push('Default roster filter (Full) hides all registered students and shows an empty "0 of 20" list');
      }
      await page.locator('.filter-chip').filter({ hasText: /^All/ }).first().click();
      await U.waitBody(page, '20 registered', 12000);
      await U.sleep(500);
      const body = await U.bodyText(page);
      expect(body).toContain('20 registered');
      expect(body).toContain('Arjun');
      expect(body).toContain('Ganesh');
      expect(body).toMatch(/Partial|None/);
      expect(body).toMatch(/\d+\/2 sessions/);
    });

    await step('Search and attendance filters narrow the roster', async () => {
      const search = page.locator('input.uni-input-input, input[placeholder="Search name, student ID or department"]').first();
      await search.click();
      await search.fill('Arjun');
      await U.sleep(600);
      let body = await U.bodyText(page);
      expect(body).toContain('Arjun');
      expect(body).not.toContain('Ganesh');
      expect(body).toContain('1 of 20');
      await search.fill('');
      await U.sleep(500);
      await page.locator('.filter-chip').filter({ hasText: /^Partial/ }).first().click();
      await U.sleep(500);
      body = await U.bodyText(page);
      expect(body).toContain('16 of 20');
      await page.locator('.filter-chip').filter({ hasText: /^None/ }).first().click();
      await U.sleep(500);
      body = await U.bodyText(page);
      expect(body).toContain('4 of 20');
      const regs = await api.get(`/activities/${boot.id}/registrations`, 'president');
      expect((regs.registrations || []).length).toBeGreaterThan(0);
      expect(issues).toEqual([]);
    });
  },
});
