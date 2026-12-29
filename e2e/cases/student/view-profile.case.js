'use strict';

const { defineCase } = require('../../lib/define-case');

module.exports = defineCase({
  id: 'student.view-profile',
  title: 'Student views their profile details',
  role: 'student',
  route: 'modules/student/pages/me',
  tags: ['ui', 'student', 'profile'],
  order: 4,
  description: 'The Me tab shows the signed-in student identity, student ID, department and academic year.',
  run: async ({ page, nav, expect, step }) => {
    await step('Open the Me profile page', async () => {
      await nav(page, 'modules/student/pages/me', 1800);
      await expect(page).toHaveURL(/modules\/student\/pages\/me/);
    });

    await step('Profile shows the seeded student identity and department', async () => {
      const body = page.locator('body');
      await expect(body).toContainText('STUDENT PROFILE');
      await expect(body).toContainText('Arjun');
      await expect(body).toContainText('202383000002');
      await expect(body).toContainText('CST');
      await expect(body).toContainText('Year 3');
    });
  },
});
