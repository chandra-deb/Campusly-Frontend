'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.session-schedule-window-overlap',
  title: 'Session Details rejects overlapping scheduled attendance windows',
  role: 'president',
  route: 'modules/president/pages/president-session-detail',
  tags: ['ui', 'president', 'session', 'attendance', 'validation'],
  order: 173,
  dependsOn: [],
  description: 'When a scheduled window already exists, Add window Schedule mode reports the overlap, disables Schedule window, and leaves backend windows unchanged.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureLiveSessionActivity();
    let existingId = null;
    try {
      await F.deleteAllSessionWindows(fx.sessionId);
      await step('Prepare an existing scheduled window', async () => {
        const now = Date.now();
        const win = await F.createWindow(fx.sessionId, {
          is_live: false,
          opens_at: F.iso(now + 2 * 60e3),
          closes_at: F.iso(now + 32 * 60e3),
          attendance_mode: 'STATIC_QR',
        });
        existingId = win.id;
      });

      await step('Default scheduled start overlaps Window 1 and blocks creation', async () => {
        await H.nav(page, `modules/president/pages/president-session-detail?activityId=${fx.id}&sessionId=${fx.sessionId}`, 2400);
        await U.waitBody(page, 'Window 1', 15000);
        await U.clickText(page, 'Add window');
        await U.waitBody(page, 'New attendance window', 10000);
        await U.clickText(page, 'Schedule');
        await U.waitBodyMatch(page, /Overlaps Window 1/, 8000);
        const body = await U.bodyText(page);
        expect(body).toContain('Choose a different start time.');
        const scheduleBtn = page
          .locator('.sheet:visible uni-button, .sheet:visible button')
          .filter({ hasText: 'Schedule window' })
          .last();
        expect(await A.buttonDisabled(scheduleBtn)).toBe(true);
        const windows = await api.get(`/attendance/sessions/${fx.sessionId}/windows`, 'president');
        expect(windows.length).toBe(1);
        expect(windows[0].id).toBe(existingId);
      });
    } finally {
      if (existingId) await F.deleteWindow(existingId);
    }
  },
});
