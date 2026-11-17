import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('scanner card has a bounded responsive width independent of its contents', () => {
    const page = readFileSync('src/modules/volunteer/pages/special-check-scan.vue', 'utf8');
    const card = page.match(/\.qr-card\s*\{([^}]*)\}/)?.[1] ?? '';
    assert.match(card, /width:\s*100%/);
    assert.match(card, /max-width:\s*352px/);
    assert.match(card, /box-sizing:\s*border-box/);
});
