'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.block-date-expiry',
  title: 'Date-limited block expires automatically at its expiry time',
  role: 'president',
  route: 'modules/president/pages/president-blocks',
  tags: ['ui', 'president', 'blocks', 'expiry', 'lifecycle'],
  order: 215,
  dependsOn: [],
  description: 'A short future-dated block is visible in the blocks UI and student detail, then disappears from UI/backend and student block status after expiry without manual unblock.',
  run: async ({ page, expect, step }) => {
    const reason = `Audit date expiry block ${Date.now()}`;
    const fx = await F.createPublishedActivity({
      key: 'task3DateExpiryActivity',
      label: 'Block Date Expiry Activity',
      maxParticipants: 10,
    });
    await F.cleanupBlocksForStudents(['202383000013']);
    try {
      const expiresAt = Date.now() + 8000;
      await step('Short future block is active in UI and student status', async () => {
        await F.createBlockBatch(['202383000013'], reason, { expires_at: F.iso(expiresAt) });
        const before = await api.get(`/activities/${fx.id}/for-student`, 'indra');
        expect(before.registration_status.block_reason).toBe(reason);
        await H.nav(page, 'modules/president/pages/president-blocks', 2000);
        await U.waitBody(page, 'Student blocks', 15000);
        await U.waitBody(page, reason, 12000);
        expect(await U.bodyText(page)).toContain('Indra');
      });

      await step('After expiry time the block is gone from UI, API and student status', async () => {
        const waitMs = Math.max(1000, expiresAt - Date.now() + 700);
        await U.sleep(waitMs);
        const blocks = await api.get('/organizations/1/blocks', 'president');
        expect((blocks.batches || []).some((b) => b.reason === reason)).toBe(false);
        const after = await api.get(`/activities/${fx.id}/for-student`, 'indra');
        expect(after.registration_status.block_reason || null).toBeNull();
        await H.nav(page, 'modules/president/pages/president-blocks', 2200);
        await U.waitBody(page, 'Student blocks', 15000);
        expect(await U.bodyText(page)).not.toContain(reason);
      });
    } finally {
      await F.cleanupBlocksForStudents(['202383000013']);
    }
  },
});
