'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'president.publish-host-all-draft-roles',
  title: 'President publishes the Host together with all draft roles',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'publish', 'roles'],
  order: 203,
  dependsOn: [],
  description: 'Publishing a draft Host with two draft roles via Host + all draft roles publishes all three activities and updates role chips.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePublishHostAll();
    await step('Publish sheet announces two draft roles', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      await page.locator('uni-button, button').filter({ hasText: 'Publish' }).first().click();
      await U.waitBody(page, 'Publish activity', 10000);
      const sheetText = U.norm(await page.locator('.publish-sheet').innerText());
      expect(sheetText).toContain('This Host has 2 draft roles.');
      expect(sheetText).toContain('Publish Host + all draft roles');
    });

    await step('Publish Host + all draft roles updates every status to PUBLISHED', async () => {
      await page
        .locator('.publish-sheet uni-button, .publish-sheet button')
        .filter({ hasText: 'Publish Host + all draft roles' })
        .first()
        .click();
      expect(await U.waitToast(page, 'Host and draft roles published', 7000)).toBe(true);
      await T.waitFor(
        async () => api.get(`/activities/${fx.id}/roles`, 'president'),
        (response) => (response.roles || []).every((r) => r.status === 'PUBLISHED'),
        { label: 'all roles PUBLISHED' },
      );
      const host = await api.get(`/activities/${fx.id}`, 'president');
      expect(host.status).toBe('PUBLISHED');
      for (const child of fx.children) {
        const detail = await api.get(`/activities/${child.id}`, 'president');
        expect(detail.status).toBe('PUBLISHED');
        expect(detail.parent_activity_id).toBe(fx.id);
      }
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'president')).roles || [];
      expect(roles).toHaveLength(3);
      expect(roles.every((r) => r.status === 'PUBLISHED')).toBe(true);
      await U.waitBody(page, 'PUBLISHED', 12000);
      for (const child of fx.children) {
        const chip = page.locator('.role-chip').filter({ hasText: child.roleLabel }).first();
        await chip.waitFor({ state: 'visible', timeout: 10000 });
        const text = U.norm(await chip.innerText());
        expect(text).toContain('PUBLISHED');
        expect(text).not.toContain('DRAFT');
      }
    });
  },
});
