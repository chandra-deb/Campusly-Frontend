'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.org-team-view-members',
  title: 'President views org team members and president',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team'],
  order: 109,
  dependsOn: [],
  description: 'Org Team Members tab shows sitting president, member count/list, tabs and Add Member action.',
  run: async ({ page, expect, step }) => {
    await step('Open Org Team Members tab', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, 'Org Team', 15000);
      await U.waitBody(page, 'Members', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('President');
      expect(body).toContain('Shiva');
      expect(body).toContain('202383000001');
      expect(body).toContain('member');
      expect(body).toContain('+ Add Member');
      expect(body).toContain('Acting Presidents');
      expect(body).toContain('Change History');
      expect(body).toContain('COMPUTER ENGINEERING STUDENT SOCIETY (CESS)');
    });
  },
});
