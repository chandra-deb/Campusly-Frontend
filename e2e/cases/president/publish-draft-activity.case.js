'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.publish-draft-activity',
  title: 'President publishes a draft activity',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'publish'],
  order: 70,
  dependsOn: [],
  description: 'Pressing Publish on a DRAFT activity transitions it to PUBLISHED and exposes sharing in More actions.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureDraftActivity();
    await step('Open draft activity and tap Publish', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      const publishButton = page.locator('uni-button, button').filter({ hasText: 'Publish' }).first();
      await publishButton.waitFor({ state: 'visible', timeout: 8000 });
      await publishButton.click();
    });

    await step('Activity updates to PUBLISHED with sharing available', async () => {
      await U.waitBody(page, 'Activity published', 12000).catch(() => {});
      await U.waitBody(page, 'PUBLISHED', 12000);
      const detail = await api.get(`/activities/${fx.id}`, 'president');
      expect(detail.status).toBe('PUBLISHED');
      await U.clickAria(page, 'More actions');
      await U.waitBody(page, 'Share activity', 10000);
      await expect(page.locator('body')).toContainText('Share activity');
    });
  },
});
