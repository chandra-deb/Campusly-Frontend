'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.delegated-member-org-team-denied',
  title: 'Delegated member is denied Org Team members, audit and mutations',
  role: 'none',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team', 'delegated', 'permission', 'error'],
  order: 143,
  dependsOn: [],
  description: 'Event Ops member cannot load Org Team members or audit history and gets 403 on member/acting / audit endpoints.',
  run: async ({ page, context, expect, step }) => {
    await F.ensureDelegatedMemberFixture('202383000005', 'event_ops', 'Audit Ops');
    await U.loginAs(page, context, '202383000005');

    await step('Org Team page denies a delegated member', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2400);
      await U.waitBody(page, 'Could not load Org Team', 15000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/permission to view this organization's team|permission/i);
      expect(body).not.toContain('+ Add Member');
    });

    await step('Org Team read and mutation APIs return 403', async () => {
      const members = await api.tryRequest('GET', '/organizations/1/members', '202383000005');
      expect(members.ok).toBe(false);
      expect(members.status).toBe(403);
      const audit = await api.tryRequest('GET', '/organizations/1/power-audit?limit=5', '202383000005');
      expect(audit.ok).toBe(false);
      expect(audit.status).toBe(403);
      const acting = await api.tryRequest('GET', '/organizations/1/acting-president', '202383000005');
      expect(acting.ok).toBe(false);
      expect(acting.status).toBe(403);
      const sita = await api.internalStudentId('202383000012');
      const add = await api.tryRequest('POST', '/organizations/1/members', '202383000005', {
        student_id: sita,
        powers: [],
        expires_at: null,
      });
      expect(add.ok).toBe(false);
      expect(add.status).toBe(403);
      const assign = await api.tryRequest('PUT', '/organizations/1/acting-president', '202383000005', {
        student_id: sita,
      });
      expect(assign.ok).toBe(false);
      expect(assign.status).toBe(403);
    });
  },
});
