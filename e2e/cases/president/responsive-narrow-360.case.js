'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'president.responsive-narrow-360',
  title: 'Representative president pages fit a 360x800 viewport without horizontal overflow',
  role: 'president',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'president', 'responsive', 'layout'],
  order: 231,
  dependsOn: [],
  description: 'At 360x800, dashboard, create wizard, registrations, roster and blocks keep content inside viewport width with key actions visible.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await F.ensureBlocksListFixture();
    await page.setViewportSize({ width: 360, height: 800 });
    try {
      await step('President dashboard fits narrow viewport with create action visible', async () => {
        await H.nav(page, 'modules/president/pages/president-activity-list', 2400);
        await U.waitBody(page, 'All activities', 15000);
        await T.assertNoHorizontalOverflow(page, expect, 'president dashboard 360x800');
        await T.assertVisibleInViewport(page.locator('[aria-label="Create activity"]').first(), expect, 'Create activity button', page);
      });

      await step('Create Activity wizard fits narrow viewport with title input and Next visible', async () => {
        await H.nav(page, 'modules/president/pages/create-activity', 2200);
        await U.waitBody(page, 'Basic information', 12000);
        await T.assertNoHorizontalOverflow(page, expect, 'president create-activity 360x800');
        const titleInput = page.locator('.form-card input.uni-input-input, .form-card input').first();
        await T.assertVisibleInViewport(titleInput, expect, 'activity title input', page);
        await T.assertVisibleInViewport(
          page.locator('.wizard-footer uni-button, .wizard-footer button').filter({ hasText: 'Next' }).first(),
          expect,
          'wizard Next button',
          page,
        );
      });

      await step('Registrations page fits narrow viewport with Filter and Export CSV visible', async () => {
        await H.nav(page, `modules/president/pages/president-registrations?activityId=${boot.id}`, 2400);
        await U.waitBody(page, 'Export CSV', 15000);
        await T.assertNoHorizontalOverflow(page, expect, 'president registrations 360x800');
        await T.assertVisibleInViewport(page.locator('.filter-pill').first(), expect, 'Filter pill', page);
        await T.assertVisibleInViewport(page.locator('uni-button, button').filter({ hasText: 'Export CSV' }).first(), expect, 'Export CSV button', page);
      });

      await step('Attendance roster fits narrow viewport with Export Attendance visible', async () => {
        await H.nav(page, `modules/president/pages/president-roster?activityId=${boot.id}`, 2400);
        await U.waitBody(page, 'Registered students', 15000);
        await T.assertNoHorizontalOverflow(page, expect, 'president roster 360x800');
        await T.assertVisibleInViewport(page.locator('uni-button, button').filter({ hasText: 'Export Attendance' }).first(), expect, 'Export Attendance button', page);
        const search = page.locator('.search-card input.uni-input-input, .search-card input').first();
        await T.assertVisibleInViewport(search, expect, 'roster search', page);
      });

      await step('Student blocks page fits narrow viewport with Block action visible', async () => {
        await H.nav(page, 'modules/president/pages/president-blocks', 2400);
        await U.waitBody(page, 'Student blocks', 15000);
        await U.waitBody(page, 'Audit block batch alpha', 12000);
        await T.assertNoHorizontalOverflow(page, expect, 'president blocks 360x800');
        await T.assertVisibleInViewport(page.locator('.primary-btn').filter({ hasText: 'Block' }).first(), expect, 'Block button', page);
        await T.assertVisibleInViewport(page.getByText('Student blocks', { exact: true }).first(), expect, 'Student blocks title', page);
      });
    } finally {
      await page.setViewportSize({ width: 430, height: 932 }).catch(() => {});
      await F.cleanupBlocksListFixture().catch(() => {});
    }
  },
});
