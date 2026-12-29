'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/team-ui');

module.exports = defineCase({
  id: 'president.team-manager-reason-validation',
  title: 'Team Manage requires a nonblank reason before and after submission',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team', 'validation'],
  order: 167,
  dependsOn: [],
  description: 'Submit stays disabled until a candidate and nonblank reason are entered; backend rejects blank reasons without mutating team status.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManagerReasonActivity();

    await step('UI disables submit for empty and whitespace reasons', async () => {
      await T.openTeamManager(page, fx.id, fx.team.name);
      await T.searchCandidate(page, 'Sita');
      await T.waitForSubmitState(page, true);
      await T.fillReason(page, '   ');
      await U.sleep(150);
      await T.waitForSubmitState(page, true);
      await T.fillReason(page, `Audit reason validation ${F.RUN_TOKEN}`);
      await T.waitForSubmitState(page, false);
      expect(await U.bodyText(page)).toContain('Required. Saved in the team history.');
    });

    await step('Backend rejects a blank reason and leaves the team unchanged', async () => {
      const team = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      const beforeEvents = await F.getTeamEventsForAdmin(fx.id, fx.team.team_id);
      const result = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/teams/${fx.team.team_id}/admin-actions`,
        'president',
        {
          action: 'cancel_team',
          reason: '   ',
          expected_version: team.version,
        },
        { headers: { 'Idempotency-Key': `${F.RUN_TOKEN}-blank-reason` } },
      );
      expect(result.ok).toBe(false);
      expect([400, 422]).toContain(result.status);
      const after = await F.getTeamForAdmin(fx.id, fx.team.team_id);
      expect(after.status).toBe('CONFIRMED');
      expect(after.version).toBe(team.version);
      const afterEvents = await F.getTeamEventsForAdmin(fx.id, fx.team.team_id);
      expect((afterEvents.events || []).length).toBe((beforeEvents.events || []).length);
    });
  },
});
