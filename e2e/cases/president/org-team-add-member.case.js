'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-add-member',
  title: 'President adds an org team member with delegated powers',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team'],
  order: 110,
  dependsOn: [],
  description: 'Add Member searches a student, requires selection, lets the president choose title/preset/expiry and saves the member.',
  run: async ({ page, expect, step }) => {
    await F.removeOrgMemberIfPresent('202383000012');
    await F.removeOrgMemberIfPresent('202383000003');
    await step('Open Add Member sheet and validate missing student', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, '+ Add Member', 15000);
      await U.clickText(page, '+ Add Member');
      await U.waitBody(page, 'Add Member', 10000);
      const saveBtn = page.locator('.sheet:visible .primary-btn').last();
      // The primary button is disabled until a student is chosen.
      const disabled = await saveBtn.getAttribute('disabled').catch(() => null);
      const cls = await saveBtn.getAttribute('class').catch(() => '');
      expect(Boolean(disabled !== null || /disabled/.test(cls || ''))).toBe(true);
    });

    await step('Search Sita, select preset and expiry, save member', async () => {
      await U.fillPlaceholder(page, 'Search by name or university student ID', 'Sita');
      await U.waitBody(page, '202383000012', 12000);
      await page.locator('.result-row').filter({ hasText: 'Sita' }).first().click();
      await U.waitBody(page, 'Change', 8000);
      await U.fillPlaceholder(page, 'Event Ops, Media Lead...', 'Audit Ops');
      await page.locator('.choice-chip').filter({ hasText: 'Event Ops' }).first().click();
      await page.locator('.choice-chip').filter({ hasText: '7 days' }).first().click();
      await page.locator('.sheet:visible .sheet-actions .primary-btn').last().click();
      await U.waitBody(page, 'Sita added to Org Team', 12000).catch(() => {});
      await U.waitBody(page, 'Audit Ops', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Sita');
      expect(body).toContain('Audit Ops');
      expect(body).toMatch(/Event Ops/);
      expect(body).toMatch(/Expires|days|left|expires/i);
      const members = await api.get('/organizations/1/members', 'president');
      const sita = (members.members || []).find((m) => m.name === 'Sita');
      expect(sita).toBeTruthy();
      expect(sita.display_title).toBe('Audit Ops');
    });
  },
});
