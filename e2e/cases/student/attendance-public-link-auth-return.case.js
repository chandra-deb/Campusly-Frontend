'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.attendance-public-link-auth-return',
  title: 'Public attendance links redirect through login and preserve params',
  role: 'none',
  route: 'modules/student/pages/attendance-confirmation',
  tags: ['ui', 'student', 'attendance', 'public-link', 'auth'],
  order: 44,
  dependsOn: [],
  description: 'Signed-out /attendance?token=... and /a?t=v&w=...&v=...&k=... map to confirmation, require login and preserve query after sign-in.',
  run: async ({ page, context, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    const signIn = async () => {
      await U.waitBody(page, 'Student Login', 12000);
      await H.dismissPrompts(page);
      await U.sleep(500);
      await H.dismissPrompts(page);
      await U.fillPlaceholder(page, 'Enter your student ID', H.ACCOUNTS.student.studentId);
      await U.fillPlaceholder(page, 'Enter your password', H.PASSWORD);
      await H.dismissPrompts(page);
      await page.getByText('Sign in', { exact: true }).last().click({ force: true });
    };
    try {
      let token;
      await step('Signed-out /attendance?token=... returns to confirmation with token preserved', async () => {
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'STATIC_QR',
        });
        windowId = win.id;
        token = win.qr_token;
        await H.logout(page, context);
        await page.goto(`${H.BASE}/attendance?token=${encodeURIComponent(token)}`, {
          waitUntil: 'domcontentloaded',
        });
        await signIn();
        await U.waitBody(page, 'Confirm Attendance', 15000);
        const hash = decodeURIComponent(await H.currentHash(page));
        expect(hash).toContain('modules/student/pages/attendance-confirmation');
        expect(hash).toContain(`token=${token}`);
        await expect(page.locator('body')).toContainText('Standard QR');
      });

      await step('Signed-out /a?t=v&w=...&v=...&k=... returns to volunteer confirmation with params preserved', async () => {
        await H.logout(page, context);
        const query = 't=v&w=901&v=902&k=auditk';
        await page.goto(`${H.BASE}/a?${query}`, { waitUntil: 'domcontentloaded' });
        await signIn();
        await U.waitBody(page, 'Volunteer Attendance Check', 15000);
        const hash = decodeURIComponent(await H.currentHash(page));
        expect(hash).toContain('modules/student/pages/attendance-confirmation');
        expect(hash).toContain('t=v');
        expect(hash).toContain('w=901');
        expect(hash).toContain('v=902');
        expect(hash).toContain('k=auditk');
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
