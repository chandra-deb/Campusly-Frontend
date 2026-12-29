'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.shift-manual-walk-in-duplicate',
  title: 'Volunteer manual mark handles walk-in candidate role label and duplicate',
  role: 'volunteer',
  route: 'modules/volunteer/pages/volunteer-shift',
  tags: ['ui', 'volunteer', 'attendance', 'manual', 'walk-in', 'duplicate'],
  order: 182,
  dependsOn: [],
  description: 'A walk-in candidate shows its role/registration label, manual mark creates the walk-in registration and feed row with role label, and repeating the mark shows Already marked without a second scan.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureAttendanceWalkInActivity();
    let windowId = null;
    try {
      await F.assignVolunteer(fx.sessionId, '202383000008');
      await F.endVolunteerShift(fx.sessionId).catch(() => {});
      await F.deleteAllSessionWindows(fx.sessionId);
      const win = await F.createWindow(fx.sessionId, {
        is_live: true,
        duration_minutes: 30,
        attendance_mode: 'VOLUNTEER',
      });
      windowId = win.id;
      await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${fx.sessionId}`, 2000);
      await U.waitBody(page, 'Ready to Volunteer?', 12000);
      await U.clickText(page, 'Start Shift');
      await U.waitBody(page, 'Recent Check-ins', 15000);
      const input = A.manualSearchInput(page);
      await input.waitFor({ state: 'visible', timeout: 10000 });

      await step('Walk-in candidate displays its role label and marks with walk-in role feedback', async () => {
        await input.click();
        await input.fill('Arjun');
        await U.waitBody(page, 'Walk-in · Audit Walker', 10000);
        const result = page.locator('.manual-result').filter({ hasText: 'Arjun' }).first();
        const resultText = U.norm(await result.innerText());
        expect(resultText).toContain('Arjun');
        expect(resultText).toContain('202383000002');
        expect(resultText).toContain('Walk-in · Audit Walker');
        await result.click();
        await U.waitBody(page, 'Mark Attendance?', 8000);
        const modalText = U.norm(await page.locator('.modal-card').first().innerText());
        expect(modalText).toContain('Arjun (202383000002)');
        expect(modalText).toContain('Walk-in · Audit Walker');
        await page.locator('.modal-card button, .modal-card uni-button').filter({ hasText: 'Mark Attendance' }).click();
        await U.waitBodyGone(page, 'Mark Attendance?', 10000);
        await A.waitForCondition(
          async () => {
            const feed = await page.locator('.feed-section').innerText().catch(() => '');
            return feed.includes('Arjun') && feed.includes('Checked in · Audit Walker');
          },
          10000,
          250,
          'walk-in check-in feed row',
        );
        const regs = await api.get(`/activities/${fx.id}/registrations`, 'president');
        expect((regs.registrations || []).some((r) => r.student_university_id === '202383000002' && r.status === 'REGISTERED')).toBe(true);
        const progress = await api.get(`/activities/${fx.id}/progress`, 'student');
        const session = (progress.sessions || []).find((s) => s.session_id === fx.sessionId);
        expect((session.windows || []).some((w) => w.window_id === windowId && w.attended)).toBe(true);
        const scans = await api.get(`/sessions/${fx.sessionId}/volunteer/scans?window_id=${windowId}`, 'volunteer');
        const scan = (scans.scans || []).find((s) => s.university_student_id === '202383000002');
        expect(scan).toBeTruthy();
        expect(scan.role_label).toBe('Audit Walker');
        expect(scan.matched_activity_id).toBe(fx.id);
      });

      await step('Repeating the manual mark shows Already marked with no second scan', async () => {
        await U.sleep(400);
        await input.click();
        await input.fill('Arjun');
        await U.waitBody(page, 'Audit Walker', 10000);
        const result = page.locator('.manual-result').filter({ hasText: 'Arjun' }).first();
        await result.waitFor({ state: 'visible', timeout: 8000 });
        await result.click();
        await U.waitBody(page, 'Mark Attendance?', 8000);
        const modal = page.locator('.modal-card').first();
        await modal.locator('button, uni-button').filter({ hasText: 'Mark Attendance' }).click();
        await U.waitBody(page, 'Already marked at', 10000);
        const modalText = U.norm(await modal.innerText());
        expect(modalText).toContain('Arjun (202383000002)');
        expect(modalText).toContain('Already marked at');
        expect(await modal.locator('button, uni-button').filter({ hasText: 'Mark Attendance' }).count()).toBe(0);
        await modal.locator('button, uni-button').filter({ hasText: 'Close' }).click();
        await U.waitBodyGone(page, 'Mark Attendance?', 10000);
        const scans = await api.get(`/sessions/${fx.sessionId}/volunteer/scans?window_id=${windowId}`, 'volunteer');
        expect(scans.total_count).toBe(1);
        const stats = await api.get(`/attendance/activities/${fx.id}/windows/${windowId}/stats`, 'president');
        expect(stats.total_scanned).toBe(1);
      });
    } finally {
      await F.endVolunteerShift(fx.sessionId).catch(() => {});
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(fx.sessionId, '202383000008').catch(() => {});
    }
  },
});
