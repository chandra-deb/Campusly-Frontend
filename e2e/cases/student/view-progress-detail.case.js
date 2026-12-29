'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.view-progress-detail',
  title: 'Student views progress detail with quest stats and session journey',
  role: 'student',
  route: 'modules/student/pages/progress-detail',
  tags: ['ui', 'student', 'progress', 'detail'],
  order: 38,
  dependsOn: [],
  description: 'Progress detail shows quest completion, sessions/windows/rate stats, live verification identity and per-session journey.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const title = encodeURIComponent('AI & Python Bootcamp');
    await step('Open progress detail for the seeded registered activity', async () => {
      await H.nav(page, `modules/student/pages/progress-detail?activityId=${boot.id}&title=${title}`, 2300);
      await U.waitBody(page, 'Quest Completion', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('Quest Completion');
      expect(body).toContain('Sessions');
      expect(body).toContain('Windows');
      expect(body).toContain('Rate');
      expect(body).toMatch(/\d+%/);
      expect(body).toContain('LIVE VERIFICATION');
      expect(body).toContain('Arjun');
      expect(body).toContain('202383000002');
      expect(body).toContain('Session Journey');
      expect(body).toContain('Session 1');
      expect(body).toContain('Session 2');
      expect(body).toMatch(/Attended|Active Now|Upcoming/);
    });
  },
});
