'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.start-attendance-shift',
  title: 'Volunteer starts an attendance shift and shows the QR',
  role: 'volunteer',
  route: 'modules/volunteer/pages/volunteer-shift',
  tags: ['ui', 'volunteer', 'attendance', 'shift', 'qr'],
  order: 51,
  dependsOn: [],
  description: 'Starting a shift for an eligible session activates rotating attendance QR, countdown, scan feed and end-shift controls.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    let started = false;
    try {
      await step('Assign volunteer and prepare live attendance window', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'VOLUNTEER',
        });
        windowId = win.id;
      });

      await step('Open Volunteer Mode and tap Start Shift', async () => {
        await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${boot.session2Id}`, 2000);
        await U.waitBody(page, 'Ready to Volunteer?', 12000);
        await U.clickText(page, 'Start Shift');
        started = true;
        await U.waitBody(page, 'End Shift', 15000);
        await U.waitBody(page, 'AI & Python Bootcamp', 10000);
        const body = await U.bodyText(page);
        expect(body).toContain('Session 2');
        expect(body).toMatch(/Window \d+ · Active now/);
        expect(body).toMatch(/Closes in|Open ended/);
        expect(body).toContain('Recent Check-ins');
        expect(body).toContain('No check-ins yet');
        const cells = await page.locator('.qr-cell').count();
        expect(cells).toBeGreaterThan(20);
        const volunteers = await api.get(`/sessions/${boot.session2Id}/volunteers`, 'president');
        expect(volunteers.volunteers.some((v) => v.name === 'Raam' && v.is_on_shift)).toBe(true);
      });
    } finally {
      if (started || windowId) await F.endVolunteerShift(boot.session2Id).catch(() => {});
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
