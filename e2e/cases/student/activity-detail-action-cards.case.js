'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-detail-action-cards',
  title: 'Student opens participants, rankings, progress and special check from detail',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'navigation'],
  order: 30,
  dependsOn: [],
  description: 'Participant, rankings, progress and special check cards each navigate to their dedicated routes with activity context.',
  run: async ({ page, expect, step }) => {
    const comp = await F.ensureCompetitionActivity();
    const boot = await F.ensureBootcamp();
    await step('Participants card opens participants route', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${comp.id}`, 2300);
      await U.waitBody(page, 'Who’s Joining', 12000);
      await U.clickText(page, 'Who’s Joining');
      await U.waitBody(page, 'Participants', 12000);
      let hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/activity-participants');
      expect(hash).toContain(`activityId=${comp.id}`);
    });

    await step('Leaderboard card opens rankings route', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${comp.id}`, 2300);
      await U.waitBody(page, 'Leaderboard', 12000);
      await U.clickText(page, 'Leaderboard');
      await U.waitBody(page, 'Participants', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/activity-rankings');
      expect(hash).toContain(`activityId=${comp.id}`);
      await expect(page.locator('body')).toContainText(comp.title);
    });

    await step('Special Check card opens special-check QR route', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${comp.id}`, 2300);
      await U.waitBody(page, 'Special Check', 12000);
      await U.clickText(page, 'Special Check');
      await U.waitBody(page, 'Special Check', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/special-check-qr');
      expect(hash).toContain(`activityId=${comp.id}`);
    });

    await step('My Progress card opens progress detail with activity and title', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${boot.id}`, 2300);
      await U.waitBody(page, 'My Progress', 12000);
      await U.clickText(page, 'My Progress');
      await U.waitBody(page, 'Quest timeline', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/progress-detail');
      expect(hash).toContain(`activityId=${boot.id}`);
      expect(hash).toContain('title=');
    });
  },
});
