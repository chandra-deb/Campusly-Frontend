'use strict';
const crypto = require('crypto');
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.attendance-confirm-volunteer',
  title: 'Student confirms volunteer-verified attendance',
  role: 'student',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'confirmation', 'volunteer'],
  order: 42,
  dependsOn: [],
  description: 'Volunteer QR link shows volunteer flow, confirms with volunteer receipt, and repeat windows show already-recorded state.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    let volunteerStarted = false;
    try {
      let win;
      let shift;
      await step('Prepare live volunteer window and start volunteer shift', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'VOLUNTEER',
        });
        windowId = win.id;
        shift = await F.startVolunteerShift(boot.session2Id);
        volunteerStarted = true;
      });

      const buildLinkQuery = () => {
        const interval = Math.floor(Date.now() / 1000 / 5);
        const payload = `${shift.student_id}:${windowId}:${interval}`;
        const token = crypto.createHmac('sha256', shift.secret_key).update(payload).digest('hex').slice(0, 16);
        return `t=v&w=${windowId}&v=${shift.student_id}&k=${token}`;
      };

      await step('Open volunteer attendance confirmation and confirm', async () => {
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?${buildLinkQuery()}`,
          1800,
        );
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

      await step('Reopening the same volunteer window shows already-recorded state', async () => {
        await H.nav(
          page,
          `modules/student/pages/attendance-confirmation?${buildLinkQuery()}`,
          1800,
        );
        await U.waitBody(page, 'Confirm Attendance', 10000).catch(() => {});
        // A fresh link still shows ready; confirming again resolves to already marked.
        if ((await U.bodyText(page)).includes('Confirm Attendance')) {
          await U.clickText(page, 'Confirm Attendance');
        }
        await U.waitBody(page, 'Attendance Already Marked', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Attendance Already Marked');
        expect(body).toContain('Attendance was already marked for this window.');
      });
    } finally {
      if (volunteerStarted) await F.endVolunteerShift(boot.session2Id).catch(() => {});
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
