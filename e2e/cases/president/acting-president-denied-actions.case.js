'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.acting-president-denied-actions',
  title: 'Acting president cannot manage Org Team members or acting assignments',
  role: 'none',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team', 'acting-president', 'permission', 'error'],
  order: 141,
  dependsOn: [],
  description: 'Org Team shows read-only banners and hides Add/Remove/Assign controls for an acting president; member and acting mutations return 403.',
  run: async ({ page, context, expect, step }) => {
    const fixture = await F.ensureActingPresidentFixture('202383000003');
    await U.loginAs(page, context, '202383000003');

    await step('Org Team shows read-only members and acting tabs', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2400);
      await U.waitBody(page, 'Org Team', 15000);
      await U.waitBody(page, 'Shiva', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Only the organization President can add, remove, or change member permissions.');
      expect(body).not.toContain('+ Add Member');
      expect(await page.locator('.member-card.tappable').count()).toBe(0);
      await U.clickText(page, 'Acting Presidents');
      await U.waitBody(page, 'Acting Presidents', 10000);
      const actingBody = await U.bodyText(page);
      expect(actingBody).toContain('Only the organization’s real president can change the acting president.');
      expect(actingBody).not.toContain('Assign acting president');
      expect(await page.locator('.acting-person button').count()).toBe(0);
    });

    await step('Acting president API mutations are rejected with 403', async () => {
      const sita = await api.internalStudentId('202383000012');
      const add = await api.tryRequest('POST', '/organizations/1/members', '202383000003', {
        student_id: sita,
        display_title: 'Denied Acting Add',
        powers: [],
        expires_at: null,
      });
      expect(add.ok).toBe(false);
      expect(add.status).toBe(403);
      const assign = await api.tryRequest('PUT', '/organizations/1/acting-president', '202383000003', {
        student_id: sita,
      });
      expect(assign.ok).toBe(false);
      expect(assign.status).toBe(403);
      const revoke = await api.tryRequest(
        'DELETE',
        `/organizations/1/acting-president/${fixture.studentId}`,
        '202383000003',
      );
      expect(revoke.ok).toBe(false);
      expect(revoke.status).toBe(403);
      const patch = await api.tryRequest(
        'PATCH',
        `/organizations/1/members/${fixture.studentId}`,
        '202383000003',
        { display_title: 'Denied Title' },
      );
      expect(patch.ok).toBe(false);
      expect(patch.status).toBe(403);
    });
  },
});
