'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.activity-attendance-controls-active',
  title: 'President extends, opens and ends an API-prepared active attendance window',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'attendance'],
  order: 174,
  dependsOn: [],
  description: 'With an active window present before page load, Manage Activity +10 min, Open attendance navigation and End update controls and backend state.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureLiveSessionActivity();
    let windowId = null;
    try {
      await F.deleteAllSessionWindows(fx.sessionId);
      const win = await F.createWindow(fx.sessionId, {
        is_live: true,
        duration_minutes: 30,
        attendance_mode: 'VOLUNTEER',
      });
      windowId = win.id;

      await step('Manage Activity renders live window controls immediately', async () => {
        await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
        await U.waitBody(page, 'Open attendance', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Window 1');
        expect(body).toContain('+10 min');
        expect(body).toContain('End');
        expect(body).not.toContain('Start attendance');
      });

      await step('+10 min extends backend closes_at and Open attendance navigates to the shift', async () => {
        const before = await api.get(`/attendance/windows/${windowId}`, 'president');
        await U.clickText(page, '+10 min');
        await A.waitForCondition(
          async () => {
            const after = await api.get(`/attendance/windows/${windowId}`, 'president');
            return Date.parse(after.closes_at) - Date.parse(before.closes_at) >= 10 * 60e3 - 1000;
          },
          8000,
          250,
          '+10 min extension',
        );
        await U.waitBody(page, 'Open attendance', 10000);
        await U.clickText(page, 'Open attendance');
        await A.waitForCondition(async () => (await H.currentHash(page)).includes('modules/volunteer/pages/volunteer-shift'), 8000, 200, 'Open attendance navigation');
        const hash = await H.currentHash(page);
        expect(hash).toContain(`sessionId=${fx.sessionId}`);
      });

      await step('End deactivates the window and restores Start attendance', async () => {
        await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2200);
        await U.waitBody(page, '+10 min', 15000);
        const endBtn = page.locator('uni-button, button').filter({ hasText: /^End$/ }).first();
        await endBtn.waitFor({ state: 'visible', timeout: 8000 });
        await endBtn.click();
        await A.waitForCondition(
          async () => {
            const after = await api.get(`/attendance/windows/${windowId}`, 'president');
            return after.is_active === false;
          },
          8000,
          200,
          'window deactivation',
        );
        await U.waitBody(page, 'Start attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).not.toContain('+10 min');
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
