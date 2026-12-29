'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.open-progress-detail',
  title: 'Student opens progress detail from a progress card',
  role: 'student',
  route: 'modules/student/pages/progress-list',
  tags: ['ui', 'student', 'progress', 'navigation'],
  order: 37,
  dependsOn: [],
  description: 'Open Progress on a progress card navigates to progress-detail with activityId and encoded title and matching journey.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open My Progress and tap Open Progress', async () => {
      await H.nav(page, 'modules/student/pages/progress-list', 2000);
      await U.waitBody(page, 'AI & Python Bootcamp', 12000);
      const card = page.locator('.progress-card').filter({ hasText: 'AI & Python Bootcamp' }).first();
      await card.locator('uni-button, button').filter({ hasText: 'Open Progress' }).first().click();
      await U.waitBody(page, 'Quest timeline', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/progress-detail');
      const query = new URLSearchParams(hash.split('?')[1] || '');
      expect(Number(query.get('activityId'))).toBe(boot.id);
      expect(decodeURIComponent(query.get('title'))).toBe('AI & Python Bootcamp');
      await expect(page.locator('body')).toContainText('AI & Python Bootcamp');
      const progress = await api.get(`/activities/${boot.id}/progress`, 'student');
      expect(progress.activity_title).toBe('AI & Python Bootcamp');
      expect(progress.summary.total_sessions).toBeGreaterThanOrEqual(2);
    });
  },
});
