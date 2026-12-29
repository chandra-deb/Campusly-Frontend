'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.dashboard-priority-window-controls',
  title: 'President manages the priority attendance window from the dashboard',
  role: 'president',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'president', 'dashboard', 'attendance', 'window'],
  order: 61,
  dependsOn: [],
  description: 'Dashboard priority window controls reflect server state and allow creating, showing QR, copying volunteer link, extending and activating.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureOngoingActivity();
    let windowId = null;
    try {
      await step('Dashboard shows ongoing activity management hero', async () => {
        await H.nav(page, 'modules/president/pages/president-activity-list', 2600);
        await U.waitBody(page, 'Happening today', 15000);
        await U.waitBody(page, fx.title, 12000);
        await U.waitBody(page, 'In progress', 12000);
        await U.waitBody(page, 'Start a new window', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Happening today');
        expect(body).toContain('In progress');
        expect(body).toContain('Start a new window');
        expect(body).toContain('15 min');
        expect(body).toContain('30 min');
        expect(body).toContain('60 min');
        expect(body).toContain('Create new attendance window');
      });

      await step('Create new attendance window from dashboard controls', async () => {
        await U.clickText(page, '15 min');
        await U.clickText(page, 'Create new attendance window');
        await U.waitBody(page, 'Attendance is live', 15000);
        const windows = await api.get(`/attendance/sessions/${fx.sessionId}/windows`, 'president');
        expect(windows.length).toBe(1);
        windowId = windows[0].id;
        expect(windows[0].is_active).toBe(true);
        const body = await U.bodyText(page);
        expect(body).toContain('Show QR');
        expect(body).toContain('Copy QR link');
        expect(body).toContain('＋5 min');
        expect(body).toContain('＋10 min');
      });

      await step('Copy QR link copies the volunteer shift URL', async () => {
        await U.grantClipboard(context);
        await U.clickText(page, 'Copy QR link');
        const toast = await U.waitToast(page, 'Volunteer link copied', 5000);
        expect(toast).toBe(true);
        const clip = await U.readClipboard(page);
        expect(clip).toContain(`/volunteer?sessionId=${fx.sessionId}&activityId=${fx.id}`);
      });

      await step('Extend +10 min updates window closing time on the server', async () => {
        const before = await api.get(`/attendance/windows/${windowId}`, 'president');
        await U.clickText(page, '＋10 min');
        await U.waitBody(page, 'Closes in', 6000);
        await U.sleep(800);
        const after = await api.get(`/attendance/windows/${windowId}`, 'president');
        expect(Date.parse(after.closes_at)).toBeGreaterThan(Date.parse(before.closes_at));
      });

      await step('Deactivated window shows Activate to resume and reactivates', async () => {
        await api.post(`/attendance/windows/${windowId}/deactivate`, 'president', {});
        await H.nav(page, 'modules/president/pages/president-activity-list', 2500);
        await U.waitBody(page, 'Deactivated', 12000);
        await U.waitBody(page, 'Activate to resume', 10000);
        await U.clickText(page, 'Activate to resume');
        await U.waitBody(page, 'Attendance is live', 15000);
        const after = await api.get(`/attendance/windows/${windowId}`, 'president');
        expect(after.is_active).toBe(true);
      });

      await step('Show QR navigates to the volunteer shift QR page', async () => {
        await H.nav(page, 'modules/president/pages/president-activity-list', 2300);
        await U.waitBody(page, 'Show QR', 12000);
        await U.clickText(page, 'Show QR');
        await U.sleep(1500);
        const hash = await H.currentHash(page);
        expect(hash).toContain('modules/volunteer/pages/volunteer-shift');
        expect(hash).toContain(`sessionId=${fx.sessionId}`);
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
