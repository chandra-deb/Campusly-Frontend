'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.view-session-stats',
  title: 'President views session attendance report',
  role: 'president',
  route: 'modules/president/pages/president-session-stats',
  tags: ['ui', 'president', 'stats'],
  order: 87,
  dependsOn: [],
  description: 'Session report shows window count, completion rate/breakdown and per-window scan metrics.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open stats for seeded session 1', async () => {
      await H.nav(page, `modules/president/pages/president-session-stats?activityId=${boot.id}&sessionId=${boot.session1Id}`, 2400);
      await U.waitBody(page, 'Session 1 stats', 15000);
      await U.waitBody(page, 'Attendance completion', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('ATTENDANCE REPORT');
      expect(body).toContain('AI & Python Bootcamp');
      expect(body).toContain('windows');
      expect(body).toContain('Attendance completion');
      expect(body).toContain('16 of 20 students attended every window');
      expect(body).toContain('80%');
      expect(body).toContain('16 Full');
      expect(body).toContain('0 Partial');
      expect(body).toContain('4 None');
      expect(body).toContain('Attendance windows');
      expect(body).toContain('Window 1');
      expect(body).toContain('16 / 20 scanned');
    });
  },
});
