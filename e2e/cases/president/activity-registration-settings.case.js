'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.activity-registration-settings',
  title: 'President edits draft registration settings',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'settings'],
  order: 77,
  dependsOn: [],
  description: 'Draft registration settings show current values, validate invalid input and save with refreshed activity state.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSettingsDraftActivity();
    await step('Open draft registration settings', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Registration settings', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('ADMISSION SETTINGS');
      expect(body).toContain('Draft');
      expect(body).toContain('Individual');
      expect(body).toContain('Maximum participants');
      expect(body).toContain('Save draft registration settings');
      const input = page.locator('.settings-card input.uni-input-input, .settings-card input').first();
      expect(await input.inputValue()).toContain('12');
    });

    await step('Invalid input shows inline validation error', async () => {
      const input = page.locator('.settings-card input.uni-input-input, .settings-card input').first();
      await input.click();
      await input.fill('0');
      await U.clickText(page, 'Save draft registration settings');
      await U.waitBody(page, 'Limits must be positive integers', 8000);
    });

    await step('Save valid settings and verify refreshed state/backend', async () => {
      const input = page.locator('.settings-card input.uni-input-input, .settings-card input').first();
      await input.click();
      await input.fill('30');
      expect(await U.toggleSwitchNear(page, 'Enable waitlist')).toBe(true);
      await U.sleep(400);
      const waitInput = page.locator('.settings-card input.uni-input-input, .settings-card input').last();
      await waitInput.click();
      await waitInput.fill('15');
      await U.clickText(page, 'Save draft registration settings');
      await U.waitBody(page, 'Settings saved', 12000).catch(() => {});
      const detail = await api.get(`/activities/${fx.id}`, 'president');
      expect(detail.max_participants).toBe(30);
      expect(detail.has_waitlist).toBe(true);
      expect(detail.waitlist_max).toBe(15);
      await U.sleep(800);
      const refreshedMax = page.locator('.settings-card input.uni-input-input, .settings-card input').first();
      const refreshedWait = page.locator('.settings-card input.uni-input-input, .settings-card input').last();
      expect(await refreshedMax.inputValue()).toBe('30');
      expect(await refreshedWait.inputValue()).toBe('15');
      const body = await U.bodyText(page);
      expect(body).toContain('Registration settings');
    });
  },
});
