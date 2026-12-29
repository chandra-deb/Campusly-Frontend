'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.my-writing-list',
  title: 'Student views My Writing drafts and published posts',
  role: 'student',
  route: 'modules/writing/pages/my-writing',
  tags: ['ui', 'student', 'writing', 'my-writing'],
  order: 126,
  dependsOn: [],
  description: 'My Writing lists drafts and published posts by status with body previews, metadata, options and refresh controls.',
  run: async ({ page, expect, step }) => {
    const published = await F.ensureArjunWritingPost();
    const draft = await F.ensureArjunDraft();
    await step('Open My Writing and switch Drafts/Published filters', async () => {
      await H.nav(page, 'modules/writing/pages/my-writing', 2400);
      await U.waitBody(page, 'My Writing', 15000);
      await U.waitBody(page, 'Drafts', 10000);
      await U.waitBody(page, draft.body.slice(0, 30), 12000);
      let body = await U.bodyText(page);
      expect(body).toContain('Create post');
      expect(body).toContain('Collections');
      expect(body).toContain(draft.body.slice(0, 30));
      expect(body).toContain('Your name');
      expect(await page.locator('.options-button').count()).toBeGreaterThan(0);
      await U.clickText(page, 'Published');
      await U.waitBody(page, published.post.body.slice(0, 30), 12000);
      await U.sleep(500);
      body = await U.bodyText(page);
      expect(body).toContain(published.post.body.slice(0, 30));
      expect(body).toContain('Refresh');
      await U.clickText(page, 'Refresh');
      await U.sleep(700);
      await U.waitBody(page, published.post.body.slice(0, 30), 10000);
    });
  },
});
