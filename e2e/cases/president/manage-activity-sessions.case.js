'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

async function choosePickerDate(page, target) {
  const ty = target.getFullYear();
  const tm = target.getMonth() + 1;
  const td = target.getDate();
  for (let attempt = 0; attempt < 25; attempt++) {
    const selected = (await U.pickerSelected(page)).map((value) => Number(value));
    if (!Number.isFinite(selected[0]) || selected.length < 3) {
      await U.sleep(300);
      continue;
    }
    const [year, month, day] = selected;
    if (year === ty && month === tm && day === td) return;
    if (year !== ty) {
      await U.pickerWheel(page, 0, ty - year);
      continue;
    }
    if (month !== tm) {
      await U.pickerWheel(page, 1, tm - month);
      continue;
    }
    if (day !== td) {
      await U.pickerWheel(page, 2, td - day);
      continue;
    }
  }
  throw new Error(`Could not select session date ${ty}-${tm}-${td}; selected=${JSON.stringify(await U.pickerSelected(page))}`);
}

module.exports = defineCase({
  id: 'president.manage-activity-sessions',
  title: 'President adds, edits and deletes activity sessions',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'session'],
  order: 71,
  dependsOn: [],
  description: 'Adding a session with date/time/location, editing an upcoming session and deleting with confirmation update the sessions list and backend.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSessionControlsActivity();
    const originalCount = 1;
    await step('Open Manage Activity and add a session', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.clickText(page, '+ Add session');
      await U.waitBody(page, 'New session', 10000);
      const detail = await api.get(`/activities/${fx.id}`, 'president');
      const existingDate = new Date(`${detail.sessions[0].session_date}T00:00:00`);
      const target = new Date(existingDate);
      target.setDate(target.getDate() + 1);
      const dateField = page.locator('.field-group .picker-field').first();
      await dateField.click();
      await U.sleep(500);
      // Pick a date after the existing session date: backend rejects duplicate session dates.
      await choosePickerDate(page, target);
      await U.pickerConfirm(page);
      await U.sleep(300);
      expect(await dateField.innerText()).toContain(String(target.getDate()));
      await page.locator('.time-row .picker-field').nth(0).click();
      await U.sleep(400);
      await U.pickerConfirm(page);
      await page.locator('.time-row .picker-field').nth(1).click();
      await U.sleep(400);
      await U.pickerConfirm(page);
      await U.fillPlaceholder(page, 'Optional location', 'Audit Session Hall');
      await U.sleep(500);
      const saveBtn = page.locator('uni-button, button').filter({ hasText: 'Save session' }).first();
      await saveBtn.waitFor({ state: 'visible', timeout: 6000 });
      if (await saveBtn.isDisabled().catch(() => false)) {
        throw new Error('Save session remained disabled: ' + (await page.locator('.sheet').last().innerText()).slice(-500));
      }
      await saveBtn.click();
      await U.waitBodyGone(page, 'New session', 10000);
      await U.waitBody(page, 'Audit Session Hall', 12000);
      const sessions = (await api.get(`/activities/${fx.id}`, 'president')).sessions;
      expect(sessions.length).toBe(originalCount + 1);
    });

    await step('Edit an upcoming session location', async () => {
      const cards = page.locator('.session-card');
      await cards.first().waitFor({ state: 'visible', timeout: 8000 });
      await cards.first().locator('[aria-label="Session actions"]').click();
      await U.waitBody(page, 'Edit session', 8000);
      await U.clickText(page, 'Edit session');
      await U.waitBody(page, 'Edit session', 8000);
      await U.fillPlaceholder(page, 'Optional location', 'Audit Edited Hall');
      await page.locator('uni-button, button').filter({ hasText: 'Save session' }).first().click();
      await U.waitBodyGone(page, 'Edit session', 10000);
      await U.waitBody(page, 'Audit Edited Hall', 12000);
    });

    await step('Delete a session with confirmation', async () => {
      const target = page.locator('.session-card').filter({ hasText: 'Audit Edited Hall' }).first();
      await target.locator('[aria-label="Session actions"]').click();
      await U.waitBody(page, 'Delete session', 8000);
      await U.clickText(page, 'Delete session');
      expect(await U.modalVisible(page, 5000)).toBe(true);
      const modal = U.norm(await page.locator('.uni-modal').first().innerText());
      expect(modal).toContain('Delete session?');
      await page.locator('.uni-modal__btn_primary').click();
      await U.waitBodyGone(page, 'Audit Edited Hall', 12000);
      await U.sleep(600);
      const sessions = (await api.get(`/activities/${fx.id}`, 'president')).sessions;
      expect(sessions.length).toBe(originalCount);
    });
  },
});
