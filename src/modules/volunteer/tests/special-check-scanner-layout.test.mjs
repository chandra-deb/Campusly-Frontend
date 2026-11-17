import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync('src/modules/volunteer/pages/special-check-scan.vue', 'utf8');
const cssBlock = (selector) => page.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

test('scanner preview fills the available width instead of depending on its contents', () => {
    // The camera preview is deliberately edge-to-edge (see the comment above
    // .qr-card); an older revision of this test expected a 352px cap that the
    // scanner never had after the preview-then-confirm redesign.
    const card = cssBlock('.qr-card');
    assert.match(card, /width:\s*100%/);
    assert.match(card, /box-sizing:\s*border-box/);
    const reader = cssBlock('.scanner-container');
    assert.match(reader, /width:\s*100%/);
    assert.match(reader, /height:\s*45vh/);
});
