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
    await page.keyboard.press('Tab');
    // Uni's input events are throttled on H5. Wait for the bound login fields
    // to settle before clicking, especially on the first cold page load.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator('uni-button').filter(button => button.textContent.trim() === 'Sign in').click();
    assert.equal((await loginStatus).status(), 200, 'synthetic sign-in');
    return page;
}

const hasText = (page, text) => page.waitForFunction(value => document.body.innerText.includes(value), {}, text);

async function send(page, prompt) {
    await page.locator('.assistant-composer textarea').fill(prompt);
    await page.locator('.assistant-composer .send').click();
}

function findLabel(page, selector, label) {
    return page.waitForFunction((query, text) => [...document.querySelectorAll(query)].find(element =>
        element.textContent.trim() === text && element.getClientRects().length &&
        !element.hasAttribute('disabled') && element.getAttribute('aria-disabled') !== 'true'
    ), {}, selector, label);
}

async function clickLabel(page, selector, label) {
    const item = await findLabel(page, selector, label);
    try {
        await item.asElement().click();
    } finally {
        await item.dispose();
    }
}

function assistantIdle(page) {
    return page.waitForFunction(() => ![...document.querySelectorAll('uni-modal')]
        .some(modal => modal.getClientRects().length) &&
        !document.body.innerText.includes('Updating conversations…') &&
        !document.body.innerText.includes('Preparing reply…'));
}

async function createConversation(page, count) {
    await assistantIdle(page);
    await page.locator('.new-chat').click();
    await page.waitForFunction(expected => document.querySelectorAll('.conversation-item').length === expected, {}, count);
    await (await findLabel(page, '.conversation-item.selected', 'New conversation')).dispose();
    await assistantIdle(page);
}

async function rename(page, title) {
    await page.locator('.rename-chat').click();
    await page.locator('.uni-modal__textarea').fill(title);
    await page.locator('.uni-modal__btn_primary').click();
    await (await findLabel(page, '.conversation-item.selected', title)).dispose();
    await assistantIdle(page);
}

async function switchWorkspace(page, name) {
    await page.locator('.workspace-picker').click();
    await clickLabel(page, '.workspace-option', name);
    await hasText(page, name + ' · Private chat');
    await assistantIdle(page);
}

try {
    const president = await open(actors[0], dashboard);
    await president.locator('.assistant-entry').click();
    await president.locator('.new-chat').wait();
    const workshopIsOpen = await president.$eval('.workspace-row', row =>
        row.textContent.includes('Sample Workshop Society · Private chat'));
    if (!workshopIsOpen) await switchWorkspace(president, 'Sample Workshop Society');
    await createConversation(president, 1);
    await send(president, 'Which organizations do I manage?');
    await hasText(president, 'Campusly organization roles');
    const sources = await president.$eval('.assistant-sources', list => list.textContent);
    assert.match(sources, /Sample Debate Society/);
    assert.match(sources, /Sample Workshop Society · Current workspace/);
    assert.doesNotMatch(sources, /Unrelated Society/);
    await assistantIdle(president);
    await send(president, 'When and where is the next workshop?');
    await hasText(president, 'Campusly activity record');
    await hasText(president, 'Venue: Room 12.');
    assert.equal(await president.$eval('.activity-source', button => button.textContent.trim()),
        'Open Sample Python Workshop');
    await assistantIdle(president);
    await send(president, 'How many registered for Sample Python Workshop?');
    await hasText(president, 'Registered people: 1');
    await hasText(president, 'People on the waitlist: 1');
    await assistantIdle(president);
    await send(president, 'Draft an activity: Intro to Python | Practice loops together | 30');
    await president.locator('.activity-draft').wait();
    await president.waitForFunction(() => document.querySelector('.activity-title input')?.value === 'Intro to Python');
    await president.locator('.activity-title input').fill('X');
    await hasText(president, 'Enter at least three characters');
    await president.locator('.activity-title input').fill('Intro to Python for Beginners');
    await president.waitForFunction(() => !document.querySelector('.draft-error'));
    await assistantIdle(president);
    await president.locator('.review-creation').click();
    await hasText(president, 'Create an unpublished activity in Sample Workshop Society?');

    const created = president.waitForResponse(response => response.url().endsWith('/actions/confirm'));
    await president.locator('.confirm-action').click();
    assert.equal((await created).status(), 200);
    await hasText(president, 'Activity created as a draft.');
    await send(president, 'Draft a venue-change notice for Sample Python Workshop');
    await president.locator('.notice-draft').wait();
    const notice = await president.$eval('.notice-text textarea', input => input.value);
    assert.match(notice, /Room 12/);
    await president.locator('.notice-text textarea').fill(notice + ' Bring your laptop.');
    await president.waitForFunction(() => document.querySelector('.notice-text textarea')?.value.endsWith('Bring your laptop.'));
    await assistantIdle(president);
    await president.locator('.review-notice').click();
    await hasText(president, 'Publish this notice?');
    await hasText(president, 'All joined members');
    const published = president.waitForResponse(response => response.url().endsWith('/actions/confirm'));
    await president.locator('.confirm-notice').click();
    const publishedResponse = await published;
    assert.equal(publishedResponse.status(), 200);
    const noticeReceipt = await publishedResponse.json();
    assert.equal(noticeReceipt.kind, 'publish_notice');
    await hasText(president, 'Notice published.');
    await president.locator('.open-post').click();
    await president.waitForFunction(id => document.getElementById('msg-' + id)?.innerText.includes('Bring your laptop.'),
        {}, noticeReceipt.result_id);
    await president.evaluate(() => history.back());
    await president.locator('.assistant-composer .send').wait();

    const text = 'Can everyone bring a laptop for the practice session?';
    await send(president, 'Draft a message for Sample Python Workshop: ' + text);
    await president.locator('.group-message-draft').wait();
    assert.equal(await president.$eval('.group-message-text textarea', input => input.value), text);
    await president.locator('.review-message').click();
    await hasText(president, 'Send this group message?');
    const sent = president.waitForResponse(response => response.url().endsWith('/actions/confirm'));
    await president.locator('.confirm-message').click();
    const sentResponse = await sent;
    assert.equal(sentResponse.status(), 200);
    const messageReceipt = await sentResponse.json();
    assert.equal(messageReceipt.kind, 'send_group_message');
    assert.notEqual(messageReceipt.result_id, noticeReceipt.result_id);
    await hasText(president, 'Group message sent.');
    await president.locator('.group-message-draft .open-post').click();
    await president.waitForFunction((id, expected) => document.getElementById('msg-' + id)?.innerText.includes(expected),
        {}, messageReceipt.result_id, text);
    await president.evaluate(() => history.back());
    await president.locator('.assistant-composer .send').wait();

    await send(president, 'Give me a workshop checklist');
    await hasText(president, '4. Draft a reminder for participants.');
    await rename(president, 'Workshop plan');

    await createConversation(president, 2);
    await rename(president, 'Debate prep');
    assert.equal(await president.$('.transcript .reply'), null);
    const debatePrompt = 'Plan the debate';
    await send(president, debatePrompt);
    await hasText(president, 'This local demo can show how a complete reply arrives.');
    assert.equal(await president.$eval('.transcript .prompt', element => element.textContent.trim()), debatePrompt);
    await clickLabel(president, '.conversation-item', 'Workshop plan');
    await hasText(president, '4. Draft a reminder for participants.');
    assert.equal(await president.$$eval('.transcript .reply', replies => replies.length), 1);
    assert.equal(await president.$('.assistant-sources'), null, 'live answer is not in stored history');

    await switchWorkspace(president, 'Sample Debate Society');
    assert.equal(await president.$('.conversation-item'), null);
    assert.equal(await president.$('.transcript .prompt'), null);
    await switchWorkspace(president, 'Sample Workshop Society');
    await clickLabel(president, '.conversation-item', 'Workshop plan');
    await hasText(president, '4. Draft a reminder for participants.');

    await president.locator('.delete-chat').click();
    await president.locator('.uni-modal__btn_primary').click();
    await (await findLabel(president, '.conversation-item.selected', 'Debate prep')).dispose();
    await assistantIdle(president);
    await hasText(president, 'This local demo can show how a complete reply arrives.').catch(async error => {
        console.error('After targeted delete:', await president.evaluate(() => document.body.innerText.slice(0, 500)));
        throw error;
    });
    assert.equal(await president.$eval('.transcript .prompt', element => element.textContent.trim()), debatePrompt);
    assert.deepEqual(await president.$$eval('.conversation-item', items => items.map(item => item.textContent.trim())),
        ['Debate prep']);
    assert.equal(await president.$$eval('.transcript .reply', replies => replies.length), 1);
    await send(president, 'Explain the second step');
    await hasText(president, 'I need a workshop checklist');
    await createConversation(president, 2);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '4. Draft a reminder for participants.');
    for (let number = 1; number <= 4; number++) {
        await send(president, 'Planning note ' + number);
        await president.waitForFunction(count => document.querySelectorAll('.transcript .reply').length === count,
            {}, number + 1);
    }
    await send(president, 'Explain the second step');
    await hasText(president, 'The second step is to assign a host and a check-in lead.');
    await hasText(president, 'Replies use up to eight recent saved turns');
    console.log('PASS: bounded context recalls an older turn in the same conversation');
    await president.locator('.memory-toggle').click();
    await clickLabel(president, '.memory-save', 'Bullet points');
    await hasText(president, 'Saved Bullet points.');
    await president.locator('.memory .memory-toggle').click();
    await president.locator('.memory .memory-toggle').click();
    await president.locator('.saved-preference').wait();
    assert.equal(await president.$eval('.saved-preference', item => item.textContent.trim()), 'Bullet points');
    await createConversation(president, 3);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '• Confirm the room, time and capacity.');
    await switchWorkspace(president, 'Sample Debate Society');
    await president.locator('.memory-toggle').click();
    await (await findLabel(president, '.memory-save', 'Bullet points')).dispose();
    assert.equal(await president.$('.saved-preference'), null);
    await createConversation(president, 1);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '1. Confirm the room, time and capacity.');
    assert.equal(await president.$eval('.transcript .reply', item => item.textContent.includes('• Confirm')), false);
    await switchWorkspace(president, 'Sample Workshop Society');
    await president.locator('.memory-toggle').click();
    await president.locator('.memory-remove').click();
    await president.locator('.uni-modal__btn_primary').click();
    await hasText(president, 'Removed Bullet points.');
    await createConversation(president, 4);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '1. Confirm the room, time and capacity.');
    assert.equal(await president.$eval('.transcript .reply', item => item.textContent.includes('• Confirm')), false);
    console.log('PASS: relevant recall crosses chats and stops after removal');
    console.log('PASS: explicit memory is durable, workspace-scoped and removable');
    await clickLabel(president, '.memory-save', 'Concise');
    await hasText(president, 'Saved Concise.');
    await hasText(president, 'Saved manually · Updated');
    await createConversation(president, 5);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '2. Assign a host and a check-in lead.');
    assert.equal(await president.$eval('.transcript .reply', item => item.textContent.includes('3. Test')), false);

    await president.locator('.memory-edit').click();
    await clickLabel(president, '.memory-option', 'Expanded');
    await president.locator('.memory-apply').click();
    await hasText(president, 'Updated to Expanded.');
    await createConversation(president, 6);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '5. Plan who will help if participants need equipment.');

    await president.locator('.memory-remove').click();
    await president.locator('.uni-modal__btn_primary').click();
    await hasText(president, 'Removed Expanded.');
    await createConversation(president, 7);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '4. Draft a reminder for participants.');
    assert.equal(await president.$eval('.transcript .reply', item => item.textContent.includes('5. Plan')), false);
    console.log('PASS: owner inspects, edits, and removes a preference with visible reply changes');
    async function checkPreferenceMessage(prompt) {
        const message = await president.waitForFunction(text => [...document.querySelectorAll('.transcript .prompt')]
            .find(item => item.textContent.trim() === text)?.nextElementSibling?.querySelector('.suggest-preference'),
            {}, prompt);
        await message.asElement().click();
        await message.dispose();
    }

    await createConversation(president, 8);
    await rename(president, 'Reply style source');
    const temporary = 'I always prefer bullet points for today.';
    const sensitive = 'I always prefer synthetic@example.test for reminders.';
    for (const prompt of [temporary, sensitive]) {
        await send(president, prompt);
        await checkPreferenceMessage(prompt);
        await president.waitForFunction(text => [...document.querySelectorAll('.transcript .prompt')]
            .find(item => item.textContent.trim() === text)?.nextElementSibling?.innerText
            .includes('No supported lasting preference found'), {}, prompt);
        assert.equal(await president.$('.suggestion-review'), null);
    }

    const durable = 'I always prefer bullet points.';
    await send(president, durable);
    await checkPreferenceMessage(durable);
    await president.locator('.suggestion-review').wait();
    await (await president.$('.suggestion-review')).screenshot({ path: screenshot });
    await president.locator('.reject-preference').click();
    await hasText(president, 'Suggestion dismissed.');
    assert.equal(await president.$('.saved-preference'), null);

    await createConversation(president, 9);
    await rename(president, 'Review checklist');
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '1. Confirm the room, time and capacity.');
    await clickLabel(president, '.conversation-item', 'Reply style source');
    await checkPreferenceMessage(durable);
    await president.locator('.accept-preference').click();
    await hasText(president, 'From a chat suggestion');
    await clickLabel(president, '.memory-save', 'Direct');
    await hasText(president, 'Saved Direct.');

    await createConversation(president, 10);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '• Confirm the room, time and capacity.');
    await president.locator('.memory-source').click();
    await (await findLabel(president, '.conversation-item.selected', 'Reply style source')).dispose();
    await hasText(president, durable);
    await assistantIdle(president);
    await president.locator('.delete-chat').click();
    await president.locator('.uni-modal__btn_primary').click();
    await president.waitForFunction(() => [...document.querySelectorAll('.saved-preference')]
        .map(item => item.textContent.trim()).join(',') === 'Direct');
    assert.equal(await president.$('.memory-source'), null);

    await createConversation(president, 10);
    await send(president, 'Give me a workshop checklist');
    await hasText(president, '1. Confirm the room, time and capacity.');
    await hasText(president, 'Start with these steps.');
    assert.equal(await president.$eval('.transcript .reply', item => item.textContent.includes('• Confirm')), false);
    console.log('PASS: suggestions are reviewed, scoped, and erased with their source chat');
    console.log('PASS: create, rename, switch, organization isolation and targeted delete');
} finally {
    await browser.close();
}
