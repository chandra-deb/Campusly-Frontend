'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.home-volunteer-prompt',
  title: 'Volunteer sees the Home duty prompt for a ready window',
  role: 'volunteer',
  route: 'modules/student/pages/home',
  tags: ['ui', 'volunteer', 'home'],
  order: 12,
  dependsOn: ['president.assign-session-volunteers'],
  description: 'With a ready attendance and open Special Check window, Home offers duty actions and remembers Not now dismissal.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Prepare a current assignment with live attendance and open special-check window', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'VOLUNTEER',
        });
        windowId = win.id;
        await F.openSpecialWindow(boot.id);
        await page.evaluate(() => {
          Object.keys(localStorage)
            .filter((k) => k.includes('volunteer.prompt.dismissed'))
            .forEach((k) => localStorage.removeItem(k));
        });
      });

      await step('Home shows the VOLUNTEER DUTY popup with actions and Not now', async () => {
        await H.nav(page, 'modules/student/pages/home', 1900);
        await U.waitBody(page, 'VOLUNTEER DUTY', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('VOLUNTEER DUTY');
        expect(body).toContain('AI & Python Bootcamp');
        expect(body).toContain('Show attendance QR');
        expect(body).toContain('Start special check');
        expect(body).toContain('Not now');
      });

      await step('Not now hides it for the same assignment signature after revisiting Home', async () => {
        await U.clickText(page, 'Not now');
        await U.waitBodyGone(page, 'VOLUNTEER DUTY', 8000);
        await H.nav(page, 'modules/student/pages/home', 2200);
        await U.sleep(1200);
        const body = await U.bodyText(page);
        expect(body).not.toContain('VOLUNTEER DUTY');
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
      await F.closeSpecialWindow(boot.id).catch(() => {});
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
