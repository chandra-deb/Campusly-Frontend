'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-register-instant',
  title: 'Student registers for an instant-registration activity',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration'],
  order: 19,
  dependsOn: [],
  description: 'An unregistered student registers from activity detail; status changes to Registered with Withdraw available.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureInstantActivity();
    await step('Open instant activity as unregistered student', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2200);
      await U.waitBody(page, fx.title, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Registration Open');
      expect(body).toContain('Register Now');
    });

    await step('Tap Register Now and verify status becomes Registered', async () => {
      await U.clickText(page, 'Register Now');
      await U.waitBody(page, 'You have a confirmed registration.', 12000);
      const issues = [];
      let body = await U.bodyText(page);
      expect(body).toContain('Registered');
      if (!body.includes('Withdraw')) {
        issues.push('Withdraw action was not available immediately after registration');
      }
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('REGISTERED');
      expect(detail.registration_status.actions.can_withdraw).toBe(true);
      // Reload to verify the action is available after a fresh detail fetch even
      // when the optimistic post-registration state hid it (recorded above).
      if (issues.length) {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await U.waitBody(page, 'Withdraw', 12000);
      }
      expect(issues).toEqual([]);
    });
  },
});
