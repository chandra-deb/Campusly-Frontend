'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.shift-manual-attendance',
  title: 'Volunteer manually searches and marks a student',
  role: 'volunteer',
  route: 'modules/volunteer/pages/volunteer-shift',
  tags: ['ui', 'volunteer', 'attendance', 'manual'],
  order: 52,
  dependsOn: [],
  description: 'Manual entry searches a registered student, confirms Mark, records attendance and adds the student to the check-in feed.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Start active shift during open window', async () => {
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
        await U.waitBody(page, 'Recent Check-ins', 10000);
      });

      await step('Search student, select and confirm Mark', async () => {
        const search = page.locator('uni-input.manual-search-input input, .manual-search-input input, input.manual-search-input').first();
        await search.waitFor({ state: 'visible', timeout: 8000 });
        await search.click();
        await search.fill('Sita');
        await U.waitBody(page, 'Sita', 10000);
        const result = page.locator('.manual-result').filter({ hasText: 'Sita' }).first();
        await result.waitFor({ state: 'visible', timeout: 8000 });
        await result.click();
        await U.waitBody(page, 'Mark Attendance?', 8000);
        const modalText = U.norm(await page.locator('.modal-card').first().innerText());
        expect(modalText).toContain('Sita');
        expect(modalText).toContain('202383000012');
        await page.locator('.modal-card button, .modal-card uni-button').filter({ hasText: 'Mark Attendance' }).click();
        await U.waitBodyGone(page, 'Mark Attendance?', 10000);
        await U.sleep(800);
      });

      await step('Check-in feed and backend show the marked student', async () => {
        await U.waitBody(page, 'Recent Check-ins', 8000);
        await U.waitBody(page, 'Sita', 10000);
        const body = await U.bodyText(page);
        expect(body).toContain('Sita');
        expect(body).toContain('202383000012');
        const scans = await api.get(
          `/sessions/${boot.session2Id}/volunteer/scans?window_id=${windowId}`,
          'volunteer',
        );
        const list = scans.scans || scans;
        expect(list.some((s) => s.student_name === 'Sita' || s.university_student_id === '202383000012')).toBe(true);
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
