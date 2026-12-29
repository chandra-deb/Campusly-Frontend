'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.progress-competition-stats',
  title: 'Student views competition platform, ranking and score on progress detail',
  role: 'student',
  route: 'modules/student/pages/progress-detail',
  tags: ['ui', 'student', 'progress', 'competition'],
  order: 39,
  dependsOn: [],
  description: 'Competition progress detail shows Platform, Ranking and Score from the imported result without breaking the journey.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureCompetitionActivity();
    const title = encodeURIComponent(fx.title);
    await step('Open competition progress detail', async () => {
      await H.nav(page, `modules/student/pages/progress-detail?activityId=${fx.id}&title=${title}`, 2300);
      await U.waitBody(page, 'Quest Completion', 12000);
      await U.waitBody(page, 'Platform', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Platform');
      expect(body).toContain('HACKERRANK');
      expect(body).toContain('Ranking');
      expect(body).toContain('#2');
      expect(body).toContain('Score');
      expect(body).toContain('850');
      expect(body).toContain('Session Journey');
      expect(body).toContain('Quest Completion');
    });
  },
});
