'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.acting-president-allowed-access',
  title: 'Acting president gets delegated management access but read-only Org Team',
  role: 'none',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'president', 'org-team', 'acting-president', 'permission', 'roles'],
  order: 140,
  dependsOn: [],
  description: 'Assigned acting president sees Acting President dashboard and Org Team/audit read access with can_manage_members false.',
  run: async ({ page, context, expect, step }) => {
    await F.ensureActingPresidentFixture('202383000003');

    await step('Acting president sees the Manage card and tab', async () => {
      await U.loginAs(page, context, '202383000003');
      await H.nav(page, 'modules/student/pages/me', 2000);
      await U.waitBody(page, 'STUDENT PROFILE', 12000);
      await U.waitBodyMatch(page, /manage organization · acting president/i, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Acting President · You have temporary president access for this organization.');
      const labels = await page.locator('.u-tabbar-item__text').allInnerTexts();
      expect(labels.map((t) => t.trim())).toContain('Manage');
    });

    await step('Acting president opens dashboard, Org Team and audit history', async () => {
      await H.nav(page, 'modules/president/pages/president-activity-list', 2400);
      await U.waitBody(page, 'Acting President dashboard', 12000);
      expect(await page.locator('[aria-label="Org Team"]').isVisible()).toBe(true);
      expect(await page.locator('[aria-label="Create activity"]').isVisible()).toBe(true);
      await U.clickAria(page, 'Org Team');
      await U.waitBody(page, 'Org Team', 12000);
      await U.waitBody(page, 'Shiva', 12000);
      const orgBody = await U.bodyText(page);
      expect(orgBody).toContain('COMPUTER ENGINEERING STUDENT SOCIETY (CESS)');
      expect(orgBody).toContain('Only the organization President can add, remove, or change member permissions.');
      await U.clickText(page, 'Change History');
      await U.waitBody(page, 'Change History (Audit)', 12000);
      await U.sleep(800);
      const audit = await api.get('/organizations/1/power-audit?limit=5', '202383000003');
      expect(Array.isArray(audit.entries)).toBe(true);
      const members = await api.get('/organizations/1/members', '202383000003');
      expect(members.can_manage_members).toBe(false);
    });
  },
});
