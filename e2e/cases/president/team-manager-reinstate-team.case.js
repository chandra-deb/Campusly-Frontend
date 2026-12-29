'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/team-ui');

module.exports = defineCase({
  id: 'president.team-manager-reinstate-team',
  title: 'President reinstates a cancelled team with a new complete roster',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team', 'admin-action'],
  order: 166,
  dependsOn: [],
  description: 'Cancelled team Manage offers Reinstate team; selecting two candidates and a leader restores CONFIRMED status, records ADMIN_REINSTATE_TEAM history and reason.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManagerReinstateActivity();
    const reason = `Audit reinstate team ${F.RUN_TOKEN}`;

    await step('Reinstate with a new roster and leader', async () => {
      await T.openTeamManager(page, fx.id, fx.team.name);
      await U.waitBody(page, 'Reinstate team', 10000);
      await T.searchCandidate(page, 'Sita');
      await T.searchCandidate(page, 'Vishnu');
      await U.waitBody(page, 'Selected · 2', 6000);
      await T.chooseMemberField(page, 'Team leader', 'Sita');
      await T.fillReason(page, reason);
      await T.submitTeamAction(page);
      await T.waitForTeamUpdated(page);
      const sitaId = await api.internalStudentId('202383000012');
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      expect(team.status).toBe('CONFIRMED');
      expect(team.leader_student_id).toBe(sitaId);
      expect(team.member_count).toBe(2);
      expect(team.members.map((member) => member.name).sort()).toEqual(['Sita', 'Vishnu']);
      const events = await F.getTeamEventsForAdmin(fx.id, fx.team.team_id);
      const reinstated = (events.events || []).find((event) => event.event_type === 'ADMIN_REINSTATE_TEAM');
      expect(reinstated).toBeTruthy();
      expect(reinstated.reason).toBe(reason);
      await T.openTeamHistory(page);
      const entry = page.locator('.history-entry').filter({ hasText: 'Team reinstated' }).filter({ hasText: reason }).first();
      await entry.waitFor({ state: 'visible', timeout: 10000 });
    });
  },
});
