'use strict';

const H = require('./helpers');
const U = require('./ui');

async function openTeamManager(page, activityId, teamName) {
  await H.nav(page, `modules/president/pages/president-registrations?activityId=${activityId}`, 2400);
  await U.waitBody(page, 'Team registrations', 15000);
  const card = page.locator('.team-card').filter({ hasText: teamName }).first();
  await card.waitFor({ state: 'visible', timeout: 12000 });
  await card.click();
  await U.waitBody(page, 'Members', 10000);
  await page.locator('.sheet-tab').filter({ hasText: 'Manage' }).first().click();
  await U.waitBody(page, 'Reason for this change', 10000);
}

function actionField(page) {
  return page
    .locator('.team-sheet .field-group')
    .filter({ hasText: 'Action' })
    .locator('.picker-field')
    .first();
}

function fieldByLabel(page, label) {
  return page
    .locator('.team-sheet .field-group')
    .filter({ hasText: label })
    .locator('.picker-field')
    .first();
}

async function chooseTeamAction(page, label) {
  await U.chooseUniPickerOption(page, actionField(page), label);
  await U.waitBody(page, label, 5000);
}

async function chooseMemberField(page, label, optionText) {
  await U.chooseUniPickerOption(page, fieldByLabel(page, label), optionText);
}

async function chooseMinimumPolicy(page, label) {
  await U.chooseUniPickerOption(
    page,
    fieldByLabel(page, 'If the roster falls below minimum'),
    label,
  );
}

async function searchCandidate(page, name) {
  await U.fillPlaceholder(page, 'Search name or student ID', name);
  await U.waitBody(page, name, 10000);
  const candidate = page.locator('.team-sheet [role="button"]').filter({ hasText: name }).first();
  await candidate.waitFor({ state: 'visible', timeout: 8000 });
  await candidate.click();
  await U.sleep(250);
}

async function fillReason(page, reason) {
  const textarea = page.locator('.team-sheet textarea').first();
  await textarea.waitFor({ state: 'visible', timeout: 8000 });
  await textarea.click();
  await textarea.fill(reason);
}

function submitButton(page) {
  return page.locator('.team-sheet .sheet-footer uni-button, .team-sheet .sheet-footer button').last();
}

async function submitDisabled(page) {
  return submitButton(page).evaluate((el) => {
    const classes = `${el.className || ''} ${el.parentElement?.className || ''}`;
    return Boolean(
      el.disabled ||
        el.hasAttribute('disabled') ||
        /disabled/.test(classes) ||
        el.closest('up-button')?.hasAttribute('disabled'),
    );
  });
}

async function waitForSubmitState(page, expectedDisabled, timeout = 5000) {
  const started = Date.now();
  let disabled = null;
  while (Date.now() - started < timeout) {
    disabled = await submitDisabled(page);
    if (disabled === expectedDisabled) return;
    await U.sleep(100);
  }
  throw new Error(
    `Team action submit did not become ${expectedDisabled ? 'disabled' : 'enabled'} (last disabled=${disabled})`,
  );
}

async function submitTeamAction(page) {
  const button = submitButton(page);
  await button.click();
  const confirmed = await U.confirmModal(page, { timeout: 5000 });
  if (!confirmed) throw new Error('Team action confirmation modal did not appear');
  await U.sleep(500);
}

async function openTeamHistory(page) {
  const tab = page.locator('.team-sheet .sheet-tab').filter({ hasText: 'History' }).first();
  await tab.click();
  await page.locator('.team-sheet .history-entry').first().waitFor({ state: 'visible', timeout: 12000 });
}

async function waitForTeamUpdated(page) {
  await U.waitBody(page, 'Team updated. Your reason was saved in its audit history.', 15000);
}

module.exports = {
  openTeamManager,
  actionField,
  fieldByLabel,
  chooseTeamAction,
  chooseMemberField,
  chooseMinimumPolicy,
  searchCandidate,
  fillReason,
  submitButton,
  submitDisabled,
  waitForSubmitState,
  submitTeamAction,
  openTeamHistory,
  waitForTeamUpdated,
};
