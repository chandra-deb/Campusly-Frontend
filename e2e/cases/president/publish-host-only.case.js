'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'president.publish-host-only',
  title: 'President publishes only the Host and leaves draft roles unpublished',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'publish', 'roles'],
  order: 202,
  dependsOn: [],
  description: 'Publish sheet offers both branches for a Host with a draft role; choosing Publish Host only publishes the Host while the child role stays DRAFT.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePublishHostOnly();
    await step('Open Publish sheet for a draft Host with one draft role', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      const publishButton = page.locator('uni-button, button').filter({ hasText: 'Publish' }).first();
      await publishButton.click();
      await U.waitBody(page, 'Publish activity', 10000);
      const sheetText = U.norm(await page.locator('.publish-sheet').innerText());
      expect(sheetText).toContain('This Host has 1 draft role.');
      expect(sheetText).toContain('Publish Host + all draft roles');
      expect(sheetText).toContain('Publish Host only');
    });

    await step('Publish Host only keeps the child role DRAFT in UI and backend', async () => {
      const button = page.locator('.publish-sheet uni-button, .publish-sheet button').filter({ hasText: 'Publish Host only' }).first();
      await button.click();
      expect(await U.waitToast(page, 'Activity published', 7000)).toBe(true);
      await U.waitBody(page, 'PUBLISHED', 12000);
      await T.waitFor(
        async () => api.get(`/activities/${fx.id}`, 'president'),
        (detail) => detail.status === 'PUBLISHED',
        { label: 'host PUBLISHED' },
      );
      const child = await api.get(`/activities/${fx.childId}`, 'president');
      expect(child.status).toBe('DRAFT');
      expect(child.parent_activity_id).toBe(fx.id);
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'president')).roles || [];
      const childRole = roles.find((r) => r.id === fx.childId);
      expect(childRole?.status).toBe('DRAFT');
      const chip = page.locator('.role-chip').filter({ hasText: fx.roleLabel }).first();
      await chip.waitFor({ state: 'visible', timeout: 10000 });
      expect(U.norm(await chip.innerText())).toContain('DRAFT');
      expect(await page.locator('body').innerText()).toContain('PUBLISHED');
    });
  },
});
