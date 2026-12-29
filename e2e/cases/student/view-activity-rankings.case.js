'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.view-activity-rankings',
  title: 'Student views and searches the competition leaderboard',
  role: 'student',
  route: 'modules/student/pages/activity-rankings',
  tags: ['ui', 'student', 'activities', 'rankings', 'competition'],
  order: 35,
  dependsOn: [],
  description: 'Leaderboard shows ranked rows with handles/departments/scores/time, participant count and working search.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureCompetitionActivity();
    const title = encodeURIComponent(fx.title);
    await step('Open leaderboard and inspect ranked rows', async () => {
      await H.nav(page, `modules/student/pages/activity-rankings?id=${fx.id}&title=${title}`, 2300);
      await U.waitBody(page, '3 Participants', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(fx.title);
      expect(body).toContain('HACKERRANK');
      expect(body).toContain('#1');
      expect(body).toContain('Ganesh');
      expect(body).toContain('@tourist');
      expect(body).toContain('980');
      expect(body).toContain('#2');
      expect(body).toContain('Arjun');
      expect(body).toContain('@Petr');
      expect(body).toContain('850');
      expect(body).toContain('CST');
      expect(body).toContain('110m');
    });

    await step('Search narrows by name, handle and department; unknown query shows empty state', async () => {
      const search = page.locator('input').first();
      await search.click();
      await search.fill('Arjun');
      await U.sleep(600);
      let body = await U.bodyText(page);
      expect(body).toContain('Arjun');
      expect(body).not.toContain('Lakshmi');
      await search.fill('tourist');
      await U.sleep(600);
      body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).not.toContain('Arjun');
      await search.fill('AI');
      await U.sleep(600);
      body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      await search.fill('NoSuchStudent');
      await U.sleep(600);
      body = await U.bodyText(page);
      expect(body).toContain('No participants found matching your search.');
    });

    await step('Backend leaderboard matches imported results', async () => {
      const lb = await api.get(`/competitions/activities/${fx.id}/results`, 'student');
      expect(lb.total_participants).toBe(3);
      expect(lb.results.map((r) => r.rank)).toEqual([1, 2, 3]);
    });
  },
});
