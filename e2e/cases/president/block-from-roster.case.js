'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.block-from-roster',
  title: 'President starts blocking non-attendees from the roster',
  role: 'president',
  route: 'modules/president/pages/president-roster',
  tags: ['ui', 'president', 'roster', 'blocks'],
  order: 83,
  dependsOn: [],
  description: 'Block… opens attendance-scoped options and choosing a kind hands off pre-selected students into Block students.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open roster block options', async () => {
      await H.nav(page, `modules/president/pages/president-roster?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Registered students', 15000);
      await U.waitBodyGone(page, 'Loading attendance', 40000);
      await U.sleep(700);
      await U.clickText(page, 'Block…');
      await U.waitBody(page, 'Block from this activity', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain("Didn't attend");
      expect(body).toContain('Partial attendance');
      expect(body).toContain('Both');
      expect(body).toMatch(/\d+ student/);
    });

    await step('Choose Both and review pre-selected handoff', async () => {
      const both = page.locator('.export-option').filter({ hasText: 'Both' }).first();
      await both.click();
      await U.waitBody(page, 'Block students', 12000);
      await U.waitBody(page, 'Who should be blocked?', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Pre-selected');
      expect(body).toContain('Everyone else is un-ticked');
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('AI & Python Bootcamp');
      expect(await H.currentHash(page)).toContain('president-block-create');
      const pre = await page.locator('.toolbar-count .strong, .toolbar-count').first().innerText();
      expect(Number((pre.match(/\d+/) || ['0'])[0])).toBeGreaterThan(0);
    });
  },
});
