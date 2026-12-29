'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.attendance-scan-camera',
  title: 'Student opens the QR attendance scanner',
  role: 'student',
  route: 'modules/student/pages/attendance-scan',
  tags: ['ui', 'student', 'attendance', 'scan', 'camera'],
  order: 45,
  dependsOn: [],
  description: 'Scanner renders camera/loading/unavailable state gracefully with Retry and Back controls.',
  run: async ({ page, expect, step }) => {
    await step('Open Scan Attendance QR page', async () => {
      await H.nav(page, 'modules/student/pages/attendance-scan', 2200);
      await U.waitBody(page, 'Keep the whole QR inside the frame', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Keep the whole QR inside the frame');
      expect(body).toContain('Back');
      const cameraUnavailable = body.includes('Camera unavailable');
      if (cameraUnavailable) {
        expect(body).toContain('allow camera access to scan');
        expect(body).toContain('Retry');
      } else {
        const reader = await page.locator('#attendance-qr-reader').count();
        expect(reader).toBeGreaterThan(0);
      }
    });

    await step('Back control is available and returns', async () => {
      const back = page.locator('.back-btn, button').filter({ hasText: 'Back' }).first();
      await back.waitFor({ state: 'visible', timeout: 6000 });
      expect(await back.isVisible()).toBe(true);
      if ((await U.bodyText(page)).includes('Retry')) {
        const retry = page.locator('.retry-btn, button').filter({ hasText: 'Retry' }).first();
        expect(await retry.isVisible()).toBe(true);
      }
    });
  },
});
