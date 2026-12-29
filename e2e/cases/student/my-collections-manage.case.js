'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.my-collections-manage',
  title: 'Student creates, opens and deletes a writing collection',
  role: 'student',
  route: 'modules/writing/pages/my-collections',
  tags: ['ui', 'student', 'writing', 'collections'],
  order: 129,
  dependsOn: [],
  description: 'My collections lists visible post counts, opens the editor, and deletes a collection after confirmation.',
  run: async ({ page, expect, step }) => {
    const col = await F.createCollection('student', `Audit Manage Collection ${F.RUN_TOKEN}`, 'Synthetic collection to delete');
    await step('Open My collections and inspect list/open editor', async () => {
      await H.nav(page, 'modules/writing/pages/my-collections', 2400);
      await U.waitBody(page, 'My collections', 15000);
      await U.waitBody(page, col.name, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Public collections of your named, published writing. Empty collections are public too.');
      expect(body).toContain(col.name);
      expect(body).toContain('0 visible posts');
      expect(body).toContain('Create collection');
      const card = page.locator('.card').filter({ hasText: col.name }).first();
      await card.locator('uni-button, button').filter({ hasText: 'Edit collection and membership' }).click();
      await U.waitBody(page, 'Edit collection', 12000);
      expect(await H.currentHash(page)).toContain('modules/writing/pages/collection-editor');
      await H.nav(page, 'modules/writing/pages/my-collections', 2200);
      await U.waitBody(page, col.name, 12000);
    });

    await step('Delete collection with confirmation and verify backend removal', async () => {
      const card = page.locator('.card').filter({ hasText: col.name }).first();
      await card.locator('uni-button, button').filter({ hasText: 'Delete collection' }).click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Delete collection?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBodyGone(page, col.name, 12000);
      const mine = await api.get('/me/collections?limit=50', 'student');
      expect((mine.items || []).some((c) => c.id === col.id)).toBe(false);
    });
  },
});
