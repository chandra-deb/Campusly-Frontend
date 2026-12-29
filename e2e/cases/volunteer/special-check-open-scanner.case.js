'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'volunteer.special-check-open-scanner',
  title: 'Volunteer opens the Special Check scanner',
  role: 'volunteer',
  route: 'modules/volunteer/pages/special-check-scan',
  tags: ['ui', 'volunteer', 'special-check', 'scan'],
  order: 55,
  dependsOn: ['president.special-check-open-close-window'],
  description: 'Scanner shows Shift Required when off shift and camera/manual search UI when on shift with an open window.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    try {
      await step('Off-shift volunteer sees clear shift-required state with Back', async () => {
        await F.openSpecialWindow(boot.id);
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        await H.nav(
          page,
          `modules/volunteer/pages/special-check-scan?activityId=${boot.id}&sessionId=${boot.session2Id}`,
          2000,
        );
        await U.waitBody(page, 'Try again', 12000);
        await U.sleep(800);
        const body = await U.bodyText(page);
        expect(body).toMatch(/Shift Required|Start your shift for one of this activity's sessions before scanning special QR codes/);
        expect(body).toContain('Back');
      });

      await step('On-shift scanner shows camera/manual modes', async () => {
        await F.startVolunteerShift(boot.session2Id);
        await H.nav(
          page,
          `modules/volunteer/pages/special-check-scan?activityId=${boot.id}&sessionId=${boot.session2Id}`,
          2500,
        );
        await U.waitBody(page, 'Recently Marked', 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Recently Marked');
        expect(body).toMatch(/Camera unavailable|Search by student number or name/);
        const search = page.locator('uni-input.manual-search-input input, .manual-search-input input, input.manual-search-input').first();
        await search.waitFor({ state: 'visible', timeout: 10000 });
        expect(await search.isVisible()).toBe(true);
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
