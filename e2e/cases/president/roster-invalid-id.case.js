'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'president.roster-invalid-id',
  title: 'Attendance roster redirects missing and non-existent activity IDs to the dashboard',
  role: 'president',
  route: 'modules/president/pages/president-roster',
  tags: ['ui', 'president', 'roster', 'error', 'empty'],
  order: 221,
  dependsOn: [],
  description: 'Opening the attendance roster without an activityId or with a 404 activity id returns gracefully to My Activities instead of rendering an empty roster.',
  run: async ({ page, expect, step }) => {
    await step('Missing activityId redirects to activity list', async () => {
      await H.nav(page, 'modules/president/pages/president-roster', 2000);
      await T.waitFor(
        () => H.currentHash(page),
        (hash) => hash.includes('modules/president/pages/president-activity-list'),
        { timeout: 12000, label: 'missing roster id redirect' },
      );
      await U.waitBody(page, 'All activities', 15000);
    });

    await step('Non-existent activityId redirects to activity list', async () => {
      await H.nav(page, 'modules/president/pages/president-roster?activityId=999999', 2000);
      await T.waitFor(
        () => H.currentHash(page),
        (hash) => hash.includes('modules/president/pages/president-activity-list'),
        { timeout: 12000, label: 'invalid roster id redirect' },
      );
      await U.waitBody(page, 'All activities', 15000);
    });
  },
});
