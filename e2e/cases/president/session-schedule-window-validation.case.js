'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.session-schedule-window-validation',
  title: 'Session Details validates scheduled window duration and start time',
  role: 'president',
  route: 'modules/president/pages/president-session-detail',
  tags: ['ui', 'president', 'session', 'attendance', 'validation'],
  order: 172,
  dependsOn: [],
  description: 'Invalid custom duration and start-in-past windows show clear form errors, disable Schedule window, and create no backend window.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureLiveSessionActivity();
    await F.deleteAllSessionWindows(fx.sessionId);
    await H.nav(page, `modules/president/pages/president-session-detail?activityId=${fx.id}&sessionId=${fx.sessionId}`, 2400);
    await U.waitBody(page, 'Add window', 15000);
    await U.clickText(page, 'Add window');
    await U.waitBody(page, 'New attendance window', 10000);
    await U.clickText(page, 'Schedule');
    await U.sleep(350);
    const scheduleBtn = () =>
      page
        .locator('.sheet:visible uni-button, .sheet:visible button')
        .filter({ hasText: 'Schedule window' })
        .last();

    await step('Invalid custom durations are rejected and disable scheduling', async () => {
      await U.fillPlaceholder(page, 'Custom minutes', '0');
      await U.waitBody(page, 'Enter a duration from 1 to 60 minutes.', 8000);
      expect(await A.buttonDisabled(scheduleBtn())).toBe(true);
      await U.fillPlaceholder(page, 'Custom minutes', '61');
      await U.waitBody(page, 'Enter a duration from 1 to 60 minutes.', 8000);
      expect(await A.buttonDisabled(scheduleBtn())).toBe(true);
      const windows = await api.get(`/attendance/sessions/${fx.sessionId}/windows`, 'president');
      expect(windows.length).toBe(0);
    });

    await step('A start time in the past is rejected with a future-time error', async () => {
      await U.fillPlaceholder(page, 'Custom minutes', '30');
      await U.waitBodyGone(page, 'Enter a duration from 1 to 60 minutes.', 6000);
      expect(await A.buttonDisabled(scheduleBtn())).toBe(false);
      const pickerField = page.locator('.picker-field').first();
      await pickerField.click();
      await U.sleep(500);
      const current = await U.pickerSelected(page);
      const selectedHour = Number(current[0]);
      const selectedMinute = Number(current[1]);
      const nowLocal = new Date();
      const nowHour = Number(
        new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', hour12: false }).format(nowLocal),
      );
      const past =
        nowHour > 0
          ? { hour: nowHour - 1, minute: selectedMinute }
          : { hour: 0, minute: Math.max(0, selectedMinute - 5) };
      if (selectedHour === past.hour && selectedMinute === past.minute) {
        past.minute = Math.max(0, past.minute - 1);
      }
      await A.choosePickerTime(page, past);
      await U.waitBody(page, 'Start time must be in the future.', 8000);
      expect(await A.buttonDisabled(scheduleBtn())).toBe(true);
      const windows = await api.get(`/attendance/sessions/${fx.sessionId}/windows`, 'president');
      expect(windows.length).toBe(0);
    });
  },
});
