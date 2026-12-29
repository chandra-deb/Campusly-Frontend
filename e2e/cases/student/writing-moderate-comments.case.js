'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.writing-moderate-comments',
  title: 'Student moderator hides and restores comments',
  role: 'student',
  route: 'modules/writing/pages/post-detail',
  tags: ['ui', 'student', 'writing', 'moderation'],
  order: 123,
  dependsOn: [],
  description: 'Post author can hide a comment via comment options, see it in hidden comment management, and restore it to discussion.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureArjunWritingPost();
    await step('Hide a comment from discussion', async () => {
      await H.nav(page, `modules/writing/pages/post-detail?id=${fx.post.id}`, 2400);
      await U.waitBody(page, 'Discussion', 15000);
      await U.waitBody(page, fx.comment.body.slice(0, 30), 12000);
      await page.locator('[aria-label="Comment options"]').first().click();
      await U.clickText(page, 'Hide this comment');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Hide this comment or reply?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.sleep(1200);
      expect(await U.bodyText(page)).not.toContain(fx.comment.body.slice(0, 30));
    });

    await step('Manage hidden comments and restore the comment', async () => {
      await U.clickAria(page, 'Post options');
      await U.clickText(page, 'Manage hidden comments');
      await U.waitBody(page, 'Comments hidden by you', 10000);
      await U.waitBody(page, fx.comment.body.slice(0, 30), 10000);
      const restore = page.locator('uni-button, button').filter({ hasText: 'Restore this comment' }).first();
      await restore.click();
      await U.sleep(1200);
      await U.clickText(page, 'Close comment management');
      await U.sleep(700);
      await U.waitBody(page, fx.comment.body.slice(0, 30), 12000);
    });
  },
});
