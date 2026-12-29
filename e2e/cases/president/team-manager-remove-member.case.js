'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const T = require('../../lib/team-ui');

module.exports = defineCase({
  id: 'president.team-manager-remove-member',
  title: 'President removes a team member while keeping the team confirmed',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team', 'admin-action'],
  order: 162,
  dependsOn: [],
  description: 'Team Manage removes a selected non-leader with a reason; 3 members become 2 and remain CONFIRMED with ADMIN_REMOVE_MEMBER history.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManagerRemoveActivity();
    const reason = `Audit remove member ${F.RUN_TOKEN}`;

    await step('Remove member with reason and verify roster/history', async () => {
      await T.openTeamManager(page, fx.id, fx.team.name);
      await T.chooseTeamAction(page, 'Remove member');
      await T.chooseMemberField(page, 'Member to remove', 'Ganesh');
      await T.fillReason(page, reason);
      await T.submitTeamAction(page);
      await T.waitForTeamUpdated(page);
      const body = await U.bodyText(page);
      expect(body).toContain('2 / 4 members');
      expect(body).not.toContain('Ganesh');
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      expect(team.status).toBe('CONFIRMED');
      expect(team.member_count).toBe(2);
      expect(team.members.some((member) => member.name === 'Ganesh')).toBe(false);
      const events = await F.getTeamEventsForAdmin(fx.id, fx.team.team_id);
      const removed = (events.events || []).find((event) => event.event_type === 'ADMIN_REMOVE_MEMBER');
      expect(removed).toBeTruthy();
      expect(removed.reason).toBe(reason);
      await T.openTeamHistory(page);
      const entry = page.locator('.history-entry').filter({ hasText: 'Member removed' }).filter({ hasText: reason }).first();
      await entry.waitFor({ state: 'visible', timeout: 10000 });
    });
  },
});
