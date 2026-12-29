'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const T = require('../../lib/team-ui');

module.exports = defineCase({
  id: 'president.team-manager-remove-under-minimum',
  title: 'President removes a member with the cancel-if-below-minimum policy',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team', 'admin-action'],
  order: 163,
  dependsOn: [],
  description: 'Removing a member from a minimum-size team with the cancel policy ends the team as CANCELLED and records an override history reason.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManagerUnderMinimumActivity();
    const reason = `Audit under minimum ${F.RUN_TOKEN}`;

    await step('Remove member choosing Cancel the team if below minimum', async () => {
      await T.openTeamManager(page, fx.id, fx.team.name);
      await T.chooseTeamAction(page, 'Remove member');
      await T.chooseMemberField(page, 'Member to remove', 'Ganesh');
      await T.chooseMinimumPolicy(page, 'Cancel the team if below minimum');
      await T.fillReason(page, reason);
      await T.submitTeamAction(page);
      await T.waitForTeamUpdated(page);
      await U.waitBody(page, 'Cancelled', 12000);
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      expect(team.status).toBe('CANCELLED');
      expect(team.member_count).toBe(0);
      expect(team.end_reason).toBe('ADMINISTRATIVE_REMOVAL');
      const events = await F.getTeamEventsForAdmin(fx.id, fx.team.team_id);
      const removed = (events.events || []).find((event) => event.event_type === 'ADMIN_REMOVE_MEMBER');
      expect(removed).toBeTruthy();
      expect(removed.reason).toBe(reason);
      expect(removed.is_administrative_override).toBe(true);
      await T.openTeamHistory(page);
      const entry = page.locator('.history-entry').filter({ hasText: 'Member removed' }).filter({ hasText: reason }).first();
      await entry.waitFor({ state: 'visible', timeout: 10000 });
      expect(await entry.innerText()).toMatch(/override/i);
    });
  },
});
