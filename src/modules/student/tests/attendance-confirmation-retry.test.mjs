import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync('src/modules/student/pages/attendance-confirmation.vue', 'utf8');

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

test('error screen offers a one-tap rescan that re-opens the camera', () => {
    assert.match(page, /function rescan\(\)/);
    assert.match(page, /uni\.redirectTo\(\{/);
    assert.match(page, /toPageUrl\(APP_ROUTES\.STUDENT_ATTENDANCE_SCAN\)/s);
    assert.match(page, /<button class="rescan-btn" @click="rescan">/);
    assert.doesNotMatch(page, /Go back and scan again/);
});

test('expired or invalid QR codes get one short line, not a wall of text', () => {
    assert.match(page, /message\.includes\('expired'\)/);
    assert.match(page, /message\.includes\('invalid'\) && mentionsQr/);
    assert.match(page, /v-if="isExpiredQrError" class="expired-notice"/);
    assert.match(page, /About expired QR codes/);
    assert.match(page, /Attendance QR codes refresh every few seconds, so the code you scanned may have already expired\. Just scan the QR currently on display again\./);
    assert.match(cssBlock('.expired-notice'), /border-left/);
    // Generic advice is hidden for a rotated QR: one fix, one line, one button.
    assert.match(page, /v-if="!isExpiredQrError" class="suggestions-box"/);
    assert.match(page, /v-if="!isExpiredQrError" class="rescan-hint"/);
    const notice = page.match(/<text class="expired-notice-text">([^<]*)<\/text>/)?.[1] ?? '';
    assert.doesNotMatch(notice, /volunteer|generate a new code/);
});

test('rescan button is visually prominent with a pulsing glow', () => {
    const button = cssBlock('.rescan-btn');
    assert.match(button, /animation:\s*rescanPulse/);
    assert.match(button, /font-size:\s*\$body-lg-size/);
    assert.match(button, /font-weight:\s*700/);
    assert.match(button, /linear-gradient/);
    assert.match(page, /@keyframes rescanPulse/);
});
