'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.my-writing-create-draft',
  title: 'Student creates and saves a writing draft',
  role: 'student',
  route: 'modules/writing/pages/my-writing',
  tags: ['ui', 'student', 'writing', 'my-writing'],
  order: 127,
  dependsOn: [],
  description: 'Create post saves a private draft through the leave sheet, lists it under Drafts and reopens with its body restored.',
  run: async ({ page, expect, step }) => {
    const draftBody = `Audit UI draft ${F.RUN_TOKEN} — ${'A private draft body created through the composer in My Writing. '.repeat(4)}`;
    await step('Create post composer from My Writing', async () => {
      await H.nav(page, 'modules/writing/pages/my-writing', 2400);
      await U.waitBody(page, 'My Writing', 15000);
      await U.clickText(page, 'Create post');
      await U.waitBody(page, 'Create post', 10000);
      const editor = page.locator('#composer-body textarea, textarea#composer-body').first();
      await editor.waitFor({ state: 'visible', timeout: 10000 });
      await editor.click();
      await editor.fill(draftBody);
      await U.sleep(500);
      expect(await editor.inputValue()).toContain('Audit UI draft');
    });

    await step('Close and Save draft through leave sheet', async () => {
      await page.locator('.cmb-close').click();
      await U.waitBody(page, 'Keep this writing?', 10000);
      const saveDraft = page.locator('[data-sheet-choice="save"], .leave-sheet button').filter({ hasText: 'Save draft' }).first();
      await saveDraft.click();
      await U.waitBodyGone(page, 'Keep this writing?', 15000);
      await U.waitBody(page, draftBody.slice(0, 35), 15000);
      const body = await U.bodyText(page);
      expect(body).toContain(draftBody.slice(0, 35));
    });

    await step('Reopen the draft and verify body is restored', async () => {
      const card = page.locator('.card').filter({ hasText: draftBody.slice(0, 35) }).first();
      await card.waitFor({ state: 'visible', timeout: 10000 });
      await card.locator('.post-preview').click();
      await U.waitBody(page, 'Edit draft', 12000);
      const editor = page.locator('#composer-body textarea, textarea#composer-body').first();
      expect(await editor.inputValue()).toContain(draftBody.slice(0, 35));
      await page.locator('.cmb-close').click();
      await U.sleep(500);
    });
  },
});
