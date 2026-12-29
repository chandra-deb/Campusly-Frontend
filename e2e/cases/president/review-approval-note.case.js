'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.review-approval-note',
  title: 'President approves an application with a persisted review note',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'review', 'application', 'note'],
  order: 206,
  dependsOn: [],
  description: 'Approving a pending application from the review sheet sends the review note, updates the list, and stores the note visible to the student via my-application.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureReviewApprovalNoteActivity();
    const note = `Strong motivation and clear goals ${fx.id} ${F.RUN_TOKEN}`;
    await step('Open pending Ganesh application and enter a review note', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Review pending', 15000);
      await U.clickText(page, 'Review pending');
      await U.sleep(400);
      const row = page.locator('.reg-card').filter({ hasText: 'Ganesh' }).first();
      await row.waitFor({ state: 'visible', timeout: 12000 });
      await row.click();
      await U.waitBody(page, 'Review application', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Review note');
      expect(body).toContain(`Approval note target ${F.RUN_TOKEN}.`);
      const textarea = page.locator('.review-note-wrap textarea, .review-note-wrap input').first();
      await textarea.waitFor({ state: 'visible', timeout: 8000 });
      await textarea.click();
      await textarea.fill(note);
      await U.sleep(300);
      expect(await U.bodyText(page)).toContain(`${note.length} / 1000`);
    });

    await step('Approve and verify review note and status persist', async () => {
      await page.locator('.review-btn-approve').click();
      expect(await U.waitToast(page, 'Application approved', 7000)).toBe(true);
      await U.waitBodyGone(page, 'Review application', 12000);
      const result = await F.waitForActivityRegistration(fx.id, '202383000003', 'REGISTERED', 15000);
      expect(result.registration.status).toBe('REGISTERED');
      await U.sleep(700);
      await page.locator('.status-tab').filter({ hasText: 'Registered' }).first().click();
      await U.waitBody(page, 'Ganesh', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Registered');
      const mine = await api.get(`/activities/${fx.id}/my-application`, 'ganesh');
      expect(mine.status).toBe('REGISTERED');
      expect(mine.review_note).toBe(note);
      expect(mine.questionnaire_answers?.motivation).toBe(`Approval note target ${F.RUN_TOKEN}.`);
    });
  },
});
