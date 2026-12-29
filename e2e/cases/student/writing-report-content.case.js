'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.writing-report-content',
  title: 'Student reports a post or comment',
  role: 'student',
  route: 'modules/writing/pages/post-detail',
  tags: ['ui', 'student', 'writing', 'report'],
  order: 122,
  dependsOn: [],
  description: 'Reporting a post and a comment validates category and confirms submission without altering public content.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWritingReportPost();
    await step('Report the post', async () => {
      await H.nav(page, `modules/writing/pages/post-detail?id=${fx.post.id}`, 2400);
      await U.waitBody(page, 'Discussion', 15000);
      await U.clickAria(page, 'Post options');
      await U.clickText(page, 'Report post');
      await U.waitBody(page, 'Report post', 10000);
      const sheet = page.locator('.report-sheet').first();
      const categoriesText = await sheet.innerText();
      expect(categoriesText).toContain('SPAM');
      expect(categoriesText).toContain('HARASSMENT');
      await sheet.locator('uni-button, button').filter({ hasText: 'SPAM' }).first().click();
      await sheet.locator('uni-textarea textarea, textarea').first().fill('Audit synthetic report explanation');
      await sheet.locator('uni-button, button').filter({ hasText: 'Submit report' }).last().click();
      await U.waitBody(page, 'Report #', 12000);
      const text = await U.bodyText(page);
      expect(text).toContain('OPEN');
      await U.clickText(page, 'Close report');
      await U.sleep(400);
      expect(await U.bodyText(page)).toContain(fx.post.body.slice(0, 30));
    });

    await step('Report a comment', async () => {
      const commentOptions = page.locator('[aria-label="Comment options"]').first();
      await commentOptions.click();
      await U.clickText(page, 'Report this comment');
      await U.waitBody(page, 'Report comment', 10000);
      const sheet = page.locator('.report-sheet').first();
      await sheet.locator('uni-button, button').filter({ hasText: /Harassment|HARASSMENT/i }).first().click();
      await sheet.locator('uni-button, button').filter({ hasText: 'Submit report' }).last().click();
      await U.waitBody(page, 'Report #', 12000);
      await U.clickText(page, 'Close report');
      await U.sleep(400);
      expect(await U.bodyText(page)).toContain(fx.comment.body.slice(0, 30));
    });
  },
});
