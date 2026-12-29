'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/task3-ui');

module.exports = defineCase({
  id: 'president.block-activity-count-expiry',
  title: 'Activity-count block expires after one organization activity closes registration',
  role: 'president',
  route: 'modules/president/pages/president-blocks',
  tags: ['ui', 'president', 'blocks', 'expiry', 'lifecycle'],
  order: 214,
  dependsOn: [],
  description: 'A max_activities=1 block shows count progress, then expires once a later organization activity closes registration, verified in UI, backend list and student block status.',
  run: async ({ page, expect, step }) => {
    const reasonA = `Audit count expiry block ${Date.now()}`;
    const reasonB = `Audit count sweep trigger ${Date.now() + 1}`;
    await F.cleanupBlocksForStudents(['202383000007', '202383000020']);
    try {
      await step('Create count-limited block and inspect progress in blocks UI', async () => {
        await F.createBlockBatch(['202383000007'], reasonA, { max_activities: 1 });
        await H.nav(page, 'modules/president/pages/president-blocks', 2400);
        await U.waitBody(page, 'Student blocks', 15000);
        await U.waitBody(page, reasonA, 12000);
        const body = await U.bodyText(page);
        expect(body).toContain('Hanuman');
        expect(body).toContain('0 of 1 activity passed');
        expect(body).toContain('1 more activity to go');
      });

      await step('A later organization activity closing registration serves the count rule', async () => {
        const now = Date.now();
        const fxB = await F.createPublishedActivity({
          key: 'task3CountExpiryActivity',
          label: 'Block Count Expiry Event',
          maxParticipants: 10,
          startMs: now + 36 * 3600e3,
          endMs: now + 38 * 3600e3,
          registrationOpenMs: now - 3600e3,
          registrationCloseMs: now + 4000,
        });
        const beforeClose = await api.get(`/activities/${fxB.id}/for-student`, 'hanuman').catch(() => null);
        if (beforeClose && Date.now() < fxB.registrationCloseMs) {
          expect(beforeClose.registration_status.block_reason).toBe(reasonA);
        }
        const waitMs = Math.max(1200, fxB.registrationCloseMs - Date.now() + 900);
        await U.sleep(waitMs);
        await F.createBlockBatch(['202383000020'], reasonB, { max_activities: 1 });
        await T.waitFor(
          async () => api.get('/organizations/1/blocks', 'president'),
          (blocks) => {
            const batches = blocks.batches || [];
            return !batches.some((b) => b.reason === reasonA) && batches.some((b) => b.reason === reasonB);
          },
          { label: 'count-limited block expired after activity close' },
        );
        const after = await api.get(`/activities/${fxB.id}/for-student`, 'hanuman');
        expect(after.registration_status.block_reason || null).toBeNull();
        await H.nav(page, 'modules/president/pages/president-blocks', 2400);
        await U.waitBody(page, 'Student blocks', 15000);
        const body = await U.bodyText(page);
        expect(body).not.toContain(reasonA);
        expect(body).toContain(reasonB);
      });
    } finally {
      await F.cleanupBlocksForStudents(['202383000007', '202383000020']);
    }
  },
});
