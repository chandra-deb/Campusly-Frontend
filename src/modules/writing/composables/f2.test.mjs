import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import * as memory from '../utils/memory.ts';
import * as text from '../utils/text.ts';
import * as pagination from '../utils/pagination.ts';
import * as time from '../utils/time.ts';
import * as h5 from '../utils/h5.ts';
import * as history from '../utils/h5-history.ts';
import * as controls from '../utils/controls.ts';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
const require = createRequire(import.meta.url), cache = new Map();
function compile(source, resolver) {
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', compiled)(resolver, module, module.exports);
    return module.exports;
}
function load(name) {
    if (cache.has(name)) return cache.get(name);
    const module = compile(readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8'), dependency => {
        if (dependency === 'vue') return require('vue');
        if (dependency.endsWith('/time')) return time;
        if (dependency.endsWith('/h5')) return h5;
        if (dependency.endsWith('/controls')) return controls;
        if (dependency.endsWith('/h5-history')) return history;
        if (dependency === '@/app/data/api/writing') return {};
        if (dependency.endsWith('/memory')) return memory;
        if (dependency.endsWith('/text')) return text;
        if (dependency.endsWith('/pagination')) return pagination;
        if (dependency.startsWith('./use-')) return load(dependency.slice(2));
        throw new Error(`Unexpected dependency ${dependency}`);
    });
    cache.set(name, module); return module;
}
const { usePostEditor } = load('use-post-editor');
const { useWritingLeaveGuard } = load('use-writing-leave-guard');
const { useMyWriting } = load('use-my-writing');
const { useCollectionEditor } = load('use-collection-editor');
const limits = { body_min_chars: 5, body_max_chars: 100, comment_min_chars: 50, comment_max_chars: 2000, max_activity_links: 3 };
const state = () => ({ server_now: '2026-11-15T23:59:00Z', can_publish: true, next_post_available_at: '2026-11-15T23:59:00Z', limits: { ...limits } });
const owner = (overrides = {}) => ({ id: 7, title: 'Title', body: 'My body', body_char_count: 7, status: 'DRAFT', is_anonymous: false, activity_ids: [], activities: [], created_at: '2026-11-15T23:59:00Z', updated_at: '2026-11-15T23:59:00Z', published_at: null, edited_at: null, hidden_at: null, hidden_reason: null, version: 1, like_count: 0, read_count: 0, comment_count: 0, can_publish: true, next_post_available_at: state().next_post_available_at, ...overrides });
const page = (items, cursor = null) => ({ items, has_more: cursor !== null, next_cursor: cursor });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { resolve, reject, promise }; };
const conflict = code => ({ statusCode: 409, data: { details: { code } } });
function client(overrides = {}) { return { getWritingConfig: async () => ({ enabled: true, limits, read_chars_per_minute: 600 }), getWritingState: async () => state(), getMyPost: async () => owner(), createPost: async data => owner(data), updatePost: async (id, data) => owner({ ...data, id, version: data.expected_version + 1 }), publishPost: async id => owner({ id, status: 'PUBLISHED', version: 3 }), ...overrides }; }

test('T01 draft minimum is zero, publication uses actual server limits and normalized counts', async () => {
    let saves = 0, publishes = 0;
    const e = usePostEditor(client({ createPost: async data => { saves++; return owner(data); }, publishPost: async () => { publishes++; return owner(); } }));
    await e.load(); assert.equal(await e.save(), true); assert.equal(saves, 1);
    e.form.body = ' \n '.repeat(10); assert.equal(await e.publish(), false);
    assert.match(e.error.value, /shorter/); assert.equal(e.counts.value.body, 0);
    e.form.body = '字'.repeat(101); assert.equal(await e.save(), false); assert.equal(publishes, 0); e.dispose();
});
test('T06 published save sends only body/version and accepts normalized server copy', async () => {
    let request;
    const e = usePostEditor(client({ getMyPost: async () => owner({ status: 'PUBLISHED', version: 9 }), updatePost: async (id, data) => { request = { id, data }; return owner({ ...data, status: 'PUBLISHED', body: 'Normalized', version: 10 }); } }));
    await e.load(7); e.form.body = 'Edited'; await e.save();
    assert.deepEqual(Object.keys(request.data).sort(), ['body', 'expected_version']); assert.equal(request.data.expected_version, 9);
    assert.equal(e.form.body, 'Normalized'); assert.equal(e.dirty.value, false); e.dispose();
});
test('T06 stale save preserves edits, blocks overwrite and reload explicitly discards them', async () => {
    let version = 1, writes = 0;
    const e = usePostEditor(client({ getMyPost: async () => owner({ version }), updatePost: async () => { writes++; throw conflict('STALE_WRITE'); } }));
    await e.load(7); e.form.body = 'Keep local'; await e.save();
    assert.equal(e.form.body, 'Keep local'); assert.equal(e.stale.value, true); await e.save(); assert.equal(writes, 1);
    version = 2; await e.reload(); assert.equal(e.form.body, 'My body'); assert.equal(e.post.value.version, 2); assert.equal(e.stale.value, false); e.dispose();
});
test('T04 publish serializes save version and prevents overlapping publication', async () => {
    const waiting = deferred(); let calls = 0, request;
    const e = usePostEditor(client({ updatePost: async () => owner({ body: 'Edited body', version: 8 }), publishPost: async (id, data) => { calls++; request = { id, data }; return waiting.promise; } }));
    await e.load(7); e.form.body = 'Edited body'; const pending = e.publish(); await Promise.resolve(); await e.publish();
    assert.equal(calls, 1); assert.deepEqual(request, { id: 7, data: { expected_version: 8 } });
    waiting.resolve(owner({ status: 'PUBLISHED', version: 9 })); await pending; assert.equal(e.published.value, true); e.dispose();
});
test('T04 uncertain publish fetches same private id without creating/re-publishing', async () => {
    let reads = 0, creates = 0, publishes = 0; const ids = [];
    const e = usePostEditor(client({ createPost: async () => { creates++; return owner(); }, getMyPost: async id => { ids.push(id); return owner({ status: ++reads > 1 ? 'PUBLISHED' : 'DRAFT' }); }, publishPost: async () => { publishes++; throw new Error('network'); } }));
    await e.load(7); await e.publish();
    assert.deepEqual(ids, [7, 7]); assert.equal(e.published.value, true); assert.equal(creates, 0); assert.equal(publishes, 1); e.dispose();
});
test('uncertain publication recovery failure blocks retries until same-id check succeeds', async () => {
    let reads = 0, publishes = 0;
    const e = usePostEditor(client({ getMyPost: async () => { if (++reads > 1) throw new Error('network'); return owner(); }, publishPost: async () => { publishes++; throw new Error('network'); } }));
    await e.load(7); await e.publish(); await e.publish(); await e.save();
    assert.equal(e.uncertain.value, true); assert.equal(publishes, 1); e.dispose();
});
test('T05 daily-limit error keeps saved draft and server reset, permits saving', async () => {
    const e = usePostEditor(client({ publishPost: async () => { throw { ...conflict('DAILY_POST_LIMIT_REACHED'), data: { details: { code: 'DAILY_POST_LIMIT_REACHED', server_now: '2026-11-15T23:59:59Z', next_post_available_at: '2026-11-16T00:00:00Z' } } }; } }));
    await e.load(7); await e.publish();
    assert.equal(e.post.value.status, 'DRAFT'); assert.equal(e.availability.value.can_publish, false); assert.equal(e.availability.value.next_post_available_at, '2026-11-16T00:00:00Z');
    e.form.body = 'Still editable'; assert.equal(await e.save(), true); e.dispose();
});
test('T11 anonymous-linked and max-three invalid states cannot save; publication eligibility failures keep draft', async () => {
    const e = usePostEditor(client({ publishPost: async () => { throw conflict('ACTIVITY_NOT_ELIGIBLE'); } }));
    await e.load(7); e.form.is_anonymous = true; e.form.activity_ids = [1]; assert.equal(await e.save(), false);
    e.form.is_anonymous = false; e.form.activity_ids = [1, 2, 3, 4]; assert.equal(await e.save(), false);
    e.form.activity_ids = [1, 2, 3]; await e.publish(); assert.match(e.error.value, /no longer eligible/); assert.equal(e.post.value.status, 'DRAFT'); e.dispose();
});
test('T21 hidden private post remains inspectable but cannot edit; 404 clears old body', async () => {
    let missing = false;
    const e = usePostEditor(client({ getMyPost: async () => { if (missing) throw { statusCode: 404 }; return owner({ hidden_at: '2026-11-15T00:00:00Z', hidden_reason: 'Rules', status: 'PUBLISHED' }); } }));
    await e.load(7); assert.equal(e.editable.value, false); assert.equal(e.post.value.hidden_reason, 'Rules');
    missing = true; await e.reload(); assert.equal(e.post.value, null); assert.equal(e.form.body, ''); assert.equal(e.editable.value, false); e.dispose();
});
test('private load failure never enables creation in place of an existing id', async () => {
    let creates = 0;
    const e = usePostEditor(client({ getMyPost: async () => { throw new Error('network'); }, createPost: async () => { creates++; return owner(); } }));
    await e.load(7); await e.save(); assert.equal(e.editable.value, false); assert.equal(creates, 0); e.dispose();
});
test('account switch clears private editor immediately and ignores pending save', async () => {
    const pending = deferred(); const e = usePostEditor(client({ updatePost: () => pending.promise }));
    await e.load(7); e.form.body = 'Private body'; const saving = e.save(); memory.resetWritingState();
    assert.equal(e.form.body, ''); pending.resolve(owner({ body: 'Old account secret' })); await saving;
    assert.equal(e.post.value, null); assert.equal(e.form.body, ''); assert.equal(e.editable.value, false); e.dispose();
});
test('route change invalidates late private editor load', async () => {
    const old = deferred(); const e = usePostEditor(client({ getMyPost: id => id === 7 ? old.promise : Promise.resolve(owner({ id: 8 })) }));
    const first = e.load(7); await Promise.resolve(); await e.load(8); old.resolve(owner()); await first;
    assert.equal(e.post.value.id, 8); e.dispose();
});
test('T12 private filters reset cursors, deduplicate and ignore late old-filter response', async () => {
    const pending = deferred(); const requests = [];
    const list = useMyWriting(client({ getMyPosts: async params => { requests.push(params); if (params.status === 'DRAFT') return pending.promise; return page([owner({ status: 'PUBLISHED' })]); } }));
    const first = list.load(true); await list.select('PUBLISHED'); pending.resolve(page([owner({ id: 1 })], 'draft-cursor')); await first;
    assert.deepEqual(list.items.value.map(p => p.id), [7]); assert.equal(requests[1].cursor, undefined); list.dispose();
});
test('account reset ignores pending private list and disallows deletion', async () => {
    const pending = deferred(); let deletes = 0;
    const list = useMyWriting(client({ getMyPosts: () => pending.promise, deletePost: async () => { deletes++; } }));
    const loading = list.load(true); memory.resetWritingState(); pending.resolve(page([owner()])); await loading; await list.deleteItem(7);
    assert.equal(list.items.value.length, 0); assert.equal(deletes, 0); list.dispose();
});
const collection = () => ({ id: 3, name: 'Essays', description: '', author: { student_id: 1, name: 'Student' }, visible_post_count: 1, created_at: state().server_now, updated_at: state().server_now });
function collectionsClient(overrides = {}) {
    return client({ getMyCollections: async () => page([collection()]), getCollectionPosts: async () => page([{ id: 7, title: 'Member' }]), getMyPosts: async () => page([owner({ status: 'PUBLISHED' }), owner({ id: 8, status: 'PUBLISHED', is_anonymous: true }), owner({ id: 9, status: 'PUBLISHED', hidden_at: state().server_now }), owner({ id: 10 })]), updateCollection: async (id, data) => ({ ...collection(), ...data }), putCollectionPost: async () => ({}), removeCollectionPost: async () => { }, ...overrides });
}
test('T17 collection eligibility filters own anonymous, hidden and draft rows', async () => {
    const e = useCollectionEditor(collectionsClient()); await e.load(3);
    assert.deepEqual(e.candidates.value.map(p => p.id), [7]); assert.equal(e.ready.value, true); e.dispose();
});
test('T17 position validation, NULL membership and reorder reset pagination', async () => {
    const puts = [], cursors = [];
    const c = useCollectionEditor(collectionsClient({ getCollectionPosts: async (id, params) => { cursors.push(params.cursor); return page([{ id: 7, title: 'Member' }], cursors.length === 1 ? 'old-order' : null); }, putCollectionPost: async (id, post, data) => { puts.push({ id, post, data }); } }));
    await c.load(3); await c.membership(7, -1); assert.equal(puts.length, 0); await c.membership(7, null); await c.membership(7, 2);
    assert.deepEqual(puts, [{ id: 3, post: 7, data: { position: null } }, { id: 3, post: 7, data: { position: 2 } }]);
    assert.deepEqual(cursors, [undefined, undefined, undefined]); assert.equal(c.membersMore.value, false); c.dispose();
});
test('uncertain draft creation is never repeated by another save or publish', async () => {
    let creates = 0;
    const e = usePostEditor(client({ createPost: async () => { creates++; throw new Error('network'); } }));
    await e.load(); e.form.body = 'My private body'; await e.save(); await e.save(); await e.publish();
    assert.equal(creates, 1); assert.equal(e.creationUncertain.value, true); assert.equal(e.form.body, 'My private body'); assert.match(e.error.value, /avoid duplicate/); e.dispose();
});
test('new writing posts directly without a manual save or preview and omits title', async () => {
    const calls = [];
    const e = usePostEditor(client({ createPost: async data => { calls.push(['create', data]); return owner({ ...data, version: 4 }); }, publishPost: async (id, data) => { calls.push(['publish', id, data]); return owner({ status: 'PUBLISHED' }); } }));
    await e.load(); e.form.body = 'Campus life'; assert.equal(await e.publish(), true);
    assert.deepEqual(calls, [['create', { body: 'Campus life', is_anonymous: false, activity_ids: [] }], ['publish', 7, { expected_version: 4 }]]); e.dispose();
});
test('unavailable posting makes no persistence request but still allows draft saving', async () => {
    let creates = 0;
    const e = usePostEditor(client({ getWritingState: async () => ({ ...state(), can_publish: false }), createPost: async data => { creates++; return owner(data); } }));
    await e.load(); e.form.body = 'Keep composing'; assert.equal(await e.publish(), false); assert.equal(creates, 0); assert.equal(await e.save(), true); e.dispose();
});
test('temporary service outage keeps private edits and the same draft resource', async () => {
    const e = usePostEditor(client({ updatePost: async () => { throw { statusCode: 503 }; } }));
    await e.load(7); e.form.body = 'My private edits'; await e.save(); assert.equal(e.form.body, 'My private edits'); assert.equal(e.post.value.id, 7); e.dispose();
});
test('T23 disabled config prevents private API reads and editing', async () => {
    let privateReads = 0;
    const e = usePostEditor(client({ getWritingConfig: async () => ({ enabled: false, limits, read_chars_per_minute: 600 }), getMyPost: async () => { privateReads++; return owner(); } }));
    await e.load(7); assert.equal(privateReads, 0); assert.equal(e.editable.value, false); assert.equal(e.post.value, null); e.dispose();
});
test('collection ownership comes from private list, never public detail', async () => {
    let publicReads = 0;
    const e = useCollectionEditor(collectionsClient({ getMyCollections: async () => page([]), getCollection: async () => { publicReads++; return collection(); } }));
    await e.load(3); assert.equal(e.ready.value, false); assert.equal(publicReads, 0); e.dispose();
});
test('T17 duplicate collection name preserves unsaved metadata', async () => {
    const e = useCollectionEditor(collectionsClient({ updateCollection: async () => { throw conflict('COLLECTION_NAME_EXISTS'); } }));
    await e.load(3); e.form.name = 'New name'; await e.save(); assert.equal(e.form.name, 'New name'); assert.equal(e.dirty.value, true); assert.match(e.error.value, /reserved/); e.dispose();
});
test('account switch prevents a late collection mutation from restoring membership or details', async () => {
    const pending = deferred(); const e = useCollectionEditor(collectionsClient({ putCollectionPost: () => pending.promise }));
    await e.load(3); const saving = e.membership(7, 0); memory.resetWritingState(); pending.resolve({}); await saving;
    assert.equal(e.members.value.length, 0); assert.equal(e.candidates.value.length, 0); assert.equal(e.form.name, ''); assert.equal(e.ready.value, false); e.dispose();
});
test('unsaved navigation interceptor blocks in-flight requests and prompts before discarding', async () => {
    const interceptors = new Map(); let modal, navigated = 0;
    globalThis.uni = { addInterceptor: (method, interceptor) => interceptors.set(method, interceptor), removeInterceptor: (method, interceptor) => { if (interceptors.get(method) === interceptor) interceptors.delete(method); }, showModal: options => { modal = options; }, showToast: () => { }, navigateTo: () => { navigated++; } };
    const dirty = { value: true }, busy = { value: false }; const guard = useWritingLeaveGuard(dirty, busy, { published: { value: false }, save: async () => true });
    assert.equal(interceptors.get('navigateTo').invoke({ url: '/other' }), false); assert.equal(navigated, 0);
    assert.equal(guard.open.value, true); await guard.choose('discard'); assert.equal(navigated, 1);
    // Real uni invokes the interceptor again on replay.
    interceptors.get('navigateTo').invoke({ url: '/other' });
    busy.value = true; modal = null; assert.equal(interceptors.get('navigateTo').invoke({}), false); assert.equal(modal, null);
    guard.dispose(); assert.equal(interceptors.size, 0); delete globalThis.uni;
});
test('pending discard confirmation cannot navigate after account switch', async () => {
    let interceptor, modal, navigated = false;
    globalThis.uni = { addInterceptor: (method, value) => { if (method === 'navigateTo') interceptor = value; }, removeInterceptor: () => { }, showModal: options => { modal = options; }, navigateTo: () => { navigated = true; } };
    const guard = useWritingLeaveGuard({ value: true }, { value: false }, { published: { value: false }, save: async () => true }); interceptor.invoke({}); memory.resetWritingState(); await guard.choose('discard'); assert.equal(navigated, false); guard.dispose(); delete globalThis.uni;
});

function component(name) {
    const filename = `${name}.vue`, source = readFileSync(new URL(`../components/${filename}`, import.meta.url), 'utf8');
    const { descriptor } = parse(source, { filename });
    const script = compileScript(descriptor, { id: name, inlineTemplate: true, templateOptions: { compilerOptions: { isCustomElement: tag => tag === 'view' || tag === 'text' } } });
    return compile(script.content, dependency => {
        if (dependency === 'vue') return require('vue');
        if (dependency.endsWith('/time')) return time;
        if (dependency.endsWith('/h5')) return h5;
        if (dependency.endsWith('/controls')) return controls;
        if (dependency.endsWith('.vue')) return { default: component(dependency.slice(2, -4)) };
        throw new Error(`Unexpected dependency ${dependency}`);
    }).default;
}
const render = (name, props) => renderToString(createSSRApp({ render: () => h(component(name), props) }));
test('anonymous disclosure uses exact ADR wording and locks toggle with linked activities', async () => {
    const html = await render('anonymous-disclosure', { modelValue: false, linked: true });
    assert.ok(html.includes("Other students can&#39;t see who you are.")); assert.ok(html.includes('disabled')); assert.ok(html.includes('Remove all activity links'));
});
test('unpublished leave sheet offers save discard keep; published edits never offer draft save', async () => {
    const html = await render('composer-leave-sheet', { open: true, published: false, busy: false });
    assert.ok(html.includes('Save draft')); assert.ok(html.includes('Discard')); assert.ok(html.includes('Keep writing'));
    const published = await render('composer-leave-sheet', { open: true, published: true, busy: false });
    assert.ok(!published.includes('Save draft')); assert.ok(published.includes('Discard changes')); assert.ok(published.includes('Keep editing'));
});
test('collection membership controls explain hidden rows and position semantics, escape body excerpts', async () => {
    const html = await render('collection-membership-editor', { members: [{ id: 7, excerpt: '<b>Campus post</b>', published_at: '2026-11-15T00:00:00Z' }], candidates: [owner()], busy: true, membersMore: true, candidatesMore: true });
    assert.ok(html.includes('Hidden members are not shown and remain linked'));
    assert.ok(html.includes('Existing position values are not returned'));
    assert.ok(html.includes('&lt;b&gt;Campus post&lt;/b&gt;')); assert.ok(!html.includes('<b>Campus post</b>')); assert.ok(html.includes('disabled'));
});
test('composer holds the count line while limits load so the sheet does not jump', () => {
    const source = readFileSync(new URL('../components/post-composer-modal.vue', import.meta.url), 'utf8');
    // The sheet is centered on large screens, so a row that appears only after
    // the config request lands resizes it mid-animation. The count keeps its
    // place from the first paint and swaps text when limits arrive.
    assert.match(source, /<text\s+v-if="limits"\s+class="cmc-count">/);
    assert.match(source, /<text\s+v-else\s+class="cmc-count"/);
});

test('all four owned pages compile as Vue SFCs independently of route registration', () => {
    for (const name of ['my-writing', 'my-collections', 'collection-editor']) {
        const filename = `${name}.vue`, source = readFileSync(new URL(`../pages/${filename}`, import.meta.url), 'utf8');
        const { descriptor, errors } = parse(source, { filename }); assert.deepEqual(errors, []);
        assert.ok(compileScript(descriptor, { id: name, inlineTemplate: true }).content);
        assert.ok(!/localStorage|sessionStorage|setStorage|v-html/.test(source));
    }
    // Post creation is now a modal component; verify it compiles too
    const compSource = readFileSync(new URL('../components/post-composer-modal.vue', import.meta.url), 'utf8');
    const { descriptor: compDesc, errors: compErrs } = parse(compSource, { filename: 'post-composer-modal.vue' }); assert.deepEqual(compErrs, []);
    assert.ok(compileScript(compDesc, { id: 'post-composer-modal', inlineTemplate: true }).content);
    assert.ok(!/localStorage|sessionStorage|setStorage|v-html/.test(compSource));
});
