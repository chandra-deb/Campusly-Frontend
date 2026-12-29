'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.link-competition-profile',
  title: 'Student links a HackerRank competition profile',
  role: 'student',
  route: 'modules/student/pages/me',
  tags: ['ui', 'student', 'profile', 'competition'],
  order: 7,
  dependsOn: [],
  description: 'Competition Profiles Add flow saves a real HackerRank handle and displays it in the profile list.',
  run: async ({ page, expect, step }) => {
    await step('Open Competition Profiles Add modal', async () => {
      await H.nav(page, 'modules/student/pages/me', 1800);
      await U.waitBody(page, 'Competition Profiles', 10000);
      const addButton = page.locator('.add-profile-btn').first();
      await addButton.click();
      await U.waitBody(page, 'HackerRank Handle', 8000);
      await expect(page.locator('body')).toContainText('Handle');
    });

    await step('Enter handle and save', async () => {
      await U.fillPlaceholder(page, 'Enter your HackerRank handle', 'Um_nik');
      await U.clickText(page, 'Save');
      await U.waitBody(page, 'Um_nik', 12000);
      await expect(page.locator('body')).toContainText('HackerRank');
      await expect(page.locator('body')).toContainText('Um_nik');
    });

    await step('Backend stores the linked HackerRank handle', async () => {
      const profiles = await api.get('/me/competition-profiles', 'student');
      const list = Array.isArray(profiles) ? profiles : profiles.profiles || profiles.items || [];
      expect(list.some((p) => p.platform === 'HACKERRANK' && p.handle === 'Um_nik')).toBe(true);
    });
  },
});
