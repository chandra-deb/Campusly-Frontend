'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.writing-create-post-entry',
  title: 'Student opens the post composer from the feed',
  role: 'student',
  route: 'modules/writing/pages/feed',
  tags: ['ui', 'student', 'writing', 'composer'],
  order: 118,
  dependsOn: [],
  description: 'Compose trigger opens modal with identity, body editor, anonymous toggle, activity picker and publish control.',
  run: async ({ page, expect, step }) => {
    await step('Open composer modal from feed', async () => {
      await H.nav(page, 'modules/writing/pages/feed', 2400);
      await U.waitBody(page, 'Campus posts', 15000);
      const trigger = page.locator('.compose-trigger, [aria-label="Create a post"]').first();
      await trigger.click();
      await U.waitBody(page, 'Create post', 10000);
      const modal = page.locator('.composer-modal__backdrop').first();
      const text = await modal.innerText();
      expect(text).toContain('Create post');
      expect(text).toContain('Arjun');
      expect(text).toContain('Post anonymously');
      expect(text).toContain('Mention activity');
      expect(text).toContain('min to post');
      expect(await modal.locator('#composer-body, textarea[aria-label="Post text"]').count()).toBeGreaterThan(0);
      expect(await modal.locator('.cmb-post').innerText()).toContain('Post');
    });

    await step('Anonymous toggle and activity picker tools are interactive', async () => {
      const modal = page.locator('.composer-modal__backdrop').first();
      await modal.locator('.cmc-tool-btn').filter({ hasText: 'Post anonymously' }).click();
      await U.waitBody(page, 'Activity links aren\'t available on anonymous posts.', 8000);
      await modal.locator('.cmc-tool-btn').filter({ hasText: 'Anonymous' }).first().click();
      await U.sleep(300);
      await modal.locator('.cmc-tool-btn').filter({ hasText: 'Mention activity' }).click();
      await U.waitBody(page, 'Select an activity', 10000);
      const body = await modal.innerText();
      expect(body).toContain('Link up to');
      await modal.locator('.cap-close').filter({ hasText: 'Done' }).click();
      await modal.locator('.cmb-close').click();
      await U.sleep(600);
      expect(await page.locator('.composer-modal__backdrop').count()).toBe(0);
    });
  },
});
