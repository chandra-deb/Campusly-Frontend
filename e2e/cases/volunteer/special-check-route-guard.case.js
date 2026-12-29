'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.special-check-route-guard',
  title: 'Volunteer sees a denied state on the president Special Check page',
  role: 'volunteer',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'volunteer', 'route-guard', 'president', 'special-check', 'permission'],
  order: 138,
  dependsOn: [],
  description: 'Volunteer direct URL to president-special-checks shows Special Check Unavailable with the backend president-permission message and no organizer controls.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Direct Special Check page denies a volunteer', async () => {
      await H.hardNav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Special Check Unavailable', 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/President of the owning organization|permission/i);
      expect(body).not.toContain('Open');
    });

    await step('Special Check API denies a volunteer', async () => {
      const windowResult = await api.tryRequest(
        'GET',
        `/activities/${boot.id}/special-checks/window`,
        'volunteer',
      );
      expect(windowResult.ok).toBe(false);
      expect(windowResult.status).toBe(403);
      const listResult = await api.tryRequest('GET', `/activities/${boot.id}/special-checks`, 'volunteer');
      expect(listResult.ok).toBe(false);
      expect(listResult.status).toBe(403);
    });
  },
});
