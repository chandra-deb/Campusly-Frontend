'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.shared-review-individual',
  title: 'Reviewer opens individual registrations in the shared review page',
  role: 'president',
  route: 'modules/shared/pages/activity-registrations',
  tags: ['ui', 'president', 'shared', 'registrations', 'review'],
  order: 49,
  dependsOn: [],
  description: 'Shared review page in president context shows individual registration summary, status tabs, filter and review action.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureRegistrationsFilterActivity();
    await step('Open shared review page for an individual activity', async () => {
      await H.nav(
        page,
        `modules/shared/pages/activity-registrations?context=president&activityId=${fx.id}`,
        2300,
      );
      await U.waitBody(page, 'Registrations', 15000);
      await U.waitBody(page, fx.title, 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('ACTIVITY ROSTER');
      expect(body).toContain('Individual');
      expect(body).toContain('Approval required');
      expect(body).toContain('of 12 seats filled');
      expect(body).toContain('All');
      expect(body).toContain('Registered');
      expect(body).toContain('Pending');
      expect(body).toContain('Waitlist');
      expect(body).toContain('Filter');
      expect(body).toContain('Review pending');
      expect(body).toContain('Ganesh');
      expect(body).toContain('Lakshmi');
    });
  },
});
