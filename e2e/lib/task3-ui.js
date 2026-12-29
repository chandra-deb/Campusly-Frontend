'use strict';

const H = require('./helpers');
const U = require('./ui');
const api = require('./api');

async function hashParams(page) {
  const hash = await H.currentHash(page);
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
  return { hash, params: new URLSearchParams(query) };
}

async function waitFor(fn, predicate, { timeout = 15000, interval = 250, label = 'condition' } = {}) {
  const started = Date.now();
  let lastValue = null;
  while (Date.now() - started < timeout) {
    try {
      lastValue = await fn();
      if (predicate(lastValue)) return lastValue;
    } catch {
      /* retry */
    }
    await U.sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}; last=${JSON.stringify(lastValue)}`);
}

async function waitForSessionRoles(hostId, sessionId, predicate, opts = {}) {
  return waitFor(
    async () => {
      const detail = await api.get(`/activities/${hostId}`, 'president');
      return (detail.sessions || []).find((s) => Number(s.id) === Number(sessionId)) || null;
    },
    predicate,
    { label: `session ${sessionId} roles on activity ${hostId}`, ...opts },
  );
}

async function closeSheetViaIcon(page, selector) {
  const icon = page.locator(selector).first();
  if (await icon.count()) {
    await icon.click({ force: true }).catch(() => {});
    await U.sleep(300);
  }
}

async function assertNoHorizontalOverflow(page, expect, label) {
  const metrics = await page.evaluate(() => {
    const all = [...document.querySelectorAll('*')];
    let widest = null;
    let widestRight = 0;
    for (const el of all) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const right = rect.right;
      if (right > widestRight) {
        widestRight = right;
        widest = {
          tag: el.tagName,
          cls: typeof el.className === 'string' ? el.className.slice(0, 120) : '',
          right: Math.round(right * 10) / 10,
        };
      }
    }
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body ? document.body.scrollWidth : 0,
      widest,
    };
  });
  const maxScroll = Math.max(metrics.docScrollWidth, metrics.bodyScrollWidth);
  expect(
    maxScroll,
    `${label}: horizontal overflow (document scrollWidth ${maxScroll}, viewport ${metrics.innerWidth}, widest=${JSON.stringify(metrics.widest)})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
  return metrics;
}

async function assertVisibleInViewport(locator, expect, label, page) {
  await locator.waitFor({ state: 'visible', timeout: 10000 });
  const box = await locator.boundingBox();
  expect(box, `${label}: control has no bounding box`).toBeTruthy();
  const viewport = page.viewportSize();
  expect(box.width, `${label}: control width`).toBeGreaterThan(0);
  expect(box.height, `${label}: control height`).toBeGreaterThan(0);
  expect(box.x, `${label}: control left edge ${box.x} outside viewport`).toBeGreaterThanOrEqual(-1);
  expect(
    box.x + box.width,
    `${label}: control right edge ${box.x + box.width} outside viewport ${viewport.width}`,
  ).toBeLessThanOrEqual(viewport.width + 1);
}

module.exports = {
  hashParams,
  waitFor,
  waitForSessionRoles,
  closeSheetViaIcon,
  assertNoHorizontalOverflow,
  assertVisibleInViewport,
};
