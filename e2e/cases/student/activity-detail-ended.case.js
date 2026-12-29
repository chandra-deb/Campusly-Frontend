'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-detail-ended',
  title: 'Student sees ended state for an activity whose sessions have passed',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'time'],
  order: 229,
  dependsOn: [],
  description: 'A published activity with ended sessions shows Activity Ended, hides registration actions and reports ACTIVITY_ENDED from the backend.',
  run: async ({ page, expect, step }) => {
    const now = Date.now();
    const fx = await F.createPublishedActivity({
      key: 'task3EndedActivity',
      label: 'Ended Activity Boundary',
      maxParticipants: 10,
      startMs: now - 4 * 3600e3,
      endMs: now - 2 * 3600e3,
      registrationOpenMs: now - 48 * 3600e3,
      registrationCloseMs: now - 24 * 3600e3,
    });
    await step('Detail UI shows Activity Ended without registration actions', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Activity Ended', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Who Joined');
      expect(body).not.toContain('Register Now');
      expect(body).not.toContain('Apply Now');
      expect(body).not.toContain('Who’s Joining');
    });

    await step('Backend reports ACTIVITY_ENDED', async () => {
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.activity_state).toBe('ACTIVITY_ENDED');
      expect(detail.registration_status.actions.can_register).toBe(false);
      expect(detail.registration_status.actions.can_apply).toBe(false);
    });
  },
});
