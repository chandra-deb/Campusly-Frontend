'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.update-phone-number',
  title: 'Student adds, edits or removes a mobile number',
  role: 'student',
  route: 'modules/student/pages/me',
  tags: ['ui', 'student', 'profile'],
  order: 6,
  dependsOn: [],
  description: 'Phone editor validates local number length, saves +86 formatted number, persists, and removes it back to Not added.',
  run: async ({ page, expect, step }) => {
    try {
      await step('Open Me and phone editor', async () => {
        await H.nav(page, 'modules/student/pages/me', 1800);
        await U.waitBody(page, 'Phone', 10000);
        await U.clickText(page, 'Add');
        await U.waitBody(page, 'Phone number', 8000);
        await expect(page.locator('body')).toContainText('Mobile number');
      });

      await step('Invalid number is rejected with a hint', async () => {
        await U.fillPlaceholder(page, '15301593392', '12345');
        await U.clickText(page, 'Save phone number');
        await U.waitBody(page, 'needs 11 digits', 6000);
        await expect(page.locator('body')).toContainText('A phone number needs 11 digits.');
      });

      await step('Valid number saves and displays with +86 formatting', async () => {
        await U.fillPlaceholder(page, '15301593392', '15301593392');
        await U.clickText(page, 'Save phone number');
        await U.waitBody(page, '+86 153 0159 3392', 10000);
        await expect(page.locator('body')).toContainText('+86 153 0159 3392');
        const me = await api.get('/auth/me', 'student');
        const phone = me.phone || me.student_profile?.phone;
        expect(phone).toBe('+8615301593392');
      });

      await step('Persists after reload, then removal restores Not added', async () => {
        await H.nav(page, 'modules/student/pages/me', 1800);
        await U.waitBody(page, '+86 153 0159 3392', 10000);
        await U.clickText(page, 'Edit');
        await U.waitBody(page, 'Remove number', 8000);
        await U.clickText(page, 'Remove number');
        await U.waitBody(page, 'Not added', 10000);
        await expect(page.locator('body')).toContainText('Not added');
        const me = await api.get('/auth/me', 'student');
        const phone = me.phone || me.student_profile?.phone;
        expect(phone || '').toBe('');
      });
    } finally {
      await api.patch('/auth/me', 'student', { phone: null }).catch(() => {});
    }
  },
});
