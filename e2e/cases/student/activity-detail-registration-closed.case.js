'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-detail-registration-closed',
  title: 'Student sees registration closed after the registration deadline',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'time'],
  order: 228,
  dependsOn: [],
  description: 'A published future activity whose registration closed in the past shows Registration Closed, disabled CTA and backend REGISTRATION_CLOSED.',
  run: async ({ page, expect, step }) => {
    const now = Date.now();
    const fx = await F.createPublishedActivity({
      key: 'task3RegistrationClosed',
      label: 'Registration Closed Boundary',
      maxParticipants: 10,
      startMs: now + 48 * 3600e3,
      endMs: now + 50 * 3600e3,
      registrationOpenMs: now - 4 * 3600e3,
      registrationCloseMs: now - 2 * 3600e3,
    });
    await step('Backend reports REGISTRATION_CLOSED with no registration actions', async () => {
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.activity_state).toBe('REGISTRATION_CLOSED');
      expect(detail.registration_status.actions.can_register).toBe(false);
      expect(detail.registration_status.actions.can_apply).toBe(false);
    });

    await step('Detail UI explains the closure and disables registration', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Registration Closed', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('The registration period has ended.');
      expect(body).not.toContain('Register Now');
      expect(body).not.toContain('Apply Now');
    });
  },
});
