'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.special-check-window-action-errors',
  title: 'President sees Special Check window race errors and can cancel closing',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'error', 'window'],
  order: 188,
  dependsOn: [],
  description: 'Opening an already-open window shows the conflict toast; closing can be cancelled; closing an externally-closed window shows the server error and refreshes to Closed.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialWindowActivity();
    try {
      await F.closeSpecialWindow(fx.id);
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Special Check', 15000);
      await U.waitBody(page, 'Not opened', 10000).catch(() => {});

      await step('Open conflict refreshes the page to the already-open state', async () => {
        await F.openSpecialWindow(fx.id);
        await U.clickText(page, 'Open');
        await A.waitForToast(page, 'A special check window is already open', 8000);
        await U.waitBody(page, 'Close', 12000);
        const current = await api.get(`/activities/${fx.id}/special-checks/window`, 'president');
        expect(current.is_open).toBe(true);
      });

      await step('Closing confirmation can be cancelled', async () => {
        await U.clickText(page, 'Close');
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modal = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modal).toContain('Close Special Check?');
        expect(modal).toContain('This invalidates all student QR codes immediately. Marks are kept.');
        await U.cancelModal(page, 3000);
        await U.sleep(400);
        expect(await U.modalVisible(page, 500)).toBe(false);
        const current = await api.get(`/activities/${fx.id}/special-checks/window`, 'president');
        expect(current.is_open).toBe(true);
        expect(await U.bodyText(page)).toContain('Close');
      });

      await step('Closing an externally-closed window reports the server error and refreshes', async () => {
        await F.closeSpecialWindow(fx.id);
        await U.clickText(page, 'Close');
        expect(await U.modalVisible(page, 5000)).toBe(true);
        await page.locator('.uni-modal__btn_primary').first().click();
        await A.waitForToast(page, 'no open special check window', 8000);
        await U.waitBodyMatch(page, /Closed|Not opened/, 10000);
        const current = await api.get(`/activities/${fx.id}/special-checks/window`, 'president');
        expect(current.is_open).toBe(false);
      });
    } finally {
      await F.closeSpecialWindow(fx.id).catch(() => {});
    }
  },
});
