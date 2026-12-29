'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.member-invite-banner-share',
  title: 'Valid member invite shows the invite banner and keeps invite in share link',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'invite', 'share'],
  order: 148,
  dependsOn: [],
  description: 'Public member invite link opens activity detail with Member Invite banner and priority CTA; Share copies /activity?id=...&invite=... and reload preserves it.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureMemberInviteFixture('inviteBannerShare', 'Invite Banner Share Event', {
      maxParticipants: 5,
      memberAccount: 'student',
    });

    await step('Public invite path opens detail with Member Invite banner', async () => {
      await U.grantClipboard(context);
      await page.goto(
        `${H.BASE}/activities/${fx.id}/register?invite=${encodeURIComponent(fx.inviteToken)}`,
        { waitUntil: 'domcontentloaded' },
      );
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Member Invite', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('You are entering with priority placement context.');
      expect(body).toContain('Register with Priority');
      const decodedHash = decodeURIComponent(await H.currentHash(page));
      expect(decodedHash).toContain('modules/student/pages/activity-detail');
      expect(decodedHash).toContain(`id=${fx.id}`);
      expect(decodedHash).toContain(`invite=${fx.inviteToken}`);
    });

    await step('Share link preserves the invite and reload keeps the banner', async () => {
      await U.clickText(page, 'Share');
      expect(await U.waitToast(page, 'Link copied', 5000)).toBe(true);
      const clip = await U.readClipboard(page);
      expect(clip).toContain(`/activity?id=${fx.id}`);
      expect(clip).toContain(`invite=${fx.inviteToken}`);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, 'Member Invite', 10000);
    });

    await step('Backend invite info records no usage yet', async () => {
      const info = await api.get(`/activities/${fx.id}/member-invite`, 'president');
      expect(info.has_invite).toBe(true);
      expect(info.invite_token).toBe(fx.inviteToken);
      expect(info.usage_count).toBe(0);
    });
  },
});
