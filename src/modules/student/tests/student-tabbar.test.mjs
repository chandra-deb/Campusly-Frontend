import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

test('student tab bars expose Home, Progress, optional Manage, and Me', () => {
    for (const path of ['../pages/home.vue', '../pages/progress-list.vue', '../pages/me.vue']) {
        const source = read(path);
        assert.match(source, /text="Home"/);
        assert.match(source, /text="Chats"/);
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

// L5 review fix: uView reserves 150rpx (20% of the viewport) per tab item, so
// its stock bar only fits five tabs. Presidents see a sixth Manage tab; without
// this override the last tab (Me) overflows and is clipped on mobile.
test('tab bar items can shrink so all six president tabs stay on screen', () => {
    const source = read('../../../App.vue');
    const globalStyle = source.match(/<style lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';
    const item = globalStyle.match(/\.u-tabbar__content__item-wrapper\s+\.u-tabbar-item\s*\{([^}]*)\}/)?.[1] ?? '';
    const icon = globalStyle.match(/\.u-tabbar__content__item-wrapper\s+\.u-tabbar-item__icon\s*\{([^}]*)\}/)?.[1] ?? '';
    const text = globalStyle.match(/\.u-tabbar__content__item-wrapper\s+\.u-tabbar-item__text\s*\{([^}]*)\}/)?.[1] ?? '';

    assert.match(item, /min-width:\s*0/, 'tab items must be allowed to shrink');
    assert.match(icon, /width:\s*(?:100%|100rpx)/, 'icon container must drop the fixed 150rpx min width');
    assert.match(text, /white-space:\s*nowrap/, 'labels must stay on one line when six tabs are shown');
});
