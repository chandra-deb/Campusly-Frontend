'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-waitlist-full',
  title: 'Student sees team registration unavailable when the team waitlist is full',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team', 'waitlist', 'error'],
  order: 157,
  dependsOn: [],
  description: 'When confirmed team places and the team waitlist are both full, the panel reports Team registration unavailable and the API rejects a direct team creation with TEAM_WAITLIST_FULL.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamWaitlistFullActivity();
    const teamName = `Audit Full Waitlist ${F.RUN_TOKEN}`;

    await step('UI reports team registration unavailable and hides the create form', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'Team registration unavailable', 12000);
      await U.waitBodyMatch(page, /1\s*\/\s*1 waiting teams/, 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Team registration is not currently available.');
      expect(body).not.toContain('Create team');
      expect(await page.locator('input[placeholder="Give your team a name"], uni-input').filter({ hasText: 'Give your team a name' }).count()).toBe(0);
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      expect(me.team).toBeNull();
      expect(me.can_create_team).toBe(false);
    });

    await step('Direct team creation API is rejected with TEAM_WAITLIST_FULL', async () => {
      const arjun = await api.internalStudentId('202383000002');
      const ganesh = await api.internalStudentId('202383000003');
      const result = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/teams`,
        'student',
        { name: teamName, member_student_ids: [arjun, ganesh] },
        { headers: { 'Idempotency-Key': `${F.RUN_TOKEN}-full-waitlist-create` } },
      );
      expect(result.ok).toBe(false);
      expect(result.status).toBe(409);
      expect(result.data?.details?.code).toBe('TEAM_WAITLIST_FULL');
      const all = await api.get(`/activities/${fx.id}/teams?limit=100`, 'president');
      expect((all.teams || []).some((team) => team.name === teamName)).toBe(false);
    });
  },
});
