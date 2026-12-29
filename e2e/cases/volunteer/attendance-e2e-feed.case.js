'use strict';
const crypto = require('crypto');
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.attendance-e2e-feed',
  title: 'Volunteer QR attendance end-to-end persists and appears in the scan feed',
  role: 'volunteer',
  route: 'modules/volunteer/pages/volunteer-shift',
  tags: ['ui', 'volunteer', 'student', 'attendance', 'shift', 'qr'],
  order: 175,
  dependsOn: [],
  description: 'Volunteer shift displays the live QR/window, the student confirms through the real confirmation UI, backend attendance persists, and volunteer scan feed/status reflect the check-in.',
  run: async ({ page, context, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    let currentAccount = 'volunteer';
    let shiftInfo = null;
    try {
      await step('Start a live volunteer window and display its QR', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        await F.deleteAllSessionWindows(boot.session2Id);
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'VOLUNTEER',
        });
        windowId = win.id;
        await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${boot.session2Id}`, 2000);
        await U.waitBody(page, 'Ready to Volunteer?', 12000);
        const responsePromise = page.waitForResponse(
          (res) =>
            res.url().includes(`/sessions/${boot.session2Id}/volunteer/start`) &&
            res.request().method() === 'GET',
          { timeout: 15000 },
        );
        await U.clickText(page, 'Start Shift');
        const response = await responsePromise;
        shiftInfo = await response.json();
        expect(shiftInfo.secret_key).toBeTruthy();
        expect(shiftInfo.active_windows.some((w) => w.id === windowId)).toBe(true);
        await U.waitBody(page, 'End Shift', 15000);
        await U.waitBody(page, 'Recent Check-ins', 10000);
        const body = await U.bodyText(page);
        expect(body).toContain('AI & Python Bootcamp');
        expect(body).toContain('Window 1 · Active now');
        expect(body).toMatch(/Closes in|Open ended/);
        expect(body).toContain('No check-ins yet');
        const cells = await page.locator('.qr-cell').count();
        expect(cells).toBeGreaterThan(20);
        const status = await api.get(`/sessions/${boot.session2Id}/volunteer/status`, 'volunteer');
        expect(status.is_on_shift).toBe(true);
        expect(status.active_window_count).toBeGreaterThanOrEqual(1);
      });

      const buildQuery = () => {
        const interval = Math.floor(Date.now() / 1000 / 5);
        const payload = `${shiftInfo.student_id}:${windowId}:${interval}`;
        const token = crypto.createHmac('sha256', shiftInfo.secret_key).update(payload).digest('hex').slice(0, 16);
        return `t=v&w=${windowId}&v=${shiftInfo.student_id}&k=${token}`;
      };

      await step('Student confirms through the real attendance confirmation UI', async () => {
        await U.loginAs(page, context, H.ACCOUNTS.student.studentId);
        currentAccount = 'student';
        await H.nav(page, `modules/student/pages/attendance-confirmation?${buildQuery()}`, 1800);
        await U.waitBody(page, 'Volunteer Attendance Check', 12000);
        let body = await U.bodyText(page);
        expect(body).toContain('Volunteer QR');
        expect(body).toContain('Confirm to mark attendance verified by volunteer QR.');
        await U.clickText(page, 'Confirm Attendance');
        await U.waitBody(page, 'Attendance Confirmed', 15000);
        body = await U.bodyText(page);
        expect(body.toLowerCase()).toContain('attendance receipt');
        expect(body).toContain('Verified By');
        expect(body).toContain('Raam');
        expect(body).toContain('Session');
        expect(body).toContain('Window');
      });

      await step('Backend attendance, progress and volunteer scan status reflect the check-in', async () => {
        const progress = await api.get(`/activities/${boot.id}/progress`, 'student');
        const session = (progress.sessions || []).find((s) => s.session_id === boot.session2Id);
        expect(session).toBeTruthy();
        expect((session.windows || []).some((w) => w.window_id === windowId && w.attended)).toBe(true);
        const scans = await api.get(
          `/sessions/${boot.session2Id}/volunteer/scans?window_id=${windowId}`,
          'volunteer',
        );
        expect((scans.scans || []).some((s) => s.student_name === 'Arjun' || s.university_student_id === '202383000002')).toBe(true);
        const status = await api.get(`/sessions/${boot.session2Id}/volunteer/status`, 'volunteer');
        expect(status.is_on_shift).toBe(true);
        expect(status.total_scans).toBeGreaterThanOrEqual(1);
      });

      await step('Volunteer reopens the shift page and sees the check-in in Recent Check-ins', async () => {
        await U.loginAs(page, context, H.ACCOUNTS.volunteer.studentId);
        currentAccount = 'volunteer';
        await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${boot.session2Id}`, 2000);
        await U.waitBody(page, 'Ready to Volunteer?', 12000);
        await U.clickText(page, 'Start Shift');
        await U.waitBody(page, 'Recent Check-ins', 15000);
        await U.waitBody(page, 'Arjun', 12000);
        const feed = U.norm(await page.locator('.feed-section').innerText());
        expect(feed).toContain('Arjun');
        expect(feed).toContain('202383000002');
      });
    } finally {
      if (currentAccount !== 'volunteer') {
        await U.loginAs(page, context, H.ACCOUNTS.volunteer.studentId).catch(() => {});
      }
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
