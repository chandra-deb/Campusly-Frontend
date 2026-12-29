'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.shared-review-unauthorized-denied',
  title: 'Unauthorized student is denied shared review and review submission',
  role: 'student',
  route: 'modules/shared/pages/activity-registrations',
  tags: ['ui', 'student', 'shared', 'registrations', 'review', 'permission', 'error'],
  order: 147,
  dependsOn: [],
  description: 'A plain student opening the shared review page sees Failed to load with the backend permission message, no review controls, and 403 on registration/review APIs.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureInvitedReviewerActivity();
    await step('Shared review page denies a plain student', async () => {
      await H.nav(page, `modules/shared/pages/activity-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'Failed to load', 15000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/permission to view registrations/i);
      expect(body).not.toContain('Review pending');
      expect(body).not.toContain('Lakshmi');
      expect(await page.locator('.reg-card').count()).toBe(0);
    });

    await step('Registration list and review endpoints deny a plain student', async () => {
      const list = await api.tryRequest('GET', `/activities/${fx.id}/registrations`, 'student');
      expect(list.ok).toBe(false);
      expect(list.status).toBe(403);
      const snapshot = await api.get(`/activities/${fx.id}/registrations`, 'president');
      const row = (snapshot.registrations || []).find((item) => item.student_name === 'Parvati');
      expect(row).toBeTruthy();
      const review = await api.tryRequest(
        'POST',
        `/activities/${fx.id}/registrations/${row.id}/review`,
        'student',
        { is_approved: true, review_note: 'Unauthorized' },
      );
      expect(review.ok).toBe(false);
      expect(review.status).toBe(403);
    });
  },
});
