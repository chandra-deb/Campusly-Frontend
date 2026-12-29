'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.attendance-entry-link',
  title: 'Attendance entry link forwards query params to confirmation',
  role: 'student',
  route: 'modules/student/pages/attendance-entry',
  tags: ['ui', 'student', 'attendance', 'public-link'],
  order: 40,
  dependsOn: [],
  description: 'attendance-entry redirects valid query params to attendance-confirmation and shows a clear error when params are missing.',
  run: async ({ page, expect, step }) => {
    await step('Valid query params redirect to confirmation with params preserved', async () => {
      await H.nav(page, 'modules/student/pages/attendance-entry?token=audit-token-123&source=audit', 1800);
      await U.waitBody(page, 'Attendance', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/attendance-confirmation');
      expect(hash).toContain('token=audit-token-123');
      expect(hash).toContain('source=audit');
    });

    await step('Missing params show Unable to process QR link with Open Activities', async () => {
      await H.nav(page, 'modules/student/pages/attendance-entry', 1500);
      await U.waitBody(page, 'Unable to process QR link', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Unable to process QR link');
      expect(body).toContain('Invalid QR link. Missing attendance parameters.');
      expect(body).toContain('Open Activities');
      await U.clickText(page, 'Open Activities');
      await U.waitBody(page, 'Campusly', 12000);
      expect(await H.currentHash(page)).toContain('modules/student/pages/home');
    });
  },
});
