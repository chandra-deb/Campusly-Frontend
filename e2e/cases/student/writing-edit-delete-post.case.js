'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.writing-edit-delete-post',
  title: 'Author edits or deletes their own post',
  role: 'student',
  route: 'modules/writing/pages/post-detail',
  tags: ['ui', 'student', 'writing', 'edit'],
  order: 121,
  dependsOn: [],
  description: 'Author edits a published post (shows Edited) and deletes it after confirmation.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureRavanDraftPost();
    try {
      await step('Log in as author and edit the post', async () => {
        await U.loginAs(page, context, '202383000020');
        await H.nav(page, `modules/writing/pages/post-detail?id=${fx.id}`, 2400);
        await U.waitBody(page, 'Discussion', 15000);
        const updated = `${fx.body}\n\nEdited during the audit ${F.RUN_TOKEN}.`;
        await U.clickAria(page, 'Post options');
        await U.clickText(page, 'Edit post');
        await U.waitBody(page, 'Edit post', 10000);
        const editor = page.locator('#composer-body textarea, textarea#composer-body').first();
        await editor.waitFor({ state: 'visible', timeout: 10000 });
        await editor.click();
        await editor.fill(updated);
        await page.locator('.cmb-post').click();
        await U.waitBodyGone(page, 'Edit post', 15000);
        await U.waitBody(page, 'Edited', 12000);
        await U.sleep(500);
        const body = await U.bodyText(page);
        expect(body).toContain('Edited');
        expect(body).toContain(updated.slice(-40));
      });

      await step('Delete the post with confirmation', async () => {
        const deleteItem = page.locator('uni-button, button').filter({ hasText: /^Delete post$/ }).first();
        if (!(await deleteItem.isVisible().catch(() => false))) await U.clickAria(page, 'Post options');
        await deleteItem.waitFor({ state: 'visible', timeout: 6000 });
        await deleteItem.click();
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modal = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modal).toContain('Delete this post?');
        await page.locator('.uni-modal__btn_primary').click();
        await U.sleep(1200);
        const res = await api.tryRequest('GET', `/posts/${fx.id}`, 'student');
        expect(res.status).toBe(404);
      });
    } finally {
      await U.restoreStudent(page, context);
    }
  },
});
