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
const assistant = '/#/modules/president/pages/personal-assistant';

async function open(login, route) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.setRequestInterception(true);
    page.on('request', req => {
        if (req.url().startsWith(origin + '/') || req.url().startsWith('data:')) void req.continue();
        else void req.abort();
    });
    await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
    await page.locator('input.uni-input-input:not([type=password])').fill(login);
    await page.locator('input.uni-input-input[type=password]').fill(password);
    await page.locator('uni-button').filter(button => button.textContent.trim() === 'Sign in').click();
    return page;
}

const hasText = (page, text) => page.waitForFunction(value => document.body.innerText.includes(value), {}, text);

try {
    const president = await open(actors[0], dashboard);
    await president.locator('.assistant-entry').click();
    await hasText(president, 'Sample Workshop Society · Private chat');
    await president.locator('.assistant-composer textarea').fill('Give me a workshop checklist');
    await president.locator('.assistant-composer .send').click();
    await hasText(president, '4. Draft a reminder for participants.');
    assert.equal(await president.$$eval('.transcript .reply', replies => replies.length), 1);
    await president.screenshot({ path: screenshot, fullPage: true });

    const student = await open(actors[1], assistant);
    await hasText(student, 'The personal assistant is unavailable for this account.');
    assert.equal(await student.$('.assistant-composer'), null);
    console.log('PASS: president dashboard to complete reply, direct non-president route denied');
} finally {
    await browser.close();
}
