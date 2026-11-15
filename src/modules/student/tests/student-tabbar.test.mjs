import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

test('student tab bars expose Home, Progress, optional Manage, and Me', () => {
    for (const path of ['../pages/activity-list.vue', '../pages/progress-list.vue', '../pages/home.vue']) {
        const source = read(path);
        assert.match(source, /text="Home"/);
        assert.match(source, /text="Progress"/);
        assert.match(source, /text="Manage"/);
        assert.match(source, /text="Me"/);
        assert.doesNotMatch(source, /text="Activity"|text="Profile"/);
    }
});

test('fixed tab bar width is based on the viewport inside the responsive page frame', () => {
    const source = read('../../../App.vue');
    const globalStyle = source.match(/<style lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';
    assert.match(globalStyle, /uni-page\s+\.u-tabbar--fixed\s*\{[^}]*width:\s*min\(100vw,\s*\$app-content-max-width\)/s);
});
