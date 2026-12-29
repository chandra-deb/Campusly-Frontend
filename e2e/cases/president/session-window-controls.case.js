'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.session-window-controls',
  title: 'President stops, extends or deletes an attendance window',
  role: 'president',
  route: 'modules/president/pages/president-session-detail',
  tags: ['ui', 'president', 'session'],
  order: 80,
  dependsOn: [],
  description: 'Window actions extend close time, deactivate/reactivate, open volunteer shift, and delete with confirmation.',
  run: async ({ page, expect, step }) => {
    const boot = await F.ensureBootcamp();
    let windowId = null;
    try {
      await step('Prepare an active window and open Session Details', async () => {
        const existing = await api.get(`/attendance/sessions/${boot.session2Id}/windows`, 'president').catch(() => []);
        for (const w of existing || []) await F.deleteWindow(w.id);
        const win = await F.createWindow(boot.session2Id, {
          is_live: true,
          duration_minutes: 30,
          attendance_mode: 'STATIC_QR',
        });
        windowId = win.id;
        await H.nav(page, `modules/president/pages/president-session-detail?activityId=${boot.id}&sessionId=${boot.session2Id}`, 2400);
        await U.waitBody(page, 'Window 1', 15000);
        const body = await U.bodyText(page);
        expect(body).toContain('Deactivate');
        expect(body).toContain('Extend');
        expect(body).toContain('Show QR');
        expect(body).toContain('Delete');
      });

      await step('Extend window through editable confirmation modal', async () => {
        const before = await api.get(`/attendance/windows/${windowId}`, 'president');
        await U.clickText(page, 'Extend');
        expect(await U.confirmModal(page, { editableValue: '10', timeout: 5000 })).toBe(true);
        await U.sleep(1000);
        const after = await api.get(`/attendance/windows/${windowId}`, 'president');
        expect(Date.parse(after.closes_at)).toBeGreaterThan(Date.parse(before.closes_at));
      });

      await step('Deactivate then reactivate the window', async () => {
        await U.clickText(page, 'Deactivate');
        await U.sleep(900);
        let win = await api.get(`/attendance/windows/${windowId}`, 'president');
        expect(win.is_active).toBe(false);
        await U.waitBody(page, 'Activate', 10000);
        await U.clickText(page, 'Activate');
        await U.sleep(900);
        win = await api.get(`/attendance/windows/${windowId}`, 'president');
        expect(win.is_active).toBe(true);
      });

      await step('Show QR opens volunteer shift, then Delete requires confirmation', async () => {
        await U.clickText(page, 'Show QR');
        await U.sleep(1500);
        expect(await H.currentHash(page)).toContain('modules/volunteer/pages/volunteer-shift');
        await H.nav(page, `modules/president/pages/president-session-detail?activityId=${boot.id}&sessionId=${boot.session2Id}`, 2300);
        await U.waitBody(page, 'Window 1', 12000);
        await U.clickText(page, 'Delete');
        expect(await U.modalVisible(page, 5000)).toBe(true);
        const modalText = U.norm(await page.locator('.uni-modal').first().innerText());
        expect(modalText).toContain('Delete window?');
        await page.locator('.uni-modal__btn_primary').click();
        await U.waitBody(page, 'No attendance windows yet', 12000);
        const windows = await api.get(`/attendance/sessions/${boot.session2Id}/windows`, 'president');
        expect(windows.some((w) => w.id === windowId)).toBe(false);
        windowId = null;
      });
    } finally {
      if (windowId) await F.deleteWindow(windowId);
    }
  },
});
