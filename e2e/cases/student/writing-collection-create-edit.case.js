'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.writing-collection-create-edit',
  title: 'Student creates and saves collection details',
  role: 'student',
  route: 'modules/writing/pages/collection-editor',
  tags: ['ui', 'student', 'writing', 'collections'],
  order: 130,
  dependsOn: [],
  description: 'Collection editor validates name, saves new collection details, edits them and prompts on unsaved changes.',
  run: async ({ page, expect, step }) => {
    const name = `Audit Editor Collection ${F.RUN_TOKEN}`;
    const edited = `${name} Edited`;
    await step('Open Create collection editor from My collections', async () => {
      await H.nav(page, 'modules/writing/pages/my-collections', 2400);
      await U.waitBody(page, 'Create collection', 15000);
      await U.clickText(page, 'Create collection');
      await U.waitBody(page, 'Create collection', 12000);
      await page.locator('#collection-name input').waitFor({ state: 'visible', timeout: 10000 });
      const body = await U.bodyText(page);
      expect(body).toContain('Collection name (1–80 characters)');
      expect(body).toContain('Description (optional, up to 500 characters)');
      expect(body).toContain('Save collection details');
    });

    await step('Empty name validation blocks save; valid name/description saves', async () => {
      await page.locator('#collection-name input').fill('');
      await U.clickText(page, 'Save collection details');
      await U.waitBody(page, 'shorter than the required character minimum', 10000);
      await page.locator('#collection-name input').fill(name);
      await page.locator('#collection-description textarea').fill('Created by the traditional UI audit.');
      await U.clickText(page, 'Save collection details');
      await U.waitBody(page, 'Collection saved.', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Collection saved.');
      expect(body).toContain('Visible members, in server order');
    });

    await step('Edit collection and unsaved-change guard prompts', async () => {
      await page.locator('#collection-name input').fill(edited);
      await U.sleep(400);
      expect(await U.bodyText(page)).toContain('Unsaved collection details');
      await page.goBack();
      await U.waitBody(page, 'Discard changes?', 10000);
      const sheet = page.locator('.leave-sheet').first();
      await sheet.locator('uni-button, button').filter({ hasText: 'Keep editing' }).click();
      await U.sleep(500);
      expect(await U.bodyText(page)).toBeTruthy();
      await page.locator('#collection-name input').fill(edited);
      await U.clickText(page, 'Save collection details');
      await U.waitBody(page, 'Collection saved.', 12000);
      const mine = await api.get('/me/collections?limit=50', 'student');
      const found = (mine.items || []).find((c) => c.name === edited);
      expect(found).toBeTruthy();
      expect(found.description).toBe('Created by the traditional UI audit.');
    });
  },
});
