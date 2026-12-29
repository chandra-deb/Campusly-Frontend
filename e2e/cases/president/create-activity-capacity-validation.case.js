'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const A = require('../../lib/authoring-ui');

module.exports = defineCase({
  id: 'president.create-activity-capacity-validation',
  title: 'Create Activity validates individual and team capacity and waitlist boundaries',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'validation', 'capacity'],
  order: 197,
  dependsOn: [],
  description: 'Zero/invalid participant, waitlist, team size, max team and waitlisted-team limits show specific toasts and keep the wizard on Capacity; valid values advance.',
  run: async ({ page, expect, step }) => {
    const title = `Audit Capacity Validation ${Date.now()}`;
    await step('Individual capacity and waitlist limits reject non-positive values', async () => {
      await A.startCreateWizard(page, title);
      await A.nextToCapacity(page);
      await U.fillPlaceholder(page, 'Leave empty for unlimited', '0');
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Maximum participants must be greater than 0', 4000)).toBe(true);
      expect(await U.bodyText(page)).toContain('Capacity settings');
      await U.fillPlaceholder(page, 'Leave empty for unlimited', '10');
      expect(await U.toggleSwitchNear(page, 'Enable waitlist')).toBe(true);
      await U.sleep(350);
      await U.fillPlaceholder(page, 'Optional — e.g. 20', '0');
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Waitlist size must be greater than 0', 4000)).toBe(true);
      expect(await U.bodyText(page)).toContain('Capacity settings');
      await U.fillPlaceholder(page, 'Optional — e.g. 20', '5');
    });

    await step('Team size and team capacity boundaries reject invalid combinations', async () => {
      expect(await U.toggleSwitchNear(page, 'Team registration')).toBe(true);
      await U.sleep(500);
      expect(await U.bodyText(page)).toContain('Teams use immediate leader-managed registration and FIFO.');
      await U.fillPlaceholder(page, 'e.g. 2', '5');
      await U.fillPlaceholder(page, 'e.g. 4', '2');
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Set valid team sizes (minimum 1, minimum <= maximum)', 4000)).toBe(true);
      expect(await U.bodyText(page)).toContain('Capacity settings');
      await U.fillPlaceholder(page, 'e.g. 2', '2');
      await U.fillPlaceholder(page, 'e.g. 4', '4');
      await U.fillPlaceholder(page, 'Empty = unlimited teams', '0');
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Maximum confirmed teams must be a positive number', 4000)).toBe(true);
      await U.fillPlaceholder(page, 'Empty = unlimited teams', '3');
      let body = await U.bodyText(page);
      if (!body.includes('Maximum waitlisted teams') && !body.includes('Optional — e.g. 5')) {
        expect(await U.toggleSwitchNear(page, 'Enable waitlist')).toBe(true);
        await U.sleep(350);
      }
      await U.fillPlaceholder(page, 'Optional — e.g. 5', '0');
      await U.clickText(page, 'Next');
      expect(await U.waitToast(page, 'Maximum waitlisted teams must be a positive number', 4000)).toBe(true);
      await U.fillPlaceholder(page, 'Optional — e.g. 5', '2');
      await U.clickText(page, 'Next');
      await U.waitBody(page, 'Registration schedule', 10000);
      body = await U.bodyText(page);
      expect(body).toContain('Registration period');
    });
  },
});
