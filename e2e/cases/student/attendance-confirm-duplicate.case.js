'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.attendance-confirm-duplicate',
  title: 'Student reopening a confirmed standard QR sees already-marked state',
  role: 'student',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'confirmation', 'duplicate'],
  order: 177,
  dependsOn: [],
  description: 'After a standard confirmation, reopening the same token shows the completed already-marked message, a repeat mark is rejected with 409, and window totals stay at one.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await F.deleteAllSessionWindows(boot.session2Id);
      const win = await F.createWindow(boot.session2Id, {
        is_live: true,
        duration_minutes: 30,
        attendance_mode: 'STATIC_QR',
      });
      windowId = win.id;
      const url = `modules/student/pages/attendance-confirmation?token=${encodeURIComponent(win.qr_token)}&activityId=${boot.id}`;

      await step('Confirm the standard token once', async () => {
        await H.nav(page, url, 1800);
        await U.waitBody(page, 'Confirm Attendance', 12000);
        await U.clickText(page, 'Confirm Attendance');
        await U.waitBody(page, 'Attendance Confirmed', 15000);
        const progress = await api.get(`/activities/${boot.id}/progress`, 'student');
        const session = (progress.sessions || []).find((s) => s.session_id === boot.session2Id);
        expect((session.windows || []).some((w) => w.window_id === windowId && w.attended)).toBe(true);
      });

      await step('Reopening the same token reports already marked and backend rejects a duplicate', async () => {
        await H.nav(page, url, 1800);
        await U.waitBody(page, 'Attendance has already been marked.', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Attendance Confirmed');
        expect(body.toLowerCase()).toContain('attendance receipt');
        expect(body).toContain('Confirmed At');
        const repeat = await api.tryRequest('POST', '/attendance/mark', 'student', {
          token: win.qr_token,
        });
        expect(repeat.ok).toBe(false);
        expect(repeat.status).toBe(409);
        expect(JSON.stringify(repeat.data || {}).toLowerCase()).toContain('already');
        const stats = await api.get(`/attendance/activities/${boot.id}/windows/${windowId}/stats`, 'president');
        expect(stats.total_scanned).toBe(1);
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
