'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.assign-session-volunteers',
  title: 'President assigns and removes session volunteers',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'volunteer'],
  order: 75,
  dependsOn: [],
  description: 'Session actions Volunteers sheet searches students, toggles assignments with feedback, and protects on-shift volunteers from removal.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    try {
      await F.removeVolunteer(boot.session2Id, '202383000012');
      await F.removeVolunteer(boot.session2Id, '202383000008');
      await step('Open session actions and Volunteers sheet for session 2', async () => {
        await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${boot.id}`, 2500);
        await U.waitBody(page, 'Sessions', 15000);
        const cards = page.locator('.session-card');
        const session2 = cards.filter({ hasText: /Session|SCHEDULED|IN PROGRESS|In progress|Today|Dec 29/ }).last();
        const actionsBtn = cards.nth((await cards.count()) - 1).locator('[aria-label="Session actions"]');
        await actionsBtn.click();
        await U.waitBody(page, 'Volunteers', 10000);
        await U.clickText(page, 'Volunteers');
        await U.waitBody(page, 'Manage volunteers', 10000);
      });

      await step('Search and add Sita, then remove her', async () => {
        const search = page.locator('.volunteer-sheet input.uni-input-input, .volunteer-sheet input').first();
        await search.waitFor({ state: 'visible', timeout: 8000 });
        await search.click();
        await search.fill('Sita');
        await U.waitBody(page, 'Sita', 10000);
        const result = page.locator('.volunteer-result').filter({ hasText: 'Sita' }).first();
        await result.click();
        await U.waitBody(page, 'Sita added as volunteer', 10000);
        let vols = await api.get(`/sessions/${boot.session2Id}/volunteers`, 'president');
        expect(vols.volunteers.some((v) => v.name === 'Sita')).toBe(true);
        await result.click();
        await U.waitBody(page, 'Sita removed as volunteer', 10000);
        vols = await api.get(`/sessions/${boot.session2Id}/volunteers`, 'president');
        expect(vols.volunteers.some((v) => v.name === 'Sita')).toBe(false);
      });

      await step('On-shift volunteer cannot be removed until shift ends', async () => {
        await F.assignVolunteer(boot.session2Id, '202383000008');
        await F.endVolunteerShift(boot.session2Id).catch(() => {});
        await F.startVolunteerShift(boot.session2Id);
        // Reopen the sheet so the volunteer roster reflects the on-shift state.
        await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${boot.id}`, 2500);
        await U.waitBody(page, 'Sessions', 15000);
        const cards = page.locator('.session-card');
        await cards.nth((await cards.count()) - 1).locator('[aria-label="Session actions"]').click();
        await U.waitBody(page, 'Volunteers', 10000);
        await U.clickText(page, 'Volunteers');
        await U.waitBody(page, 'Manage volunteers', 10000);
        const search = page.locator('.volunteer-sheet input.uni-input-input, .volunteer-sheet input').first();
        await search.waitFor({ state: 'visible', timeout: 8000 });
        await search.click();
        await search.fill('Raam');
        await U.waitBody(page, '202383000008', 10000);
        const result = page.locator('.volunteer-result').filter({ hasText: '202383000008' }).first();
        await result.click();
        expect(await U.waitToast(page, 'Volunteer is currently on shift', 5000)).toBe(true);
        const vols = await api.get(`/sessions/${boot.session2Id}/volunteers`, 'president');
        expect(vols.volunteers.some((v) => v.name === 'Raam' && v.is_on_shift)).toBe(true);
      });
    } finally {
      await F.endVolunteerShift(boot.session2Id).catch(() => {});
      await F.removeVolunteer(boot.session2Id, '202383000008').catch(() => {});
      await F.removeVolunteer(boot.session2Id, '202383000012').catch(() => {});
    }
  },
});
