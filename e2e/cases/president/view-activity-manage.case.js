'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.view-activity-manage',
  title: 'President views the Manage Activity dashboard',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'detail'],
  order: 69,
  dependsOn: [],
  description: 'Manage Activity shows badges, roster/registration/more actions, roles list and sessions with attendance state and stats.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open Manage Activity from seeded activity', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${boot.id}`, 2500);
      await U.waitBody(page, 'AI & Python Bootcamp', 15000);
      await U.waitBody(page, 'Sessions', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('ACTIVE');
      expect(body).toContain('Roles');
      expect(body).toContain('Sessions');
      expect(body).toContain('2');
      expect(body).toContain('+ Add session');
      expect(body).toMatch(/Registrations|View registrations/);
      expect(body).toContain('Attendance roster');
      expect(await page.locator('[aria-label="More actions"]').count()).toBeGreaterThan(0);
      expect(body).toContain('Engineering Hall B201');
      expect(body).toMatch(/COMPLETED|COMPLETE|Completed|complete/);
      const detail = await api.get(`/activities/${boot.id}`, 'president');
      expect(detail.sessions.length).toBeGreaterThanOrEqual(2);
    });
  },
});
