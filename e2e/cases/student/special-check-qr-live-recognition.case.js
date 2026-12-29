'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');

module.exports = defineCase({
  id: 'student.special-check-qr-live-recognition',
  title: 'Student Special Check page switches to recognition while open after a live mark',
  role: 'student',
  route: 'modules/student/pages/special-check-qr',
  tags: ['ui', 'student', 'special-check', 'qr'],
  order: 184,
  dependsOn: [],
  description: 'A student viewing the active QR is marked through the real API; the open page polls and shows the recognition overlay without navigating or reloading.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialRecognitionActivity();
    try {
      await F.openSpecialWindow(fx.id);
      await step('Open the active QR before any mark exists', async () => {
        await H.nav(page, `modules/student/pages/special-check-qr?activityId=${fx.id}`, 2200);
        await U.waitBody(page, 'Show this QR to a volunteer', 15000);
        const body = await U.bodyText(page);
        expect(body).not.toContain('You are recognized as Special');
        await page.evaluate(() => {
          window.__auditRecognitionMarker = 'still-open';
        });
      });

      await step('Mark via API and wait for the live recognition overlay', async () => {
        const result = await F.bulkMarkSpecial(fx.id, ['202383000002']);
        expect(result.marked).toBeGreaterThanOrEqual(1);
        await U.waitBody(page, 'You are recognized as Special!', 12000);
        expect(await page.evaluate(() => window.__auditRecognitionMarker)).toBe('still-open');
        const body = await U.bodyText(page);
        expect(body).toContain(fx.title);
        expect(body).toContain('View my progress');
        expect(body).toContain('Go home');
        expect(body).not.toContain('Show this QR to a volunteer');
      });
    } finally {
      await F.closeSpecialWindow(fx.id).catch(() => {});
    }
  },
});
