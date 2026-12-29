'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.delegated-member-review-and-special-denied',
  title: 'Delegated member cannot review applications, create activities or use Special Checks',
  role: 'none',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'delegated', 'permission', 'special-check', 'review', 'error'],
  order: 144,
  dependsOn: [],
  description: 'Event Ops member has no review/create/special-check powers: review POST, activity create and special-check APIs return 403 and UI shows denied state.',
  run: async ({ page, context, expect, step }) => {
    const pending = await F.ensureDelegatedPendingActivity();
    const boot = await F.ensureBootcamp();
    await F.ensureDelegatedMemberFixture('202383000005', 'event_ops', 'Audit Ops');
    await U.loginAs(page, context, '202383000005');

    await step('Review and create activity API calls are forbidden', async () => {
      const snapshot = await api.get(`/activities/${pending.id}/registrations`, 'president');
      const row = (snapshot.registrations || []).find((item) => item.student_name === 'Yamuna');
      expect(row).toBeTruthy();
      const review = await api.tryRequest(
        'POST',
        `/activities/${pending.id}/registrations/${row.id}/review`,
        '202383000005',
        { is_approved: true, review_note: 'Denied delegated review' },
      );
      expect(review.ok).toBe(false);
      expect(review.status).toBe(403);
      const after = await api.get(`/activities/${pending.id}/registrations`, 'president');
      const still = (after.registrations || []).find((item) => item.id === row.id);
      expect(still.status).toBe('PENDING_APPROVAL');

      const create = await api.tryRequest('POST', '/activities', '202383000005', {
        org_id: 1,
        title: `Denied delegated activity ${F.RUN_TOKEN}`,
        type: 'GENERAL',
        entry_mode: 'REGISTERED',
        registration_mode: 'INDIVIDUAL',
      });
      expect(create.ok).toBe(false);
      expect(create.status).toBe(403);
    });

    await step('President Special Check page and API deny a delegated member', async () => {
      await H.nav(page, `modules/president/pages/president-special-checks?activityId=${boot.id}`, 2400);
      await U.waitBody(page, 'Special Check Unavailable', 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/President of the owning organization|permission/i);
      const windowResult = await api.tryRequest(
        'GET',
        `/activities/${boot.id}/special-checks/window`,
        '202383000005',
      );
      expect(windowResult.ok).toBe(false);
      expect(windowResult.status).toBe(403);
    });
  },
});
