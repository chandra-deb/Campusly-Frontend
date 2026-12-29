'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.attendance-confirm-window-time-errors',
  title: 'Student sees not-open and expired attendance window errors',
  role: 'student',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'confirmation', 'error'],
  order: 178,
  dependsOn: [],
  description: 'A future attendance window shows the not-yet-active error and an already-ended active window shows the closed error; backend mark rejects both.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await F.deleteAllSessionWindows(boot.session2Id);
      await step('Future scheduled window reports not yet active on page and backend', async () => {
        const now = Date.now();
        const win = await F.createWindow(boot.session2Id, {
          is_live: false,
          opens_at: F.iso(now + 2 * 60e3),
          closes_at: F.iso(now + 5 * 60e3),
          attendance_mode: 'STATIC_QR',
        });
        windowId = win.id;
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?token=${encodeURIComponent(win.qr_token)}&activityId=${boot.id}`,
          1800,
        );
        await U.waitBody(page, 'Unable to Mark Attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Error Details');
        expect(body).toContain('This QR code is not yet active. Please wait.');
        expect(body).toContain('What You Can Do');
        expect(body).toContain('Scan QR Code Again');
        const result = await api.tryRequest('POST', '/attendance/mark', 'student', {
          token: win.qr_token,
        });
        expect(result.ok).toBe(false);
        expect(result.status).toBe(400);
        expect(JSON.stringify(result.data || {})).toContain('not yet active');
        await F.deleteWindow(windowId);
        windowId = null;
      });

      await step('Expired active window reports closed on page and backend', async () => {
        const now = Date.now();
        const win = await F.createWindow(boot.session2Id, {
          is_live: false,
          opens_at: F.iso(now - 15 * 60e3),
          closes_at: F.iso(now - 5 * 60e3),
          attendance_mode: 'STATIC_QR',
        });
        windowId = win.id;
        expect(win.is_active).toBe(true);
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?token=${encodeURIComponent(win.qr_token)}&activityId=${boot.id}`,
          1800,
        );
        await U.waitBody(page, 'Unable to Mark Attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('The attendance window has closed.');
        expect(body).toContain('What You Can Do');
        expect(body).toContain('Contact your activity organizer');
        const result = await api.tryRequest('POST', '/attendance/mark', 'student', {
          token: win.qr_token,
        });
        expect(result.ok).toBe(false);
        expect(result.status).toBe(400);
        expect(JSON.stringify(result.data || {}).toLowerCase()).toContain('closed');
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
