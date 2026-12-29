'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.attendance-confirmation-errors',
  title: 'Student sees clear attendance error states and rescan path',
  role: 'student',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'error'],
  order: 43,
  dependsOn: [],
  description: 'Invalid/expired tokens and closed windows explain the cause with suggestions/expired guidance and Scan QR Code Again routes to scanner.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Invalid token shows expired-QR guidance and rescan path', async () => {
        await H.nav(page, 'modules/student/pages/attendance-confirmation?token=audit-invalid-token', 1800);
        await U.waitBody(page, 'Unable to Mark Attendance', 12000);
        let body = await U.bodyText(page);
        expect(body).toContain('Error Details');
        expect(body.toLowerCase()).toContain('invalid');
        expect(body).toContain('About expired QR codes');
        expect(body).toContain('Attendance QR codes refresh every few seconds');
        expect(body).toContain('Scan QR Code Again');
        await U.clickText(page, 'Scan QR Code Again');
        await U.sleep(1000);
        expect(await H.currentHash(page)).toContain('modules/student/pages/attendance-scan');
      });

      await step('Closed window shows closed error with suggestions and rescan', async () => {
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 15,
          attendance_mode: 'STATIC_QR',
        });
        windowId = win.id;
        await api.post(`/attendance/windows/${windowId}/deactivate`, 'president', {});
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?token=${encodeURIComponent(win.qr_token)}`,
          1800,
        );
        await U.waitBody(page, 'Unable to Mark Attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Error Details');
        expect(body).toMatch(/closed|window/i);
        expect(body).toContain('What You Can Do');
        expect(body).toContain('Contact your activity organizer');
        expect(body).toContain('Try scanning the QR code again');
        expect(body).toContain('Scan QR Code Again');
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
