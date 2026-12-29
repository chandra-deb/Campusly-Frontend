'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.special-check-start-shift',
  title: 'Volunteer starts a Special Check shift',
  role: 'volunteer',
  route: 'modules/volunteer/pages/special-check-start',
  tags: ['ui', 'volunteer', 'special-check', 'shift'],
  order: 57,
  dependsOn: ['president.special-check-open-close-window'],
  description: 'Start Special Check shows Ready to scan and the shift notice; Start shift starts the backend shift and navigates to the scanner.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    try {
      await step('Open Start Special Check for an open window', async () => {
        await F.openSpecialWindow(boot.id);
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        await H.nav(
          page,
          `modules/volunteer/pages/special-check-start?activityId=${boot.id}&sessionId=${boot.session2Id}`,
          2200,
        );
        await U.waitBody(page, 'Ready to scan', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Ready to scan');
        expect(body).toContain('Starting a Special Check also controls the attendance QR for this session.');
        expect(body).toContain('Start shift');
      });

      await step('Tap Start shift and navigate to scanner as active shift', async () => {
        await U.clickText(page, 'Start shift');
        await U.waitBody(page, 'Recently Marked', 15000);
        const hash = await H.currentHash(page);
        expect(hash).toContain('modules/volunteer/pages/special-check-scan');
        const volunteers = await api.get(`/sessions/${boot.session2Id}/volunteers`, 'president');
        const raam = volunteers.volunteers.find((v) => v.name === 'Raam');
        expect(raam?.is_on_shift).toBe(true);
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
