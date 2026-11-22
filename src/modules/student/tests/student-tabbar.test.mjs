import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

test('student tab bars expose Home, Progress, optional Manage, and Me', () => {
    for (const path of ['../pages/home.vue', '../pages/progress-list.vue', '../pages/me.vue']) {
        const source = read(path);
        assert.match(source, /text="Home"/);
        assert.match(source, /text="Discussions"/);
        assert.match(source, /text="Progress"/);
        assert.match(source, /text="Manage"/);
        assert.match(source, /text="Me"/);
        assert.doesNotMatch(source, /text="Activity"|text="Profile"/);
    }
});

test('fixed tab bar keeps uView full-viewport positioning instead of a page-frame override', () => {
    const source = read('../../../App.vue');
    const globalStyle = source.match(/<style lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';
    assert.doesNotMatch(globalStyle, /\.u-tabbar--fixed/);
});
