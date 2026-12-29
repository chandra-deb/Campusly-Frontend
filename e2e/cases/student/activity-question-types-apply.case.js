'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-question-types-apply',
  title: 'Student validates and submits multi-type questionnaire answers',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'application', 'questionnaire'],
  order: 200,
  dependsOn: [],
  description: 'Application form renders text, single-choice, multiple-choice and number questions; enforces number range and required answers, allows optional choices, and stores typed answers.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureQuestionTypesActivity();
    await step('Open application form with all question types and blocked submit', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, fx.title, 12000);
      await U.clickText(page, 'Apply Now');
      await U.waitBody(page, 'Submit Application', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Short pitch');
      expect(body).toContain('Primary track');
      expect(body).toContain('Interests');
      expect(body).toContain('Weekly hours');
      expect(body).toContain('Alpha');
      expect(body).toContain('Beta');
      expect(body).toContain('Labs');
      expect(body).toContain('Talks');
      const submit = page.locator('uni-button').filter({ hasText: 'Submit Application' }).first();
      const disabled = await submit.evaluate((el) => {
        const classes = `${el.className || ''} ${el.parentElement?.className || ''}`;
        return Boolean(el.disabled || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' || /disabled/.test(classes));
      });
      expect(disabled).toBe(true);
    });

    await step('Number range validation rejects out-of-range input', async () => {
      await U.fillInGroup(page, 'Short pitch', 'Build robots and apps');
      await U.clickText(page, 'Alpha');
      await U.clickText(page, 'Labs');
      await U.clickText(page, 'Talks');
      await U.fillInGroup(page, 'Weekly hours', '11');
      await U.sleep(500);
      const body = await U.bodyText(page);
      expect(body).toContain('Maximum value is 10');
      const submit = page.locator('uni-button').filter({ hasText: 'Submit Application' }).first();
      const disabled = await submit.evaluate((el) => {
        const classes = `${el.className || ''} ${el.parentElement?.className || ''}`;
        return Boolean(el.disabled || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' || /disabled/.test(classes));
      });
      expect(disabled).toBe(true);
    });

    await step('Corrected answers submit and persist with typed values', async () => {
      await U.fillInGroup(page, 'Weekly hours', '5');
      await U.sleep(500);
      expect(await U.bodyText(page)).not.toContain('Maximum value is 10');
      const submit = page.locator('uni-button').filter({ hasText: 'Submit Application' }).first();
      await submit.click();
      await U.waitBody(page, 'Application Submitted', 15000);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('PENDING_APPROVAL');
      const answers = await api.get(`/activities/${fx.id}/registration/questionnaire`, 'student');
      const a = answers.questionnaire_answers || {};
      expect(a.pitch).toBe('Build robots and apps');
      expect(a.track).toBe('Alpha');
      expect(Array.isArray(a.interests)).toBe(true);
      expect([...a.interests].sort()).toEqual(['Labs', 'Talks']);
      expect(a.hours).toBe(5);
    });
  },
});
