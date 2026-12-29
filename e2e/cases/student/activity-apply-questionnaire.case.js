'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-apply-questionnaire',
  title: 'Student submits an application questionnaire',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'application'],
  order: 20,
  dependsOn: [],
  description: 'Application modal blocks incomplete required answers and submitting stores the application with a submitted state.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureApplicationActivity();
    await step('Open application activity and apply modal', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2200);
      await U.waitBody(page, fx.title, 12000);
      await U.clickText(page, 'Apply Now');
      await U.waitBody(page, 'Submit Application', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Why do you want to join?');
      expect(body).toContain('Experience level');
    });

    await step('Validation blocks incomplete submission', async () => {
      const submit = page.locator('uni-button').filter({ hasText: 'Submit Application' }).first();
      const disabledAttr = await submit.getAttribute('disabled').catch(() => null);
      const ariaDisabled = await submit.getAttribute('aria-disabled').catch(() => null);
      const cls = await submit.getAttribute('class').catch(() => '');
      expect(Boolean(disabledAttr !== null || ariaDisabled === 'true' || /disabled/.test(cls || ''))).toBe(true);
      const before = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(before.registration_status.user_state).not.toBe('PENDING_APPROVAL');
    });

    await step('Complete required answers and submit application', async () => {
      await U.fillInGroup(page, 'Why do you want to join?', `I want to build practical FastAPI projects ${F.RUN_TOKEN}.`);
      await U.clickText(page, 'Advanced');
      await U.sleep(400);
      const submit = page.locator('uni-button').filter({ hasText: 'Submit Application' }).first();
      await submit.click();
      await U.waitBody(page, 'Application Submitted', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Application Submitted');
      expect(body).toMatch(/View Application|Withdraw/);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('PENDING_APPROVAL');
      const answers = await api.get(`/activities/${fx.id}/registration/questionnaire`, 'student');
      expect(answers.questionnaire_answers?.experience).toBe('Advanced');
    });
  },
});
