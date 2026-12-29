'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.browse-activities',
  title: 'Student browses all activities',
  role: 'student',
  route: 'modules/student/pages/activity-browse',
  tags: ['ui', 'student', 'activities', 'browse'],
  order: 14,
  dependsOn: [],
  description: 'Activity cards show title, type badge, organization, date, registration label, capacity/waitlist and role pills.',
  run: async ({ page, expect, step }) => {
    const instant = await F.ensureInstantActivity();
    const multi = await F.ensureMultiRoleActivity();
    await step('Open Activities and inspect Upcoming cards', async () => {
      await H.nav(page, 'modules/student/pages/activity-browse', 2200);
      await U.waitBody(page, instant.title, 15000);
      const body = await U.bodyText(page);
      expect(body).toContain(instant.title);
      expect(body).toContain('General');
      expect(body).toContain('Computer Engineering Student Society (CESS)');
      expect(body).toContain('View registration details');
      expect(body).toContain('Upcoming');
      expect(body).toContain('Ongoing');
      expect(body).toContain('Past');
    });

    await step('Multi-role activity exposes role pills', async () => {
      await U.waitBody(page, multi.title, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(multi.title);
      expect(body).toMatch(/Audit Participant|Audit Crew/);
    });
  },
});
