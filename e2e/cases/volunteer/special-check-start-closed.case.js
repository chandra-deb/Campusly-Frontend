'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'volunteer.special-check-start-closed',
  title: 'Volunteer sees closed or unavailable Special Check start state',
  role: 'volunteer',
  route: 'modules/volunteer/pages/special-check-start',
  tags: ['ui', 'volunteer', 'special-check', 'error'],
  order: 58,
  dependsOn: [],
  description: 'Start Special Check shows Window closed with explanation and Refresh/Back actions when no window is open.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    await step('Ensure closed window and open Start Special Check', async () => {
      await F.closeSpecialWindow(boot.id);
      await F.assignVolunteer(boot.session2Id, '202383000008');
      await H.nav(
        page,
        `modules/volunteer/pages/special-check-start?activityId=${boot.id}&sessionId=${boot.session2Id}`,
        2200,
      );
      await U.waitBody(page, 'Window closed', 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('Window closed');
      expect(body).toContain('The Special Check window is closed. Ask the president to open it, then refresh.');
      expect(body).toContain('Refresh');
      expect(body).toContain('Back');
    });

    await step('Unavailable assignment context still renders Back', async () => {
      await H.nav(page, 'modules/volunteer/pages/special-check-start', 1800);
      await U.waitBody(page, 'Unavailable', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Unavailable');
      expect(body).toContain('Back');
    });
  },
});
