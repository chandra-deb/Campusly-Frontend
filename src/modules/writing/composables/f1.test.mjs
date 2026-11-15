import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { effectScope, nextTick, createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { parse, compileScript } from '@vue/compiler-sfc';
const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '../../..');
function harness(api = {}) {
    const cache = new Map();
    function load(file) {
        if (!file.endsWith('.ts') && !file.endsWith('.vue')) file += existsSync(file + '.ts') ? '.ts' : '/index.ts';
        if (cache.has(file)) return cache.get(file).exports;
        const module = { exports: {} }; cache.set(file, module);
        let input = readFileSync(file, 'utf8');
        if (file.endsWith('.vue')) {
            const { descriptor } = parse(input, { filename: file });
            input = compileScript(descriptor, { id: file, inlineTemplate: true, templateOptions: { compilerOptions: { isCustomElement: tag => ['view', 'text'].includes(tag) } } }).content;
        }
        const source = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
        new Function('require', 'module', 'exports', source)(name => {
            if (name === 'vue') return require('vue');
            if (name === '@/app/data/api/writing') return api;
            if (name.startsWith('@/')) return load(resolve(root, name.slice(2)));
            if (name.startsWith('.')) return load(resolve(dirname(file), name));
            return require(name);
        }, module, module.exports);
        return module.exports;
    }
    return { load: name => load(resolve(import.meta.dirname, name)), memory: load(resolve(import.meta.dirname, '../utils/memory')) };
}
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = async () => { for (let n = 0; n < 8; n++) await Promise.resolve(); await nextTick(); };
const page = (items, cursor = null) => ({ items, next_cursor: cursor, has_more: cursor !== null });
const post = (id = 1) => ({ id, title: 'Literal <title>', body: 'PRIVATE BODY', read_threshold_seconds: 10, is_anonymous: true, author: null, activities: [], viewer: { has_liked: false, can_edit: true, can_delete: true, can_hide_comments: true }, read_count: 0, like_count: 0, comment_count: 0 });
function clock() {
    let now = 0, sequence = 0; const jobs = new Map();
    return {
        now: () => now,
        schedule: (fn, ms) => { const id = ++sequence; jobs.set(id, { fn, at: now + ms }); return id; },
        cancel: id => jobs.delete(id),
        advance(ms) { now += ms; for (const [id, job] of [...jobs]) if (job.at <= now) { jobs.delete(id); job.fn(); } },
        jobs,
    };
}
test('T14 monotonic elapsed time excludes hidden documents and inactive routes; delayed tick counts real elapsed', async () => {
    const { load } = harness(); const { createReadTimer } = load('use-read-timer');
    const time = clock(), calls = [];
    const timer = createReadTimer(async id => calls.push(id), time);
    timer.setActive(true); timer.start(1, 10); time.advance(4000);
    timer.setVisible(false); time.advance(60000); assert.deepEqual(calls, []); assert.equal(timer.elapsed(), 4000);
    timer.setVisible(true); time.advance(3000); timer.setActive(false); time.advance(60000);
    assert.equal(timer.elapsed(), 7000); timer.setActive(true); time.advance(2999); assert.deepEqual(calls, []);
    time.advance(2000); await flush(); assert.deepEqual(calls, [1]); assert.equal(time.jobs.size, 0);
});
test('T14 failed reads retry only while foreground, reset post/body discards elapsed and stale completion', async () => {
    const { load } = harness(), { createReadTimer } = load('use-read-timer');
    const time = clock(); let calls = 0; const late = deferred();
    const timer = createReadTimer(async () => { calls++; if (calls === 1) throw Error(); if (calls === 2) return late.promise; }, time);
    timer.setActive(true); timer.start(1, 10); time.advance(10000); await flush();
    timer.setActive(false); time.advance(60000); assert.equal(calls, 1);
    timer.setActive(true); time.advance(0); await flush(); assert.equal(calls, 2);
    timer.start(2, 10); late.resolve(); await flush(); time.advance(9999); assert.equal(calls, 2);
    time.advance(1); await flush(); assert.equal(calls, 3);
    timer.start(2, 10); assert.equal(timer.elapsed(), 0); timer.reset(); assert.equal(time.jobs.size, 0);
});
test('T14 useReadTimer removes visibility listener, scheduled work, and invalidates account pending request', async () => {
    const listeners = new Map();
    globalThis.document = { visibilityState: 'visible', addEventListener: (event, fn) => listeners.set(event, fn), removeEventListener: event => listeners.delete(event) };
    try {
        const h = harness(), { useReadTimer } = h.load('use-read-timer'), scope = effectScope(), time = clock(); let calls = 0;
        const timer = scope.run(() => useReadTimer(async () => { calls++; }, time));
        timer.setActive(true); assert.equal(listeners.size, 1); timer.start(1, 10); time.advance(4000);
        document.visibilityState = 'hidden'; listeners.get('visibilitychange')(); time.advance(60000); assert.equal(calls, 0); assert.equal(timer.elapsed(), 4000);
        timer.setActive(false); assert.equal(listeners.size, 0); document.visibilityState = 'visible'; timer.setActive(true); time.advance(5000);
        h.memory.resetWritingState(); assert.equal(listeners.size, 0); time.advance(60000); await flush();
        assert.equal(calls, 0); assert.equal(time.jobs.size, 0); scope.stop(); assert.equal(listeners.size, 0);
    } finally { delete globalThis.document; }
});
test('T14 fetching detail and lists sends no read; read requests are only timer-triggered', async () => {
    let reads = 0;
    const h = harness({ getPost: async () => post(), getPosts: async () => page([post()]), recordPostRead: async () => { reads++; return { read_count: 1 }; } });
    const scope = effectScope();
    const detail = scope.run(() => h.load('use-post-detail').usePostDetail());
    const list = scope.run(() => h.load('use-writing-feed').useWritingFeed());
    await list.load(); await detail.load(1); assert.equal(reads, 0); scope.stop(); assert.equal(reads, 0);
});
test('T12 feed rejects overlap, deduplicates append and ignores old refresh/account responses', async () => {
    const h = harness(), { useWritingFeed } = h.load('use-writing-feed'), scope = effectScope();
    const requests = [];
    const list = scope.run(() => useWritingFeed(params => { const value = deferred(); requests.push({ params, ...value }); return value.promise; }));
    const first = list.load(); await list.load(); assert.equal(requests.length, 1);
    const refresh = list.load(true); requests[0].resolve(page([{ id: 99 }])); await first; assert.deepEqual(list.items.value, []);
    requests[1].resolve(page([{ id: 1, value: 'old' }], 'next')); await refresh;
    const more = list.load(); assert.equal(requests[2].params.cursor, 'next');
    requests[2].resolve(page([{ id: 1, value: 'new' }, { id: 2 }])); await more;
    assert.deepEqual(list.items.value.map(item => item.id), [1, 2]); assert.equal(list.items.value[0].value, 'new');
    const late = list.load(true); h.memory.resetWritingState(); requests[3].resolve(page([{ id: 999 }])); await late;
    assert.deepEqual(list.items.value, []); assert.equal(list.loading.value, false); scope.stop();
});
test('T21 a visibility error clears existing list and notifies parent', async () => {
    const h = harness(), { useWritingFeed } = h.load('use-writing-feed'), scope = effectScope(); let count = 0, unavailable = 0;
    const list = scope.run(() => useWritingFeed(async () => { if (++count === 1) return page([{ id: 1 }], 'next'); throw { statusCode: 404 }; }, () => unavailable++));
    await list.load(); await list.load(); assert.equal(unavailable, 1); assert.deepEqual(list.items.value, []); assert.ok(list.error.value); scope.stop();
});
test('refresh network failure retains visible posts and their pagination cursor', async () => {
    const h = harness(), scope = effectScope(); let calls = 0; const params = [];
    const feed = scope.run(() => h.load('use-writing-feed').useWritingFeed(async p => { params.push(p); if (++calls === 2) throw Error('offline'); return page([{ id: calls }], 'next'); }));
    await feed.load(); await feed.load(true);
    assert.deepEqual(feed.items.value.map(p => p.id), [1]); assert.ok(feed.refreshError.value);
    await feed.load(); assert.equal(params[2].cursor, 'next'); scope.stop();
});
test('transient 503 refresh preserves loaded content and exposes retry, not empty disabled state', async () => {
    const h = harness(), scope = effectScope(); let calls = 0;
    const feed = scope.run(() => h.load('use-writing-feed').useWritingFeed(async () => { if (++calls > 1) throw { statusCode: 503 }; return page([{ id: 1 }], 'next'); }));
    await feed.load(); await feed.load(true); assert.deepEqual(feed.items.value.map(p => p.id), [1]); assert.ok(feed.refreshError.value); scope.stop();
});
test('refresh reconstructs the loaded window rather than losing posts from later pages', async () => {
    const h = harness(), scope = effectScope(); let round = 0;
    const feed = scope.run(() => h.load('use-writing-feed').useWritingFeed(async p => { if (!p.cursor) round++; return p.cursor ? page([{ id: 2, round }]) : page([{ id: 1, round }], 'next'); }));
    await feed.load(); await feed.load(); await feed.load(true);
    assert.deepEqual(feed.items.value.map(p => [p.id, p.round]), [[1, 2], [2, 2]]); scope.stop();
});
test('T21 detail 404 clears stale body, controls and timers; account reset rejects late detail and like', async () => {
    let response = Promise.resolve(post()), like = deferred();
    const h = harness({ getPost: () => response, likePost: () => like.promise, recordPostRead: async () => ({ read_count: 1 }) });
    const scope = effectScope(), detail = scope.run(() => h.load('use-post-detail').usePostDetail());
    await detail.load(1); assert.equal(detail.post.value.body, 'PRIVATE BODY');
    const pendingLike = detail.action('like'); h.memory.resetWritingState(); like.resolve({ has_liked: true, like_count: 99 }); await pendingLike;
    assert.equal(detail.post.value, null); assert.equal(detail.pending.value, false);
    const late = deferred(); response = late.promise; const pendingLoad = detail.load(2); h.memory.resetWritingState(); late.resolve(post(2)); await pendingLoad; assert.equal(detail.post.value, null);
    response = Promise.resolve(post()); await detail.load(1);
    response = Promise.reject({ statusCode: 404 }); await detail.load(1);
    assert.equal(detail.post.value, null); assert.equal(detail.error.value, 'This post is unavailable'); assert.equal(detail.timer.elapsed(), 0); scope.stop();
});
test('likes are serialized, server reconciled, and unchanged on recoverable failure', async () => {
    let calls = 0; const response = deferred();
    const h = harness({ getPost: async () => post(), likePost: () => { calls++; return response.promise; } });
    const scope = effectScope(), detail = scope.run(() => h.load('use-post-detail').usePostDetail());
    await detail.load(1); const pending = detail.action('like'); assert.equal(await detail.action('like'), false); assert.equal(calls, 1);
    response.reject({ statusCode: 500 }); await pending; assert.equal(detail.post.value.like_count, 0); assert.equal(detail.post.value.viewer.has_liked, false); assert.ok(detail.actionError.value); scope.stop();
});
test('discussion pages roots/replies separately; account reset prevents late replies and mutations restoring state', async () => {
    const replies = deferred(), mutation = deferred(); let invalid = 0, changed = 0;
    const tombstone = { id: 1, unavailable: true, body: null, author: null, reply_count: 1 };
    const h = harness({ getComments: async () => page([tombstone]), getReplies: () => replies.promise, createComment: () => mutation.promise });
    const scope = effectScope(), thread = scope.run(() => h.load('use-comment-thread').useCommentThread(() => 10, () => invalid++, () => changed++));
    await thread.roots.load(); assert.equal(thread.roots.items.value[0].body, null);
    const pendingReplies = thread.loadReplies(1), pendingMutation = thread.mutate('create', undefined, 'text', 1);
    h.memory.resetWritingState(); replies.resolve(page([{ id: 2, body: 'OLD ACCOUNT' }])); mutation.resolve({ id: 3 }); await Promise.all([pendingReplies, pendingMutation]);
    assert.deepEqual(thread.replies.value, {}); assert.deepEqual(thread.roots.items.value, []); assert.equal(changed, 0); assert.equal(invalid, 0); assert.equal(thread.pending.value, false); scope.stop();
});
test('compiled discussion UI escapes bodies, masks Author/tombstones, and never offers reply-to-reply', async () => {
    const loader = harness();
    const component = loader.load('../components/comment-thread.vue').default;
    const root = { id: 1, post_id: 1, parent_id: null, body: '<b>hidden</b>', author: { student_id: 999, name: 'SECRET AUTHOR' }, author_label: 'UNAVAILABLE', unavailable: true, reply_count: 1, created_at: '2026-11-15T00:00:00Z', viewer: { can_delete: false, can_hide: false, can_restore: false } };
    const reply = { ...root, id: 2, parent_id: 1, unavailable: false, body: '<script>literal</script>\nReply', author_label: 'AUTHOR', reply_count: 0 };
    const html = await renderToString(createSSRApp({ render: () => h(component, { comment: root, replies: [reply], canComment: true }) }));
    assert.ok(html.includes('Comment unavailable')); assert.ok(html.includes('Author')); assert.ok(html.includes('&lt;script&gt;literal&lt;/script&gt;'));
    assert.ok(!html.includes('SECRET')); assert.ok(!html.includes('hidden')); assert.ok(!html.includes('Reply to comment')); assert.ok(html.includes('Load replies (1)'));
    const visible = await renderToString(createSSRApp({ render: () => h(component, { comment: { ...root, unavailable: false, author_label: 'STUDENT', body: 'Root' }, replies: [reply], canComment: true }) }));
    assert.equal((visible.match(/Reply to comment/g) || []).length, 1);
});
test('comment moderation is contextual instead of a permanent row of destructive actions', async () => {
    const loader = harness(), component = loader.load('../components/comment-thread.vue').default;
    const comment = { id: 1, parent_id: null, body: 'Campus', author: { student_id: 1, name: 'Student' }, author_label: 'STUDENT', created_at: '2026-11-15T00:00:00Z', unavailable: false, reply_count: 0, viewer: { can_delete: true, can_hide: true } };
    const html = await renderToString(createSSRApp({ render: () => h(component, { comment, canComment: true }) }));
    assert.ok(html.includes('Comment options')); assert.ok(!html.includes('Delete this comment')); assert.ok(!html.includes('Report this comment'));
});
test('compiled composer enforces server bounds and anonymous reply disclosure; report sheet labels exact target', async () => {
    const loader = harness();
    const composer = loader.load('../components/comment-composer.vue').default;
    const html = await renderToString(createSSRApp({ render: () => h(composer, { min: 70, max: 1200, parentId: 1, anonymousAuthor: true, pending: true }) }));
    assert.ok(html.includes('Your reply will appear as Author')); assert.ok(html.includes('70–1200 required')); assert.ok(html.includes('disabled')); assert.ok(html.includes('Sending'));
    const report = loader.load('../components/report-sheet.vue').default;
    const reportHtml = await renderToString(createSSRApp({ render: () => h(report, { open: true, postId: 1, commentId: 2 }) }));
    assert.ok(reportHtml.includes('Report comment')); assert.ok(reportHtml.includes('does not automatically hide')); assert.ok(reportHtml.includes('Submit report'));
    const closed = await renderToString(createSSRApp({ render: () => h(report, { open: false, postId: 1 }) }));
    assert.ok(!closed.includes('textarea')); assert.ok(!closed.includes('Submit report'));
});
test('all F1 pages compile independently of pending pages.json registration', () => {
    for (const name of ['feed', 'post-detail', 'profile', 'collection-detail']) {
        const filename = resolve(import.meta.dirname, `../pages/${name}.vue`);
        const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename });
        assert.deepEqual(errors, []);
        const result = compileScript(descriptor, { id: name, inlineTemplate: true });
        assert.ok(result.content.includes('export default'));
    }
});
