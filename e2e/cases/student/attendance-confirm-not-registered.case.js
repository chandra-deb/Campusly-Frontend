'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.attendance-confirm-not-registered',
  title: 'Student sees not-registered attendance error and backend rejects the mark',
  role: 'student',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'confirmation', 'error'],
  order: 176,
  dependsOn: [],
  description: 'A valid token for an activity the student is not registered for shows the not-registered error with suggestions, and POST /attendance/mark returns 403.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureAttendanceNotRegisteredActivity();
    let windowId = null;
    try {
      await F.deleteAllSessionWindows(fx.sessionId);
      const win = await F.createWindow(fx.sessionId, {
        is_live: true,
        duration_minutes: 30,
        attendance_mode: 'STATIC_QR',
      });
      windowId = win.id;

      await step('Confirmation page explains the student is not registered', async () => {
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?token=${encodeURIComponent(win.qr_token)}`,
          1800,
        );
        await U.waitBody(page, 'Unable to Mark Attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Error Details');
        expect(body).toContain('You are not registered for this activity.');
        expect(body).toContain('What You Can Do');
        expect(body).toContain('Contact your activity organizer');
        expect(body).toContain('Try scanning the QR code again');
        expect(body).toContain('Scan QR Code Again');
      });

      await step('Backend rejects the mark for an unregistered student', async () => {
        const result = await api.tryRequest('POST', '/attendance/mark', 'student', {
          token: win.qr_token,
        });
        expect(result.ok).toBe(false);
        expect(result.status).toBe(403);
        const payload = JSON.stringify(result.data || {});
        expect(payload.toLowerCase()).toContain('not registered');
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
