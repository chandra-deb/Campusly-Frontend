'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-reflections-view',
  title: 'Student views all reflections for an activity',
  role: 'student',
  route: 'modules/writing/pages/activity-reflections',
  tags: ['ui', 'student', 'writing', 'reflections'],
  order: 132,
  dependsOn: [],
  description: 'Activity reflections lists verified-attendance reflections with author/body/interactions, refresh and load-more controls.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    const seed = await F.ensureReflectionSeed();
    await step('Open Activity reflections for bootcamp activity', async () => {
      await H.nav(page, `modules/writing/pages/activity-reflections?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Reflections', 15000);
      await U.waitBody(page, seed.post.body.slice(0, 30), 15000);
      await U.sleep(800);
      const body = await U.bodyText(page);
      expect(body).toContain('Verified attendance reflections. Writing grants no stamps, certificates or attendance credit.');
      expect(body).toContain(seed.post.body.slice(0, 30));
      expect(body).toContain('Ganesh');
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('Refresh reflections');
      expect(body).toMatch(/Write a reflection|No reflections yet/);
      expect(await page.locator('.post-card').count()).toBeGreaterThan(0);
    });
  },
});
