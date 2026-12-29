'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.create-activity-walk-in',
  title: 'President creates a walk-in check-in activity',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'walkin'],
  order: 68,
  dependsOn: [],
  description: 'Walk-in entry mode reduces the wizard to Basic info and Review, hides registration/capacity steps, and creates a Walk-in draft.',
  run: async ({ page, expect, step }) => {
    const title = `Audit Walk-in Created ${Date.now()}`;
    await step('Choose Walk-in check-in and verify reduced wizard', async () => {
      await H.nav(page, 'modules/president/pages/create-activity', 2000);
      await U.clickText(page, 'Walk-in check-in');
      await U.waitBody(page, 'Walk-in activities record attendance at check-in', 8000);
      await U.fillPlaceholder(page, 'e.g. Annual Hackathon 2026', title);
      const body = await U.bodyText(page);
      expect(body).toContain('Basic info');
      expect(body).toContain('Review');
      expect(body).not.toContain('Capacity');
      expect(body).not.toContain('Schedule');
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Review and create', 10000);
      expect(await U.bodyText(page)).toContain('Walk-in check-in · students scan the volunteer QR at the activity');
    });

    await step('Create walk-in draft and verify detail/backend', async () => {
      await U.clickText(page, 'Create activity');
      await U.waitBody(page, title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      let body = await U.bodyText(page);
      expect(body).toContain('Walk-in');
      const list = await api.get('/activities?org_id=1&status=DRAFT&limit=100', 'president');
      const created = list.find((a) => a.title === title);
      expect(created).toBeTruthy();
      expect(created.entry_mode).toBe('WALK_IN');
    });
  },
});
