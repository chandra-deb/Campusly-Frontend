import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const appSource = readFileSync(fileURLToPath(new URL('../App.vue', import.meta.url)), 'utf8');
const globalStyle = appSource.match(/<style lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';

test('global page frame caps wide screens and keeps its outer canvas on the app background', () => {
    assert.match(globalStyle, /uni-page\s*\{[^}]*max-width:\s*\$app-content-max-width/s);
    assert.match(globalStyle, /body\s*,\s*uni-app\s*\{[^}]*background:\s*\$background/s);
    assert.match(globalStyle, /uni-page\s*\{[^}]*background:\s*\$background/s);
    assert.doesNotMatch(globalStyle, /\.uni-page\s+\.u-tabbar--fixed/);
    assert.match(globalStyle, /(?:^|[\s,])uni-page\s+\.u-tabbar--fixed\s*\{/);
});
