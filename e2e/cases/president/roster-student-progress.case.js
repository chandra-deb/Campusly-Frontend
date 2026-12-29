'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.roster-student-progress',
  title: 'President views a student attendance detail from the roster',
  role: 'president',
  route: 'modules/president/pages/president-roster',
  tags: ['ui', 'president', 'roster'],
  order: 84,
  dependsOn: [],
  description: 'Tapping a roster row opens a detail sheet with attendance completion %, session/window stats and the per-session journey.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Open roster, wait for progress, tap Arjun row', async () => {
      await H.nav(page, `modules/president/pages/president-roster?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Registered students', 15000);
      await U.waitBodyGone(page, 'Loading attendance', 40000);
      await U.sleep(700);
      await page.locator('.filter-chip').filter({ hasText: /^All/ }).first().click();
      await U.waitBody(page, '20 registered', 12000);
      await U.sleep(400);
      const row = page.locator('.student-card').filter({ hasText: 'Arjun' }).first();
      await row.waitFor({ state: 'visible', timeout: 10000 });
      await row.click();
      await U.waitBody(page, 'Attendance progress', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Arjun');
      expect(body).toContain('202383000002');
      expect(body).toContain('Attendance progress');
      expect(body).toMatch(/\d+%/);
      expect(body).toContain('Sessions');
      expect(body).toContain('Windows');
      expect(body).toContain('Complete');
      expect(body).toContain('Session Journey');
      expect(body).toContain('Session 1');
      expect(body).toContain('Session 2');
      expect(body).toMatch(/\d\/\d attendance windows scanned/);
    });
  },
});
