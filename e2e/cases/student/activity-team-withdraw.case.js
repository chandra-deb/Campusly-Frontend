'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-withdraw',
  title: 'Team leader withdraws or a member leaves the team',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team'],
  order: 26,
  dependsOn: [],
  description: 'Withdrawing the whole team asks for confirmation and refreshes to an ended/withdrawn status card.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamWithdrawActivity();
    await step('Open team panel and tap Withdraw whole team', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'My team', 12000);
      await U.waitBody(page, fx.team.name, 10000);
      await U.clickText(page, 'Withdraw whole team');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modalText = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modalText).toContain('Withdraw the whole team');
      await page.locator('.uni-modal__btn_primary').click();
    });

    await step('Team status updates to withdrawn and backend confirms', async () => {
      await U.waitBody(page, 'The leader withdrew the whole team.', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('The leader withdrew the whole team.');
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      const ended = me.team || me.latest_ended;
      expect(ended?.status).toBe('WITHDRAWN');
    });
  },
});
