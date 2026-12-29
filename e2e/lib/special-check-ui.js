'use strict';

const H = require('./helpers');
const U = require('./ui');
const A = require('./attendance-ui');

/**
 * Helpers for Special Check import, QR and volunteer scanner flows.
 */

async function openSpecialChecks(page, activityId) {
  await H.nav(page, `modules/president/pages/president-special-checks?activityId=${activityId}`, 2400);
  await U.waitBody(page, 'Special Check', 15000);
}

async function openImportTab(page, activityId) {
  await openSpecialChecks(page, activityId);
  await U.clickText(page, 'Import list');
  await U.waitBody(page, 'Import student list', 10000).catch(() => {});
}

async function uploadImportFile(page, filePath, { change = false } = {}) {
  await U.setFileForPicker(page, () => U.clickText(page, change ? 'Change' : 'Choose'), filePath);
  await U.sleep(900);
}

async function openColumnsSheet(page) {
  await U.clickText(page, 'Columns');
  await U.waitBody(page, 'Map columns', 10000);
}

function columnGroup(page, label) {
  return page.locator('.sheet:visible .column-select').filter({ hasText: label }).first();
}

async function selectColumnOption(page, groupLabel, optionText) {
  const group = columnGroup(page, groupLabel);
  const option = group.locator('.column-option').filter({ hasText: optionText }).first();
  await option.waitFor({ state: 'visible', timeout: 8000 });
  await option.click();
  await U.sleep(700);
}

async function closeColumnsSheet(page) {
  const done = page.locator('.sheet:visible uni-button, .sheet:visible button').filter({ hasText: 'Done' }).last();
  await done.click();
  await U.sleep(600);
}

async function setMarkStatusFilter(page, label) {
  await U.clickText(page, 'Status');
  await U.waitBody(page, 'Mark status', 10000);
  const row = page.locator('.sheet:visible .option-row').filter({ hasText: label }).first();
  await row.waitFor({ state: 'visible', timeout: 8000 });
  await row.click();
  await U.sleep(700);
}

function importRow(page, text) {
  return page.locator('.list-row').filter({ hasText: text }).first();
}

async function takeImportRowAction(page, rowText, actionText) {
  const row = importRow(page, rowText);
  await row.waitFor({ state: 'visible', timeout: 10000 });
  const action = row.locator('.row-action').filter({ hasText: actionText }).first();
  await action.click();
}

async function qrGridSignature(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('.qr-cell'))
      .map((cell) => (cell.classList.contains('qr-cell-dark') ? '1' : '0'))
      .join(''),
  );
}

async function countdownSeconds(page) {
  const text = await U.bodyText(page);
  const match = text.match(/Refreshes in (\d+)s/);
  return match ? Number(match[1]) : null;
}

async function scannerSearch(page, query) {
  const input = A.manualSearchInput(page);
  await input.waitFor({ state: 'visible', timeout: 10000 });
  await input.click();
  await input.fill(query);
  await U.sleep(800);
  return input;
}

async function confirmManualSpecialMark(page, studentName) {
  const result = page.locator('.manual-result').filter({ hasText: studentName }).first();
  await result.waitFor({ state: 'visible', timeout: 10000 });
  await result.click();
  await U.waitBody(page, 'Mark as Special?', 10000);
  const modal = page.locator('.modal-card').first();
  const text = U.norm(await modal.innerText());
  await modal.locator('button, uni-button').filter({ hasText: 'Mark as Special' }).click();
  await U.waitBodyGone(page, 'Mark as Special?', 10000);
  return text;
}

module.exports = {
  openSpecialChecks,
  openImportTab,
  uploadImportFile,
  openColumnsSheet,
  selectColumnOption,
  closeColumnsSheet,
  setMarkStatusFilter,
  importRow,
  takeImportRowAction,
  qrGridSignature,
  countdownSeconds,
  scannerSearch,
  confirmManualSpecialMark,
};
