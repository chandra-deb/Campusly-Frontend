'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'student.responsive-narrow-360',
  title: 'Representative student pages fit a 360x800 viewport without horizontal overflow',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'responsive', 'layout'],
  order: 230,
  dependsOn: [],
  description: 'At 360x800, activity detail, participants, progress detail and activity browse stay within viewport width with key controls visible.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const share = await F.ensureShareActivity();
    await page.setViewportSize({ width: 360, height: 800 });
    try {
      await step('Activity detail has no horizontal overflow and key controls are visible', async () => {
        await H.nav(page, `modules/student/pages/activity-detail?id=${share.id}`, 2300);
        await U.waitBody(page, share.title, 15000);
        await T.assertNoHorizontalOverflow(page, expect, 'student activity-detail 360x800');
        await T.assertVisibleInViewport(page.getByText(share.title, { exact: true }).first(), expect, 'activity title', page);
        await T.assertVisibleInViewport(page.getByText('Register Now', { exact: true }).first(), expect, 'Register Now CTA', page);
      });

      await step('Participants has no horizontal overflow and tabs/search are visible', async () => {
        await H.nav(page, `modules/student/pages/activity-participants?activityId=${boot.id}`, 2300);
        await U.waitBody(page, 'Participants', 15000);
        await U.waitBody(page, 'Ganesh', 12000);
        await T.assertNoHorizontalOverflow(page, expect, 'student participants 360x800');
        await T.assertVisibleInViewport(page.getByText('All', { exact: true }).first(), expect, 'participants All tab', page);
        const search = page.locator('uni-input input.uni-input-input, input.search-input').first();
        await T.assertVisibleInViewport(search, expect, 'participants search input', page);
      });

      await step('Progress detail has no horizontal overflow and header controls are visible', async () => {
        const title = encodeURIComponent('AI & Python Bootcamp');
        await H.nav(page, `modules/student/pages/progress-detail?activityId=${boot.id}&title=${title}`, 2300);
        await U.waitBody(page, 'Quest Completion', 15000);
        await T.assertNoHorizontalOverflow(page, expect, 'student progress-detail 360x800');
        await T.assertVisibleInViewport(page.getByText('Quest Completion', { exact: true }).first(), expect, 'Quest Completion card', page);
        await T.assertVisibleInViewport(page.locator('.home-btn').first(), expect, 'progress home button', page);
      });

      await step('Activity browse has no horizontal overflow and filters are visible', async () => {
        await H.nav(page, 'modules/student/pages/activity-browse', 2300);
        await U.waitBody(page, 'Upcoming', 15000);
        await T.assertNoHorizontalOverflow(page, expect, 'student activity-browse 360x800');
        await T.assertVisibleInViewport(
          page.locator('.date-option').filter({ hasText: 'Upcoming' }).first(),
          expect,
          'browse Upcoming chip',
          page,
        );
        await T.assertVisibleInViewport(
          page.locator('.org-chip').filter({ hasText: 'All organizations' }).first(),
          expect,
          'browse All organizations chip',
          page,
        );
      });
    } finally {
      await page.setViewportSize({ width: 430, height: 932 }).catch(() => {});
    }
  },
});
