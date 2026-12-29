'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-waitlist',
  title: 'Student creates a team that lands on the team waitlist',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team', 'waitlist'],
  order: 156,
  dependsOn: [],
  description: 'When confirmed team places are full, creating a complete team returns WAITLISTED, shows queue #1 and promotion eligibility, and Home My teams shows the queue.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamWaitlistActivity();
    const teamName = `Audit Waitlist ${F.RUN_TOKEN}`;

    await step('Create a team while confirmed places are full', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'Register as a team', 12000);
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
      expect(body).toContain('Team waitlisted');
      expect(body).toContain('Waiting team #1');
      expect(body).toContain('Complete and eligible for a free team place');
      expect(body).toContain('Waitlisted');
    });

    await step('Backend team is WAITLISTED at queue position 1 and Home shows it', async () => {
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      expect(me.team?.name).toBe(teamName);
      expect(me.team?.status).toBe('WAITLISTED');
      expect(me.team?.queue_position).toBe(1);
      expect(me.team?.complete).toBe(true);
      expect(me.team?.promotion_eligible).toBe(true);
      expect(me.team?.member_count).toBe(2);

      await H.nav(page, 'modules/student/pages/home', 2200);
      await U.waitBody(page, 'My teams', 12000);
      await U.waitBody(page, teamName, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Waitlisted');
      expect(body).toContain('Queue #1');
    });
  },
});
