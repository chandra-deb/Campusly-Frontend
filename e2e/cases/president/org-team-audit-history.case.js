'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-audit-history',
  title: 'President reviews org team change history',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team'],
  order: 114,
  dependsOn: [],
  description: 'Change History shows power grant/revoke audit rows with actor, target, state and Asia/Shanghai timestamps.',
  run: async ({ page, expect, step }) => {
    await step('Ensure audit history has entries', async () => {
      const before = await api.get('/organizations/1/power-audit?limit=50', 'president');
      if (!before.entries || before.entries.length === 0) {
        await F.ensureOrgMemberPresent('202383000012', 'Audit Ops');
        await F.removeOrgMemberIfPresent('202383000012');
      }
    });

    await step('Open Change History tab and inspect audit rows', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, 'Change History', 15000);
      await U.clickText(page, 'Change History');
      await U.waitBody(page, 'Change History (Audit)', 12000);
      await U.sleep(1200);
      const body = await U.bodyText(page);
      expect(body).toContain('Who granted or revoked which powers, in Asia/Shanghai time.');
      expect(body).toMatch(/Granted|Revoked/);
      expect(body).toContain('Shiva');
      const audit = await api.get('/organizations/1/power-audit?limit=50', 'president');
      expect((audit.entries || []).length).toBeGreaterThan(0);
    });
  },
});
