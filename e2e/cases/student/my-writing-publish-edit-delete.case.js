'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.my-writing-publish-edit-delete',
  title: 'Student publishes, edits and deletes own writing',
  role: 'student',
  route: 'modules/writing/pages/my-writing',
  tags: ['ui', 'student', 'writing', 'my-writing'],
  order: 128,
  dependsOn: [],
  description: 'Publishing a new post moves it to Published, editing updates it, and deletion confirms then removes it.',
  run: async ({ page, context, expect, step }) => {
    const account = '202383000017'; // Chandra Deb: unused daily publish slot in this audit run
    const body = `Audit publish flow ${F.RUN_TOKEN} — ${'A complete published writing post created through My Writing with enough characters to satisfy the five hundred character publishing minimum. '.repeat(5)}`;
    try {
      await step('Log in as student and publish a new post', async () => {
        await U.loginAs(page, context, account);
        await H.nav(page, 'modules/writing/pages/my-writing', 2400);
        await U.waitBody(page, 'My Writing', 15000);
        await U.clickText(page, 'Create post');
        await U.waitBody(page, 'Create post', 10000);
        const editor = page.locator('#composer-body textarea, textarea#composer-body').first();
        await editor.waitFor({ state: 'visible', timeout: 10000 });
        await editor.click();
        await editor.fill(body);
        await U.sleep(700);
        const postBtn = page.locator('.cmb-post').first();
        expect(await postBtn.isDisabled().catch(() => false)).toBe(false);
        await postBtn.click();
        await U.waitBodyGone(page, 'composer-modal__backdrop', 15000).catch(async () => {
          await U.waitBodyGone(page, 'Create post', 15000);
        });
        await U.clickText(page, 'Published');
        await U.waitBody(page, body.slice(0, 35), 15000);
      });

      await step('Edit published post and verify Edited state', async () => {
        const card = page.locator('.card').filter({ hasText: body.slice(0, 35) }).first();
        await card.locator('.post-preview').click();
        await U.waitBody(page, 'Discussion', 15000);
        await U.clickAria(page, 'Post options');
        await U.clickText(page, 'Edit post');
        await U.waitBody(page, 'Edit post', 10000);
        const updated = `${body}\n\nUpdated published body ${F.RUN_TOKEN}.`;
        const editor = page.locator('#composer-body textarea, textarea#composer-body').first();
        await editor.click();
        await editor.fill(updated);
        await page.locator('.cmb-post').click();
        await U.waitBodyGone(page, 'Edit post', 15000);
        await U.waitBody(page, 'Edited', 12000);
        expect(await U.bodyText(page)).toContain(updated.slice(-30));
      });

      await step('Delete published post with confirmation', async () => {
        const deleteItem = page.locator('uni-button, button').filter({ hasText: /^Delete post$/ }).first();
        if (!(await deleteItem.isVisible().catch(() => false))) await U.clickAria(page, 'Post options');
        await deleteItem.waitFor({ state: 'visible', timeout: 6000 });
        await deleteItem.click();
        expect(await U.modalVisible(page, 5000)).toBe(true);
        await page.locator('.uni-modal__btn_primary').click();
        await U.sleep(1200);
        const mine = await api.get('/me/posts?status=PUBLISHED&limit=50', account);
        expect((mine.items || []).some((p) => (p.body || '').includes(F.RUN_TOKEN))).toBe(false);
      });
    } finally {
      await U.restoreStudent(page, context);
    }
  },
});
