'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const A = require('../../lib/attendance-ui');

module.exports = defineCase({
  id: 'student.attendance-scan-retry-back',
  title: 'Student scanner handles permission fallback, Retry and Back',
  role: 'student',
  route: 'modules/student/pages/attendance-scan',
  tags: ['ui', 'student', 'attendance', 'scan', 'camera', 'error'],
  order: 180,
  dependsOn: [],
  description: 'When camera access is unavailable the attendance scanner explains the permission requirement, retries without crashing, and Back returns to student Home.',
  run: async ({ page, expect, step }) => {
    await step('Open scanner and reach a camera or permission fallback state', async () => {
      await H.nav(page, 'modules/student/pages/attendance-scan', 2000);
      await U.waitBody(page, 'Keep the whole QR inside the frame', 15000);
      await A.waitForCondition(
        async () => {
          const text = await U.bodyText(page);
          if (text.includes('Camera unavailable')) return 'camera-error';
          if ((await page.locator('#attendance-qr-reader').count()) > 0) return 'reader';
          return false;
        },
        15000,
        250,
        'scanner camera state',
      );
      const body = await U.bodyText(page);
      expect(body).toContain('Back');
      if (body.includes('Camera unavailable')) {
        expect(body).toContain('allow camera access to scan');
        const retry = page.locator('.retry-btn, button').filter({ hasText: 'Retry' }).first();
        expect(await retry.isVisible()).toBe(true);
      } else {
        expect(await page.locator('#attendance-qr-reader').count()).toBeGreaterThan(0);
      }
    });

    await step('Retry keeps the scanner usable and Back returns Home', async () => {
      const bodyBefore = await U.bodyText(page);
      if (bodyBefore.includes('Camera unavailable')) {
        const retry = page.locator('.retry-btn, button').filter({ hasText: 'Retry' }).first();
        await retry.click();
        await U.sleep(800);
        await A.waitForCondition(
          async () => {
            const text = await U.bodyText(page);
            return (
              text.includes('Camera unavailable') ||
              text.includes('Starting camera…') ||
              (await page.locator('#attendance-qr-reader').count()) > 0 ||
              text.includes('Keep the whole QR inside the frame')
            );
          },
          12000,
          250,
          'scanner retry state',
        );
        await U.waitBody(page, 'Back', 8000);
        const afterRetry = await U.bodyText(page);
        if (afterRetry.includes('Camera unavailable')) {
          const retryAgain = page.locator('.retry-btn, button').filter({ hasText: 'Retry' }).first();
          expect(await retryAgain.isVisible()).toBe(true);
        }
      }
      const back = page.locator('.back-btn, button').filter({ hasText: 'Back' }).first();
      await back.waitFor({ state: 'visible', timeout: 6000 });
      await back.click();
      await A.waitForCondition(
        async () => (await H.currentHash(page)).includes('modules/student/pages/home'),
        10000,
        250,
        'Back navigation to Home',
      );
    });
  },
});
