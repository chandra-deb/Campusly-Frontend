'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');
const S = require('../../lib/special-check-ui');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.special-check-scan-duplicate',
  title: 'Volunteer manual Special Check marks once and reports a duplicate mark',
  role: 'volunteer',
  route: 'modules/volunteer/pages/special-check-scan',
  tags: ['ui', 'volunteer', 'special-check', 'manual', 'duplicate'],
  order: 187,
  dependsOn: [],
  description: 'Manually marking Sita creates one MANUAL special check in the feed/backend; selecting her again reports the server ALREADY_MARKED message and keeps a single mark.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSpecialScannerActivity();
    let shiftStarted = false;
    try {
      await F.openSpecialWindow(fx.id);
      await F.assignVolunteer(fx.sessionId, '202383000008');
      await F.endVolunteerShift(fx.sessionId).catch(() => {});
      await F.startVolunteerShift(fx.sessionId);
      shiftStarted = true;
      await H.nav(page, `modules/volunteer/pages/special-check-scan?activityId=${fx.id}&sessionId=${fx.sessionId}`, 2400);
      await U.waitBody(page, 'Recently Marked', 12000);

      await step('Mark Sita special manually once', async () => {
        await S.scannerSearch(page, 'Sita');
        const modalText = await S.confirmManualSpecialMark(page, 'Sita');
        expect(modalText).toContain('Sita (202383000012)');
        await A.waitForCondition(
          async () => {
            const feed = await page.locator('.feed-section').innerText().catch(() => '');
            return feed.includes('Sita') && feed.includes('202383000012');
          },
          8000,
          250,
          'Sita in recently marked feed',
        );
        const checks = await api.get(`/activities/${fx.id}/special-checks`, 'president');
        const sitaMarks = (checks.checks || []).filter((c) => c.university_id === '202383000012');
        expect(sitaMarks.length).toBe(1);
        expect(sitaMarks[0].method).toBe('MANUAL');
      });

      await step('Repeat manual mark reports already marked and does not duplicate', async () => {
        await S.scannerSearch(page, 'Sita');
        const result = page.locator('.manual-result').filter({ hasText: 'Sita' }).first();
        await result.waitFor({ state: 'visible', timeout: 10000 });
        await result.click();
        await U.waitBody(page, 'Mark as Special?', 10000);
        const modal = page.locator('.modal-card').first();
        await modal.locator('button, uni-button').filter({ hasText: 'Mark as Special' }).click();
        await A.waitForToast(page, 'Sita was already marked special for this activity.', 8000);
        await U.waitBodyGone(page, 'Mark as Special?', 10000);
        const checks = await api.get(`/activities/${fx.id}/special-checks`, 'president');
        const sitaMarks = (checks.checks || []).filter((c) => c.university_id === '202383000012');
        expect(sitaMarks.length).toBe(1);
        await A.waitForCondition(
          async () => (await page.locator('.feed-section .feed-item').count()) === 1,
          6000,
          250,
          'single marked feed row',
        );
      });
    } finally {
      await F.closeSpecialWindow(fx.id).catch(() => {});
      if (shiftStarted) await F.endVolunteerShift(fx.sessionId).catch(() => {});
      await F.removeVolunteer(fx.sessionId, '202383000008').catch(() => {});
    }
  },
});
