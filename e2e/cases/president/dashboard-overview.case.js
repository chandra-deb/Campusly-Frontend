'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.dashboard-overview',
  title: 'President opens the My Activities dashboard',
  role: 'president',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'president', 'dashboard'],
  order: 59,
  dependsOn: [],
  description: 'President dashboard shows shortcuts, management hero, All activities list with badges and participant counts.',
  run: async ({ page, expect, step }) => {
    const instant = await F.ensureInstantActivity();
    await step('Open President dashboard', async () => {
      await H.nav(page, 'modules/president/pages/president-activity-list', 2400);
      await U.waitBody(page, 'President dashboard', 15000);
      await U.waitBody(page, 'All activities', 12000);
      await U.waitBody(page, instant.title, 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/Computer Engineering Student Society \(CESS\)/i);
      expect(body).toContain('Org Team');
      expect(body).toContain('All activities');
      expect(body).toContain('Published');
      expect(body).toContain('participants');
      expect(await page.locator('[aria-label="Find student"]').count()).toBeGreaterThan(0);
      expect(await page.locator('[aria-label="Blocks"]').count()).toBeGreaterThan(0);
      expect(await page.locator('[aria-label="Create activity"]').count()).toBeGreaterThan(0);
    });
  },
});
