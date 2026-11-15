import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse, compileScript } from '@vue/compiler-sfc';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import ts from 'typescript';
import * as time from './time.ts';
import * as h5 from './h5.ts';
import * as controls from './controls.ts';

const require = createRequire(import.meta.url);
const cache = new Map();
function component(name) {
    if (cache.has(name)) return cache.get(name);
    const filename = `${name}.vue`;
    const source = readFileSync(new URL(`../components/${filename}`, import.meta.url), 'utf8');
    const { descriptor } = parse(source, { filename });
    const script = compileScript(descriptor, { id: name, inlineTemplate: true, templateOptions: { compilerOptions: { isCustomElement: tag => tag === 'view' || tag === 'text' } } });
    const compiled = ts.transpileModule(script.content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', compiled)((name) => {
        if (name === 'vue') return require('vue');
        if (name === '../utils/time') return time;
        if (name === '../utils/h5') return h5;
        if (name === '../utils/controls') return controls;
        if (name.endsWith('.vue')) return { default: component(name.replace('./', '').replace('.vue', '')) };
        throw new Error(`Unexpected component dependency: ${name}`);
    }, module, module.exports);
    cache.set(name, module.exports.default);
    return module.exports.default;
}
const render = (name, props) => renderToString(createSSRApp({ render: () => h(component(name), props) }));
test('writing-text escapes literal HTML and preserves newline text', async () => {
    const html = await render('writing-text', { text: '<script>alert(1)</script>\nSecond line' });
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;\nSecond line'));
    assert.ok(!html.includes('<script>'));
});
test('author-label never renders anonymous/Author identity or profile action', async () => {
    for (const props of [{ anonymous: true }, { label: 'AUTHOR' }, { label: 'UNAVAILABLE' }]) {
        const html = await render('author-label', { author: { student_id: 999, name: 'SECRET NAME' }, ...props });
        assert.ok(!html.includes('SECRET'));
        assert.ok(!html.includes('<button'));
    }
    const named = await render('author-label', { author: { student_id: 1, name: 'Named Student' } });
    assert.ok(named.includes('View Named Student'));
});
test('post-card defends against anonymous fallback identity and stale activity metadata', async () => {
    const html = await render('post-card', { post: {
        id: 1, title: '<b>Title</b>', excerpt: 'Body <img src=x>', is_anonymous: true,
        author: { student_id: 999, name: 'SECRET NAME' }, activities: [{ activity_id: 999, title: 'SECRET ACTIVITY', unavailable: false }],
        published_at: '2026-11-15T00:30:00Z', edited_at: null, like_count: 1, read_count: 2, comment_count: 3,
    } });
    assert.ok(html.includes('Anonymous'));
    assert.ok(!html.includes('SECRET'));
    assert.ok(!html.includes('Title'));
    assert.ok(!html.includes('<img'));
    assert.ok(html.includes('aria-label="2 reads"'));
});
test('post action row has accessible zero counts, pressed state and informational reads', async () => {
    const html = await render('post-action-row', { likeCount: 0, commentCount: 0, readCount: 0, liked: true, pending: true, canLike: true });
    assert.ok(html.includes('aria-pressed="true"')); assert.ok(html.includes('aria-label="Unlike post, 0 likes"'));
    assert.ok(html.includes('aria-label="Open comments, 0 comments"')); assert.ok(html.includes('aria-label="0 reads"'));
    assert.equal((html.match(/<button/g) || []).length, 2); assert.ok(html.includes('disabled'));
});
test('post excerpt only offers See more when server counts indicate truncation', async () => {
    const post = { id: 1, excerpt: 'Hello', body_char_count: 100, is_anonymous: true, activities: [], published_at: '2026-11-15T00:30:00Z', viewer: { has_liked: false }, like_count: 0, read_count: 0, comment_count: 0 };
    assert.ok((await render('post-card', { post })).includes('See more'));
    assert.ok(!(await render('post-card', { post: { ...post, body_char_count: 5 } })).includes('See more'));
});
test('cursor footer does not offer duplicate actions during loading or on terminal page', async () => {
    const loading = await render('cursor-list-footer', { loading: true, error: 'Retry me', hasMore: true });
    assert.ok(loading.includes('Loading'));
    assert.ok(!loading.includes('<button'));
    const terminal = await render('cursor-list-footer', { hasMore: false });
    assert.ok(terminal.includes('caught up'));
    assert.ok(!terminal.includes('<button'));
    const failed = await render('cursor-list-footer', { error: 'Unavailable', hasMore: true });
    assert.ok(failed.includes('Retry'));
    assert.ok(!failed.includes('Load more'));
});
test('empty state renders readable title and an explicitly disabled action', async () => {
    const html = await render('writing-empty-state', { title: 'No posts yet', actionLabel: 'Write', disabled: true });
    assert.ok(html.includes('No posts yet'));
    assert.ok(html.includes('disabled'));
});
