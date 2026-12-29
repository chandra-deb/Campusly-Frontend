'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'president.block-ui-lifecycle',
  title: 'UI-created block blocks registration, is visible to the student, and UI unblock restores registration',
  role: 'president',
  route: 'modules/president/pages/president-block-create',
  tags: ['ui', 'president', 'student', 'blocks', 'lifecycle'],
  order: 211,
  dependsOn: [],
  description: 'President blocks Arjun via the UI, backend and student detail show the block reason with registration disabled, UI unblock removes it, and the student can register again.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.createPublishedActivity({
      key: 'task3BlockLifecycle',
      label: 'Block Lifecycle Activity',
      maxParticipants: 10,
    });
    const reason = `Audit lifecycle block ${Date.now()}`;
    await F.cleanupBlocksForStudents(['202383000002']);
    try {
      await step('Create a manual block through the block students UI', async () => {
        await H.nav(page, 'modules/president/pages/president-block-create', 2200);
        await U.waitBody(page, 'Which activities did they register for?', 12000);
        await U.clickText(page, 'Or block specific students by name');
        await U.waitBody(page, 'Who should be blocked?', 10000);
        await U.fillPlaceholder(page, 'Name or university ID', 'Arjun');
        await U.waitBody(page, '202383000002', 12000);
        await page.locator('.result-row').filter({ hasText: 'Arjun' }).first().locator('.add-btn').click();
        await U.waitBody(page, 'ADDED BY NAME · 1', 8000);
        await page.locator('.footer .cta').filter({ hasText: 'Next' }).click();
        await U.waitBody(page, 'Reason & rules', 10000);
        await U.fillPlaceholder(page, 'e.g. No-show at Hackathon 2025', reason);
        expect(await U.toggleSwitchNear(page, 'After a number of activities')).toBe(true);
        await U.sleep(400);
        await page.locator('.footer .cta.danger').click();
        expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
        await U.waitBody(page, '1 student blocked', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Block created');
        expect(body).toContain('Arjun');
        const blocks = await api.get('/organizations/1/blocks', 'president');
        const batch = (blocks.batches || []).find((b) => b.reason === reason);
        expect(batch).toBeTruthy();
        expect(batch.students.some((s) => s.university_id === '202383000002')).toBe(true);
      });

      await step('Student sees the blocked card and reason and cannot register', async () => {
        const detail = await api.get(`/activities/${fx.id}/for-student`, 'student');
        expect(detail.registration_status.block_reason).toBe(reason);
        expect(detail.registration_status.actions.can_register).toBe(false);
        try {
          await U.loginAs(page, context, H.ACCOUNTS.student.studentId);
          await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
          await U.waitBody(page, "You can't register for this organization's activities right now.", 12000);
          const body = await U.bodyText(page);
          expect(body).toContain(reason);
          expect(body).not.toContain('Register Now');
        } finally {
          await U.loginAs(page, context, H.ACCOUNTS.president.studentId).catch(() => {});
        }
      });

      await step('President unblocks Arjun from the blocks UI', async () => {
        await H.nav(page, 'modules/president/pages/president-blocks', 2400);
        await U.waitBody(page, 'Student blocks', 15000);
        await U.waitBody(page, reason, 12000);
        const row = page.locator('.student').filter({ hasText: 'Arjun' }).first();
        await row.waitFor({ state: 'visible', timeout: 10000 });
        await row.locator('.row-action').filter({ hasText: 'Unblock' }).click();
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modal = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modal).toContain('Unblock Arjun?');
        await page.locator('.uni-modal__btn_primary').first().click();
        await T.waitFor(
          async () => api.get('/organizations/1/blocks', 'president'),
          (blocks) => !(blocks.batches || []).some((b) => b.reason === reason),
          { label: 'block batch removed after UI unblock' },
        );
        await page.waitForFunction(
          (value) => !(document.body.innerText || '').includes(value),
          reason,
          { timeout: 12000 },
        );
      });

      await step('Student can register again after unblock', async () => {
        const unblocked = await api.get(`/activities/${fx.id}/for-student`, 'student');
        expect(unblocked.registration_status.block_reason || null).toBeNull();
        expect(unblocked.registration_status.actions.can_register).toBe(true);
        try {
          await U.loginAs(page, context, H.ACCOUNTS.student.studentId);
          await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
          await U.waitBody(page, fx.title, 12000);
          await U.waitBody(page, 'Register Now', 10000);
          await U.clickText(page, 'Register Now');
          const registered = await F.waitForActivityRegistration(fx.id, '202383000002', 'REGISTERED', 15000);
          expect(registered.registration.status).toBe('REGISTERED');
          await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
          await U.waitBody(page, fx.title, 12000);
          const body = await U.bodyText(page);
          expect(body).toMatch(/Withdraw|Registered/);
        } finally {
          await U.loginAs(page, context, H.ACCOUNTS.president.studentId).catch(() => {});
        }
      });
    } finally {
      await F.cleanupBlocksForStudents(['202383000002']);
    }
  },
});
