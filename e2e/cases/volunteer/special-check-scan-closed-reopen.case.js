'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const S = require('../../lib/special-check-ui');

module.exports = defineCase({
  id: 'volunteer.special-check-scan-closed-reopen',
  title: 'Volunteer Special Check scanner reflects closed, open and re-closed window states',
  role: 'volunteer',
  route: 'modules/volunteer/pages/special-check-scan',
  tags: ['ui', 'volunteer', 'special-check', 'scan', 'error'],
  order: 186,
  dependsOn: [],
  description: 'An on-shift scanner shows Special Check Closed while the window is closed, transitions to scanner/manual search when opened, shows no-match search state, and returns to Closed when re-closed.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialScannerActivity();
    let shiftStarted = false;
    try {
      await F.assignVolunteer(fx.sessionId, '202383000008');
      await F.endVolunteerShift(fx.sessionId).catch(() => {});
      await F.startVolunteerShift(fx.sessionId);
      shiftStarted = true;
      await F.closeSpecialWindow(fx.id);

      await step('Closed window shows Special Check Closed while on shift', async () => {
        await H.nav(page, `modules/volunteer/pages/special-check-scan?activityId=${fx.id}&sessionId=${fx.sessionId}`, 2200);
        await U.waitBody(page, 'Special Check Closed', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('The special check window is currently closed.');
        expect(body).toContain('Back');
      });

      await step('Opening window via API lets the scanner poll into ready state and no-match search', async () => {
        await F.openSpecialWindow(fx.id);
        await U.waitBody(page, 'Recently Marked', 12000);
        const input = await S.scannerSearch(page, 'zz');
        await U.waitBody(page, 'No registered student found', 10000);
        const body = await U.bodyText(page);
        expect(body).toContain('Only students registered for this activity can be marked.');
        expect(await input.isDisabled()).toBe(false);
        expect(body).not.toContain('Special Check Closed');
      });

      await step('Closing the window while open returns the scanner to Closed', async () => {
        await F.closeSpecialWindow(fx.id);
        await A.waitForCondition(
          async () => (await U.bodyText(page)).includes('Special Check Closed'),
          12000,
          500,
          'scanner closed state after re-close',
        );
        const body = await U.bodyText(page);
        expect(body).toContain('The special check window is currently closed.');
      });
    } finally {
      await F.closeSpecialWindow(fx.id).catch(() => {});
      if (shiftStarted) await F.endVolunteerShift(fx.sessionId).catch(() => {});
      await F.removeVolunteer(fx.sessionId, '202383000008').catch(() => {});
    }
  },
});
