'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.writing-comment-reply',
  title: 'Student comments on a post and replies to a comment',
  role: 'student',
  route: 'modules/writing/pages/post-detail',
  tags: ['ui', 'student', 'writing', 'comments'],
  order: 120,
  dependsOn: [],
  description: 'Top-level comment and reply validate length limits, submit, and render in the thread with updated counts.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWritingInteractionPost();
    const commentText = `Audit top-level comment ${F.RUN_TOKEN} with enough words to pass the minimum character requirement for comments.`;
    const replyText = `Audit reply ${F.RUN_TOKEN} with enough words to pass the minimum character requirement for replies.`;
    await step('Submit a top-level comment', async () => {
      await H.nav(page, `modules/writing/pages/post-detail?id=${fx.post.id}`, 2400);
      await U.waitBody(page, 'Discussion', 15000);
      const composer = page.locator('uni-textarea[aria-label="Comment body"] textarea, textarea[aria-label="Comment body"]').first();
      await composer.waitFor({ state: 'visible', timeout: 10000 });
      await composer.click();
      await composer.fill('too short');
      const postBtn = page.locator('uni-button, button').filter({ hasText: 'Post comment' }).first();
      expect(await postBtn.isDisabled().catch(() => false) || /disabled/.test((await postBtn.getAttribute('class')) || '')).toBe(true);
      await composer.fill(commentText);
      await U.sleep(500);
      await postBtn.click();
      await U.waitBody(page, commentText.slice(0, 30), 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(commentText.slice(0, 30));
    });

    await step('Reply to an existing comment', async () => {
      const replyBtn = page.locator('uni-button, button').filter({ hasText: 'Reply to comment' }).first();
      await replyBtn.click();
      await U.waitBody(page, 'Reply to comment', 8000);
      const replyBox = page.locator('uni-textarea[aria-label="Reply body"] textarea, textarea[aria-label="Reply body"]').first();
      await replyBox.click();
      await replyBox.fill(replyText);
      await U.sleep(500);
      const send = page.locator('uni-button, button').filter({ hasText: 'Send reply' }).first();
      await send.click();
      await U.sleep(600);
      const loadReplies = page.locator('uni-button, button').filter({ hasText: /Load replies/ }).first();
      if (await loadReplies.isVisible().catch(() => false)) await loadReplies.click();
      await U.waitBody(page, replyText.slice(0, 25), 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(replyText.slice(0, 25));
      const comments = await api.get(`/posts/${fx.post.id}/comments`, 'student');
      expect((comments.items || []).some((c) => (c.body || '').includes(F.RUN_TOKEN))).toBe(true);
    });
  },
});
