'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const A = require('../../lib/attendance-ui');

module.exports = defineCase({
  id: 'volunteer.shift-manual-search-edge',
  title: 'Volunteer manual attendance search handles no-match and ambiguous queries',
  role: 'volunteer',
  route: 'modules/volunteer/pages/volunteer-shift',
  tags: ['ui', 'volunteer', 'attendance', 'manual', 'search'],
  order: 181,
  dependsOn: [],
  description: 'Manual entry shows the registered-only empty state for a no-match query and multiple matching registered students for a shared name fragment.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await F.assignVolunteer(boot.session2Id, '202383000008');
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      await F.deleteAllSessionWindows(boot.session2Id);
      const win = await F.createWindow(boot.session2Id, {
        is_live: true,
        duration_minutes: 30,
        attendance_mode: 'VOLUNTEER',
      });
      windowId = win.id;
      await H.nav(page, `modules/volunteer/pages/volunteer-shift?sessionId=${boot.session2Id}`, 2000);
      await U.waitBody(page, 'Ready to Volunteer?', 12000);
      await U.clickText(page, 'Start Shift');
      await U.waitBody(page, 'Recent Check-ins', 15000);
      const input = A.manualSearchInput(page);
      await input.waitFor({ state: 'visible', timeout: 10000 });

      await step('Unknown query shows No registered student found', async () => {
        await input.click();
        await input.fill('zz');
        await U.waitBody(page, 'No registered student found', 10000);
        const body = await U.bodyText(page);
        expect(body).toContain('Only students registered for this activity can be marked.');
        expect(await page.locator('.manual-result').count()).toBe(0);
      });

      await step('Shared fragment lists multiple matching registered students', async () => {
        await input.fill('sh');
        await A.waitForCondition(
          async () => {
            const text = await page.locator('.feed-section').innerText().catch(() => '');
            return text.includes('Ganesh') && text.includes('Lakshmi') && text.includes('Vishnu');
          },
          10000,
          250,
          'ambiguous manual search results',
        );
        const results = page.locator('.manual-result');
        expect(await results.count()).toBeGreaterThanOrEqual(3);
        const feed = U.norm(await page.locator('.feed-section').innerText());
        expect(feed).toContain('Ganesh');
        expect(feed).toContain('Lakshmi');
        expect(feed).toContain('Vishnu');
        expect(feed).toContain('202383000003');
        expect(feed).toContain('202383000004');
        expect(feed).toContain('202383000005');
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      if (windowId) await F.deleteWindow(windowId);
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
    }
  },
});
