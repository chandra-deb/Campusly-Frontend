'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.role-conflict-go-to-active-role',
  title: 'Student with an active role sees the one-role notice and can go to the active role',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'roles', 'conflict'],
  order: 155,
  dependsOn: [],
  description: 'After registering for the Host role, selecting another role shows the only-one-active-role notice, blocks registration, and Go to active role returns to the host role.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureRoleConflictActivity();

    await step('Switching to the other role shows the active-role notice', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'Audit Participant · Individual', 12000);
      await U.clickText(page, 'Change');
      await U.waitBody(page, 'Choose Your Role', 10000);
      const card = page.locator('.role-picker-card').filter({ hasText: 'Audit Crew' }).first();
      await card.click();
      await U.waitBody(page, 'Audit Crew · Individual', 12000);
      await U.waitBody(page, 'You have an active role: Audit Participant', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Only one active role per event is allowed. Withdraw from Audit Participant before joining Audit Crew.');
      expect(body).toContain('Go to Audit Participant');
      expect(body).not.toContain('Register Now');
      expect(body).toContain('Unavailable');
    });

    await step('Backend rejects a second active role in the same event', async () => {
      const conflict = await api.tryRequest(
        'POST',
        `/activities/${fx.childId}/register`,
        'student',
        {},
      );
      expect(conflict.ok).toBe(false);
      expect(conflict.status).toBe(409);
      expect(conflict.data?.details?.error_code).toBe('ALREADY_IN_OTHER_ROLE');
      expect(conflict.data?.details?.active_activity_id).toBe(fx.id);
      expect(conflict.data?.details?.active_role_label).toBe('Audit Participant');
    });

    await step('Go to active role returns to the Host role and clears the notice', async () => {
      await U.clickText(page, 'Go to Audit Participant');
      await U.waitBody(page, 'Audit Participant · Individual', 12000);
      const body = await U.bodyText(page);
      expect(body).not.toContain('You have an active role:');
      expect(body).toContain('Registered');
      expect(body).toContain('Withdraw');
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('REGISTERED');
      expect(detail.registration_status.other_active_role || null).toBeNull();
    });
  },
});
