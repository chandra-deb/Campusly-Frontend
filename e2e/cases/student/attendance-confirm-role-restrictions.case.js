'use strict';
const crypto = require('crypto');
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

function volunteerQuery(secretKey, volunteerStudentId, windowId) {
  const interval = Math.floor(Date.now() / 1000 / 5);
  const payload = `${volunteerStudentId}:${windowId}:${interval}`;
  const token = crypto.createHmac('sha256', secretKey).update(payload).digest('hex').slice(0, 16);
  return { query: `t=v&w=${windowId}&v=${volunteerStudentId}&k=${token}`, token };
}

module.exports = defineCase({
  id: 'student.attendance-confirm-role-restrictions',
  title: 'Attendance enforces session role eligibility and multi-role volunteer verification',
  role: 'student',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'confirmation', 'role', 'error'],
  order: 179,
  dependsOn: [],
  description: 'A student registered in a role excluded from the session sees the role-not-eligible error on volunteer confirmation and 403 from the API; a clustered activity also rejects static QR check-in and asks for volunteer verification.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureAttendanceRoleRestrictionActivity();
    const createdWindows = [];
    let shiftStarted = false;
    try {
      await step('Volunteer QR for a non-eligible role shows the role error', async () => {
        const win = await F.createWindow(fx.sessionId, {
          is_live: false,
          opens_at: F.iso(fx.sessionStartMs + 10 * 60e3),
          closes_at: F.iso(fx.sessionStartMs + 30 * 60e3),
          attendance_mode: 'VOLUNTEER',
        });
        createdWindows.push(win.id);
        await F.assignVolunteer(fx.sessionId, '202383000008');
        await F.endVolunteerShift(fx.sessionId).catch(() => {});
        const shift = await F.startVolunteerShift(fx.sessionId);
        shiftStarted = true;
        const link = volunteerQuery(shift.secret_key, shift.student_id, win.id);
        await H.nav(page, `modules/student/pages/attendance-confirmation?${link.query}`, 1800);
        await U.waitBody(page, 'Volunteer Attendance Check', 12000);
        await U.clickText(page, 'Confirm Attendance');
        await U.waitBody(page, 'Unable to Mark Attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain(
          'Your role is not eligible for this session. Check the session schedule for a session assigned to your role.',
        );
        expect(body).toContain('Contact your activity organizer');
        expect(body).toContain('Check the session schedule for a session assigned to your role.');
        const fresh = volunteerQuery(shift.secret_key, shift.student_id, win.id);
        const result = await api.tryRequest('POST', '/attendance/mark', 'student', {
          type: 'volunteer',
          window_id: win.id,
          volunteer_id: shift.student_id,
          token: fresh.token,
        });
        expect(result.ok).toBe(false);
        expect(result.status).toBe(403);
        expect(result.data?.details?.error_code).toBe('ROLE_NOT_ELIGIBLE_FOR_SESSION');
        await F.deleteWindow(win.id);
      });

      await step('Multi-role activity rejects static QR check-in with volunteer-required guidance', async () => {
        const staticWin = await F.createWindow(fx.sessionId, {
          is_live: false,
          opens_at: F.iso(fx.sessionStartMs + 60 * 60e3),
          closes_at: F.iso(fx.sessionStartMs + 80 * 60e3),
          attendance_mode: 'STATIC_QR',
        });
        createdWindows.push(staticWin.id);
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?token=${encodeURIComponent(staticWin.qr_token)}&activityId=${fx.id}`,
          1800,
        );
        await U.waitBody(page, 'Unable to Mark Attendance', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('A volunteer must verify this check-in. Scan the QR code shown on the volunteer\'s phone.');
        expect(body).toContain("Scan the QR code shown on the volunteer's phone.");
      });
    } finally {
      if (shiftStarted) await F.endVolunteerShift(fx.sessionId).catch(() => {});
      await F.removeVolunteer(fx.sessionId, '202383000008').catch(() => {});
      for (const id of createdWindows) await F.deleteWindow(id);
    }
  },
});
