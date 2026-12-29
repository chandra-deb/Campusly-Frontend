'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.dashboard-navigation',
  title: 'President navigates dashboard shortcuts',
  role: 'president',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'president', 'dashboard', 'navigation'],
  order: 60,
  dependsOn: [],
  description: 'Org Team, Find student and Blocks shortcuts open their matching routes.',
  run: async ({ page, expect, step }) => {
    await F.ensureInstantActivity();
    await step('Org Team shortcut opens org-team', async () => {
      await H.nav(page, 'modules/president/pages/president-activity-list', 2400);
      await U.waitBody(page, 'Org Team', 12000);
      await U.clickText(page, 'Org Team');
      await U.waitBody(page, 'Members', 12000);
      expect(await H.currentHash(page)).toContain('modules/president/pages/org-team');
      await U.waitBody(page, 'Acting Presidents', 8000);
    });

    await step('Find student shortcut opens student lookup', async () => {
      await H.nav(page, 'modules/president/pages/president-activity-list', 2200);
      await U.clickAria(page, 'Find student');
      await U.waitBody(page, 'Find a student', 12000);
      expect(await H.currentHash(page)).toContain('modules/president/pages/president-student-lookup');
    });

    await step('Blocks shortcut opens blocks page', async () => {
      await H.nav(page, 'modules/president/pages/president-activity-list', 2200);
      await U.clickAria(page, 'Blocks');
      await U.waitBody(page, 'Student blocks', 12000);
      expect(await H.currentHash(page)).toContain('modules/president/pages/president-blocks');
    });
  },
});
