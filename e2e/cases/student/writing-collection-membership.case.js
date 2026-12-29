'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.writing-collection-membership',
  title: 'Student manages collection posts and ordering',
  role: 'student',
  route: 'modules/writing/pages/collection-editor',
  tags: ['ui', 'student', 'writing', 'collections'],
  order: 131,
  dependsOn: [],
  description: 'Membership editor adds a visible published post, sets its position, removes it and reflects server order immediately.',
  run: async ({ page, expect, step }) => {
    const col = await F.ensureMembershipCollection();
    const published = await F.ensureArjunWritingPost();
    await step('Open collection editor with an empty membership', async () => {
      await H.nav(page, `modules/writing/pages/collection-editor?collection_id=${col.id}`, 2400);
      await U.waitBody(page, 'Edit collection', 15000);
      await U.waitBody(page, 'Visible members, in server order', 12000);
      await U.waitBody(page, 'No visible members.', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Set a non-negative integer position');
      expect(body).toContain('Add your visible, named, published posts');
      const addBtn = page.locator('uni-button, button').filter({ hasText: 'Add post (unpositioned)' }).first();
      await addBtn.waitFor({ state: 'visible', timeout: 10000 });
    });

    let positionInputId = null;
    await step('Add the published post and set a position', async () => {
      const addBtn = page.locator('uni-button, button').filter({ hasText: 'Add post (unpositioned)' }).first();
      await addBtn.click();
      await U.waitBody(page, 'Membership saved.', 12000);
      await U.waitBody(page, published.post.body.slice(0, 25), 12000);
      const members = await api.get(`/collections/${col.id}/posts`, 'student');
      expect((members.items || []).length).toBe(1);
      positionInputId = members.items[0].id;
      const posInput = page.locator(`uni-input[aria-label="New position for post ${positionInputId}"] input, input[aria-label="New position for post ${positionInputId}"]`).first();
      await posInput.waitFor({ state: 'visible', timeout: 10000 });
      await posInput.click();
      await posInput.fill('3');
      const setPos = posInput.locator('xpath=following-sibling::*[self::uni-button or self::button][1]').first();
      const setBtn = page.locator('uni-button, button').filter({ hasText: 'Set position' }).first();
      await setBtn.click();
      await U.waitBody(page, 'Membership saved.', 12000);
      const after = await api.get(`/collections/${col.id}/posts`, 'student');
      expect((after.items || []).length).toBe(1);
    });

    await step('Remove the post from the collection', async () => {
      const removeBtn = page.locator('uni-button, button').filter({ hasText: 'Remove from collection' }).first();
      await removeBtn.click();
      await U.waitBody(page, 'Membership saved.', 12000);
      await U.waitBody(page, 'No visible members.', 12000);
      const after = await api.get(`/collections/${col.id}/posts`, 'student');
      expect((after.items || []).length).toBe(0);
    });
  },
});
