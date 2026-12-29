'use strict';

const fs = require('fs');
const path = require('path');
const H = require('./helpers');

const sleep = H.sleep;

function norm(text) {
  return String(text || '')
    .replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function bodyText(page) {
  return H.bodyText(page);
}

async function waitBody(page, needle, timeout = 15000) {
  const list = Array.isArray(needle) ? needle : [needle];
  return H.waitForAny(page, list, timeout, list.join(','));
}

async function waitBodyMatch(page, pattern, timeout = 15000) {
  const regex = pattern instanceof RegExp ? pattern : new RegExp(pattern, 'i');
  const started = Date.now();
  let text = '';
  while (Date.now() - started < timeout) {
    text = await bodyText(page);
    const match = text.match(regex);
    if (match) return match[0];
    await sleep(200);
  }
  throw new Error(`waitBodyMatch timed out for ${regex}; tail="${String(text).slice(-300)}"`);
}

async function waitBodyGone(page, needle, timeout = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const text = await bodyText(page);
    if (!text.includes(needle)) return true;
    await sleep(150);
  }
  return false;
}

async function waitToast(page, needle, timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const text = await page
      .evaluate(() => {
        const toast = document.querySelector('uni-toast');
        return (toast && toast.textContent) || document.body.innerText || '';
      })
      .catch(() => '');
    if (text.includes(needle)) return true;
    await sleep(100);
  }
  return false;
}

async function clickText(page, text, { exact = true, last = false, timeout = 12000, force = false } = {}) {
  // Try a real Playwright click on matching interactive/text elements first.
  const selectors = ['uni-button', 'button', '[role="button"]', 'text', 'view'];
  for (const sel of selectors) {
    const loc = page.locator(sel).filter({ hasText: text });
    const count = await loc.count().catch(() => 0);
    for (let i = count - 1; i >= 0; i--) {
      const el = loc.nth(last ? i : count - 1 - i);
      const visible = await el.isVisible().catch(() => false);
      if (!visible) continue;
      const own = norm(await el.innerText().catch(() => ''));
      if (exact && !(own === text || own.split('\n').some((l) => norm(l) === text))) continue;
      try {
        if (force) await el.click({ force: true, timeout: 1500 });
        else await el.click({ timeout: 1500 });
        return true;
      } catch {
        /* try next */
      }
    }
  }
  // Fallback: DOM click on the visible leaf element (handles overlays/scrollers).
  return H.clickText(page, text, { exact, last, timeout });
}

async function clickAny(page, texts, opts = {}) {
  for (const text of texts) {
    if (await clickText(page, text, opts)) return text;
  }
  return null;
}

async function clickAria(page, name, { timeout = 5000 } = {}) {
  const loc = page.locator(`[aria-label="${name}"]`).first();
  await loc.waitFor({ state: 'visible', timeout });
  await loc.click();
}

async function fillInput(page, locator, value) {
  await locator.waitFor({ state: 'visible', timeout: 8000 });
  await locator.click();
  await locator.fill(String(value));
}

async function fillPlaceholder(page, placeholder, value, { index = 0 } = {}) {
  // uni-app renders placeholders as sibling divs inside uni-input/uni-textarea
  // wrappers instead of an HTML placeholder attribute.
  const candidates = [
    page.locator('uni-input, up-input, uni-textarea, up-textarea').filter({ hasText: placeholder }).locator('input, textarea'),
    page.locator(`input[placeholder="${placeholder}"], textarea[placeholder="${placeholder}"]`),
  ];
  for (const group of candidates) {
    const n = await group.count().catch(() => 0);
    if (n > index) {
      const loc = group.nth(index);
      try {
        await loc.waitFor({ state: 'visible', timeout: 4000 });
        await loc.click();
        await loc.fill(String(value));
        return loc;
      } catch {
        /* try next strategy */
      }
    }
  }
  // Last resort: pick visible inputs in DOM order.
  const visible = page.locator('input.uni-input-input:visible, textarea:visible').nth(index);
  await visible.waitFor({ state: 'visible', timeout: 8000 });
  await visible.click();
  await visible.fill(String(value));
  return visible;
}

async function fillAria(page, label, value) {
  const loc = page.locator(`[aria-label="${label}"]`).first();
  await loc.waitFor({ state: 'visible', timeout: 8000 });
  await loc.click();
  await loc.fill(String(value));
  return loc;
}

async function fillInGroup(page, groupText, value) {
  const loc = page
    .locator('[class*="form-group"], [class*="field-group"], [class*="form-block"], [class*="form-card"]')
    .filter({ hasText: groupText })
    .locator('input, textarea')
    .first();
  await loc.waitFor({ state: 'visible', timeout: 8000 });
  await loc.click();
  await loc.fill(String(value));
  return loc;
}

async function modalVisible(page, timeout = 4000) {
  try {
    await page.locator('.uni-modal').first().waitFor({ state: 'visible', timeout });
    return true;
  } catch {
    return false;
  }
}

async function confirmModal(page, { confirmText, expected = true, timeout = 4000, editableValue } = {}) {
  const appeared = await modalVisible(page, timeout);
  if (!appeared) return false;
  if (editableValue !== undefined) {
    const textarea = page.locator('.uni-modal__textarea').first();
    if (await textarea.count()) {
      await textarea.fill(String(editableValue));
    }
  }
  const text = norm(await page.locator('.uni-modal').first().innerText().catch(() => ''));
  if (confirmText && !text.includes(confirmText)) {
    // still click primary if caller expects a specific label only when present
  }
  await page.locator('.uni-modal__btn_primary').first().click();
  return true;
}

async function cancelModal(page, timeout = 4000) {
  const appeared = await modalVisible(page, timeout);
  if (!appeared) return false;
  await page.locator('.uni-modal__btn_default').first().click();
  return true;
}

async function clickButtonContaining(page, scopeText, buttonText) {
  const scope = page.locator('view, uni-view, div').filter({ hasText: scopeText }).last();
  const btn = scope.locator('button, uni-button, [role="button"]').filter({ hasText: buttonText }).first();
  await btn.click();
}

async function grantClipboard(context) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
}

async function readClipboard(page) {
  return page.evaluate(async () => {
    try {
      return await navigator.clipboard.readText();
    } catch {
      return '';
    }
  });
}

async function captureDownload(page, action, { timeout = 12000 } = {}) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout }),
    action(),
  ]);
  const suggested = download.suggestedFilename();
  let filePath = await download.path();
  let text = '';
  if (filePath && fs.existsSync(filePath)) text = fs.readFileSync(filePath, 'utf8');
  const runDir = process.env.RUN_DIR;
  if (runDir && filePath && fs.existsSync(filePath)) {
    const dir = path.join(runDir, 'logs', 'downloads');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, suggested);
    fs.copyFileSync(filePath, dest);
    filePath = dest;
  }
  return { suggested, filePath, text };
}

async function scrollToText(page, text) {
  await page
    .evaluate((needle) => {
      const all = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0);
      const el = all.find((e) => (e.textContent || '').includes(needle));
      if (el) el.scrollIntoView({ block: 'center' });
    }, text)
    .catch(() => {});
  await sleep(300);
}

async function loginAs(page, context, studentId) {
  await H.logout(page, context);
  await H.login(page, studentId);
}

async function restoreStudent(page, context) {
  await H.logout(page, context);
  await H.login(page, H.ACCOUNTS.student.studentId);
}

async function visiblePicker(page) {
  const picker = page.locator('.u-picker:visible').last();
  await picker.waitFor({ state: 'visible', timeout: 8000 });
  return picker;
}

async function pickerSelected(page) {
  const picker = await visiblePicker(page);
  const cols = picker.locator('.u-picker__view__column');
  const n = await cols.count();
  const values = [];
  for (let i = 0; i < n; i++) {
    const t = await cols.nth(i).locator('.u-picker__view__column__item--selected').first().innerText().catch(() => '');
    values.push(t.trim());
  }
  return values;
}

async function pickerWheel(page, colIndex, rows) {
  await visiblePicker(page);
  const col = page.locator('.u-picker:visible .u-picker__view__column').nth(colIndex);
  const box = await col.boundingBox();
  if (!box) throw new Error(`Picker column ${colIndex} has no bounding box`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // 44px is one picker row; wheel in moderate steps so momentum does not overshoot.
  const dir = rows >= 0 ? 1 : -1;
  let remaining = Math.abs(rows);
  while (remaining > 0) {
    const step = Math.min(3, remaining);
    await page.mouse.wheel(0, dir * 44 * step);
    remaining -= step;
    await sleep(250);
  }
  await sleep(450);
}

async function pickerSetColumn(page, colIndex, targetValue) {
  const current = (await pickerSelected(page))[colIndex];
  const cur = Number(current);
  const target = Number(targetValue);
  if (!Number.isFinite(cur) || !Number.isFinite(target)) return;
  let diff = target - cur;
  if (Math.abs(diff) > 12 && colIndex >= 3) {
    // hour/minute columns can wrap; prefer direct scroll anyway
  }
  if (diff !== 0) await pickerWheel(page, colIndex, diff);
}

async function pickerConfirm(page) {
  const confirm = page.locator('.u-picker:visible .u-toolbar__wrapper__confirm').last();
  await confirm.waitFor({ state: 'visible', timeout: 5000 });
  await confirm.click();
  await sleep(600);
}

async function toggleSwitchNear(page, labelText) {
  const containers = page.locator('.toggle-card, .toggle-line, .form-block, .rule, .settings-card');
  const container = containers.filter({ hasText: labelText }).first();
  await container.waitFor({ state: 'visible', timeout: 8000 });
  const sw = container.locator('uni-switch, up-switch, .u-switch, [role="switch"]').first();
  if (await sw.count()) {
    await sw.click();
    await sleep(300);
    return true;
  }
  // Fallback: click the switch track/background element near the label.
  const track = container.locator('.u-switch__bg, .u-switch__node').first();
  if (await track.count()) {
    await track.click();
    await sleep(300);
    return true;
  }
  return false;
}

async function chooseUniPickerOption(page, trigger, optionText) {
  await trigger.click();
  await sleep(350);
  const result = await page.evaluate((option) => {
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const containers = [...document.querySelectorAll('.uni-picker-container')].filter((el) =>
      el.querySelector('.uni-picker-custom.uni-picker-toggle'),
    );
    const container = containers[containers.length - 1];
    if (!container) return { ok: false, reason: 'No open uni-picker found' };
    const items = [...container.querySelectorAll('.uni-picker-select .uni-picker-item')];
    const target = norm(option);
    const found =
      items.find((el) => norm(el.textContent) === target) ||
      items.find((el) => norm(el.textContent).includes(target));
    if (!found) {
      return {
        ok: false,
        reason: 'Option not found',
        options: items.map((el) => norm(el.textContent)),
      };
    }
    found.click();
    return { ok: true };
  }, optionText);
  if (!result.ok) {
    throw new Error(
      `chooseUniPickerOption(${JSON.stringify(optionText)}): ${result.reason}${
        result.options ? ` options=${JSON.stringify(result.options)}` : ''
      }`,
    );
  }
  await sleep(450);
}

async function setFileForPicker(page, trigger, filePath) {
  // Clicking the trigger calls document.createElement('input') then click().
  // Playwright's filechooser event intercepts that native file dialog.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    trigger(),
  ]);
  await chooser.setFiles(filePath);
}

module.exports = {
  norm,
  sleep,
  bodyText,
  waitBody,
  waitBodyMatch,
  waitBodyGone,
  waitToast,
  clickText,
  clickAny,
  clickAria,
  fillInput,
  fillPlaceholder,
  fillAria,
  fillInGroup,
  modalVisible,
  confirmModal,
  cancelModal,
  clickButtonContaining,
  grantClipboard,
  readClipboard,
  captureDownload,
  scrollToText,
  loginAs,
  restoreStudent,
  chooseUniPickerOption,
  setFileForPicker,
  visiblePicker,
  pickerSelected,
  pickerWheel,
  pickerSetColumn,
  pickerConfirm,
  toggleSwitchNear,
};
