'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.link-existing-activity-role',
  title: 'President links an existing activity as a role',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'roles'],
  order: 73,
  dependsOn: [],
  description: 'Link Existing Activity selects a standalone draft and adds it as a linked child role with Open/Unlink controls.',
  run: async ({ page, expect, step }) => {
    const host = await F.ensureLinkHostActivity();
    const child = await F.ensureLinkChildDraft();
    const roleLabel = `Audit Linked Role ${Date.now() % 10000}`;
    await step('Open host roles and Link Existing Activity', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${host.id}`, 2400);
      await U.waitBody(page, host.title, 15000);
      const roles = (await api.get(`/activities/${host.id}/roles`, 'president')).roles || [];
      if (roles.length > 1) {
        await U.clickText(page, 'Manage roles');
      } else {
        // With a single role, tapping the host role card opens the Manage roles sheet.
        await page.locator('.role-single').first().click();
      }
      await U.waitBody(page, 'Manage roles', 10000).catch(() => {});
      await U.waitBody(page, 'Link Existing Activity', 10000);
      await U.clickText(page, 'Link Existing Activity');
      await U.waitBody(page, 'Choose a standalone DRAFT or PUBLISHED activity', 12000);
    });

    await step('Select candidate, label and link the activity', async () => {
      const candidate = page.locator('.link-candidate').filter({ hasText: child.title }).first();
      await candidate.waitFor({ state: 'visible', timeout: 10000 });
      await candidate.click();
      await U.fillPlaceholder(page, 'e.g. Audience, Volunteer', roleLabel);
      const link = page.locator('.role-form-sheet uni-button, .role-form-sheet button').filter({ hasText: 'Link Activity' }).last();
      await link.click();
      await U.waitBodyGone(page, 'Link Existing Activity', 12000);
      await U.waitBody(page, roleLabel, 12000);
      let body = await U.bodyText(page);
      expect(body).toContain(roleLabel);
      // Linked role Open / Unlink controls live in the Manage roles sheet.
      await U.clickText(page, 'Manage roles');
      await U.waitBody(page, 'Unlink', 10000);
      body = await U.bodyText(page);
      const roleRow = page.locator('.manage-roles-sheet .role-row').filter({ hasText: roleLabel }).first();
      await expect(roleRow.getByText('Open', { exact: true })).toBeVisible();
      await expect(roleRow.getByText('Unlink', { exact: true })).toBeVisible();
      const rolesResponse = await api.get(`/activities/${host.id}/roles`, 'president');
      const linked = (rolesResponse.roles || []).find((r) => r.id === child.id);
      expect(linked).toBeTruthy();
      expect(linked.role_label).toBe(roleLabel);
      expect(Number(rolesResponse.host_activity_id)).toBe(host.id);
      const childDetail = await api.get(`/activities/${child.id}`, 'president');
      expect(childDetail.parent_activity_id).toBe(host.id);
    });
  },
});
