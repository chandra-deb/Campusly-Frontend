import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const { origin, actors, password, screenshot } = JSON.parse(readFileSync(0, 'utf8'));
const { default: puppeteer } = await import(process.env.CAMS_PUPPETEER_MODULE || 'puppeteer-core');
const browser = await puppeteer.launch({
    executablePath: process.env.CAMS_CHROME || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-background-networking'],
});
const dashboard = '/#/modules/president/pages/president-activity-list';
const assistant = '/#/modules/president/pages/personal-assistant';

async function open(login, route, intercept = () => false) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(60000);
    page.on('pageerror', error => console.error('Browser error:', error.message));
    page.on('response', response => {
        const url = new URL(response.url());
        if (url.origin === origin && url.pathname.startsWith('/api/')) {
            console.log('API', response.status(), url.pathname);
        }
    });
    await page.setRequestInterception(true);
    page.on('request', req => {
        if (intercept(req)) return;
        if (req.url().startsWith(origin + '/') || req.url().startsWith('data:')) void req.continue();
        else void req.abort();
    });
    const returnUrl = encodeURIComponent(route.slice(2));
    await page.goto(origin + '/#/modules/auth/pages/login?returnUrl=' + returnUrl, { waitUntil: 'domcontentloaded' });
    const loginStatus = page.waitForResponse(response => response.url() === origin + '/api/auth/login');
    await page.locator('input.uni-input-input:not([type=password])').fill(login);
    await page.locator('input.uni-input-input[type=password]').fill(password);
    await page.locator('uni-button').filter(button => button.textContent.trim() === 'Sign in').click();
    assert.equal((await loginStatus).status(), 200, 'synthetic sign-in');
    return page;
}

const hasText = (page, text) => page.waitForFunction(value => document.body.innerText.includes(value), {}, text);

try {
    const sends = [];
    let simulateTimeout;
    const president = await open(actors[0], dashboard, request => {
        if (request.method() !== 'POST' || !request.url().startsWith(origin + '/api/') ||
            !request.url().endsWith('/personal-assistant/v1/reply')) return false;
        sends.push(JSON.parse(request.postData()));
        if (sends.length !== 1) return false;
        simulateTimeout = () => request.respond({
            status: 504, contentType: 'application/json', body: '{"detail":"Synthetic timeout"}',
        });
        return true;
    });
    await president.locator('.assistant-entry').click().catch(async error => {
        console.error(await president.evaluate(() => ({
            route: location.hash.split('?')[0], view: document.body.innerText.slice(0, 240),
        })));
        throw error;
    });
    await hasText(president, 'Sample Workshop Society · Private chat');
    await president.locator('.assistant-composer textarea').fill('Give me a workshop checklist');
    await president.locator('.assistant-composer .send').click();
    await hasText(president, 'Preparing reply…');
    assert.equal(await president.$$eval('.transcript .prompt', turns => turns.length), 1);
    await simulateTimeout();
    await hasText(president, 'The assistant took too long. You can retry.');
    assert.equal(await president.$$eval('.transcript .prompt', turns => turns.length), 1);
    await president.screenshot({ path: join(dirname(screenshot), 'a2-retry.png'), fullPage: true });
    await president.locator('.retry-send').click();
    await hasText(president, '4. Draft a reminder for participants.');
    assert.deepEqual(sends[0], sends[1]);
    assert.equal(sends.length, 2);
    assert.equal(await president.$$eval('.transcript .prompt', turns => turns.length), 1);
    assert.equal(await president.$$eval('.transcript .reply', replies => replies.length), 1);
    await president.waitForFunction(() => document.querySelector('.assistant-composer textarea')?.value === '');
    await president.screenshot({ path: screenshot, fullPage: true });

    const student = await open(actors[1], assistant);
    await hasText(student, 'The personal assistant is unavailable for this account.');
    assert.equal(await student.$('.assistant-composer'), null);
    console.log('PASS: timeout, retry reused its turn ID, one complete turn, non-president denied');
} finally {
    await browser.close();
}
