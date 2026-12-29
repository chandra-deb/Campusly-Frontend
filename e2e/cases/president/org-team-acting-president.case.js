'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-acting-president',
  title: 'President assigns and revokes an acting president',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team'],
  order: 113,
  dependsOn: [],
  description: 'Acting Presidents tab assigns a searched student, shows assigned time/tag, and removes with confirmation.',
  run: async ({ page, expect, step }) => {
    const ganeshInternal = await api.internalStudentId('202383000003');
    await api.del(`/organizations/1/acting-president/${ganeshInternal}`, 'president').catch(() => {});
    await step('Assign Ganesh as acting president', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, 'Acting Presidents', 15000);
      await U.clickText(page, 'Acting Presidents');
      await U.waitBody(page, 'Acting Presidents', 10000);
      await U.clickText(page, 'Assign acting president');
      await U.waitBody(page, 'Assign acting president', 10000);
      await U.fillPlaceholder(page, 'Search by name or university student ID', 'Ganesh');
      await U.waitBody(page, '202383000003', 12000);
      await page.locator('.result-row').filter({ hasText: 'Ganesh' }).first().click();
      await U.waitBody(page, 'Confirm assignment', 10000);
      await U.clickText(page, 'Confirm assignment');
      await U.waitBody(page, 'Ganesh', 12000);
      await U.sleep(500);
      const body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Acting');
      expect(body).toContain('Assigned');
      const acting = await api.get('/organizations/1/acting-president', 'president');
      expect((acting.acting_presidents || []).some((p) => p.name === 'Ganesh')).toBe(true);
    });

    await step('Remove acting president with confirmation', async () => {
      const person = page.locator('.acting-person').filter({ hasText: 'Ganesh' }).first();
      await person.locator('button, uni-button').filter({ hasText: 'Remove' }).click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Remove acting president?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBodyGone(page, 'Ganesh', 12000);
      await U.sleep(600);
      const acting = await api.get('/organizations/1/acting-president', 'president');
      expect((acting.acting_presidents || []).some((p) => p.name === 'Ganesh')).toBe(false);
    });
  },
});
