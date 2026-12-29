'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.special-check-open-close-window',
  title: 'President opens and closes the Special Check window',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check'],
  order: 103,
  dependsOn: [],
  description: 'Open/Close Special Check toggles status pill, timestamps and server state with success feedback.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await F.closeSpecialWindow(boot.id);
    await step('Open Special Checks page and open window', async () => {
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Special Check', 15000);
      await U.waitBody(page, 'AI & Python Bootcamp', 12000);
      let body = await U.bodyText(page);
      expect(body).toMatch(/Closed|Not opened/);
      await U.clickText(page, 'Open');
      await U.waitBody(page, 'Open', 12000);
      await U.sleep(700);
      const win = await api.get(`/activities/${boot.id}/special-checks/window`, 'president');
      expect(win.is_open).toBe(true);
      expect(win.opened_at).toBeTruthy();
    });

    await step('Details sheet shows metadata and Close Special Check closes window', async () => {
      await U.clickText(page, 'Details');
      await U.waitBody(page, 'Window details', 10000);
      let body = await U.bodyText(page);
      expect(body).toContain('Opened at');
      expect(body).toContain('Opened by');
      expect(body).toContain('Total marked');
      const closeButton = page.locator('.sheet uni-button, .sheet button').filter({ hasText: 'Close Special Check' }).last();
      await closeButton.click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Close Special Check?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBody(page, 'Closed', 12000);
      await U.sleep(600);
      const win = await api.get(`/activities/${boot.id}/special-checks/window`, 'president');
      expect(win.is_open).toBe(false);
      expect(win.closed_at).toBeTruthy();
    });
  },
});
