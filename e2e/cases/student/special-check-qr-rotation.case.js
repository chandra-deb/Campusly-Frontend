'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const S = require('../../lib/special-check-ui');

module.exports = defineCase({
  id: 'student.special-check-qr-rotation',
  title: 'Student Special Check QR countdown ticks and QR rotates while open',
  role: 'student',
  route: 'modules/student/pages/special-check-qr',
  tags: ['ui', 'student', 'special-check', 'qr'],
  order: 183,
  dependsOn: [],
  description: 'With the Special Check window open, the countdown updates every second and the rendered QR payload pattern rotates across the 30-second interval without reloading.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialRotationActivity();
    try {
      await F.openSpecialWindow(fx.id);
      await step('Open the active QR and observe countdown ticking', async () => {
        await H.nav(page, `modules/student/pages/special-check-qr?activityId=${fx.id}`, 2200);
        await U.waitBody(page, 'Show this QR to a volunteer', 15000);
        await page.evaluate(() => {
          window.__auditRotationMarker = 'kept';
        });
        const cells = await page.locator('.qr-cell').count();
        expect(cells).toBeGreaterThan(20);
        const first = await S.countdownSeconds(page);
        expect(first).toBeGreaterThan(0);
        await A.waitForCondition(
          async () => {
            const value = await S.countdownSeconds(page);
            return value !== null && value !== first;
          },
          5000,
          250,
          'Special QR countdown tick',
        );
      });

      await step('QR grid rotates at the interval boundary without a page reload', async () => {
        const before = await S.qrGridSignature(page);
        expect(before.length).toBeGreaterThan(400);
        await A.waitForCondition(
          async () => {
            const after = await S.qrGridSignature(page);
            return after.length > 400 && after !== before;
          },
          36000,
          500,
          'Special QR rotation',
        );
        expect(await page.evaluate(() => window.__auditRotationMarker)).toBe('kept');
        const body = await U.bodyText(page);
        expect(body).toContain('Special Check');
        expect(body).toContain('Show this QR to a volunteer');
        expect(body).toMatch(/Refreshes in \d+s/);
        expect(body).not.toContain('You are recognized as Special');
      });
    } finally {
      await F.closeSpecialWindow(fx.id).catch(() => {});
    }
  },
});
