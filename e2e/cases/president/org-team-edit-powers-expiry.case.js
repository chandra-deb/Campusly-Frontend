'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-edit-powers-expiry',
  title: 'President changes member powers preset and expiry from the edit sheet',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team', 'powers', 'expiry'],
  order: 169,
  dependsOn: [],
  description: 'Editing a member from Event Ops/7 days to Applications Reviewer/30 days updates list tags, backend direct/effective powers, expiry and /auth/me access.',
  run: async ({ page, expect, step }) => {
    await F.removeOrgMemberIfPresent('202383000010');
    await F.ensureOrgMemberPresent('202383000010', 'Audit Powers');

    await step('Edit sheet loads current preset/expiry and saves new preset/expiry', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, 'Kartikeya', 15000);
      const card = page.locator('.member-card').filter({ hasText: 'Kartikeya' }).first();
      const before = await card.innerText();
      expect(before).toContain('Event Ops');
      expect(before).toMatch(/Expires|days|left|expires/i);
      await card.click();
      await U.waitBody(page, 'Save Changes', 10000);
      const sheet = page.locator('.sheet:visible').last();
      await sheet.locator('.choice-chip').filter({ hasText: 'Applications Reviewer' }).first().click();
      await sheet.locator('.choice-chip').filter({ hasText: '30 days' }).first().click();
      await sheet.locator('.sheet-actions .primary-btn').last().click();
      await U.waitBodyGone(page, 'Save Changes', 12000);
      await page
        .locator('.member-card')
        .filter({ hasText: 'Kartikeya' })
        .filter({ hasText: 'Applications Reviewer' })
        .first()
        .waitFor({ state: 'visible', timeout: 12000 });
      const after = await page.locator('.member-card').filter({ hasText: 'Kartikeya' }).first().innerText();
      expect(after).toContain('Applications Reviewer');
      expect(after).toMatch(/Expires|days|left|expires/i);
    });

    await step('Backend powers, expiry and member /auth/me reflect the change', async () => {
      const members = await api.get('/organizations/1/members', 'president');
      const member = (members.members || []).find((m) => m.name === 'Kartikeya');
      expect(member).toBeTruthy();
      expect(member.direct_powers.map((grant) => grant.power)).toEqual(['registration.review']);
      expect(member.effective_powers).toEqual(
        expect.arrayContaining(['registration.review', 'registration.read', 'activity.read_internal']),
      );
      expect(member.effective_powers).not.toContain('attendance.manage');
      const expiry = Date.parse(member.direct_powers[0].expires_at);
      expect(expiry).toBeGreaterThan(Date.now() + 29 * 86400e3);
      expect(expiry).toBeLessThanOrEqual(Date.now() + 31 * 86400e3);

      const me = await api.get('/auth/me', '202383000010');
      const role = (me.organization_roles || []).find((item) => Number(item.org_id) === 1);
      expect(role).toBeTruthy();
      expect(role.powers).toContain('registration.review');
      expect(role.powers).not.toContain('attendance.manage');
    });
  },
});
