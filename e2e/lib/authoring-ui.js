'use strict';

const H = require('./helpers');
const U = require('./ui');

async function startCreateWizard(page, title) {
  await H.nav(page, 'modules/president/pages/create-activity', 2000);
  await U.waitBody(page, 'Basic information', 12000);
  await U.fillPlaceholder(page, 'e.g. Annual Hackathon 2026', title);
  await U.clickText(page, 'Next');
  await U.waitBody(page, 'Application process', 10000);
}

async function nextToCapacity(page) {
  await U.clickText(page, 'Next');
  await U.waitBody(page, 'Capacity settings', 10000);
}

async function nextToSchedule(page) {
  await U.clickText(page, 'Next');
  await U.waitBody(page, 'Registration schedule', 10000);
}

async function choosePickerDate(page, target) {
  const ty = target.getFullYear();
  const tm = target.getMonth() + 1;
  const td = target.getDate();
  for (let attempt = 0; attempt < 40; attempt++) {
    const selected = (await U.pickerSelected(page)).map((value) => Number(value));
    if (selected.length < 3 || !selected.every(Number.isFinite)) {
      await U.sleep(250);
      continue;
    }
    const [year, month, day] = selected;
    if (year === ty && month === tm && day === td) return;
    if (year !== ty) await U.pickerWheel(page, 0, ty > year ? 1 : -1);
    else if (month !== tm) await U.pickerWheel(page, 1, tm > month ? 1 : -1);
    else if (day !== td) await U.pickerWheel(page, 2, td > day ? 1 : -1);
    await U.sleep(250);
  }
  throw new Error(
    `Could not select ${ty}-${tm}-${td}; selected=${JSON.stringify(await U.pickerSelected(page))}`,
  );
}

async function setRegistrationSchedule(page, { openDayDelta = 0, closeDayDelta = 1 } = {}) {
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  const openCard = page.locator('.date-card').nth(0);
  await openCard.click();
  if (openDayDelta) {
    const target = new Date(base);
    target.setDate(target.getDate() + openDayDelta);
    await choosePickerDate(page, target);
  }
  await U.pickerConfirm(page);
  const closeCard = page.locator('.date-card').nth(1);
  await closeCard.click();
  if (closeDayDelta) {
    const target = new Date(base);
    target.setDate(target.getDate() + closeDayDelta);
    await choosePickerDate(page, target);
  }
  await U.pickerConfirm(page);
  await U.sleep(300);
}

async function nextToReview(page) {
  await U.clickText(page, 'Next');
  await U.waitBody(page, 'Review and create', 12000);
}

function questionRow(page, label) {
  return page.locator('.question-row').filter({ hasText: label }).first();
}

module.exports = {
  startCreateWizard,
  nextToCapacity,
  nextToSchedule,
  choosePickerDate,
  setRegistrationSchedule,
  nextToReview,
  questionRow,
};
