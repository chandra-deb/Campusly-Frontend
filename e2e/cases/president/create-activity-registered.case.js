'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.create-activity-registered',
  title: 'President creates a registered activity draft',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create'],
  order: 65,
  dependsOn: [],
  description: 'Completing the registered wizard with capacity, waitlist and schedule creates a DRAFT activity and opens its manage detail.',
  run: async ({ page, expect, step }) => {
    const title = `Audit Created Registered ${Date.now()}`;
    await step('Fill Basic info and Capacity settings', async () => {
      await H.nav(page, 'modules/president/pages/create-activity', 2000);
      await U.fillPlaceholder(page, 'e.g. Annual Hackathon 2026', title);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Application process', 10000);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Capacity settings', 10000);
      await U.fillPlaceholder(page, 'Leave empty for unlimited', '25');
      expect(await U.toggleSwitchNear(page, 'Enable waitlist')).toBe(true);
      await U.sleep(400);
      await U.fillPlaceholder(page, 'Optional — e.g. 20', '10');
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Registration schedule', 10000);
    });

    await step('Set registration schedule through date pickers and review summary', async () => {
      await page.locator('.date-card').nth(0).click();
      await U.pickerConfirm(page);
      await page.locator('.date-card').nth(1).click();
      await U.pickerWheel(page, 2, 1);
      await U.pickerConfirm(page);
      await U.waitBody(page, 'Registration timeline', 8000);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Review and create', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain(title);
      expect(body).toContain('Instant registration');
      expect(body).toContain('25 participants · Waitlist 10');
    });

    await step('Create activity navigates to DRAFT manage detail and backend stores it', async () => {
      await U.clickText(page, 'Create activity');
      await U.waitBody(page, 'Manage Activity', 15000).catch(() => {});
      await U.waitBody(page, title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/president/pages/president-activity-detail');
      const list = await api.get('/activities?org_id=1&status=DRAFT&limit=100', 'president');
      const created = list.find((a) => a.title === title);
      expect(created).toBeTruthy();
      expect(created.max_participants).toBe(25);
      expect(created.has_waitlist).toBe(true);
      expect(created.waitlist_max).toBe(10);
      expect(Date.parse(created.registration_close)).toBeGreaterThan(Date.parse(created.registration_open));
    });
  },
});
