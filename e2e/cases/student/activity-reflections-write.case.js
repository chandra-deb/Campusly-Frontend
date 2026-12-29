'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-reflections-write',
  title: 'Eligible attendee writes a reflection for an activity',
  role: 'student',
  route: 'modules/writing/pages/activity-reflections',
  tags: ['ui', 'student', 'writing', 'reflections'],
  order: 133,
  dependsOn: [],
  description: 'Eligible attendee opens the reflection composer with activity pre-linked, publishes and sees the new reflection in the list.',
  run: async ({ page, context, expect, step }) => {
    const account = '202383000004'; // Lakshmi attended session 1 and has not published today
    const boot = await F.ensureBootcamp();
    const reflection = `Audit reflection ${F.RUN_TOKEN} — ${'The bootcamp sessions connected Python data workflows with practical FastAPI and agent examples, and reflecting helps retain what I learned. '.repeat(5)}`;
    const issues = [];
    try {
      await step('Log in as eligible attendee and open Write a reflection', async () => {
        await U.loginAs(page, context, account);
        await H.nav(page, `modules/writing/pages/activity-reflections?activityId=${boot.id}`, 2400);
        await U.waitBody(page, 'Write a reflection', 15000);
        await U.clickText(page, 'Write a reflection');
        await U.waitBody(page, 'Create post', 12000);
        await U.waitBody(page, 'Preselected activity', 10000);
        const modal = page.locator('.composer-modal__backdrop').first();
        const text = await modal.innerText();
        if (!text.includes('AI & Python Bootcamp')) {
          issues.push('Prelinked reflection composer shows raw fallback "Activity 2" instead of the activity title');
        }
        expect(text).toContain('Preselected activity');
        expect(text).toContain('500 min to post');
      });

      await step('Write and publish the reflection', async () => {
        const editor = page.locator('#composer-body textarea, textarea#composer-body').first();
        await editor.waitFor({ state: 'visible', timeout: 10000 });
        await editor.click();
        await editor.fill(reflection);
        await U.sleep(700);
        expect(await editor.inputValue()).toContain('Audit reflection');
        await page.locator('.cmb-post').click();
        await U.waitBodyGone(page, 'composer-modal__backdrop', 15000).catch(async () => {
          await U.waitBodyGone(page, 'Create post', 15000);
        });
        await U.waitBody(page, reflection.slice(0, 35), 15000);
        const posts = await api.get(`/activities/${boot.id}/posts`, 'student');
        const created = (posts.items || []).find((p) => (p.excerpt || '').includes(F.RUN_TOKEN) || (p.body || '').includes(F.RUN_TOKEN));
        expect(created).toBeTruthy();
        expect(issues).toEqual([]);
      });
    } finally {
      await U.restoreStudent(page, context);
    }
  },
});
