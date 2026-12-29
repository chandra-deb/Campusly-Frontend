'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.block-create-empty-states',
  title: 'Block students handles invalid activity context and empty search states',
  role: 'president',
  route: 'modules/president/pages/president-block-create',
  tags: ['ui', 'president', 'blocks', 'error', 'empty'],
  order: 224,
  dependsOn: [],
  description: 'Invalid activityId falls back to the activity step, an unmatched activity query shows No activities to show, and an unmatched student search shows No students found.',
  run: async ({ page, expect, step }) => {
    await step('Invalid handoff activity falls back to step 1 and activity no-match state', async () => {
      await H.nav(
        page,
        'modules/president/pages/president-block-create?activityId=999999&from=roster',
        2400,
      );
      await U.waitBody(page, 'Which activities did they register for?', 12000);
      await U.fillPlaceholder(page, 'Search activities', 'ZzzNoSuchActivity');
      await U.waitBody(page, 'No activities to show', 8000);
      expect(await U.bodyText(page)).toContain('Only published and past activities can have registered students.');
    });

    await step('Unmatched manual student search shows No students found', async () => {
      await U.clickText(page, 'Or block specific students by name');
      await U.waitBody(page, 'Who should be blocked?', 10000);
      await U.fillPlaceholder(page, 'Name or university ID', 'ZzzNoSuchStudent');
      await U.waitBody(page, 'No students found.', 12000);
      expect(await U.bodyText(page)).toContain('0 students to block');
    });
  },
});
