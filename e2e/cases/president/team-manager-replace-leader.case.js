'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/team-ui');

module.exports = defineCase({
  id: 'president.team-manager-replace-leader',
  title: 'President replaces a team leader without removing the old leader',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team', 'admin-action'],
  order: 164,
  dependsOn: [],
  description: 'Team Manage promotes an existing member to leader (old leader stays), records ADMIN_REPLACE_LEADER history, and API rejects a same-leader no-op.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManagerReplaceLeaderActivity();
    const reason = `Audit replace leader ${F.RUN_TOKEN}`;

    await step('Replace leader and verify roster/history', async () => {
      await T.openTeamManager(page, fx.id, fx.team.name);
      await T.chooseTeamAction(page, 'Replace leader');
      await T.chooseMemberField(page, 'Team leader', 'Ganesh');
      await T.fillReason(page, reason);
      await T.submitTeamAction(page);
      await T.waitForTeamUpdated(page);
      const ganeshId = await api.internalStudentId('202383000003');
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      expect(team.status).toBe('CONFIRMED');
      expect(team.leader_student_id).toBe(ganeshId);
      expect(team.member_count).toBe(3);
      expect(team.members.some((member) => member.name === 'Arjun')).toBe(true);
      expect(team.members.some((member) => member.name === 'Ganesh')).toBe(true);
      const events = await F.getTeamEventsForAdmin(fx.id, fx.team.team_id);
      const replaced = (events.events || []).find((event) => event.event_type === 'ADMIN_REPLACE_LEADER');
      expect(replaced).toBeTruthy();
      expect(replaced.reason).toBe(reason);
      await T.openTeamHistory(page);
      const entry = page.locator('.history-entry').filter({ hasText: 'Team leader replaced' }).filter({ hasText: reason }).first();
      await entry.waitFor({ state: 'visible', timeout: 10000 });
    });

    await step('API rejects replacing the leader with the current leader', async () => {
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      const result = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/teams/${fx.team.team_id}/admin-actions`,
        'president',
        {
          action: 'replace_leader',
          leader_student_id: team.leader_student_id,
          reason: 'No-op leader replacement',
          expected_version: team.version,
        },
        { headers: { 'Idempotency-Key': `${F.RUN_TOKEN}-same-leader` } },
      );
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
      expect(result.data?.details?.code).toBe('TEAM_NO_CHANGE');
    });
  },
});
