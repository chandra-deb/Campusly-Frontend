'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-register-priority',
  title: 'Student applies to a priority-registration activity',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'priority'],
  order: 21,
  dependsOn: [],
  description: 'Priority activity shows preference tags and match cues; applying enters pending allocation.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePriorityActivity();
    await step('Open priority activity and inspect preference cues', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'Priority Registration', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('CST');
      expect(body).toContain("Bachelor's");
      expect(body).toContain('Priority order: member invite, academic-level match, major match, then application order.');
      expect(body).toContain('Apply for allocation');
    });

    await step('Apply and verify pending allocation state and match cues', async () => {
      await U.clickText(page, 'Apply for allocation');
      await U.waitBody(page, 'Application pending allocation', 15000);
      await U.waitBody(page, 'Your application matches a preferred major.', 8000);
      const body = await U.bodyText(page);
      expect(body).toContain('Application pending allocation');
      expect(body).toContain('Your application matches a preferred major.');
      expect(body).toContain('Your application matches a preferred academic level.');
      expect(body).toMatch(/Withdraw|pending/i);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('PENDING_PRIORITY');
      expect(detail.registration_status.is_student_priority).toBe(true);
      expect(detail.registration_status.is_student_level_priority).toBe(true);
    });
  },
});
