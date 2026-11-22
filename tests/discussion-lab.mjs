import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { origin, api, actors, password, activityId, postId, url } = JSON.parse(readFileSync(0, 'utf8'));
const { default: puppeteer } = await import(process.env.CAMS_PUPPETEER_MODULE || 'puppeteer-core');
const browser = await puppeteer.launch({
    executablePath: process.env.CAMS_CHROME || '/usr/bin/google-chrome', headless: true,
    args: ['--no-sandbox', '--disable-background-networking'],
});
const invitation = origin + new URL(url).hash;
const detailRoute = `${origin}/#/modules/student/pages/activity-detail?id=${activityId}`;
const roomRoute = `${origin}/#/pages/discussion/room?activityId=${activityId}`;
const base = `/api/activities/${activityId}/discussion`;
const [manager, owner, responder, peer] = actors;
const options = { timeout: 30000 };
async function click(page, text, selector) {
    const handle = await page.waitForFunction((scope, label) =>
        [...document.querySelectorAll(scope)].find(element =>
            element.textContent.trim() === label && element.getClientRects().length &&
            !element.hasAttribute('disabled') && element.getAttribute('aria-disabled') !== 'true'),
    options, selector, text);
    try {
        await handle.asElement().click();
    } finally {
        await handle.dispose();
    }
}
const textPresent = (page, text) => page.waitForFunction(value => document.body.innerText.includes(value), options, text);
const textAbsent = (page, text) => page.waitForFunction(value => !document.body.innerText.includes(value), options, text);

async function request(actor, suffix, method = 'GET', data, expected = 200) {
    const response = await fetch(api + base + suffix, {
        method, headers: { Authorization: `Bearer ${actor.token}`, 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(response.status, expected, `${method} ${suffix}`);
    return response.status === 204 ? null : response.json();
}

async function open(actor, target, mobile = false) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    page.setDefaultTimeout(options.timeout);
    if (mobile) await page.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true });
    await page.evaluateOnNewDocument(() => {
        const Original = window.WebSocket;
        window.discussionSockets = [];
        window.WebSocket = class extends Original {
            constructor(...args) {
                super(...args);
                if (String(args[0]).endsWith('/discussion/ws')) window.discussionSockets.push(this);
            }
        };
    });
    const states = { abort: false, sends: [], frames: [] };
    const cdp = await page.createCDPSession();
    await cdp.send('Network.enable');
    cdp.on('Network.webSocketFrameReceived', event => {
        try {
            const frame = JSON.parse(event.response.payloadData);
            if (frame.event_type || frame.type === 'ready') states.frames.push(frame);
        } catch { /* unrelated dev server frame */ }
    });
    await page.setRequestInterception(true);
    page.on('request', req => {
        if (!req.url().startsWith(origin + '/') && !req.url().startsWith('data:')) return void req.abort();
        if (req.method() === 'POST' && req.url().endsWith(base + '/messages')) {
            const payload = req.postData();
            if (payload) states.sends.push(JSON.parse(payload));
            if (states.abort) {
                states.abort = false;
                return void req.abort();
            }
        }
        void req.continue();
    });
    let loginStatus;
    page.on('response', response => {
        if (response.url().endsWith('/api/auth/login')) loginStatus = response.status();
    });
    page.on('pageerror', error => console.error('H5 script error:', error.message));
    await page.goto(target, { waitUntil: 'domcontentloaded' });
    await textPresent(page, 'Sign in').catch(async error => {
        console.error('Expected sign-in page:', await page.evaluate(() => ({
            route: location.hash.split('?')[0], visibleText: document.body.innerText.slice(0, 320),
        })));
        throw error;
    });
    await page.locator('input.uni-input-input:not([type=password])').fill(actor.login);
    await page.locator('input.uni-input-input[type=password]').fill(password);
    await click(page, 'Sign in', 'uni-button');
    await page.waitForFunction(() => !location.hash.includes('/login'), options).catch(async error => {
        console.error('Sign-in did not navigate', { loginStatus, fields: await page.$$eval('.field-error', nodes =>
            nodes.map(node => node.textContent)) });
        throw error;
    });
    return { page, states };
}

async function send(page, body) {
    await page.locator('.composer textarea').fill(body);
    await click(page, 'Send', '.composer uni-button');
}

async function replyTo(page, body) {
    const id = await page.evaluate(body => [...document.querySelectorAll('.message-row')]
        .find(row => row.querySelector('.message-body')?.textContent.trim() === body)
        ?.parentElement.id, body);
    assert.ok(id, 'message is available for reply');
    await click(page, 'Reply', `#${id} uni-button`);
}

try {
    console.log('Checking sign-in return route, public room and member re-entry');
    const writer = await open(manager, `${origin}/#/modules/president/pages/president-activity-detail?activityId=${activityId}`);
    const inspector = await open(peer, detailRoute);
    await textPresent(inspector.page, 'Synthetic L4 activity');
    await textAbsent(inspector.page, 'Open the shared group chat');
    await request(peer, '/messages', 'GET', undefined, 404);
    await inspector.page.goto(roomRoute);
    await textPresent(inspector.page, 'Discussion unavailable');
    assert.equal(await inspector.page.$('.composer'), null);

    await click(writer.page, 'Discussion', 'uni-button');
    await textPresent(writer.page, 'Copy announcement link');
    const student = await open(owner, `${origin}/#/modules/writing/pages/post-detail?id=${postId}`, true);
    await textPresent(student.page, 'Synthetic activity announcement');
    await click(student.page, 'Join activity discussion', 'uni-button');
    const helper = await open(responder, invitation);
    await inspector.page.goto(invitation);
    for (const { page } of [writer, student, helper, inspector]) {
        await textPresent(page, 'Live');
        assert.equal(new URL(page.url()).hash.includes('token='), false);
    }
    await student.page.goto(detailRoute);
    await textPresent(student.page, 'Open the shared group chat');
    await click(student.page, 'Open the shared group chat', '.action-sub');
    await textPresent(student.page, 'Live');

    await send(inspector.page, 'Public joined message');
    await textPresent(student.page, 'Public joined message');
    await student.page.waitForFunction(() => document.querySelector('[data-sequence]'), options);

    console.log('Checking mobile composer, scoped delivery, inherited reply and revocation');
    await request(manager, `/responders/${responder.id}`, 'PUT', { enabled: true }, 204);
    await click(student.page, 'Private inquiry', '.composer uni-button');
    await send(student.page, 'Private mobile question');
    await textPresent(writer.page, 'Private mobile question');
    await textPresent(helper.page, 'Private mobile question');
    await textPresent(student.page, 'Private mobile question');
    assert.ok(await student.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.equal(await inspector.page.$('[aria-label="Delete group"]'), null);
    await textAbsent(inspector.page, 'Private mobile question');

    await replyTo(writer.page, 'Private mobile question');
    await textPresent(writer.page, 'Private reply');
    await send(writer.page, 'Private response');
    await textPresent(student.page, 'Private response');
    const response = student.states.frames.find(frame => frame.event_type === 'chat.private.created');
    assert.ok(response, 'received a private realtime hint');
    assert.equal(inspector.states.frames.some(frame => frame.event_type === 'chat.private.created'), false);
    await textAbsent(inspector.page, 'Private response');
    const privateMessage = (await request(owner, '/messages')).messages.find(message => message.body === 'Private mobile question');
    await request(peer, '/messages', 'POST', {
        body: 'Denied reply', reply_to_message_id: privateMessage.id, client_message_id: randomUUID(),
    }, 404);
    await request(peer, '/read-state', 'PUT', { sequence: privateMessage.sequence }, 422);

    await replyTo(helper.page, 'Private mobile question');
    await helper.page.locator('.composer textarea').fill('Private unsent draft');
    await request(manager, `/responders/${responder.id}`, 'PUT', { enabled: false }, 204);
    await textAbsent(helper.page, 'Private mobile question');
    await textAbsent(helper.page, 'Private response');
    assert.equal(await helper.page.$eval('.composer textarea', node => node.value), '');
    await send(student.page, '/private Command inquiry');
    await textPresent(writer.page, 'Command inquiry');
    await textAbsent(helper.page, 'Command inquiry');

    console.log('Checking retry, read cursor, reconnect, notices, pinning and deletion');
    student.states.abort = true;
    await send(student.page, '/private Retry inquiry');
    await textPresent(student.page, 'Failed to send');
    await click(student.page, 'Failed to send · Tap to retry', '.delivery text, .delivery uni-text');
    await textPresent(writer.page, 'Retry inquiry');
    assert.deepEqual(student.states.sends.slice(-2)[0], student.states.sends.at(-1));

    await student.page.evaluate(() => window.discussionSockets.at(-1).close());
    await textPresent(student.page, 'Reconnecting');
    await request(manager, '/messages', 'POST', {
        body: 'Recovered through history', client_message_id: randomUUID(),
    }, 201);
    await textPresent(student.page, 'Recovered through history');
    await textPresent(student.page, 'Live');
    await student.page.waitForFunction(() => {
        const items = [...document.querySelectorAll('.message-body')];
        return items.filter(node => node.textContent.trim() === 'Recovered through history').length === 1;
    }, options);

    await click(writer.page, 'Write notice', '.manager-tools uni-button');
    await writer.page.locator('.modal-card textarea').fill('Bring your student card');
    await click(writer.page, 'Publish notice', '.modal-actions uni-button');
    await textPresent(student.page, 'Latest notice');
    await click(writer.page, 'Pin notice', '.message-actions uni-button');
    await textPresent(student.page, 'Pinned notice');
    await click(writer.page, 'Unpin notice', '.manager-tools uni-button');
    await textPresent(student.page, 'Latest notice');

    const history = await request(owner, '/messages');
    const sequence = history.messages.at(-1).sequence;
    await student.page.evaluate(() => {
        const pane = document.getElementById('discussion-timeline');
        pane.scrollTop = pane.scrollHeight;
    });
    for (let attempt = 0; attempt < 40; attempt++) {
        if ((await request(owner, '/messages')).last_seen_sequence >= sequence) break;
        await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.ok((await request(owner, '/messages')).last_seen_sequence >= sequence);

    await click(writer.page, 'Delete group', '.manager-tools uni-button');
    await textPresent(writer.page, 'This cannot be undone.');
    await click(writer.page, 'Delete permanently', '.modal-actions uni-button');
    for (const { page } of [writer, student, helper, inspector]) {
        await textPresent(page, 'Group deleted');
        assert.equal(await page.$('.composer'), null);
    }
    await inspector.page.goto(invitation);
    await textPresent(inspector.page, 'permanently deleted');
    await request(manager, '/messages', 'GET', undefined, 404);
    console.log('PASS: four isolated H5 Chromium accounts exercised L40–L42 against Go realtime');
} finally {
    await browser.close();
}
