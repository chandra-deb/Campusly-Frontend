'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-register',
  title: 'Student creates a team registration',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team'],
  order: 24,
  dependsOn: [],
  description: 'Team panel validates member minimums, creates a team with selected eligible members and shows My team roster/status.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamActivity('teamRegister', 'Team Register Event');
    const teamName = `Audit Team ${F.RUN_TOKEN}`;
    await step('Open team activity and inspect team panel', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'TEAM REGISTRATION', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Register as a team');
      expect(body).toContain('2–4 members, including the leader');
      expect(body).toContain('confirmed teams');
    });

    await step('Create team with a searched eligible member', async () => {
      await U.fillPlaceholder(page, 'Give your team a name', teamName);
      await U.fillPlaceholder(page, 'Search name or student ID', 'Ganesh');
      await U.waitBody(page, 'Ganesh', 10000);
      const candidate = page.locator('[role="button"][aria-label="Select Ganesh"]').first();
      await candidate.waitFor({ state: 'visible', timeout: 8000 });
      await candidate.click();
      await U.waitBody(page, 'Selected · 1', 6000);
      await U.clickText(page, 'Create team');
      expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
      await U.waitBody(page, 'My team', 15000);
      await U.waitBody(page, teamName, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(teamName);
      expect(body).toContain('Confirmed');
      expect(body).toContain('Members · 2/4');
      expect(body).toContain('Ganesh');
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      expect(me.team?.name).toBe(teamName);
      expect(me.team?.status).toBe('CONFIRMED');
      expect(me.team?.member_count).toBe(2);
    });
  },
});
