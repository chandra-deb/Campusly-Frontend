'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const T = require('../../lib/team-ui');

module.exports = defineCase({
  id: 'president.team-manager-confirm-waiting',
  title: 'President cannot confirm a waiting team when no team place is free',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team', 'admin-action', 'error'],
  order: 165,
  dependsOn: [],
  description: 'A waitlisted team exposes Confirm waiting team, but confirming without a free place reports All team places are occupied and leaves the team WAITLISTED.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManagerConfirmWaitingActivity();
    const reason = `Audit confirm waiting ${F.RUN_TOKEN}`;

    await step('Confirm waiting team is blocked by full capacity', async () => {
      await T.openTeamManager(page, fx.id, fx.waitingTeam.name);
      await T.chooseTeamAction(page, 'Confirm waiting team');
      const bodyBefore = await U.bodyText(page);
      expect(bodyBefore).toContain('A complete roster and a free confirmed team place are required.');
      await T.fillReason(page, reason);
      await T.submitTeamAction(page);
      await U.waitBody(page, 'All team places are occupied.', 15000);
      const team = await F.getTeamForAdmin(fx.id, fx.waitingTeam.team_id);
      expect(team.status).toBe('WAITLISTED');
      expect(team.queue_position).toBe(1);
      const events = await F.getTeamEventsForAdmin(fx.id, fx.waitingTeam.team_id);
      expect((events.events || []).some((event) => event.event_type === 'ADMIN_CONFIRM_TEAM')).toBe(false);
    });
  },
});
