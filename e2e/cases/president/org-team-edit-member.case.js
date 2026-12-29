'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-edit-member',
  title: 'President edits a member title, powers or expiry',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team'],
  order: 111,
  dependsOn: [],
  description: 'Edit member sheet loads current values, saves title/preset/expiry changes and refreshes member tags/backend.',
  run: async ({ page, expect, step }) => {
    await F.ensureOrgMemberPresent('202383000012', 'Audit Ops');
    await step('Open Sita edit sheet and verify current values', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, 'Sita', 15000);
      await page.locator('.member-card').filter({ hasText: 'Sita' }).first().click();
      await U.waitBody(page, 'Save Changes', 10000);
      const sheet = page.locator('.sheet:visible').last();
      const txt = await sheet.innerText();
      expect(txt).toContain('Sita');
      expect(txt).toContain('Display title');
      expect(txt).toContain('Quick presets');
      expect(txt).toContain('Access expires');
      const input = sheet.locator('input.uni-input-input, input').first();
      expect(await input.inputValue()).toContain('Audit Ops');
    });

    await step('Change title and expiry and save', async () => {
      const sheet = page.locator('.sheet:visible').last();
      const input = sheet.locator('input.uni-input-input, input').first();
      await input.click();
      await input.fill('Audit Lead');
      await sheet.locator('.choice-chip').filter({ hasText: '30 days' }).first().click();
      await sheet.locator('.sheet-actions .primary-btn, .primary-btn').filter({ hasText: 'Save Changes' }).last().click();
      await U.waitBodyGone(page, 'Save Changes', 12000);
      await U.waitBody(page, 'Audit Lead', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Sita');
      expect(body).toContain('Audit Lead');
      expect(body).toMatch(/Expires|days|left|expires/i);
      const members = await api.get('/organizations/1/members', 'president');
      const sita = (members.members || []).find((m) => m.name === 'Sita');
      expect(sita?.display_title).toBe('Audit Lead');
    });
  },
});
