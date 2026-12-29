'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-join-waitlist',
  title: 'Student joins and leaves a full activity waitlist',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'waitlist'],
  order: 22,
  dependsOn: [],
  description: 'A full activity offers Join Waitlist; joining shows waitlist status and leaving requires confirmation.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWaitlistActivity();
    await step('Open full activity with waitlist enabled', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2200);
      await U.waitBody(page, fx.title, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Capacity Full');
      expect(body).toContain('Join Waitlist');
    });

    const issues = [];
    await step('Join waitlist and verify position/status', async () => {
      await U.clickText(page, 'Join Waitlist');
      await U.waitBody(page, 'Waitlisted', 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/You are #\d+ on the waitlist/);
      if (!body.includes('Leave Waitlist')) {
        issues.push('Leave Waitlist action was not available immediately after joining');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await U.waitBody(page, 'Leave Waitlist', 12000);
      }
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('WAITLISTED');
      expect(detail.registration_status.waitlist_position).toBeGreaterThan(0);
    });

    await step('Leave waitlist with confirmation', async () => {
      await U.clickText(page, 'Leave Waitlist');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modalText = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modalText).toContain('Leave Waitlist');
      expect(modalText).toContain('lose your position');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBodyGone(page, 'Leave Waitlist', 8000);
      await U.sleep(800);
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).not.toBe('WAITLISTED');
      const regs = await api.get('/me/registrations', 'student');
      expect((regs.waitlist_entries || []).some((e) => e.activity_id === fx.id && e.status === 'WAITING')).toBe(false);
    });
    expect(issues).toEqual([]);
  },
});
