'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const A = require('../../lib/authoring-ui');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'president.create-activity-priority-preferences',
  title: 'President creates a priority activity with majors and academic levels',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'priority'],
  order: 195,
  dependsOn: [],
  description: 'Priority choices are disabled with manual approval, selectable majors/levels flow into the review summary, backend fields persist, and a published activity shows student priority cues.',
  run: async ({ page, context, expect, step }) => {
    const title = `Audit Priority Prefs ${Date.now()}`;
    let activityId = null;
    await step('Manual approval hides priority allocation, then disabling it restores preference chips', async () => {
      await A.startCreateWizard(page, title);
      expect(await U.toggleSwitchNear(page, 'Application-based registration')).toBe(true);
      await U.sleep(400);
      await U.clickText(page, 'Add question');
      const sheet = page.locator('.question-sheet').first();
      await sheet.waitFor({ state: 'visible', timeout: 8000 });
      await U.fillPlaceholder(page, 'e.g. Why do you want to join?', 'Approval gate question');
      await sheet.locator('uni-button, button').filter({ hasText: 'Add question' }).last().click();
      await U.sleep(500);
      await U.waitBody(page, 'Approval gate question', 8000);
      await A.nextToCapacity(page);
      let body = await U.bodyText(page);
      expect(body).toContain('Priority allocation is unavailable with manual questionnaire approval.');
      expect(body).not.toContain('Preferred majors');
      await U.clickText(page, 'Previous');
      await U.waitBody(page, 'Application process', 10000);
      expect(await U.toggleSwitchNear(page, 'Application-based registration')).toBe(true);
      await U.sleep(300);
      await A.nextToCapacity(page);
      body = await U.bodyText(page);
      expect(body).toContain('Priority registration');
      expect(body).toContain('Preferred majors');
      expect(body).toContain('Preferred academic levels');
    });

    await step('Select majors and academic levels, verify summary preview', async () => {
      await U.fillPlaceholder(page, 'Leave empty for unlimited', '15');
      const card = page.locator('.form-card').filter({ hasText: 'Preferred majors' }).first();
      const chip = (label) => card.locator('.choice-chip').filter({ hasText: label }).first();
      await chip('Computer Science & Technology').click();
      await chip('Artificial Intelligence').click();
      await chip("Bachelor's").click();
      await chip("Master's").click();
      await U.sleep(250);
      await chip("Master's").click();
      await U.sleep(250);
      await chip("Master's").click();
      await U.sleep(300);
      const selected = await card.locator('.choice-chip.selected').allInnerTexts();
      expect(selected.map((t) => U.norm(t))).toEqual([
        'Computer Science & Technology',
        'Artificial Intelligence',
        "Bachelor's",
        "Master's",
      ]);
      await A.nextToSchedule(page);
      await A.setRegistrationSchedule(page, { openDayDelta: 0, closeDayDelta: 1 });
      await U.waitBody(page, 'Registration timeline', 8000);
      await A.nextToReview(page);
      const body = await U.bodyText(page);
      expect(body).toContain('Application pending allocation');
      expect(body).toContain('Priority preferences');
      expect(body).toContain('Majors: CST, AI');
      expect(body).toContain("Academic levels: Bachelor's, Master's");
      expect(body).toContain('Allocation scheduled one minute after closing. A place is confirmed only after allocation completes.');
    });

    await step('Create draft and verify backend priority fields', async () => {
      await U.clickText(page, 'Create activity');
      await U.waitBody(page, title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      const { params } = await T.hashParams(page);
      activityId = Number(params.get('activityId'));
      expect(Number.isFinite(activityId) && activityId > 0).toBe(true);
      const detail = await api.get(`/activities/${activityId}`, 'president');
      expect(detail.status).toBe('DRAFT');
      expect(detail.max_participants).toBe(15);
      expect(detail.requires_approval).toBe(false);
      expect(detail.priority_departments).toEqual(['CST', 'AI']);
      expect(detail.priority_academic_levels).toEqual(['BACHELOR', 'MASTER']);
      expect(detail.is_priority_activity).toBe(true);
    });

    await step('Publish via real API and verify student-visible priority cues', async () => {
      const startMs = Date.now() + 72 * 3600e3;
      await F.addSessionToActivity(activityId, startMs, startMs + 2 * 3600e3, 'Priority Audit Hall');
      await api.post(`/activities/${activityId}/publish?notify_students=false`, 'president', {});
      const studentDetail = await api.get(`/activities/${activityId}/for-student`, 'student');
      expect(studentDetail.is_priority_activity).toBe(true);
      expect(studentDetail.priority_departments).toEqual(['CST', 'AI']);
      expect(studentDetail.priority_academic_levels).toEqual(['BACHELOR', 'MASTER']);
      expect(studentDetail.registration_status.user_state).toBe('NOT_REGISTERED');
      try {
        await U.loginAs(page, context, H.ACCOUNTS.student.studentId);
        await H.nav(page, `modules/student/pages/activity-detail?id=${activityId}`, 2300);
        await U.waitBody(page, 'Priority Registration', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain(title);
        expect(body).toContain('CST');
        expect(body).toContain('AI');
        expect(body).toContain("Bachelor's");
        expect(body).toContain("Master's");
        expect(body).toContain('Apply for allocation');
        expect(body).toContain('Priority order: member invite, academic-level match, major match, then application order.');
      } finally {
        await U.loginAs(page, context, H.ACCOUNTS.president.studentId).catch(() => {});
      }
    });
  },
});
