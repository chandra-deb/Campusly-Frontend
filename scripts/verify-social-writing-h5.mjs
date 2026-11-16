import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
// Run against `npm run dev:h5 -- --host 127.0.0.1 --port 5178` and a
// disposable Chrome --remote-debugging-port=9223 profile. All XHR/Fetch API
// requests are intercepted with synthetic data; no backend writes occur.
const failures = [];
const target = await (await fetch('http://127.0.0.1:9223/json/new?about:blank', { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(), errors = [], requests = [];
const timestamp = '2026-11-15T00:30:00Z';
const limits = { body_min_chars: 5, body_max_chars: 10000, comment_min_chars: 5, comment_max_chars: 2000, max_activity_links: 3 };
const post = { id: 1, excerpt: 'A little campus moment.\nWe met after the workshop and talked about what to build next.\n' + 'Campus life '.repeat(70), body_char_count: 1200, is_anonymous: false, author: { student_id: 1, name: 'Campus Student' }, activities: [], published_at: timestamp, edited_at: null, like_count: 0, comment_count: 0, read_count: 0, viewer: { has_liked: false, can_edit: true, can_delete: true, can_hide_comments: true } };
post.body_char_count = [...post.excerpt].length; // Wrapping, not server excerpt truncation, must reveal See more.
const owner = { id: 1, body: 'A campus moment', body_char_count: 15, status: 'DRAFT', is_anonymous: false, activity_ids: [], activities: [], created_at: timestamp, updated_at: timestamp, published_at: null, edited_at: null, hidden_at: null, hidden_reason: null, version: 1, like_count: 0, read_count: 0, comment_count: 0, can_publish: true, next_post_available_at: timestamp };
function call(method, params = {}) { const n = ++id; return new Promise((resolve, reject) => { pending.set(n, { resolve, reject: e => reject(Error(method + ': ' + e.message)) }); ws.send(JSON.stringify({ id: n, method, params })); }); }
async function fulfill(p) {
  const url = new URL(p.request.url); const path = url.pathname;
  requests.push([p.request.method, path, p.request.postData]);
  let data;
  if (path.endsWith('/auth/me')) data = { id: 1, user_type: 'STUDENT', name: 'Campus Student', email_verified: true };
  else if (path.endsWith('/writing/config')) data = { enabled: true, limits, read_chars_per_minute: 600 };
  else if (path.endsWith('/me/writing-state')) data = { server_now: timestamp, can_publish: true, next_post_available_at: timestamp, limits };
  else if (path.endsWith('/me/writing-activities')) data = { items: [{ activity_id: 4, title: 'Campus workshop' }], has_more: false, next_cursor: null };
  else if (path.endsWith('/activities')) data = url.searchParams.get('skip') !== '0' ? [] : [{ id: url.searchParams.get('status') === 'COMPLETED' ? 5 : 4, org_id: 1, title: url.searchParams.get('status') === 'COMPLETED' ? 'Past workshop' : 'Coming campus workshop', type: 'WORKSHOP', status: url.searchParams.get('status'), start_date: '2099-11-15T12:00:00Z', end_date: null, current_participants: 2, max_participants: 10, has_waitlist: false }];
  else if (path.endsWith('/posts') && p.request.method === 'POST') { Object.assign(owner, JSON.parse(p.request.postData)); data = owner; }
  else if (path.endsWith('/posts/1/publish')) { owner.status = 'PUBLISHED'; owner.published_at = timestamp; data = owner; }
  else if (path.endsWith('/posts/1') && p.request.method === 'PATCH') { Object.assign(owner, JSON.parse(p.request.postData)); owner.version++; data = owner; }
  else if (path.endsWith('/me/posts/1')) data = owner;
  else if (path.endsWith('/me/posts')) data = { items: url.searchParams.get('status') === owner.status ? [owner] : [], has_more: false, next_cursor: null };
  else if (path.endsWith('/students/1/writing-profile')) data = { author: post.author, published_post_count: 1, collection_count: 1 };
  else if (path.endsWith('/collections/3')) data = { id: 3, name: 'Campus moments', description: 'Writing from campus', author: post.author, visible_post_count: 1, created_at: timestamp, updated_at: timestamp };
  else if (path.endsWith('/posts/1')) data = { ...post, body: owner.body, read_threshold_seconds: 30 };
  else if (path.endsWith('/posts')) data = { items: [post], has_more: false, next_cursor: null };
  else if (path.endsWith('/comments') || path.endsWith('/collections')) data = { items: [], has_more: false, next_cursor: null };
  else data = { items: [], has_more: false, next_cursor: null };
  await call('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: Buffer.from(JSON.stringify(data)).toString('base64') });
}
ws.addEventListener('message', async event => { const msg = JSON.parse(event.data); if (msg.id) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(Error(JSON.stringify(msg.error))) : p.resolve(msg.result); } else if (msg.method === 'Fetch.requestPaused') { try { await fulfill(msg.params); } catch (e) { errors.push(String(e)); } } else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text + ': ' + msg.params.exceptionDetails.exception?.description); else if (msg.method === 'Runtime.consoleAPICalled' && ['error','warn'].includes(msg.params.type)) errors.push(msg.params.args.map(x => x.value || x.description).join(' ')); });
await call('Target.activateTarget', { targetId: target.id });
await call('Page.enable'); await call('Runtime.enable');
await call('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'XHR' }, { urlPattern: '*', resourceType: 'Fetch' }] });
await call('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('cams.auth.tokens', JSON.stringify({data:{accessToken:'test-only',refreshToken:'test-only',tokenType:'bearer'},type:'object'}));` });
async function evaluate(expression) { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI:true }); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value; }
async function waitFor(expression) { for (let n = 0; n < 100; n++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)); } console.error(JSON.stringify({errors,body:await evaluate('document.body.innerText'),requests})); throw Error('UI timeout: ' + expression); }
const results = [];
for (const width of [320, 375, 430]) {
  await call('Emulation.setDeviceMetricsOverride', { width, height: 820, deviceScaleFactor: 1, mobile: true });
  if (width === 320) await call('Page.navigate', { url: 'http://127.0.0.1:5178/#/modules/student/pages/activity-list' });
  else await call('Page.reload', { ignoreCache: true });
  await new Promise(r => setTimeout(r, 700));
  await waitFor(`document.body.innerText.includes('Campus voices') && document.body.innerText.includes('Campus Student')`);
  if (!await evaluate(`!!document.querySelector('.composer-entry')`)) {
    failures.push('Persisted Home session did not hydrate student controls');
    await evaluate(`(async()=>{const m=await import('/src/app/store/auth.store.ts');await m.useAuthStore().hydrateSessionFromServer();})()`);
  }
  await waitFor(`!!document.querySelector('.composer-entry')`);
  results.push(await evaluate(`({width:${width},page:'home',overflow:document.documentElement.scrollWidth>innerWidth,seeMore:document.body.innerText.includes('See more'),text:document.body.innerText.slice(0,280)})`));
  if (!results.at(-1).seeMore) failures.push(`Wrapped full excerpt lacks See more at ${width}px`);
  if (results.at(-1).overflow) failures.push(`Home overflow at ${width}px`);
  if (!await evaluate(`(()=>{const b=document.querySelector('[aria-label^="Like post"]');return b?.tabIndex===0 && b?.getAttribute('role')==='button'})()`)) failures.push(`Icon action is not keyboard-accessible at ${width}px`);
  const image = await call('Page.captureScreenshot'); writeFileSync(`/tmp/opencode/social-home-${width}.png`, Buffer.from(image.data, 'base64'));
}
await evaluate(`document.querySelector('.composer-entry').click()`);
await waitFor(`document.body.innerText.includes('Create post') && document.querySelector('textarea') && !document.querySelector('textarea').disabled`);
await call('Page.reload', { ignoreCache: true });
await waitFor(`document.body.innerText.includes('Create post') && document.querySelector('textarea') && !document.querySelector('textarea').disabled`);
if (!await evaluate(`document.querySelector('.identity-name')?.innerText==='Campus Student'`)) failures.push('Direct composer reload did not hydrate named identity');
results.push(await evaluate(`({page:'composer',overflow:document.documentElement.scrollWidth>innerWidth,titleInputs:document.querySelectorAll('[id="writing-title"]').length,text:document.body.innerText.slice(0,400)})`));
await evaluate(`(()=>{let t=document.querySelector('textarea');t.value='Writing from the campus test';t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await evaluate(`document.querySelector('.close').click()`);
await waitFor(`document.body.innerText.includes('Keep writing')`);
results.push(await evaluate(`({page:'leave',text:document.querySelector('[role="dialog"]').innerText,focus:document.activeElement.innerText})`));
if (results.at(-1).focus !== 'Keep writing') failures.push('Leave sheet initial focus is not Keep writing');
await evaluate(`document.querySelector('[data-keep]').click()`);
results.push(await evaluate(`({page:'before-browser-back',state:history.state,url:location.href,listeners:getEventListeners(window).popstate?.map(l=>({capture:l.useCapture,fn:l.listener.toString().slice(0,150)}))})`));
await evaluate(`history.back()`);
await new Promise(r => setTimeout(r, 600));
if (!await evaluate(`!!document.querySelector('[data-keep]')`)) {
  results.push(await evaluate(`({page:'after-browser-back',state:history.state,url:location.href,body:document.body.innerText.slice(0,180)})`));
  failures.push('Browser Back bypassed unsaved-writing sheet');
  console.log(JSON.stringify({ results, errors, failures, requests }, null, 2));
  ws.close(); assert.deepEqual(failures, []);
}
await evaluate(`document.querySelector('[data-keep]').click()`);
await evaluate(`document.querySelector('.post-button').click()`);
await waitFor(`document.body.innerText.includes('Discussion')`);
results.push(await evaluate(`({page:'conversation',text:document.body.innerText.slice(0,300),overflow:document.documentElement.scrollWidth>innerWidth})`));
await evaluate(`document.querySelector('[aria-label="Post options"]').click()`);
await evaluate(`Array.from(document.querySelectorAll('uni-button')).find(b=>b.textContent==='Report post').click()`);
await waitFor(`!!document.querySelector('[role="dialog"]')`);
if (!await evaluate(`document.querySelector('[role="dialog"]').contains(document.activeElement)`)) failures.push('Report sheet did not receive keyboard focus');
await evaluate(`document.querySelector('[data-dialog-close]').click()`);
await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 820, deviceScaleFactor: 1, mobile: true });
for (const [path, text] of [
  ['modules/student/pages/activity-browse', 'Upcoming'],
  ['modules/writing/pages/my-writing', 'Drafts'],
  ['modules/writing/pages/profile?student_id=1', 'named posts'],
  ['modules/writing/pages/collection-detail?id=3', 'Campus moments'],
]) {
  await call('Page.navigate', { url: `http://127.0.0.1:5178/#/${path}` });
  await waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`);
  if (path.includes('activity-browse')) {
    await waitFor(`document.body.innerText.includes('Coming campus workshop')`);
    if (!await evaluate(`['Upcoming','Ongoing','All','General','Workshop','Competition'].every(t=>document.body.innerText.includes(t))`)) failures.push('Activity browse filters are incomplete');
    await evaluate(`Array.from(document.querySelectorAll('uni-button')).find(b=>b.textContent==='Ongoing').click()`);
    await waitFor(`!document.body.innerText.includes('Coming campus workshop')`);
    if (!await evaluate(`document.body.innerText.includes('No activities in this view.')`)) failures.push('Ongoing view does not explain an empty result');
  }
  const surface = await evaluate(`({page:${JSON.stringify(path)},overflow:document.documentElement.scrollWidth>innerWidth})`);
  results.push(surface); if (surface.overflow) failures.push(`Overflow on ${path}`);
}
console.log(JSON.stringify({ results, errors, failures, requests }, null, 2));
await call('Fetch.disable'); ws.close();
assert.deepEqual(failures, []);
assert.deepEqual(errors, []);
