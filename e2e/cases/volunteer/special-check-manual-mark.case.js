'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'volunteer.special-check-manual-mark',
  title: 'Volunteer manually marks a student as Special',
  role: 'volunteer',
  route: 'modules/volunteer/pages/special-check-scan',
  tags: ['ui', 'volunteer', 'special-check', 'manual'],
  order: 56,
  dependsOn: ['volunteer.special-check-open-scanner'],
  description: 'Searching a registered student and confirming Mark records a MANUAL special check and adds the student to the feed.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    try {
      await step('Prepare open window and active shift, search Sita', async () => {
        await F.openSpecialWindow(boot.id);
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        await F.startVolunteerShift(boot.session2Id);
        await H.nav(
          page,
          `modules/volunteer/pages/special-check-scan?activityId=${boot.id}&sessionId=${boot.session2Id}`,
          2500,
        );
        await U.waitBody(page, 'Recently Marked', 12000);
        const search = page.locator('uni-input.manual-search-input input, .manual-search-input input, input.manual-search-input').first();
        await search.waitFor({ state: 'visible', timeout: 10000 });
        await search.click();
        await search.fill('Sita');
        await U.waitBody(page, '202383000012', 10000);
        await page.locator('.manual-result').filter({ hasText: 'Sita' }).first().click();
        await U.waitBody(page, 'Mark as Special?', 10000);
      });

      await step('Confirm mark and verify feedback + marks feed', async () => {
        const modal = page.locator('.modal-card').first();
        expect(U.norm(await modal.innerText())).toContain('Sita');
        await modal.locator('button, uni-button').filter({ hasText: 'Mark as Special' }).click();
        await U.waitBodyGone(page, 'Mark as Special?', 10000);
        await U.waitBody(page, 'Sita', 10000);
        const body = await U.bodyText(page);
        expect(body).toContain('Sita');
        expect(body).toContain('202383000012');
        const checks = await api.get(`/activities/${boot.id}/special-checks`, 'president');
        const mark = (checks.checks || []).find((c) => c.university_id === '202383000012');
        expect(mark).toBeTruthy();
        expect(mark.method).toBe('MANUAL');
        expect(mark.marked_by_name).toBe('Raam');
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
