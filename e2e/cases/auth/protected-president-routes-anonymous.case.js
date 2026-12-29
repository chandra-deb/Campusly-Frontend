'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'auth.protected-president-routes-anonymous',
  title: 'Signed-out management deep links redirect to Student Login with return URL',
  role: 'none',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'auth', 'route-guard', 'president'],
  order: 134,
  dependsOn: [],
  description: 'Anonymous direct URLs to dashboard, shared review, org team, roster, special checks and registrations all require login and preserve the return URL.',
  run: async ({ page, context, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const routes = [
      'modules/president/pages/president-activity-list',
      `modules/shared/pages/activity-registrations?context=president&activityId=${boot.id}`,
      'modules/president/pages/org-team',
      `modules/president/pages/president-roster?activityId=${boot.id}`,
      `modules/president/pages/president-special-checks?activityId=${boot.id}`,
      `modules/president/pages/president-registrations?activityId=${boot.id}`,
    ];

    await step('Every signed-out protected deep link redirects to login with returnUrl', async () => {
      const failures = [];
      for (const route of routes) {
        await H.logout(page, context);
        await H.hardNav(page, route, 1600);
        try {
          await U.waitBody(page, 'Student Login', 12000);
          const hash = await H.currentHash(page);
          const decoded = decodeURIComponent(decodeURIComponent(hash));
          expect(decoded).toContain('modules/auth/pages/login');
          expect(decoded).toContain('returnUrl=');
          expect(decoded).toContain(route.split('?')[0]);
          const [pathPart, queryPart] = route.split('?');
          if (queryPart) {
            const firstParam = queryPart.split('&')[0];
            expect(decoded).toContain(firstParam);
          }
          expect(decoded).toContain(pathPart);
        } catch (err) {
          failures.push(`${route}: ${err.message}`);
        }
      }
      expect(failures).toEqual([]);
    });
  },
});
