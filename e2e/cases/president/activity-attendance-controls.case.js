'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.activity-attendance-controls',
  title: 'President controls attendance windows from Manage Activity',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'attendance'],
  order: 74,
  dependsOn: [],
  description: 'Starting attendance, extending +10 min, opening QR/volunteer shift and ending the window update server state and controls.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Start attendance on the live session', async () => {
        // Ensure a clean live session window list before the case starts.
        const existing = await api.get(`/attendance/sessions/${boot.session2Id}/windows`, 'president').catch(() => []);
        for (const w of existing || []) await F.deleteWindow(w.id);
        await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${boot.id}`, 2500);
        await U.waitBody(page, 'Start attendance', 15000);
        await U.clickText(page, 'Start attendance');
        await U.waitBody(page, 'Open attendance', 12000);
        const windows = await api.get(`/attendance/sessions/${boot.session2Id}/windows`, 'president');
        const active = windows.find((w) => w.is_active);
        expect(active).toBeTruthy();
        windowId = active.id;
        const body = await U.bodyText(page);
        expect(body).toContain('+10 min');
        expect(body).toContain('End');
      });

      await step('Extend +10 min and open QR/volunteer shift', async () => {
        const before = await api.get(`/attendance/windows/${windowId}`, 'president');
        await U.clickText(page, '+10 min');
        await U.sleep(1000);
        const after = await api.get(`/attendance/windows/${windowId}`, 'president');
        expect(Date.parse(after.closes_at)).toBeGreaterThan(Date.parse(before.closes_at));
        await U.clickText(page, 'Open attendance');
        await U.sleep(1500);
        const hash = await H.currentHash(page);
        expect(hash).toContain('modules/volunteer/pages/volunteer-shift');
        expect(hash).toContain(`sessionId=${boot.session2Id}`);
      });

      await step('End window updates controls and server state', async () => {
        await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${boot.id}`, 2400);
        await U.waitBody(page, 'End', 12000);
        const endBtn = page.locator('uni-button, button').filter({ hasText: /^End$/ }).first();
        await endBtn.click();
        await U.waitBody(page, 'Start attendance', 12000);
        const after = await api.get(`/attendance/windows/${windowId}`, 'president');
        expect(after.is_active).toBe(false);
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
