'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.special-check-unavailable',
  title: 'Student sees Special Check unavailable when no window is open',
  role: 'student',
  route: 'modules/student/pages/special-check-qr',
  tags: ['ui', 'student', 'special-check', 'error'],
  order: 48,
  dependsOn: [],
  description: 'Closed Special Check window shows Unavailable with Ask the president to open Special Check and Try again.',
  run: async ({ page, expect, step }) => {
    const fx = await F.createPublishedActivity({
      key: 'specialUnavailable',
      label: `Special Check Unavailable ${Date.now()}`,
      maxParticipants: 5,
    });
    await F.register('student', fx.id);
    await step('Open Special Check for activity with no open window', async () => {
      await H.nav(page, `modules/student/pages/special-check-qr?activityId=${fx.id}`, 2200);
      await U.waitBody(page, 'Special Check Unavailable', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Special Check Unavailable');
      expect(body).toContain('Ask the president to open Special Check');
      expect(body).toContain('Try again');
    });
  },
});
