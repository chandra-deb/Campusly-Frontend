'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-detail-blocked',
  title: 'Blocked student sees the registration block reason',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'blocks', 'error'],
  order: 27,
  dependsOn: ['president.create-block-from-activities'],
  description: 'A blocked student sees the blocked card with reason, contact-president help and disabled registration controls.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureBlockedActivity();
    try {
      await step('Open activity as blocked student', async () => {
        await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
        await U.waitBody(page, "You can't register for this organization's activities right now.", 12000);
        const body = await U.bodyText(page);
        expect(body.toLowerCase()).toContain('reason');
        expect(body).toContain(`Audit block ${F.RUN_TOKEN}`);
        expect(body).toContain("Contact the organization's president");
      });

      await step('Registration CTA is disabled while blocked', async () => {
        const body = await U.bodyText(page);
        expect(body).not.toContain('Register Now');
        expect(body).not.toContain('Join Waitlist');
        expect(body).not.toContain('Apply Now');
      });
    } finally {
      await F.unblockCurrentStudent();
    }
  },
});
