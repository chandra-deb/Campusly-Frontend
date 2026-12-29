'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-switch-org',
  title: 'President switches organizations in Org Team',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team'],
  order: 115,
  dependsOn: [],
  description: 'With multiple organizations the org switcher reloads members/acting/audit data for the selected organization.',
  run: async ({ page, expect, step }) => {
    const second = await F.createSecondOrgFixture();
    await F.removeOrgMemberIfPresent('202383000003');
    const ganeshInternal = await api.internalStudentId('202383000003');
    const existing = await api.get(`/organizations/${second.orgId}/members`, 'president').catch(() => null);
    if (!existing || !(existing.members || []).some((m) => m.name === 'Ganesh')) {
      await api
        .post(`/organizations/${second.orgId}/members`, 'president', {
          student_id: ganeshInternal,
          display_title: 'Secondary Ops',
          preset_id: 'event_ops',
          powers: null,
          expires_at: new Date(Date.now() + 7 * 86400e3).toISOString(),
        })
        .catch(() => {});
    }

    await step('Open Org Team and verify organization chips', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2400);
      await U.waitBody(page, 'Org Team', 15000);
      const pills = page.locator('.org-pill');
      await pills.first().waitFor({ state: 'visible', timeout: 10000 });
      const labels = (await pills.allInnerTexts()).map((t) => t.trim());
      expect(labels.some((l) => l.includes('Computer Engineering Student Society'))).toBe(true);
      expect(labels.some((l) => l.includes(second.name))).toBe(true);
    });

    await step('Switch to secondary organization and verify members + acting tab reload', async () => {
      await page.locator('.org-pill').filter({ hasText: second.name }).first().click();
      await U.waitBody(page, second.name, 12000);
      await U.waitBody(page, 'Ganesh', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Secondary Ops');
      await U.clickText(page, 'Acting Presidents');
      await U.waitBody(page, 'No acting president assigned', 12000);
      await U.clickText(page, 'Change History');
      await U.waitBody(page, 'Change History (Audit)', 12000);
      await U.sleep(800);
    });

    await step('Switch back to CESS organization', async () => {
      await page.locator('.org-pill').filter({ hasText: 'Computer Engineering Student Society' }).first().click();
      await U.waitBody(page, 'Computer Engineering Student Society (CESS)', 12000);
      await U.sleep(600);
      await U.clickText(page, 'Members');
      await U.sleep(800);
      const body = await U.bodyText(page);
      expect(body).toContain('Computer Engineering Student Society (CESS)');
      expect(body).not.toContain('Secondary Ops');
    });
  },
});
