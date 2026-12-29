'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-promotion',
  title: 'Waitlisted team is promoted when the confirmed team withdraws',
  role: 'none',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team', 'waitlist', 'promotion'],
  order: 158,
  dependsOn: [],
  description: 'Confirmed team leader withdraws the whole team; the first complete waiting team is promoted to CONFIRMED and its leader sees confirmed status.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureTeamPromotionActivity();

    await step('Confirmed team leader withdraws the whole team', async () => {
      await U.loginAs(page, context, '202383000004');
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'My team', 12000);
      await U.waitBody(page, fx.confirmedTeam.name, 10000);
      await U.clickText(page, 'Withdraw whole team');
      expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
      await U.waitBody(page, 'The leader withdrew the whole team.', 15000);
      const withdrawn = await F.getTeamForAdmin(fx.id, fx.confirmedTeam.team_id);
      expect(withdrawn.status).toBe('WITHDRAWN');
      const promoted = await F.getTeamForAdmin(fx.id, fx.waitingTeam.team_id);
      expect(promoted.status).toBe('CONFIRMED');
    });

    await step('Promoted team leader sees the confirmed team state', async () => {
      await U.loginAs(page, context, '202383000002');
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'My team', 12000);
      await U.waitBody(page, fx.waitingTeam.name, 10000);
      await U.waitBody(page, 'Team confirmed', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Your team has a confirmed place.');
      expect(body).toContain('Confirmed');
      expect(body).not.toContain('Team waitlisted');
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      expect(me.team?.status).toBe('CONFIRMED');
      expect(me.team?.queue_position).toBeNull();
      expect(me.team?.promotion_eligible).toBe(false);
    });
  },
});
