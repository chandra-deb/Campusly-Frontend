'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.session-detail-overview',
  title: 'President views session detail with windows and links',
  role: 'president',
  route: 'modules/president/pages/president-session-detail',
  tags: ['ui', 'president', 'session'],
  order: 78,
  dependsOn: [],
  description: 'Session Details shows schedule/phase, attendance windows and Roster/Stats links navigate to their routes.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open Session Details for session 2', async () => {
      await H.nav(page, `modules/president/pages/president-session-detail?activityId=${boot.id}&sessionId=${boot.session2Id}`, 2400);
      await U.waitBody(page, 'SESSION DETAILS', 15000);
      await U.waitBody(page, 'Attendance windows', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Session 2');
      expect(body).toMatch(/In progress|Upcoming|Ended/);
      expect(body).toContain('Add window');
      expect(body).toContain('Roster');
      expect(body).toContain('Stats');
      expect(body).toContain('Engineering Hall B201');
      expect(body).toMatch(/No attendance windows yet|Window \d+/);
    });

    await step('Roster link navigates to roster route', async () => {
      await U.clickText(page, 'Roster');
      await U.sleep(1500);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/president/pages/president-roster');
      expect(hash).toContain(`activityId=${boot.id}`);
    });

    await step('Stats link navigates to session stats route', async () => {
      await H.nav(page, `modules/president/pages/president-session-detail?activityId=${boot.id}&sessionId=${boot.session2Id}`, 2200);
      await U.waitBody(page, 'Stats', 12000);
      await U.clickText(page, 'Stats');
      await U.sleep(1500);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/president/pages/president-session-stats');
      expect(hash).toContain(`activityId=${boot.id}`);
      expect(hash).toContain(`sessionId=${boot.session2Id}`);
    });
  },
});
