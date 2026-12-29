'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.special-check-qr-active',
  title: 'Student displays the rotating Special Check QR',
  role: 'student',
  route: 'modules/student/pages/special-check-qr',
  tags: ['ui', 'student', 'special-check', 'qr'],
  order: 46,
  dependsOn: ['president.special-check-open-close-window'],
  description: 'With the Special Check window open, the page shows hero, student kostas identity, QR grid, refresh countdown and instruction.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Ensure Special Check window is open', async () => {
      await F.openSpecialWindow(boot.id);
    });

    await step('Open Special Check QR for a registered activity', async () => {
      await H.nav(page, `modules/student/pages/special-check-qr?activityId=${boot.id}`, 2200);
      await U.waitBody(page, 'Show this QR to a volunteer', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Special Check');
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('Arjun');
      expect(body).toContain('University ID 202383000002');
      expect(body).toMatch(/Refreshes in \d+s/);
      expect(body).toContain('Show this QR to a volunteer');
      const cells = await page.locator('.qr-cell').count();
      expect(cells).toBeGreaterThan(20);
    });
  },
});
