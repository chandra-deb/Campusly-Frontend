'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-add-member-validation',
  title: 'Org Team rejects duplicate, president and expired-expiry member additions',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team', 'validation', 'error'],
  order: 168,
  dependsOn: [],
  description: 'Add Member rejects an existing member and the president in the UI, and the API rejects member grants expiring in the past/in under 60 seconds.',
  run: async ({ page, expect, step }) => {
    await F.ensureOrgMemberPresent('202383000012', 'Audit Ops');

    await step('Add Member rejects duplicate member and president with clear feedback', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, '+ Add Member', 15000);
      await U.clickText(page, '+ Add Member');
      await U.waitBody(page, 'Add Member', 10000);
      await U.fillPlaceholder(page, 'Search by name or university student ID', 'Sita');
      await U.waitBody(page, '202383000012', 12000);
      await page.locator('.result-row').filter({ hasText: 'Sita' }).first().click();
      await U.waitBody(page, 'Change', 8000);
      await page.locator('.sheet:visible .sheet-actions .primary-btn').last().click();
      await U.waitBodyMatch(page, /already an active member|already an org member/i, 12000);

      await page.locator('.sheet:visible .selected-card .link-btn').filter({ hasText: 'Change' }).first().click();
      await U.fillPlaceholder(page, 'Search by name or university student ID', 'Shiva');
      await U.waitBody(page, '202383000001', 12000);
      await page.locator('.result-row').filter({ hasText: 'Shiva' }).first().click();
      await U.waitBody(page, 'Change', 8000);
      await page.locator('.sheet:visible .sheet-actions .primary-btn').last().click();
      await U.waitBodyMatch(page, /Cannot add the organization's president|president cannot be modified/i, 12000);

      const members = await api.get('/organizations/1/members', 'president');
      expect((members.members || []).filter((m) => m.name === 'Sita')).toHaveLength(1);
      expect((members.members || []).some((m) => m.name === 'Shiva')).toBe(false);
    });

    await step('API rejects member grants with past or under-60-second expiry', async () => {
      await F.ensureNotOrgMember('202383000017');
      const sid = await api.internalStudentId('202383000017');
      const past = await api.tryRequest('POST', '/organizations/1/members', 'president', {
        student_id: sid,
        display_title: 'Expired Add',
        powers: [],
        expires_at: new Date(Date.now() - 3600e3).toISOString(),
      });
      expect(past.ok).toBe(false);
      expect(past.status).toBe(422);
      const soon = await api.tryRequest('POST', '/organizations/1/members', 'president', {
        student_id: sid,
        display_title: 'Soon Expiry Add',
        powers: [],
        expires_at: new Date(Date.now() + 30e3).toISOString(),
      });
      expect(soon.ok).toBe(false);
      expect(soon.status).toBe(422);
      const members = await api.get('/organizations/1/members', 'president');
      expect((members.members || []).some((m) => m.student_id === sid)).toBe(false);
    });
  },
});
