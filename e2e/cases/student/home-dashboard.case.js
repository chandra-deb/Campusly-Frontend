'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.home-dashboard',
  title: 'Student lands on the Home dashboard',
  role: 'student',
  route: 'modules/student/pages/home',
  tags: ['ui', 'student', 'home'],
  order: 9,
  dependsOn: [],
  description: 'Home renders the Campusly header, active/upcoming activity strip, My teams, Campus voices feed and bottom tabs.',
  run: async ({ page, expect, step }) => {
    const instant = await F.ensureInstantActivity();
    const teamFx = await F.ensureTeamManageActivity();
    await step('Open Home and inspect its main sections', async () => {
      await H.nav(page, 'modules/student/pages/home', 2200);
      await U.waitBody(page, 'Campus voices', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Campusly');
      expect(body).toContain('Upcoming & ongoing');
      expect(body).toContain(instant.title);
      expect(body).toContain('My teams');
      expect(body).toContain(teamFx.team ? teamFx.team.name : 'Audit Squad');
      expect(body).toContain('Campus voices');
      expect(body).toContain('Home');
      expect(body).toContain('Activities');
      expect(body).toContain('Progress');
      expect(body).toContain('Me');
    });
  },
});
