'use strict';

const U = require('./ui');
const H = require('./helpers');

/**
 * Helpers for the attendance / session-window UI flows.
 */

async function buttonDisabled(locator) {
  return locator
    .evaluate((el) => {
      const classes = `${el.className || ''} ${el.parentElement?.className || ''}`;
      return Boolean(
        el.disabled ||
          el.hasAttribute('disabled') ||
          el.getAttribute('aria-disabled') === 'true' ||
          /disabled/.test(classes) ||
          el.closest('up-button')?.hasAttribute('disabled'),
      );
    })
    .catch(() => false);
}

function parsePickerTime(text) {
  const match = String(text || '').match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

async function wheelPickerColumnTo(page, colIndex, target) {
  const deadline = Date.now() + 25000;
  let last = null;
  while (Date.now() < deadline) {
    const selected = (await U.pickerSelected(page)).map((value) => Number(value));
    const current = selected[colIndex];
    if (!Number.isFinite(current)) {
      await U.sleep(200);
      continue;
    }
    if (current === target) return;
    last = current;
    const dir = target > current ? 1 : -1;
    const column = page.locator('.u-picker:visible .u-picker__view__column').nth(colIndex);
    const box = await column.boundingBox();
    if (!box) throw new Error(`Picker column ${colIndex} has no bounding box`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    // The uni picker advances one row per wheel gesture on this mobile viewport.
    await page.mouse.wheel(0, dir * 132);
    await U.sleep(420);
  }
  throw new Error(
    `Could not move picker column ${colIndex} to ${target} (last ${last}); selected=${JSON.stringify(
      await U.pickerSelected(page),
    )}`,
  );
}

/** Set an open time picker's hour/minute columns and confirm. */
async function choosePickerTime(page, { hour, minute }) {
  const selected = (await U.pickerSelected(page)).map((value) => Number(value));
  if (selected[0] !== hour) await wheelPickerColumnTo(page, 0, hour);
  if (selected[1] !== minute) await wheelPickerColumnTo(page, 1, minute);
  await U.pickerConfirm(page);
  await U.sleep(400);
}

/**
 * Advance the currently open scheduled-start time picker by a few minutes.
 * Keeps the target on the same hour when possible; falls back to confirming
 * the already-future default when a wrap would make the target ambiguous.
 */
async function choosePickerTimeOffset(page, deltaMinutes = 2) {
  const selected = (await U.pickerSelected(page)).map((value) => Number(value));
  if (selected.length < 2 || !Number.isFinite(selected[0]) || !Number.isFinite(selected[1])) {
    throw new Error(`Unexpected time picker selection: ${JSON.stringify(selected)}`);
  }
  const [hour, minute] = selected;
  const total = hour * 60 + minute;
  const targetTotal = total + deltaMinutes;
  const target = {
    hour: Math.floor(targetTotal / 60) % 24,
    minute: targetTotal % 60,
  };
  // Avoid a 58-row wheel traversal when the target wraps backwards to a new hour/day.
  if (target.hour !== hour) {
    await choosePickerTime(page, { hour, minute });
    return { hour, minute };
  }
  await choosePickerTime(page, target);
  return target;
}

function manualSearchInput(page) {
  return page
    .locator('uni-input.manual-search-input input, .manual-search-input input, input.manual-search-input')
    .first();
}

async function waitForToast(page, needle, timeout = 6000) {
  const ok = await U.waitToast(page, needle, timeout);
  if (!ok) throw new Error(`Toast "${needle}" did not appear; body tail="${(await U.bodyText(page)).slice(-300)}"`);
  return ok;
}

async function waitForCondition(fn, timeout = 10000, interval = 200, label = 'condition') {
  const deadline = Date.now() + timeout;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await H.sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? ` (${lastError.message})` : ''}`);
}

module.exports = {
  buttonDisabled,
  parsePickerTime,
  choosePickerTime,
  choosePickerTimeOffset,
  manualSearchInput,
  waitForToast,
  waitForCondition,
};
