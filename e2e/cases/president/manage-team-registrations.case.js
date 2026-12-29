'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.manage-team-registrations',
  title: 'President manages team registrations and statuses',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team'],
  order: 93,
  dependsOn: [],
  description: 'Team manager shows capacity metadata, team cards, roster/manage/history tabs, and a reasoned team management operation with confirmation.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePresidentTeamActivity();
    await step('Open team registrations manager', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Team registrations', 15000);
      await U.waitBody(page, fx.team.name, 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/team places filled|confirmed teams/);
      expect(body).toContain('members');
      expect(body).toContain('Confirmed');
      expect(body).toContain('Ganesh');
      expect(body).toContain('2 members');
      expect(body).toContain('History');
    });

    await step('Open team sheet and inspect roster + manage controls', async () => {
      await page.locator('.team-card').filter({ hasText: fx.team.name }).first().click();
      await U.waitBody(page, 'Members', 10000);
      const sheetText = await U.bodyText(page);
      expect(sheetText).toContain('Members');
      expect(sheetText).toContain('Manage');
      expect(sheetText).toContain('History');
      expect(sheetText).toContain('Lakshmi');
      expect(sheetText).toContain('Leader');
      await page.locator('.sheet-tab').filter({ hasText: 'Manage' }).first().click();
      await U.waitBody(page, 'Reason for this change', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Action');
      expect(body).toContain('Reason for this change');
      expect(body).toContain('Add members');
    });

    await step('Perform a reasoned team action with confirmation', async () => {
      // Choose Cancel team from the uni-app selector picker and submit with a reason.
      const actionField = page.locator('.team-sheet .picker-field').first();
      await actionField.click();
      await U.sleep(500);
      const column = page.locator('uni-picker-view-column').first();
      const columnBox = await column.boundingBox();
      expect(columnBox).toBeTruthy();
      const cx = columnBox.x + columnBox.width / 2;
      const cy = columnBox.y + columnBox.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) {
        await page.mouse.move(cx, cy - (100 * i) / 10);
        await U.sleep(20);
      }
      await page.mouse.up();
      await U.sleep(500);
      await page.locator('.uni-picker-action-confirm').first().click();
      await U.sleep(600);
      expect(await actionField.innerText()).toContain('Cancel team');
      const textarea = page.locator('.team-sheet textarea').first();
      await textarea.click();
      await textarea.fill('Audit team management reason');
      const submit = page.locator('.team-sheet .sheet-footer uni-button, .team-sheet .sheet-footer button').last();
      await submit.click();
      expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
      await U.waitBody(page, 'Team updated', 12000);
      const teams = await api.get(`/activities/${fx.id}/teams`, 'president');
      const team = (teams.teams || []).find((t) => t.team_id === fx.team.team_id);
      expect(team?.status).toBe('CANCELLED');
      await page.locator('.sheet-tab').filter({ hasText: 'History' }).first().click();
      const entry = page
        .locator('.history-entry')
        .filter({ hasText: 'Team cancelled' })
        .filter({ hasText: 'Audit team management reason' })
        .first();
      await entry.waitFor({ state: 'visible', timeout: 12000 });
      expect(await entry.innerText()).toMatch(/override/i);
    });
  },
});
