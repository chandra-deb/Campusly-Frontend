'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.writing-feed-view',
  title: 'Student browses the Campus Writing feed',
  role: 'student',
  route: 'modules/writing/pages/feed',
  tags: ['ui', 'student', 'writing', 'feed'],
  order: 116,
  dependsOn: [],
  description: 'Campus Writing feed lists public post cards with author, body, metrics, activity links and working refresh.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWritingFeedPosts();
    await step('Open Campus Writing feed and inspect post cards', async () => {
      await H.nav(page, 'modules/writing/pages/feed', 2400);
      await U.waitBody(page, 'Campus posts', 15000);
      await U.waitBody(page, fx.ganeshPost.body.slice(0, 30), 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Campus posts');
      expect(body).toContain('My Writing');
      expect(body).toContain('Refresh');
      expect(body).toContain('Ganesh');
      expect(body).toContain(fx.ganeshPost.body.slice(0, 30));
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('Anonymous');
      expect(body).toContain(fx.vishnuPost.body.slice(0, 30));
      const cards = await page.locator('.post-card').count();
      expect(cards).toBeGreaterThanOrEqual(3);
    });

    await step('Refresh reloads the feed', async () => {
      await U.clickText(page, 'Refresh');
      await U.sleep(800);
      await U.waitBody(page, fx.ganeshPost.body.slice(0, 30), 12000);
      const cards = await page.locator('.post-card').count();
      expect(cards).toBeGreaterThanOrEqual(3);
    });
  },
});
