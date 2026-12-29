'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-withdraw-registration',
  title: 'Student withdraws from a registered activity',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'registration', 'withdraw'],
  order: 23,
  dependsOn: [],
  description: 'Withdraw asks for confirmation explaining consequences; success leaves status Previously Withdrawn without re-registration.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWithdrawActivity();
    await step('Open registered activity and tap Withdraw', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2200);
      await U.waitBody(page, 'You have a confirmed registration.', 12000);
      await U.clickText(page, 'Withdraw');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modalText = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modalText).toContain('Confirm Withdrawal');
      expect(modalText).toContain('cannot re-register');
    });

    await step('Confirm withdrawal and verify terminal state', async () => {
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBody(page, 'Previously Withdrawn', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Previously Withdrawn');
      expect(body).not.toContain('Register Now');
      const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
      expect(detail.registration_status.user_state).toBe('PREVIOUSLY_WITHDRAWN');
      expect(detail.registration_status.actions.can_register).toBe(false);
    });
  },
});
