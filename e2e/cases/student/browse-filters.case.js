'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.browse-filters',
  title: 'Student filters activities by date, type and organization',
  role: 'student',
  route: 'modules/student/pages/activity-browse',
  tags: ['ui', 'student', 'activities', 'browse', 'filters'],
  order: 15,
  dependsOn: [],
  description: 'Date toggles, type chips and organization chips become active and filter the visible activity list.',
  run: async ({ page, expect, step }) => {
    const instant = await F.ensureInstantActivity();
    const comp = await F.ensureCompetitionActivity();
    await step('Open All activities and verify upcoming filter list', async () => {
      await H.nav(page, 'modules/student/pages/activity-browse', 2200);
      await U.waitBody(page, instant.title, 15000);
      const initialBody = await U.bodyText(page);
      expect(initialBody).toContain(instant.title);
      expect(initialBody).toContain(comp.title);
    });

    await step('Switch date bucket to Past and back to Upcoming', async () => {
      await U.clickText(page, 'Past');
      await U.waitBody(page, 'Fall Code Sprint 2026', 12000);
      await U.clickText(page, 'Upcoming');
      await U.sleep(500);
      await U.waitBody(page, instant.title, 10000);
    });

    await step('Select Workshop/Competition and organization chips', async () => {
      await U.clickText(page, 'Competition');
      await U.waitBody(page, comp.title, 12000);
      expect((await U.bodyText(page)).includes(instant.title)).toBe(false);
      await U.clickText(page, 'Workshop');
      await U.sleep(600);
      const workshopText = await U.bodyText(page);
      expect(workshopText).not.toContain(comp.title);
      await U.clickText(page, 'All');
      await U.clickText(page, 'Computer Engineering Student Society (CESS)', { exact: false });
      await U.waitBody(page, instant.title, 10000);
      const active = await page.locator('.filter-chip.active, .type-chip.active, .org-chip.active').count();
      expect(active).toBeGreaterThan(0);
    });

    await step('Ongoing bucket surfaces the seeded ACTIVE bootcamp', async () => {
      await U.clickText(page, 'Ongoing');
      await U.waitBody(page, 'AI & Python Bootcamp', 8000);
    });
  },
});
