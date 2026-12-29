'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-rejected-state',
  title: 'Rejected application persists its note and shows the rejected student state',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'application', 'rejected', 'review'],
  order: 208,
  dependsOn: [],
  description: 'A real backend rejection with a review note persists for the student (my-application) and the activity detail shows the rejected status with no apply action. The UI confirmation modal defect is isolated separately.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureRejectStateActivity();
    const note = `Please apply again next term ${fx.id}`;
    await step('Submit rejection with review note through the real review API', async () => {
      const list = await api.get(`/activities/${fx.id}/registrations`, 'president');
      const row = (list.registrations || []).find((r) => String(r.student_university_id) === '202383000002');
      expect(row).toBeTruthy();
      expect(row.status).toBe('PENDING_APPROVAL');
      const reviewed = await api.post(`/activities/${fx.id}/registrations/${row.id}/review`, 'president', {
        is_approved: false,
        review_note: note,
      });
      expect(reviewed.status).toBe('REJECTED');
      expect(reviewed.review_note).toBe(note);
      const after = await api.get(`/activities/${fx.id}/registrations`, 'president');
      const rejected = (after.registrations || []).find((r) => r.id === row.id);
      expect(rejected?.status).toBe('REJECTED');
      const mine = await api.get(`/activities/${fx.id}/my-application`, 'student');
      expect(mine.status).toBe('REJECTED');
      expect(mine.review_note).toBe(note);
      expect(mine.questionnaire_answers?.motivation).toBe(`Rejection state target ${F.RUN_TOKEN}.`);
    });

    await step('Student detail shows rejected status and hides apply action', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Application rejected', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('The organizers did not approve your application.');
      expect(body).toContain('Not Selected');
      expect(body).not.toContain('Apply Now');
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('REJECTED');
    });
  },
});
