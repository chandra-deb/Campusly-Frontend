'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.find-student',
  title: 'President searches for a student by name or ID',
  role: 'president',
  route: 'modules/president/pages/president-student-lookup',
  tags: ['ui', 'president', 'lookup'],
  order: 85,
  dependsOn: [],
  description: 'Find a student lists matches and selecting one shows identity, current registrations and attendance progress.',
  run: async ({ page, expect, step }) => {
    await step('Search for Arjun and open result', async () => {
      await H.nav(page, 'modules/president/pages/president-student-lookup', 2000);
      await U.waitBody(page, 'Find a student', 12000);
      await U.fillPlaceholder(page, 'Name or university student ID', 'Arjun');
      await U.waitBody(page, '202383000002', 12000);
      // A single result is selected automatically; click explicitly only when a list is shown.
      await U.sleep(800);
      const result = page.locator('.student-card').filter({ hasText: 'Arjun' }).first();
      if (await result.count()) await result.click();
      await U.waitBody(page, 'Current registrations', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Arjun');
      expect(body).toContain('202383000002');
      expect(body).toContain('CST');
      expect(body).toContain('Current registrations');
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('Attendance progress');
      expect(body).toMatch(/\d+ \/ \d+/);
      expect(body).toContain('Block this student');
    });
  },
});
