'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.filter-session-stats',
  title: 'President filters session stats by role and completion state',
  role: 'president',
  route: 'modules/president/pages/president-session-stats',
  tags: ['ui', 'president', 'stats', 'filters'],
  order: 88,
  dependsOn: [],
  description: 'Completion chips filter the student roster and show a clearable filter state.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open session stats and select Full completion filter', async () => {
      await H.nav(page, `modules/president/pages/president-session-stats?activityId=${boot.id}&sessionId=${boot.session1Id}`, 2400);
      await U.waitBody(page, '16 Full', 15000);
      await U.clickText(page, '16 Full');
      await U.waitBody(page, 'Clear', 10000);
      await U.waitBody(page, '16 students', 12000);
      let body = await U.bodyText(page);
      expect(body).toContain('16 students');
      expect(body).toContain('Arjun');
      expect(body).not.toContain('Siddhartha Goutam');
      await U.clickText(page, 'Clear');
      await U.sleep(500);
      expect(await U.bodyText(page)).not.toContain('16 students');
    });

    await step('None filter shows non-attendees and can be cleared', async () => {
      await U.clickText(page, '4 None');
      await U.waitBody(page, '4 students', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('4 students');
      expect(body).toContain('Siddhartha Goutam');
      expect(body).toContain('0/1 windows');
      expect(body).toMatch(/Clear/);
    });
  },
});
