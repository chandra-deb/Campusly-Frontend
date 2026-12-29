'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.special-check-view-marked',
  title: 'President views marked special students',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check'],
  order: 107,
  dependsOn: [],
  description: 'Special students tab lists marked students with name, university ID, department, marked time and method.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open Special students tab', async () => {
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Special Check', 15000);
      await U.clickText(page, 'Special students');
      await U.waitBody(page, '202383000002', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Arjun');
      expect(body).toContain('202383000002');
      expect(body).toContain('CST');
      expect(body).toContain('Sita');
      expect(body).toContain('MANUAL');
      expect(body).toMatch(/\d{1,2}:\d{2}/);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Vishnu');
    });
  },
});
