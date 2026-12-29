'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-public-link-auth-return',
  title: 'Public activity link redirects through login and preserves query',
  role: 'none',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'public-link', 'auth'],
  order: 32,
  dependsOn: [],
  description: 'Signed-out /activity?id=... and /activities/<id>/register?invite=... map to detail, require login and preserve query after sign-in.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureShareActivity();
    const signInThroughLogin = async () => {
      await U.waitBody(page, 'Student Login', 12000);
      await H.dismissPrompts(page);
      await U.sleep(500);
      await H.dismissPrompts(page);
      await U.fillPlaceholder(page, 'Enter your student ID', H.ACCOUNTS.student.studentId);
      await U.fillPlaceholder(page, 'Enter your password', H.PASSWORD);
      await H.dismissPrompts(page);
      await page.getByText('Sign in', { exact: true }).last().click({ force: true });
      await U.waitBody(page, 'Quick Facts', 15000);
    };

    await step('Signed-out /activity link redirects to login and returns preserving id', async () => {
      await H.logout(page, context);
      await page.goto(`${H.BASE}/activity?id=${fx.id}`, { waitUntil: 'domcontentloaded' });
      await U.waitBody(page, 'Student Login', 12000);
      const loginHash = decodeURIComponent(decodeURIComponent(await H.currentHash(page)));
      expect(loginHash).toContain('modules/auth/pages/login');
      expect(loginHash).toContain('returnUrl=');
      expect(loginHash).toContain(`id=${fx.id}`);
      await signInThroughLogin();
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/activity-detail');
      expect(hash).toContain(`id=${fx.id}`);
      await expect(page.locator('body')).toContainText(fx.title);
    });

    await step('Signed-out /activities/<id>/register?invite=... preserves invite after login', async () => {
      await H.logout(page, context);
      const invite = `audit-${F.RUN_TOKEN}`;
      await page.goto(`${H.BASE}/activities/${fx.id}/register?invite=${encodeURIComponent(invite)}`, {
        waitUntil: 'domcontentloaded',
      });
      await U.waitBody(page, 'Student Login', 12000);
      await signInThroughLogin();
      const hash = decodeURIComponent(decodeURIComponent(await H.currentHash(page)));
      expect(hash).toContain('modules/student/pages/activity-detail');
      expect(hash).toContain(`id=${fx.id}`);
      expect(hash).toContain(`invite=${invite}`);
      await expect(page.locator('body')).toContainText('Member Invite');
    });
  },
});
