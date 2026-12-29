'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.session-form-validation',
  title: 'Session form requires complete date/time and a valid registration schedule',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'session', 'validation'],
  order: 199,
  dependsOn: [],
  description: 'Add session keeps Save disabled until date/start/end exist, rejects starts before registration close, and reports a missing registration schedule.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSessionValidationDraft();
    await step('Add session needs date and times before saving', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.clickText(page, '+ Add session');
      await U.waitBody(page, 'New session', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Choose the date, start time, and end time to continue.');
      const save = page.locator('uni-button, button').filter({ hasText: 'Save session' }).first();
      expect(await A.buttonDisabled(save)).toBe(true);
      const detail = await api.get(`/activities/${fx.id}`, 'president');
      expect(detail.sessions.length).toBe(0);
    });

    await step('A start time at or before registration close is rejected', async () => {
      await page.locator('.time-row .picker-field').nth(0).click();
      await U.sleep(500);
      await U.pickerConfirm(page);
      await U.waitBody(page, 'Start time must be after registration closes', 8000);
      const save = page.locator('uni-button, button').filter({ hasText: 'Save session' }).first();
      expect(await A.buttonDisabled(save)).toBe(true);
      const detail = await api.get(`/activities/${fx.id}`, 'president');
      expect(detail.sessions.length).toBe(0);
    });

    await step('Draft without registration close shows schedule error and blocks save', async () => {
      const draft = await F.ensureUnscheduledDraft();
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${draft.id}`, 2400);
      await U.waitBody(page, draft.title, 15000);
      await U.clickText(page, '+ Add session');
      await U.waitBody(page, 'New session', 10000);
      await U.waitBody(page, 'Registration close time is missing. Update the activity schedule before adding sessions.', 8000);
      const save = page.locator('uni-button, button').filter({ hasText: 'Save session' }).first();
      expect(await A.buttonDisabled(save)).toBe(true);
    });
  },
});
