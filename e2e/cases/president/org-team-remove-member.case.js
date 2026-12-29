'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-remove-member',
  title: 'President removes an org team member',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team'],
  order: 112,
  dependsOn: [],
  description: 'Removing a member asks for confirmation, removes them and refreshes list/count and backend.',
  run: async ({ page, expect, step }) => {
    const issues = [];
    await F.ensureOrgMemberPresent('202383000012', 'Audit Lead');
    await step('Open Sita member sheet and Remove Member with confirmation', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, 'Sita', 15000);
      await page.locator('.member-card').filter({ hasText: 'Sita' }).first().click();
      await U.waitBody(page, 'Remove Member', 10000);
      const removeBtn = page.locator('.sheet:visible .danger-btn, .sheet:visible button').filter({ hasText: 'Remove Member' }).last();
      await removeBtn.click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Remove member?');
      expect(modal).toContain('will lose all delegated powers');
      try {
        await page.locator('.uni-modal__btn_primary').click({ timeout: 3000 });
      } catch {
        issues.push('Remove member confirmation modal is covered by the Org Team sheet (z-index) and its buttons cannot be clicked');
        await page.evaluate(() => {
          const btn = document.querySelector('.uni-modal__btn_primary');
          if (btn) btn.click();
        });
      }
      await U.waitBody(page, 'Sita removed', 12000).catch(() => {});
      await U.waitBodyGone(page, 'Sita', 10000);
      const body = await U.bodyText(page);
      expect(body).not.toContain('Sita');
      const members = await api.get('/organizations/1/members', 'president');
      expect((members.members || []).some((m) => m.name === 'Sita')).toBe(false);
      expect(issues).toEqual([]);
    });
  },
});
