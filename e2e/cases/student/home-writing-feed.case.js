'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.home-writing-feed',
  title: 'Student browses Campus voices on Home',
  role: 'student',
  route: 'modules/student/pages/home',
  tags: ['ui', 'student', 'home', 'writing'],
  order: 13,
  dependsOn: [],
  description: 'Campus voices shows real post cards, refresh reloads them, and My writing opens the writing list.',
  run: async ({ page, expect, step }) => {
    const feed = await F.ensureWritingFeedPosts();
    await step('Home displays Campus voices post cards', async () => {
      await H.nav(page, 'modules/student/pages/home', 2200);
      await U.waitBody(page, 'Campus voices', 15000);
      await U.waitBody(page, feed.ganeshPost.body.slice(0, 40), 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(feed.ganeshPost.body.slice(0, 30));
      expect(body).toContain('Ganesh');
      expect(body).toContain('AI & Python Bootcamp');
    });

    await step('Refresh reloads the feed', async () => {
      const refresh = page.locator('[aria-label="Refresh campus posts"]').first();
      if (await refresh.count()) {
        await refresh.click();
      } else {
        await U.clickText(page, 'Refresh');
      }
      await U.sleep(900);
      await U.waitBody(page, feed.ganeshPost.body.slice(0, 30), 10000);
    });

    await step('My writing opens the My Writing page', async () => {
      await U.clickText(page, 'My writing', { exact: false });
      await U.waitBody(page, 'My Writing', 12000);
      expect(await H.currentHash(page)).toContain('modules/writing/pages/my-writing');
    });
  },
});
