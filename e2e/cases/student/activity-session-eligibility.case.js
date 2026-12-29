'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-session-eligibility',
  title: 'Student only sees sessions eligible for their active role',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'roles', 'session', 'eligibility'],
  order: 205,
  dependsOn: [],
  description: 'A registered child-role student sees only the role-eligible session on activity detail and backend for-student filters out the ineligible session.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSessionEligibilityStudentFixture();
    await step('Backend for-student filters sessions to the role eligibility', async () => {
      const detail = await api.get(`/activities/${fx.childId}/for-student`, 'student');
      const sessions = detail.sessions || [];
      expect(sessions.map((s) => Number(s.id))).toEqual([fx.sessionBId]);
      expect(sessions[0].location).toBe(fx.sessionBLocation);
      expect(detail.registration_status.user_state).toBe('REGISTERED');
    });

    await step('Student detail renders only the eligible session', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.childId}`, 2400);
      await U.waitBody(page, fx.sessionBLocation, 15000);
      await U.waitBody(page, 'Sessions', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('1 Session');
      expect(body).toContain(fx.sessionBLocation);
      expect(body).not.toContain(fx.sessionALocation);
    });
  },
});
