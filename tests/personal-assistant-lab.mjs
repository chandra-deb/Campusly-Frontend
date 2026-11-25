import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { origin, actors, password, screenshot } = JSON.parse(readFileSync(0, 'utf8'));
const { default: puppeteer } = await import(process.env.CAMS_PUPPETEER_MODULE || 'puppeteer-core');
const browser = await puppeteer.launch({
    executablePath: process.env.CAMS_CHROME || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-background-networking'],
});
const dashboard = '/#/modules/president/pages/president-activity-list';

async function open(login, route) {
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

async function send(page, prompt) {
    await page.locator('.assistant-composer textarea').fill(prompt);
    await page.locator('.assistant-composer .send').click();
}

try {
    const president = await open(actors[0], dashboard);
    await president.locator('.assistant-entry').click();
    await hasText(president, 'Sample Workshop Society · Private chat');
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '4. Draft a reminder for participants.');
    await president.reload({ waitUntil: 'domcontentloaded' });
    await hasText(president, '4. Draft a reminder for participants.');
    await send(president, 'Can you explain the second step?');
    await hasText(president, 'The second step is to assign a host and a check-in lead.');
    assert.equal(await president.$$eval('.transcript .reply', replies => replies.length), 2);
    await president.waitForFunction(() => document.querySelector('.assistant-composer textarea')?.value === '');
    await president.screenshot({ path: screenshot, fullPage: true });

    await president.locator('.delete-chat').click();
    await president.locator('.uni-modal__btn_primary').click();
    await president.locator('.start-chat').click();
    await president.locator('.assistant-composer textarea').wait();
    assert.equal(await president.$('.transcript .reply'), null);
    assert.equal(await president.$('.transcript .prompt'), null);
    console.log('PASS: saved history on reload, bounded follow-up, permanent deletion and empty replacement');
} finally {
    await browser.close();
}
