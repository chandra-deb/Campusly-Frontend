'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'volunteer.shift-window-states',
  title: 'Volunteer sees upcoming and closed attendance window states',
  role: 'volunteer',
  route: 'modules/volunteer/pages/volunteer-shift',
  tags: ['ui', 'volunteer', 'attendance', 'shift'],
  order: 54,
  dependsOn: [],
  description: 'Volunteer Mode shows Shift Starts Soon for a future window and All Windows Closed once all active windows ended.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const created = [];
    try {
      await step('Upcoming window shows Shift Starts Soon', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        const now = Date.now();
        const win = await F.createWindow(boot.session2Id, {
          is_live: false,
          opens_at: new Date(now + 5 * 60e3).toISOString(),
          closes_at: new Date(now + 10 * 60e3).toISOString(),
          attendance_mode: 'VOLUNTEER',
        });
        created.push(win.id);
        await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${boot.session2Id}`, 2000);
        await U.waitBody(page, 'Ready to Volunteer?', 12000);
        await U.clickText(page, 'Start Shift');
        await U.waitBody(page, 'Shift Starts Soon', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Shift Starts Soon');
        expect(body).toMatch(/Attendance starts in/);
        expect(body).toContain('End Shift');
        await F.deleteWindow(win.id);
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
      });

      await step('Closed windows show All Windows Closed with End Shift guidance', async () => {
        const nearNow = Date.now();
        // Start a short upcoming window, then let it expire while on shift.
        const win2 = await F.createWindow(boot.session2Id, {
          is_live: false,
          opens_at: new Date(nearNow + 8e3).toISOString(),
          closes_at: new Date(nearNow + 12e3).toISOString(),
          attendance_mode: 'VOLUNTEER',
        });
        created.push(win2.id);
        await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${boot.session2Id}`, 1200);
        await U.waitBody(page, 'Ready to Volunteer?', 12000);
        await U.clickText(page, 'Start Shift');
        await U.waitBody(page, 'Shift Starts Soon', 15000);
        await U.waitBody(page, 'All Windows Closed', 20000);
        const body = await U.bodyText(page);
        expect(body).toContain('All Windows Closed');
        expect(body).toContain('All attendance windows for this session have ended. You can end your shift now.');
        expect(body).toContain('End Shift');
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      for (const id of created) await F.deleteWindow(id);
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
