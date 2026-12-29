'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.unlink-role-confirmation',
  title: 'President unlinks a draft role after cancelling then confirming',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'roles', 'unlink'],
  order: 201,
  dependsOn: [],
  description: 'Manage roles Unlink modal can be cancelled without changes and confirmed to detach the child into a standalone draft and clean host session eligibility.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureUnlinkRoleHost();
    let row = null;
    await step('Open Manage roles and cancel the unlink confirmation', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.clickText(page, 'Manage roles');
      await U.waitBody(page, 'Each role registers independently', 10000);
      row = page.locator('.manage-roles-sheet .role-row').filter({ hasText: fx.roleLabel }).first();
      await row.waitFor({ state: 'visible', timeout: 10000 });
      await row.locator('uni-button, button').filter({ hasText: 'Unlink' }).click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Unlink role?');
      expect(modal).toContain(`Remove ${fx.roleLabel} from this event? It will become a standalone draft activity.`);
      try {
        await page.locator('.uni-modal__btn_default').first().click({ timeout: 3000 });
      } catch (error) {
        throw new Error(
          `Unlink role confirmation modal is covered by the open Manage roles sheet (z-index layering) and cannot be cancelled normally: ${String(error.message || error).split('\n')[0]}`,
        );
      }
      await U.sleep(500);
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'president')).roles || [];
      expect(roles.some((r) => r.id === fx.childId)).toBe(true);
      const child = await api.get(`/activities/${fx.childId}`, 'president');
      expect(child.parent_activity_id).toBe(fx.id);
      await row.waitFor({ state: 'visible', timeout: 5000 });
    });

    await step('Confirm unlink detaches the child and updates backend and UI', async () => {
      await row.locator('uni-button, button').filter({ hasText: 'Unlink' }).click();
      expect(await U.modalVisible(page, 5000)).toBe(true);
      await page.locator('.uni-modal__btn_primary').first().click({ timeout: 3000 });
      expect(await U.waitToast(page, 'Role unlinked', 7000)).toBe(true);
      await row.waitFor({ state: 'hidden', timeout: 12000 }).catch(async () => {
        await page.waitForFunction(
          (label) => ![...document.querySelectorAll('.manage-roles-sheet .role-row')].some((el) => (el.textContent || '').includes(label)),
          fx.roleLabel,
          { timeout: 12000 },
        );
      });
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'president')).roles || [];
      expect(roles.some((r) => r.id === fx.childId)).toBe(false);
      const child = await api.get(`/activities/${fx.childId}`, 'president');
      expect(child.parent_activity_id).toBeNull();
      expect(child.start_date).toBeNull();
      expect(child.end_date).toBeNull();
      const host = await api.get(`/activities/${fx.id}`, 'president');
      const session = (host.sessions || []).find((s) => Number(s.id) === Number(fx.sessionId));
      expect(session).toBeTruthy();
      expect((session.eligible_activity_ids || []).map(Number)).toContain(fx.id);
      expect((session.eligible_activity_ids || []).map(Number)).not.toContain(fx.childId);
    });
  },
});
