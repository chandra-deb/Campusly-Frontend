'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.president-area-route-guards',
  title: 'Volunteer is denied direct access to president management routes',
  role: 'volunteer',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'volunteer', 'route-guard', 'president', 'permission'],
  order: 136,
  dependsOn: [],
  description: 'Volunteer direct URLs to dashboard, org team, roster, registrations and shared president context bounce to Me; backend org-team access is 403.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const routes = [
      'modules/president/pages/president-activity-list',
      'modules/president/pages/org-team',
      `modules/president/pages/president-roster?activityId=${boot.id}`,
      `modules/president/pages/president-registrations?activityId=${boot.id}`,
      `modules/shared/pages/activity-registrations?context=president&activityId=${boot.id}`,
    ];

    await step('Volunteer direct URLs bounce out of the president area to Me', async () => {
      const failures = [];
      for (const route of routes) {
        await H.hardNav(page, route, 2200);
        try {
          await U.waitBody(page, 'STUDENT PROFILE', 12000);
          const hash = await H.currentHash(page);
          expect(hash).toContain('modules/student/pages/me');
          const text = await U.bodyText(page);
          expect(text).not.toContain('President dashboard');
          expect(text).not.toContain('Org Team');
          expect(text).not.toContain('Team registrations');
        } catch (err) {
          failures.push(`${route}: ${err.message}`);
        }
      }
      expect(failures).toEqual([]);
    });

    await step('Volunteer org-team members API is forbidden', async () => {
      const result = await api.tryRequest('GET', '/organizations/1/members', 'volunteer');
      expect(result.ok).toBe(false);
      expect(result.status).toBe(403);
    });
  },
});
