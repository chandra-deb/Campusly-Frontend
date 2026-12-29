'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.special-check-recognized',
  title: 'Student sees the Special recognition state after being marked',
  role: 'student',
  route: 'modules/student/pages/special-check-qr',
  tags: ['ui', 'student', 'special-check', 'qr'],
  order: 47,
  dependsOn: ['volunteer.special-check-manual-mark'],
  description: 'After being marked special, the page shows You are recognized as Special with activity title, progress and home actions.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Mark Arjun special and open Special Check', async () => {
      await F.bulkMarkSpecial(boot.id, ['202383000002']);
      await H.nav(page, `modules/student/pages/special-check-qr?activityId=${boot.id}`, 2200);
      await U.waitBody(page, 'You are recognized as Special!', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('You are recognized as Special!');
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('View my progress');
      expect(body).toContain('Go home');
    });

    await step('View my progress action navigates to progress detail', async () => {
      await U.clickText(page, 'View my progress');
      await U.waitBody(page, 'Quest timeline', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/progress-detail');
      expect(hash).toContain(`activityId=${boot.id}`);
    });
  },
});
