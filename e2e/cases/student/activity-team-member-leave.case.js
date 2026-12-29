'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-member-leave',
  title: 'Team member leaves the team and sees the ended membership state',
  role: 'none',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team', 'leave'],
  order: 159,
  dependsOn: [],
  description: 'A non-leader member sees Leave team (not Withdraw whole team), confirms leaving, sees You left the team, and the remaining team enters GRACE; leader leave is rejected by the API.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureTeamMemberLeaveActivity();
    await U.loginAs(page, context, '202383000003');

    await step('Non-leader member leaves the team from the panel', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'My team', 12000);
      await U.waitBody(page, fx.team.name, 10000);
      const before = await U.bodyText(page);
      expect(before).toContain('Leave team');
      expect(before).not.toContain('Withdraw whole team');
      await U.clickText(page, 'Leave team');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Leave this team? It may become incomplete and enter a limited grace period.');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBody(page, 'You left the team.', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Previous membership:');
      expect(body).toContain('Register as a team');
      expect(body).not.toContain('My team');
    });

    await step('Backend records member withdrawal and team grace state; leader leave is rejected', async () => {
      const memberMe = await api.get(`/activities/${fx.id}/teams/me`, 'ganesh');
      expect(memberMe.team).toBeNull();
      expect(memberMe.latest_ended?.end_reason).toBe('SELF_WITHDRAWAL');
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      expect(team.status).toBe('GRACE');
      expect(team.member_count).toBe(1);
      expect(team.grace_expires_at).toBeTruthy();

      const leaveAsLeader = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/teams/${fx.team.team_id}/leave`,
        'student',
        { expected_version: team.version },
        { headers: { 'Idempotency-Key': `${F.RUN_TOKEN}-leader-leave` } },
      );
      expect(leaveAsLeader.ok).toBe(false);
      expect(leaveAsLeader.status).toBe(400);
      expect(leaveAsLeader.data?.details?.code).toBe('LEADER_MUST_WITHDRAW_TEAM');
    });
  },
});
