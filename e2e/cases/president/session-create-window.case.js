'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.session-create-window',
  title: 'President creates a live or scheduled attendance window',
  role: 'president',
  route: 'modules/president/pages/president-session-detail',
  tags: ['ui', 'president', 'session'],
  order: 79,
  dependsOn: [],
  description: 'Add window sheet creates a live attendance window with chosen duration and lists it with status/actions.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let createdId = null;
    try {
      await step('Open Session Details and Add window', async () => {
        const existing = await api.get(`/attendance/sessions/${boot.session2Id}/windows`, 'president').catch(() => []);
        for (const w of existing || []) await F.deleteWindow(w.id);
        await H.nav(page, `modules/president/pages/president-session-detail?activityId=${boot.id}&sessionId=${boot.session2Id}`, 2400);
        await U.waitBody(page, 'Add window', 15000);
        await U.clickText(page, 'Add window');
        await U.waitBody(page, 'New attendance window', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Start now');
        expect(body).toContain('Schedule');
        expect(body).toContain('Duration');
      });

      await step('Create a 15-minute live window', async () => {
        await U.clickText(page, '15 min');
        await U.clickText(page, 'Start window');
        await U.waitBodyGone(page, 'New attendance window', 12000);
        await U.waitBody(page, 'Window 1', 12000);
        const windows = await api.get(`/attendance/sessions/${boot.session2Id}/windows`, 'president');
        expect(windows.length).toBe(1);
        createdId = windows[0].id;
        expect(windows[0].is_active).toBe(true);
        expect(['VOLUNTEER', 'STATIC_QR']).toContain(windows[0].attendance_mode);
        const body = await U.bodyText(page);
        expect(body).toMatch(/Live|Active/);
        expect(body).toContain('Extend');
        expect(body).toContain('Show QR');
        expect(body).toContain('Delete');
      });
    } finally {
      if (createdId) await F.deleteWindow(createdId);
    }
  },
});
