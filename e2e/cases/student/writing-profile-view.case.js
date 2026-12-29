'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.writing-profile-view',
  title: 'Student views a public named writing profile',
  role: 'student',
  route: 'modules/writing/pages/profile',
  tags: ['ui', 'student', 'writing', 'profile'],
  order: 124,
  dependsOn: [],
  description: 'Public writing profile shows author name, named post/collection counts, public posts/collections and no anonymous/private content.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureWritingFeedPosts();
    const ganeshId = await api.internalStudentId('202383000003');
    await step('Open Ganesh public writing profile', async () => {
      await H.nav(page, `modules/writing/pages/profile?student_id=${ganeshId}`, 2400);
      await U.waitBody(page, 'Ganesh · Writing', 15000);
      await U.waitBody(page, fx.ganeshPost.body.slice(0, 30), 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Ganesh · Writing');
      expect(body).toContain('1 named posts · 1 collections');
      expect(body).toContain('Only public, named writing appears here.');
      expect(body).toContain(fx.ganeshPost.body.slice(0, 30));
      expect(body).toContain(fx.ganeshCollection.name);
      expect(body).not.toContain('Anonymous');
      expect(body).not.toContain(fx.anonPost.body.slice(0, 20));
    });
  },
});
