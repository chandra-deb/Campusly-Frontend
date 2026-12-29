'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.end-shift-summary',
  title: 'Volunteer ends a shift and views the summary',
  role: 'volunteer',
  route: 'modules/volunteer/pages/volunteer-shift',
  tags: ['ui', 'volunteer', 'attendance', 'shift'],
  order: 53,
  dependsOn: [],
  description: 'End Shift requires confirmation, shows shift duration/scans summary, and Done exits the active shift.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Start active shift', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'VOLUNTEER',
        });
        windowId = win.id;
        await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${boot.session2Id}`, 2000);
        await U.waitBody(page, 'Ready to Volunteer?', 12000);
        await U.clickText(page, 'Start Shift');
        await U.waitBody(page, 'End Shift', 15000);
      });

      await step('End Shift confirms then shows summary with Done', async () => {
        await U.clickText(page, 'End Shift');
        await U.waitBody(page, 'End Shift?', 8000);
        const confirmCard = page.locator('.modal-card').filter({ hasText: 'End Shift?' }).first();
        await confirmCard.locator('button, uni-button').filter({ hasText: 'End Shift' }).click();
        await U.waitBody(page, 'Shift Complete', 15000);
        const summary = U.norm(await page.locator('.modal-card').first().innerText());
        expect(summary).toContain('Shift Complete');
        expect(summary).toMatch(/\d+ check-ins? · \d+ minutes?/);
        await U.clickText(page, 'Done');
        await U.waitBody(page, 'Ready to Volunteer?', 12000);
        const volunteers = await api.get(`/sessions/${boot.session2Id}/volunteers`, 'president');
        const raam = volunteers.volunteers.find((v) => v.name === 'Raam');
        expect(raam?.is_on_shift).toBe(false);
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
