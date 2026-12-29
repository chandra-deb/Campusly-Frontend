'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.writing-feed-interactions',
  title: 'Student likes and opens comments from a post card',
  role: 'student',
  route: 'modules/writing/pages/feed',
  tags: ['ui', 'student', 'writing', 'feed'],
  order: 117,
  dependsOn: [],
  description: 'Like toggles state/count on a post card and comment opens post detail scrolled to Discussion.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWritingInteractionPost();
    await step('Like then unlike the post card', async () => {
      await H.nav(page, 'modules/writing/pages/feed', 2400);
      await U.waitBody(page, fx.post.body.slice(0, 30), 15000);
      const card = page.locator('.post-card').filter({ hasText: fx.post.body.slice(0, 25) }).first();
      await card.waitFor({ state: 'visible', timeout: 10000 });
      const likeBtn = card.locator('[aria-label^="Like post"], [aria-label^="Unlike post"]').first();
      const labelBefore = await likeBtn.getAttribute('aria-label');
      await likeBtn.click();
      await U.sleep(900);
      const labelAfter = await card.locator('[aria-label^="Unlike post"]').first().getAttribute('aria-label');
      expect(labelAfter).toMatch(/^Unlike post, \d+ likes$/);
      expect(labelAfter).not.toBe(labelBefore);
      await card.locator('[aria-label^="Unlike post"]').first().click();
      await U.sleep(900);
      expect(await card.locator('[aria-label^="Like post"]').first().getAttribute('aria-label')).toMatch(/^Like post, \d+ likes$/);
    });

    await step('Comment button opens post detail discussion', async () => {
      const card = page.locator('.post-card').filter({ hasText: fx.post.body.slice(0, 25) }).first();
      await card.locator('[aria-label^="Open comments"]').first().click();
      await U.waitBody(page, 'Discussion', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/writing/pages/post-detail');
      expect(hash).toContain(`id=${fx.post.id}`);
      expect(hash).toContain('comments=1');
      const body = await U.bodyText(page);
      expect(body).toContain('Discussion');
      expect(body).toContain(fx.comment.body.slice(0, 30));
    });
  },
});
