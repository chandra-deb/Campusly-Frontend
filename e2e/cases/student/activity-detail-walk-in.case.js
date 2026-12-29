'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-detail-walk-in',
  title: 'Student sees walk-in check-in guidance',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'walkin'],
  order: 28,
  dependsOn: [],
  description: 'Walk-in activity shows the Walk-in Check-In card with no-advance-registration copy and next eligible session details.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWalkInActivity();
    await step('Open published walk-in activity detail', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'Walk-in Check-In', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Walk-in Check-In');
      expect(body).toContain('No advance registration needed');
      expect(body.toLowerCase()).toContain('next eligible session');
      expect(body).toContain('Audit Atrium');
      expect(body).toMatch(/Dec 29|Dec 30/);
      expect(body).not.toContain('Register Now');
    });
  },
});
