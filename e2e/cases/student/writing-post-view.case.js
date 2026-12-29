'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.writing-post-view',
  title: 'Student views a writing post and its discussion',
  role: 'student',
  route: 'modules/writing/pages/post-detail',
  tags: ['ui', 'student', 'writing', 'post-detail'],
  order: 119,
  dependsOn: [],
  description: 'Post detail shows author, timestamp, body, linked activity chips, action row and comment thread.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWritingInteractionPost();
    await step('Open public post detail', async () => {
      await H.nav(page, `modules/writing/pages/post-detail?id=${fx.post.id}`, 2400);
      await U.waitBody(page, 'Discussion', 15000);
      await U.waitBody(page, fx.post.body.slice(0, 30), 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Sita');
      expect(body).toContain(fx.post.body.slice(0, 40));
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('Discussion');
      expect(body).toContain(fx.comment.body.slice(0, 30));
      expect(body).toContain('Ganesh');
      expect(await page.locator('[aria-label^="Like post"], [aria-label^="Unlike post"]').count()).toBeGreaterThan(0);
      expect(await page.locator('[aria-label^="Open comments"]').count()).toBeGreaterThan(0);
      expect(await page.locator('[aria-label="Post options"]').count()).toBeGreaterThan(0);
    });
  },
});
