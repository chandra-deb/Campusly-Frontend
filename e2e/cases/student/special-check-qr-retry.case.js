'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.special-check-qr-retry',
  title: 'Student retries Special Check after the window opens',
  role: 'student',
  route: 'modules/student/pages/special-check-qr',
  tags: ['ui', 'student', 'special-check', 'qr', 'error'],
  order: 185,
  dependsOn: [],
  description: 'Closed Special Check window shows Unavailable; Try again while closed stays unavailable, and after the president opens the window Try again activates the QR without navigation.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialRetryActivity();
    try {
      await F.closeSpecialWindow(fx.id);
      await step('Closed window shows unavailable state and retry while still closed', async () => {
        await H.nav(page, `modules/student/pages/special-check-qr?activityId=${fx.id}`, 2200);
        await U.waitBody(page, 'Special Check Unavailable', 15000);
        let body = await U.bodyText(page);
        expect(body).toContain('Ask the president to open Special Check');
        expect(body).toContain('Try again');
        await page.evaluate(() => {
          window.__auditRetryMarker = 'same-page';
        });
        await U.clickText(page, 'Try again');
        await U.waitBody(page, 'Special Check Unavailable', 10000);
        body = await U.bodyText(page);
        expect(body).toContain('Try again');
        expect(body).not.toContain('Show this QR to a volunteer');
      });

      await step('Open the window via API and retry succeeds on the same page', async () => {
        await F.openSpecialWindow(fx.id);
        await U.clickText(page, 'Try again');
        await U.waitBody(page, 'Show this QR to a volunteer', 15000);
        expect(await page.evaluate(() => window.__auditRetryMarker)).toBe('same-page');
        const cells = await page.locator('.qr-cell').count();
        expect(cells).toBeGreaterThan(20);
        const body = await U.bodyText(page);
        expect(body).toMatch(/Refreshes in \d+s/);
        expect(body).not.toContain('Special Check Unavailable');
      });
    } finally {
      await F.closeSpecialWindow(fx.id).catch(() => {});
    }
  },
});
