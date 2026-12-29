'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.create-activity-team-settings',
  title: 'President configures team registration capacity',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'team'],
  order: 67,
  dependsOn: [],
  description: 'Enabling Team registration shows leader-managed guidance, validates sizes, and review/created draft reflect team capacity settings.',
  run: async ({ page, expect, step }) => {
    const title = `Audit Team Setup ${Date.now()}`;
    await step('Enable team mode and fill team capacity settings', async () => {
      await H.nav(page, 'modules/president/pages/create-activity', 2000);
      await U.fillPlaceholder(page, 'e.g. Annual Hackathon 2026', title);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Application process', 10000);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Capacity settings', 10000);
      expect(await U.toggleSwitchNear(page, 'Team registration')).toBe(true);
      await U.sleep(500);
      const body = await U.bodyText(page);
      expect(body).toContain('Teams use immediate leader-managed registration and FIFO.');
      await U.fillPlaceholder(page, 'e.g. 2', '2');
      await U.fillPlaceholder(page, 'e.g. 4', '4');
      await U.fillPlaceholder(page, 'Empty = unlimited teams', '6');
      expect(await U.toggleSwitchNear(page, 'Enable waitlist')).toBe(true);
      await U.sleep(400);
      await U.fillPlaceholder(page, 'Optional — e.g. 5', '2');
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Registration schedule', 10000);
    });

    await step('Review summary and created draft reflect team capacity', async () => {
      await page.locator('.date-card').nth(0).click();
      await U.pickerConfirm(page);
      await page.locator('.date-card').nth(1).click();
      await U.pickerWheel(page, 2, 1);
      await U.pickerConfirm(page);
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Review and create', 12000);
      let body = await U.bodyText(page);
      expect(body).toContain('Instant team registration');
      expect(body).toContain('6 teams · 2–4 members each');
      expect(body).toContain('Waitlist 2 teams');
      await U.clickText(page, 'Create activity');
      await U.waitBody(page, title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      const list = await api.get('/activities?org_id=1&status=DRAFT&limit=100', 'president');
      const created = list.find((a) => a.title === title);
      expect(created).toBeTruthy();
      expect(created.registration_mode).toBe('TEAM');
      expect(created.team_size_min).toBe(2);
      expect(created.team_size_max).toBe(4);
      expect(created.max_teams).toBe(6);
      expect(created.has_waitlist).toBe(true);
    });
  },
});
