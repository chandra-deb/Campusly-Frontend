'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const api = require('../../lib/api');
const A = require('../../lib/authoring-ui');
const T = require('../../lib/task3-ui');

async function openQuestionSheet(page) {
  await U.clickText(page, 'Add question');
  const sheet = page.locator('.question-sheet').first();
  await sheet.waitFor({ state: 'visible', timeout: 8000 });
  return sheet;
}

async function submitQuestion(sheet) {
  await sheet.locator('uni-button, button').filter({ hasText: 'Add question' }).last().click();
  await U.sleep(500);
}

async function closeReviewerSheet(page) {
  await T.closeSheetViaIcon(page, '.reviewer-sheet .sheet-title-row .u-icon');
  await U.sleep(400);
}

module.exports = defineCase({
  id: 'president.create-activity-question-types',
  title: 'President authors a multi-type questionnaire and manages questions and reviewers',
  role: 'president',
  route: 'modules/president/pages/create-activity',
  tags: ['ui', 'president', 'activity', 'create', 'questionnaire', 'validation'],
  order: 196,
  dependsOn: [],
  description: 'Question sheet validates labels/options/max length/number range, supports option add/remove, question removal and reviewer removal; created draft persists the schema and reviewer.',
  run: async ({ page, expect, step }) => {
    const title = `Audit Question Types ${Date.now()}`;
    const reviewerEmail = '202383000003@nuist.edu.cn';
    let activityId = null;

    await step('Add single-choice question with option add/remove and option validation', async () => {
      await A.startCreateWizard(page, title);
      expect(await U.toggleSwitchNear(page, 'Application-based registration')).toBe(true);
      await U.sleep(400);
      await U.waitBody(page, 'Application questionnaire', 8000);
      let sheet = await openQuestionSheet(page);
      await submitQuestion(sheet);
      expect(await U.waitToast(page, 'Enter a question', 4000)).toBe(true);
      await U.fillPlaceholder(page, 'e.g. Why do you want to join?', 'Primary track');
      await sheet.locator('.choice-chip').filter({ hasText: 'Single choice' }).click();
      await U.sleep(250);
      await submitQuestion(sheet);
      expect(await U.waitToast(page, 'Add at least one option', 4000)).toBe(true);
      const rows = sheet.locator('.option-row');
      await rows.nth(0).locator('input').fill('Alpha');
      await sheet.locator('uni-button, button').filter({ hasText: 'Add option' }).click();
      await U.sleep(250);
      await rows.nth(1).locator('input').fill('Beta');
      await sheet.locator('uni-button, button').filter({ hasText: 'Add option' }).click();
      await U.sleep(250);
      await rows.nth(2).locator('input').fill('Temporary option');
      expect(await rows.count()).toBe(3);
      await rows.nth(2).locator('.u-icon, up-icon').last().click();
      await U.sleep(300);
      expect(await rows.count()).toBe(2);
      await submitQuestion(sheet);
      await U.waitBody(page, 'Primary track', 8000);
      const row = U.norm(await A.questionRow(page, 'Primary track').innerText());
      expect(row).toContain('single_choice');
      expect(row).toContain('Required');
    });

    await step('Add optional multiple-choice question', async () => {
      const sheet = await openQuestionSheet(page);
      await U.fillPlaceholder(page, 'e.g. Why do you want to join?', 'Interests');
      await sheet.locator('.choice-chip').filter({ hasText: 'Multiple choice' }).click();
      await U.sleep(250);
      const rows = sheet.locator('.option-row');
      await rows.nth(0).locator('input').fill('Labs');
      await sheet.locator('uni-button, button').filter({ hasText: 'Add option' }).click();
      await U.sleep(250);
      await rows.nth(1).locator('input').fill('Talks');
      expect(await U.toggleSwitchNear(page, 'Required question')).toBe(true);
      await U.sleep(250);
      await submitQuestion(sheet);
      await U.waitBody(page, 'Interests', 8000);
      const row = U.norm(await A.questionRow(page, 'Interests').innerText());
      expect(row).toContain('multiple_choice');
      expect(row).toContain('Optional');
    });

    await step('Validate text max length and add required text question', async () => {
      const sheet = await openQuestionSheet(page);
      await U.fillPlaceholder(page, 'e.g. Why do you want to join?', 'Short pitch');
      await U.fillPlaceholder(page, 'Optional — e.g. 500', '0');
      await submitQuestion(sheet);
      expect(await U.waitToast(page, 'Maximum length must be a positive number', 4000)).toBe(true);
      await U.fillPlaceholder(page, 'Optional — e.g. 500', '30');
      await submitQuestion(sheet);
      await U.waitBody(page, 'Short pitch', 8000);
      const row = U.norm(await A.questionRow(page, 'Short pitch').innerText());
      expect(row).toContain('text');
      expect(row).toContain('Required');
    });

    await step('Validate number min/max and add optional number question', async () => {
      const sheet = await openQuestionSheet(page);
      await U.fillPlaceholder(page, 'e.g. Why do you want to join?', 'Weekly hours');
      await sheet.locator('.choice-chip').filter({ hasText: 'Number' }).click();
      await U.sleep(250);
      await U.fillPlaceholder(page, 'Optional — no minimum', '10');
      await U.fillPlaceholder(page, 'Optional — no maximum', '5');
      await submitQuestion(sheet);
      expect(await U.waitToast(page, 'Minimum cannot be greater than maximum', 4000)).toBe(true);
      await U.fillPlaceholder(page, 'Optional — no maximum', '20');
      expect(await U.toggleSwitchNear(page, 'Required question')).toBe(true);
      await U.sleep(250);
      await submitQuestion(sheet);
      await U.waitBody(page, 'Weekly hours', 8000);
      const row = U.norm(await A.questionRow(page, 'Weekly hours').innerText());
      expect(row).toContain('number');
      expect(row).toContain('Optional');
    });

    await step('Remove a question and remove/re-add a reviewer', async () => {
      const sheet = await openQuestionSheet(page);
      await U.fillPlaceholder(page, 'e.g. Why do you want to join?', 'Temporary question');
      await submitQuestion(sheet);
      await U.waitBody(page, 'Temporary question', 8000);
      await A.questionRow(page, 'Temporary question').locator('.u-icon, up-icon').last().click();
      await U.sleep(500);
      expect(await U.bodyText(page)).not.toContain('Temporary question');

      await U.clickText(page, 'Find reviewer');
      await U.waitBody(page, 'Find a reviewer', 8000);
      await U.fillPlaceholder(page, 'Search by name or student ID...', 'Ganesh');
      await U.waitBody(page, 'Ganesh', 10000);
      await page.locator('.reviewer-result').filter({ hasText: 'Ganesh' }).first().click();
      await U.waitBody(page, reviewerEmail, 8000);
      await closeReviewerSheet(page);
      let chip = page.locator('.reviewer-chip').filter({ hasText: reviewerEmail }).first();
      await chip.waitFor({ state: 'visible', timeout: 8000 });
      await chip.locator('.u-icon, up-icon').last().click();
      await U.sleep(500);
      expect(await page.locator('.reviewer-chip').filter({ hasText: reviewerEmail }).count()).toBe(0);

      await U.clickText(page, 'Find reviewer');
      await U.waitBody(page, 'Find a reviewer', 8000);
      await U.fillPlaceholder(page, 'Search by name or student ID...', 'Ganesh');
      await U.waitBody(page, 'Ganesh', 10000);
      await page.locator('.reviewer-result').filter({ hasText: 'Ganesh' }).first().click();
      await closeReviewerSheet(page);
      chip = page.locator('.reviewer-chip').filter({ hasText: reviewerEmail }).first();
      await chip.waitFor({ state: 'visible', timeout: 8000 });
    });

    await step('Review summary and created draft persist the full questionnaire schema', async () => {
      await A.nextToCapacity(page);
      await U.waitBody(page, 'Priority allocation is unavailable with manual questionnaire approval.', 8000);
      await A.nextToSchedule(page);
      await A.setRegistrationSchedule(page, { openDayDelta: 0, closeDayDelta: 1 });
      await A.nextToReview(page);
      const summary = await U.bodyText(page);
      expect(summary).toContain('Application-based · 4 question(s)');
      expect(summary).toContain('1 reviewer(s)');
      await U.clickText(page, 'Create activity');
      await U.waitBody(page, title, 15000);
      await U.waitBody(page, 'DRAFT', 12000);
      const { params } = await T.hashParams(page);
      activityId = Number(params.get('activityId'));
      expect(Number.isFinite(activityId) && activityId > 0).toBe(true);
      const detail = await api.get(`/activities/${activityId}`, 'president');
      expect(detail.requires_approval).toBe(true);
      expect(detail.reviewer_emails).toContain(reviewerEmail);
      expect(detail.priority_departments).toEqual([]);
      const questions = detail.questionnaire_schema?.questions || [];
      expect(questions).toHaveLength(4);
      const byLabel = Object.fromEntries(questions.map((q) => [q.label, q]));
      expect(byLabel['Primary track']).toMatchObject({
        type: 'single_choice',
        required: true,
        options: ['Alpha', 'Beta'],
      });
      expect(byLabel['Interests']).toMatchObject({
        type: 'multiple_choice',
        required: false,
        options: ['Labs', 'Talks'],
      });
      expect(byLabel['Short pitch']).toMatchObject({
        type: 'text',
        required: true,
        max_length: 30,
      });
      expect(byLabel['Weekly hours']).toMatchObject({
        type: 'number',
        required: false,
        min: 10,
        max: 20,
      });
    });
  },
});
