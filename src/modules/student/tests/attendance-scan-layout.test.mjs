import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync('src/modules/student/pages/attendance-scan.vue', 'utf8');

// Scan braces rather than using `[^}]` so SCSS interpolation (#{$token}) inside
// a declaration does not truncate the block early.
function cssBlock(selector) {
    const match = page.match(new RegExp(`${selector}\\s*\\{`));
    if (!match) return '';
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    while (i < page.length && depth > 0) {
        if (page[i] === '{') depth += 1;
        else if (page[i] === '}') depth -= 1;
        i += 1;
    }
    return page.slice(start, i - 1);
}

test('attendance scanner preview fills the whole viewport', () => {
    const pageBlock = cssBlock('.attendance-scan-page');
    assert.match(pageBlock, /width:\s*100vw/);
    assert.match(pageBlock, /height:\s*100(d)?vh/);
    assert.match(pageBlock, /position:\s*fixed/);

    const card = cssBlock('.qr-card');
    assert.match(card, /position:\s*absolute/);
    assert.match(card, /inset:\s*0/);
    assert.match(card, /width:\s*100%/);
    assert.match(card, /height:\s*100%/);

    const reader = cssBlock('.scanner-container');
    assert.match(reader, /width:\s*100%/);
    assert.match(reader, /height:\s*100%/);
});

test('attendance scanner is not capped to a narrow width on desktop', () => {
    assert.doesNotMatch(page, /max-width:\s*640px/);
});

test('back button and QR hint float above the full-screen camera preview', () => {
    const back = cssBlock('.back-btn');
    assert.match(back, /position:\s*absolute/);
    assert.match(back, /z-index:/);

    const hint = cssBlock('.scan-hint');
    assert.match(hint, /position:\s*absolute/);
    assert.match(hint, /bottom:/);
    assert.match(hint, /z-index:/);
});
