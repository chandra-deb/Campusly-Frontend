'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.org-team-audit-filter-limit',
  title: 'Org Team audit history supports student filter and bounded pagination limits',
  role: 'president',
  route: 'modules/president/pages/org-team',
  tags: ['ui', 'president', 'org-team', 'audit', 'filter', 'pagination'],
  order: 170,
  dependsOn: [],
  description: 'Audit history API filters by student_id, honors limit 1–100, rejects invalid limits, and the UI shows the bounded latest audit rows in Asia/Shanghai.',
  run: async ({ page, expect, step }) => {
    await F.ensureNotOrgMember('202383000015');
    const sid = await api.internalStudentId('202383000015');

    await step('Generate audit entries for one member', async () => {
      await api.post('/organizations/1/members', 'president', {
        student_id: sid,
        display_title: 'Audit Filter Target',
        powers: ['registration.review'],
        expires_at: F.iso(Date.now() + 7 * 86400e3),
      });
      await api.put(`/organizations/1/members/${sid}/powers`, 'president', {
        preset_id: 'event_ops',
        preset_expires_at: F.iso(Date.now() + 14 * 86400e3),
        powers: null,
      });
      await api.del(`/organizations/1/members/${sid}`, 'president');
    });

    await step('API filters by student and enforces limit bounds', async () => {
      const all = await api.get('/organizations/1/power-audit?limit=100', 'president');
      const entries = all.entries || [];
      expect(entries.length).toBeGreaterThanOrEqual(4);
      const filtered = await api.get(
        `/organizations/1/power-audit?student_id=${sid}&limit=100`,
        'president',
      );
      expect((filtered.entries || []).length).toBeGreaterThanOrEqual(4);
      expect((filtered.entries || []).every((entry) => entry.student_id === sid)).toBe(true);
      const allIds = new Set(entries.map((entry) => entry.id));
      expect(filtered.entries.every((entry) => allIds.has(entry.id))).toBe(true);

      const limitTwo = await api.get('/organizations/1/power-audit?limit=2', 'president');
      expect((limitTwo.entries || []).length).toBe(2);
      expect(limitTwo.entries.map((entry) => entry.id)).toEqual(entries.slice(0, 2).map((entry) => entry.id));
      const filteredTwo = await api.get(
        `/organizations/1/power-audit?student_id=${sid}&limit=2`,
        'president',
      );
      expect((filteredTwo.entries || []).length).toBe(2);
      expect(filteredTwo.entries.every((entry) => entry.student_id === sid)).toBe(true);

      const zero = await api.tryRequest('GET', '/organizations/1/power-audit?limit=0', 'president');
      expect(zero.ok).toBe(false);
      expect(zero.status).toBe(422);
      const tooMany = await api.tryRequest('GET', '/organizations/1/power-audit?limit=101', 'president');
      expect(tooMany.ok).toBe(false);
      expect(tooMany.status).toBe(422);
      const badStudent = await api.tryRequest(
        'GET',
        '/organizations/1/power-audit?student_id=0',
        'president',
      );
      expect(badStudent.ok).toBe(false);
      expect(badStudent.status).toBe(422);
    });

    await step('UI Change History shows the bounded audit rows for the target', async () => {
      await H.nav(page, 'modules/president/pages/org-team', 2200);
      await U.waitBody(page, 'Change History', 15000);
      await U.clickText(page, 'Change History');
      await U.waitBody(page, 'Change History (Audit)', 12000);
      await U.waitBody(page, 'Surya', 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/Granted|Revoked/);
      expect(body).toContain('Asia/Shanghai time');
      const uiRows = await page.locator('.audit-row').count();
      const all = await api.get('/organizations/1/power-audit?limit=100', 'president');
      expect(uiRows).toBeGreaterThan(0);
      expect(uiRows).toBeLessThanOrEqual(50);
      expect(uiRows).toBe(Math.min(50, (all.entries || []).length));
    });
  },
});
