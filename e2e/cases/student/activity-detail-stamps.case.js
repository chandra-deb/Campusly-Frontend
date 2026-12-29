'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-detail-stamps',
  title: 'Student views rewards and stamp rules on an activity',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'progress'],
  order: 31,
  dependsOn: [],
  description: 'Configured stamp rules are listed under Rewards & Stamps with names and descriptions.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureStampsActivity();
    await step('Open activity with configured stamp rules', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'Rewards & Stamps', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Rewards & Stamps');
      expect(body).toContain('Perfect Attendance');
      expect(body).toContain('Attend every session to earn the Perfect Attendance stamp.');
    });
  },
});
