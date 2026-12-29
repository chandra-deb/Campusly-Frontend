'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.special-check-window-details',
  title: 'President inspects Special Check window details',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check'],
  order: 108,
  dependsOn: [],
  description: 'Details sheet shows status, opened/closed timestamps, opened by, total marked and the appropriate Open/Close action.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await F.closeSpecialWindow(boot.id);
    await step('Open Details sheet and inspect metadata', async () => {
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Details', 15000);
      await U.clickText(page, 'Details');
      await U.waitBody(page, 'Window details', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Window details');
      expect(body).toContain('Status');
      expect(body).toContain('Opened at');
      expect(body).toContain('Opened by');
      expect(body).toContain('Closed at');
      expect(body).toContain('Total marked');
      expect(body).toContain('Open Special Check');
    });

    await step('Open action changes state and Close action closes it again', async () => {
      await page.locator('.sheet uni-button, .sheet button').filter({ hasText: 'Open Special Check' }).last().click();
      await U.sleep(1200);
      const opened = await U.bodyText(page);
      expect(opened).toMatch(/Open/);
      await U.clickText(page, 'Details');
      await U.waitBody(page, 'Window details', 10000);
      await page.locator('.sheet uni-button, .sheet button').filter({ hasText: 'Close Special Check' }).last().click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      await page.locator('.uni-modal__btn_primary').click();
      await U.sleep(1200);
      const closed = await U.bodyText(page);
      expect(closed).toContain('Closed');
    });
  },
});
