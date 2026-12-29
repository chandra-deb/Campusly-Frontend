'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.view-registrations',
  title: 'President views registrations for an individual activity',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations'],
  order: 89,
  dependsOn: [],
  description: 'Individual registrations manager shows activity summary, capacity, status tabs, list rows and action buttons.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open Registrations for seeded individual activity', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'ACTIVITY ROSTER', 15000);
      await U.waitBody(page, 'Registrations', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('Individual');
      expect(body).toContain('20');
      expect(body).toContain('of 30 seats filled');
      expect(body).toContain('10 seats left');
      expect(body).toContain('All');
      expect(body).toContain('Allocation pending');
      expect(body).toContain('Not selected');
      expect(body).toContain('Registered');
      expect(body).toContain('Waitlist');
      expect(body).toContain('20');
      expect(body).toContain('Filter');
      expect(body).toContain('Export CSV');
      expect(body).toMatch(/AI & Python Bootcamp|20 registrations/);
    });
  },
});
