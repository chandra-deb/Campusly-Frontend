'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.attendance-confirm-standard',
  title: 'Student confirms standard token attendance',
  role: 'student',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'confirmation'],
  order: 41,
  dependsOn: [],
  description: 'A valid open standard attendance token shows eligibility info and confirming produces the full receipt and progress actions.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Open confirmation with a valid standard attendance token', async () => {
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'STATIC_QR',
        });
        windowId = win.id;
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?token=${encodeURIComponent(win.qr_token)}&activityId=${boot.id}`,
          1900,
        );
        await U.waitBody(page, 'Confirm Attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Attendance Check');
        expect(body).toContain('Standard QR');
        expect(body).toContain('Confirm to mark your attendance.');
        expect(body).toContain(`Activity #${boot.id}`);
      });

      await step('Confirm attendance and verify receipt + progress links', async () => {
        await U.clickText(page, 'Confirm Attendance');
        await U.waitBody(page, 'Attendance Confirmed', 15000);
        const body = await U.bodyText(page);
        expect(body.toLowerCase()).toContain('attendance receipt');
        expect(body).toContain('Confirmed At');
        expect(body).toContain('Activity');
        expect(body).toContain(`#${boot.id}`);
        expect(body).toContain('Session');
        expect(body).toContain('Window');
        expect(body).toMatch(/Role|Verified By|Open My Progress/);
        expect(body).toContain('Open My Progress');
        expect(body).toContain('Back to Activities');
        const progress = await api.get(`/activities/${boot.id}/progress`, 'student');
        const session2 = (progress.sessions || []).find((s) => s.session_id === boot.session2Id);
        expect(session2.attended_windows).toBeGreaterThanOrEqual(1);
        const windows = session2.windows || [];
        expect(windows.some((w) => w.window_id === windowId && w.attended)).toBe(true);
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
