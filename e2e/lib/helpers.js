'use strict';

const BASE = process.env.H5_BASE_URL || 'http://127.0.0.1:5173';
const PASSWORD = process.env.DEMO_PASSWORD || 'DemoPass123!';

const ACCOUNTS = {
  president: { studentId: '202383000001', name: 'Shiva' },
  student: { studentId: '202383000002', name: 'Arjun' },
  volunteer: { studentId: '202383000008', name: 'Raam' },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function bodyText(page) {
  return page.evaluate(() => document.body.innerText || '').catch(() => '');
}

async function dismissPrompts(page) {
  for (let i = 0; i < 6; i++) {
    const ok = await page
      .evaluate(() => {
        const body = document.body.innerText || '';
        const all = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0);
        if (body.includes('Stay in the loop on Campusly')) {
          // Never dismiss the Volunteer duty popup while clearing the Webpushr
          // subscription prompt: both have a "Not now" button, but only the
          // push prompt may be auto-dismissed here.
          const el = all.find((e) => {
            if ((e.textContent || '').trim() !== 'Not now') return false;
            if (e.closest('.volunteer-prompt')) return false;
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          if (el) {
            el.click();
            return true;
          }
        }
        const el2 = all.find((e) => {
          const t = (e.textContent || '').trim();
          return t === 'Subscribe' || t === 'SUBSCRIBE';
        });
        if (el2 && body.includes('Subscribe to receive push notifications')) {
          el2.click();
          return true;
        }
        return false;
      })
      .catch(() => false);
    if (!ok) break;
    await sleep(400);
  }
}

async function logout(page, context) {
  await context.clearCookies().catch(() => {});
  // Clear storage on the app origin even if a previous failure left us on about:blank.
  try {
    const current = page.url();
    if (!current.startsWith(BASE)) {
      await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    }
  } catch (_) {
    /* ignore */
  }
  await page
    .evaluate(() => {
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch (_) {
        /* ignore */
      }
    })
    .catch(() => {});
}

async function login(page, studentId) {
  await page.goto(`${BASE}/#/modules/auth/pages/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input.uni-input-input', { timeout: 30000 });
  await sleep(700);
  await dismissPrompts(page);

  const textInput = page.locator('input.uni-input-input[type="text"]').first();
  const passInput = page.locator('input.uni-input-input[type="password"]').first();
  await textInput.click();
  await textInput.fill(studentId);
  await passInput.click();
  await passInput.fill(PASSWORD);
  await dismissPrompts(page);

  await page.getByText('Sign in', { exact: true }).last().click();

  const started = Date.now();
  let hash = '';
  while (Date.now() - started < 30000) {
    hash = await page.evaluate(() => location.hash).catch(() => '');
    if (hash.includes('/student/pages/home')) break;
    await sleep(250);
  }
  await sleep(1200);
  await dismissPrompts(page);
  hash = await page.evaluate(() => location.hash).catch(() => '');
  if (!hash.includes('/student/pages/home')) {
    const text = (await bodyText(page)).replace(/\s+/g, ' ').slice(0, 300);
    throw new Error(`Login failed for ${studentId}: hash=${hash} body="${text}"`);
  }
}

async function nav(page, route, wait = 1800) {
  const clean = String(route).replace(/^#?\/?/, '');
  const url = /^https?:\/\//.test(clean) ? clean : `${BASE}/#/${clean}`;
  const before = page.url();
  const beforeHash = before.includes('#/') ? before.split('#/')[1] : '';
  const beforePath = beforeHash.split('?')[0];
  const targetPath = clean.split('?')[0];
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  // uni-app H5 reuses page components / keeps prior query state across hash-only
  // changes (e.g. activity-detail?id=15 -> ?id=16, or returning to a route).
  // Force a real reload on every same-origin route change so onLoad query and
  // freshly fetched data always match the requested URL.
  if (before.startsWith(BASE)) {
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
  await sleep(wait);
  await dismissPrompts(page);
}

async function hardNav(page, route, wait = 1800) {
  const clean = String(route).replace(/^#?\/?/, '');
  const url = /^https?:\/\//.test(clean) ? clean : `${BASE}/#/${clean}`;
  await page.goto('about:blank', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await sleep(wait);
  await dismissPrompts(page);
}

async function waitForAny(page, needles, timeout = 30000, label = '') {
  const list = Array.isArray(needles) ? needles : [needles];
  const started = Date.now();
  let text = '';
  while (Date.now() - started < timeout) {
    text = await bodyText(page);
    for (const n of list) if (text.includes(n)) return n;
    await sleep(500);
  }
  throw new Error(`waitForAny timed out (${label}) for ${JSON.stringify(list)}; tail="${text.slice(-300)}"`);
}

async function clickText(page, text, { exact = true, last = false, timeout = 12000 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const ok = await page
      .evaluate(
        ({ text, exact, last }) => {
          const norm = (s) => (s || '').replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, '').trim();
          const els = [...document.querySelectorAll('*')].filter((e) => {
            if (e.children.length > 0) return false;
            const t = norm(e.textContent);
            if (!t || t.length > 160) return false;
            return exact ? t === text : t.includes(text);
          });
          const vis = els.filter((e) => {
            const r = e.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return false;
            const s = getComputedStyle(e);
            return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
          });
          const el = last ? vis[vis.length - 1] : vis[0];
          if (!el) return false;
          el.click();
          return true;
        },
        { text, exact, last },
      )
      .catch(() => false);
    if (ok) return true;
    await sleep(250);
  }
  return false;
}

async function currentHash(page) {
  return page.evaluate(() => location.hash).catch(() => '');
}

module.exports = {
  BASE,
  PASSWORD,
  ACCOUNTS,
  sleep,
  bodyText,
  dismissPrompts,
  logout,
  login,
  nav,
  hardNav,
  waitForAny,
  clickText,
  currentHash,
};
