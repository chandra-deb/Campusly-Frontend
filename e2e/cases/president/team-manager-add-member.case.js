'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const T = require('../../lib/team-ui');

module.exports = defineCase({
  id: 'president.team-manager-add-member',
  title: 'President adds a member to a team with a required reason',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team', 'admin-action'],
  order: 161,
  dependsOn: [],
  description: 'Team Manage requires a reason and a selected eligible candidate before Add members; saving updates roster/status and saves ADMIN_ADD_MEMBER history.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManagerAddActivity();
    const reason = `Audit add member ${F.RUN_TOKEN}`;

    await step('Add member validates selection/reason and saves with history', async () => {
      await T.openTeamManager(page, fx.id, fx.team.name);
      await T.waitForSubmitState(page, true);
      await T.searchCandidate(page, 'Sita');
      await T.waitForSubmitState(page, true);
      await T.fillReason(page, reason);
      await T.waitForSubmitState(page, false);
      await T.submitTeamAction(page);
      await T.waitForTeamUpdated(page);
      const body = await U.bodyText(page);
      expect(body).toContain('Sita');
      expect(body).toContain('4 / 4 members');
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      expect(team.status).toBe('CONFIRMED');
      expect(team.member_count).toBe(4);
      expect(team.members.some((member) => member.name === 'Sita')).toBe(true);
      const events = await F.getTeamEventsForAdmin(fx.id, fx.team.team_id);
      const added = (events.events || []).find((event) => event.event_type === 'ADMIN_ADD_MEMBER');
      expect(added).toBeTruthy();
      expect(added.reason).toBe(reason);
      await T.openTeamHistory(page);
      const entry = page.locator('.history-entry').filter({ hasText: 'Member added' }).filter({ hasText: reason }).first();
      await entry.waitFor({ state: 'visible', timeout: 10000 });
      expect(await entry.innerText()).toContain('4 students affected');
    });
  },
});
