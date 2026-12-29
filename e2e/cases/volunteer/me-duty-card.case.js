'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'volunteer.me-duty-card',
  title: 'Volunteer sees current duty actions on Me',
  role: 'volunteer',
  route: 'modules/student/pages/me',
  tags: ['ui', 'volunteer', 'me'],
  order: 8,
  dependsOn: [],
  description: 'With a current assignment and live attendance window, the Volunteer duty card shows assignment context and actions.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Prepare a live volunteer assignment and attendance window', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'VOLUNTEER',
        });
        windowId = win.id;
      });

      await step('Me shows the Volunteer duty card with actions and Refresh', async () => {
        await H.nav(page, 'modules/student/pages/me', 1900);
        await U.waitBody(page, 'VOLUNTEER DUTY', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('VOLUNTEER DUTY');
        expect(body).toContain('AI & Python Bootcamp');
        expect(body).toContain('Show attendance QR');
        expect(body).toContain('Refresh');
        expect(body).toContain('Special Check');
        expect(body).toMatch(/Attendance\s*·\s*(Active now|Opens)/);
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(boot.session2Id, '202383000008');
    }
  },
});
