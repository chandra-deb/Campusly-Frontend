'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-detail-not-yet-open',
  title: 'Student sees not-yet-open registration state before registration opens',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'time'],
  order: 227,
  dependsOn: [],
  description: 'A published activity whose registration opens in the future shows Registration opens soon, a disabled Registration Opens Soon CTA and backend REGISTRATION_NOT_STARTED.',
  run: async ({ page, expect, step }) => {
    const now = Date.now();
    const fx = await F.createPublishedActivity({
      key: 'task3NotYetOpen',
      label: 'Not Yet Open Boundary',
      maxParticipants: 10,
      startMs: now + 48 * 3600e3,
      endMs: now + 50 * 3600e3,
      registrationOpenMs: now + 2 * 3600e3,
      registrationCloseMs: now + 4 * 3600e3,
    });
    await step('Backend reports REGISTRATION_NOT_STARTED and disabled actions', async () => {
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.activity_state).toBe('REGISTRATION_NOT_STARTED');
      expect(detail.registration_status.actions.can_register).toBe(false);
      expect(detail.registration_status.actions.can_apply).toBe(false);
    });

    await step('Detail UI explains registration not started and disables registration', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Registration opens soon', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Applications are not open yet.');
      expect(body).toContain('Registration Opens Soon');
      expect(body).not.toContain('Register Now');
      expect(body).not.toContain('Apply Now');
    });
  },
});
