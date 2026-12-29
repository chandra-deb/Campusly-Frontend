'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-grace-repair',
  title: 'Leader sees the grace-period under-minimum state and repairs the roster',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team', 'grace'],
  order: 160,
  dependsOn: [],
  description: 'A team below minimum shows Needs members and the grace notice; adding an eligible member restores CONFIRMED and clears the grace expiry.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamGraceRepairActivity();

    await step('Leader sees the grace-period under-minimum state', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'My team', 12000);
      await U.waitBody(page, fx.team.name, 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Members · 1/4');
      expect(body).toContain('Needs members');
      expect(body).toContain('Your team needs members');
      expect(body).toContain('Add members to keep your confirmed spot.');
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      expect(me.team?.status).toBe('GRACE');
      expect(me.team?.member_count).toBe(1);
      expect(me.team?.grace_expires_at).toBeTruthy();
      const expires = Date.parse(me.team.grace_expires_at);
      expect(expires).toBeGreaterThan(Date.now());
      expect(expires).toBeLessThanOrEqual(Date.now() + 31 * 60e3);
    });

    await step('Leader adds a member to restore the confirmed roster', async () => {
      await U.fillPlaceholder(page, 'Search name or student ID', 'Sita');
      await U.waitBody(page, 'Sita', 10000);
      const candidate = page.locator('[role="button"][aria-label="Select Sita"]').first();
      await candidate.waitFor({ state: 'visible', timeout: 8000 });
      await candidate.click();
      await U.waitBody(page, 'Selected · 1', 6000);
      await U.clickText(page, 'Add selected members');
      expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
      await U.waitBody(page, 'Members · 2/4', 12000);
      await U.waitBody(page, 'Your team has a confirmed place.', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Team confirmed');
      expect(body).not.toContain('Your team needs members');
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      expect(me.team?.status).toBe('CONFIRMED');
      expect(me.team?.member_count).toBe(2);
      expect(me.team?.grace_expires_at).toBeNull();
      expect(me.team?.members.some((member) => member.name === 'Sita')).toBe(true);
    });
  },
});
