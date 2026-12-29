'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-detail-view',
  title: 'Student views activity details and schedule',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'detail'],
  order: 17,
  dependsOn: [],
  description: 'Published activity detail renders title/status, role context, Quick Facts, About section and session schedule.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open seeded published/active activity detail', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${boot.id}`, 2200);
      await U.waitBody(page, 'Quick Facts', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('ACTIVE');
      expect(body).toContain('Quick Facts');
      expect(body).toContain('About this Activity');
      expect(body).toContain('Sessions');
      expect(body).toContain('Engineering Hall B201');
      expect(body).toContain('Registered');
    });

    await step('Registration status and session schedule are visible', async () => {
      const body = await U.bodyText(page);
      expect(body).toMatch(/Registration Status/);
      expect(body).toMatch(/Session 1|COMPLETED|Dec 28/);
      expect(body).toContain('Dec 29, 2026');
    });
  },
});
