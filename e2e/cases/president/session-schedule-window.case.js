'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.session-schedule-window',
  title: 'President schedules a future attendance window with custom duration',
  role: 'president',
  route: 'modules/president/pages/president-session-detail',
  tags: ['ui', 'president', 'session', 'attendance', 'schedule'],
  order: 171,
  dependsOn: [],
  description: 'Session Details Schedule mode accepts a future time and custom 45-minute duration, creates a scheduled window and persists opens_at/closes_at.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureLiveSessionActivity();
    let windowId = null;
    let chosenLabel = '';
    try {
      await step('Open Add window and choose Schedule mode with a future time', async () => {
        await F.deleteAllSessionWindows(fx.sessionId);
        await H.nav(page, `modules/president/pages/president-session-detail?activityId=${fx.id}&sessionId=${fx.sessionId}`, 2400);
        await U.waitBody(page, 'Add window', 15000);
        await U.clickText(page, 'Add window');
        await U.waitBody(page, 'New attendance window', 10000);
        await U.clickText(page, 'Schedule');
        await U.sleep(350);
        const pickerField = page.locator('.picker-field').first();
        const defaultText = await pickerField.innerText();
        expect(A.parsePickerTime(defaultText)).toBeTruthy();
        await pickerField.click();
        await U.sleep(500);
        const chosen = await A.choosePickerTimeOffset(page, 2);
        chosenLabel = `${String(chosen.hour).padStart(2, '0')}:${String(chosen.minute).padStart(2, '0')}`;
        expect(await pickerField.innerText()).toContain(chosenLabel);
      });

      await step('Enter a custom 45-minute duration and schedule the window', async () => {
        await U.fillPlaceholder(page, 'Custom minutes', '45');
        await U.sleep(350);
        const scheduleBtn = page
          .locator('.sheet:visible uni-button, .sheet:visible button')
          .filter({ hasText: 'Schedule window' })
          .last();
        expect(await A.buttonDisabled(scheduleBtn)).toBe(false);
        await scheduleBtn.click();
        await U.waitBodyGone(page, 'New attendance window', 12000);
        await U.waitBody(page, 'Window 1', 12000);
        const row = page.locator('.card').filter({ hasText: 'Window 1' }).first();
        const rowText = U.norm(await row.innerText());
        expect(rowText).toContain('Scheduled');
        expect(rowText).toContain('→');
        expect(await U.bodyText(page)).toContain('1 created');
        const windows = await api.get(`/attendance/sessions/${fx.sessionId}/windows`, 'president');
        expect(windows.length).toBe(1);
        const win = windows[0];
        windowId = win.id;
        expect(win.is_active).toBe(true);
        expect(win.attendance_mode).toBe('VOLUNTEER');
        expect(Date.parse(win.closes_at) - Date.parse(win.opens_at)).toBe(45 * 60 * 1000);
        const backendLabel = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Shanghai',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(win.opens_at));
        expect(backendLabel).toBe(chosenLabel);
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
