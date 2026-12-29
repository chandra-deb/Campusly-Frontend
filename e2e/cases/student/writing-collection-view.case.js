'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.writing-collection-view',
  title: 'Student views a public writing collection',
  role: 'student',
  route: 'modules/writing/pages/collection-detail',
  tags: ['ui', 'student', 'writing', 'collections'],
  order: 125,
  dependsOn: [],
  description: 'Collection detail shows name, author, description, visible post count and visible posts in author order.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWritingFeedPosts();
    await step('Open public collection detail', async () => {
      await H.nav(page, `modules/writing/pages/collection-detail?id=${fx.ganeshCollection.id}`, 2400);
      await U.waitBody(page, fx.ganeshCollection.name, 15000);
      await U.waitBody(page, fx.ganeshPost.body.slice(0, 30), 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(fx.ganeshCollection.name);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Synthetic named collection for audit coverage.');
      expect(body).toContain('1 visible posts · Author\'s order');
      expect(body).toContain(fx.ganeshPost.body.slice(0, 30));
    });
  },
});
