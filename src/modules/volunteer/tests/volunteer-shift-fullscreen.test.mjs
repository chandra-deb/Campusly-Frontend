import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

const appSource = read('../../../App.vue');
const pageSource = read('../pages/volunteer-shift.vue');

const globalStyle = appSource.match(/<style lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';
const pageStyle = pageSource.match(/<style scoped lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';
const desktopStyle = pageStyle.match(/@media \(min-width: 900px\) \{([\s\S]*)\}\s*$/)?.[1] ?? '';

test('volunteer shift lifts the global page cap only on wide screens', () => {
    const override = globalStyle.match(/body\.volunteer-shift-fullscreen uni-page \{([^}]*)\}/)?.[1] ?? '';
    assert.match(override, /max-width:\s*none/);
    assert.match(override, /margin:\s*0/);
    assert.match(
        globalStyle,
        /@media \(min-width: 900px\)\s*\{[^}]*body\.volunteer-shift-fullscreen uni-page/s,
    );
    // The shared cap itself must remain for every other page.
    assert.match(globalStyle, /uni-page\s*\{[^}]*max-width:\s*\$app-content-max-width/s);
});

test('volunteer shift toggles the fullscreen class across its whole lifecycle', () => {
    assert.match(pageSource, /function setFullscreenFrame\(active: boolean\)/);
    assert.match(pageSource, /classList\.toggle\('volunteer-shift-fullscreen', active\)/);
    for (const hook of ['onLoad', 'onShow', 'onHide', 'onUnmounted']) {
        assert.match(pageSource, new RegExp(`${hook}\\([^)]*\\) => \\{[\\s\\S]{0,200}setFullscreenFrame`));
    }
});

test('desktop QR fills the viewport and the feed runs its full height', () => {
    assert.notEqual(desktopStyle, '', 'expected a desktop media query in the page style');
    assert.match(desktopStyle, /\.volunteer-shift-page\s*\{[^}]*height:\s*100vh/s);
    const qrRule = desktopStyle.match(/\.qr-grid,\s*\.qr-error \{([^}]*)\}/)?.[1] ?? '';
    assert.match(qrRule, /width:\s*min\(72vh, calc\(80vw - 160px\)\)/);
    assert.doesNotMatch(qrRule, /560px/);
    assert.match(desktopStyle, /\.qr-grid-large\s*\{[^}]*min\(88vh, 84vw\)/s);
    assert.match(desktopStyle, /\.feed-section\s*\{[^}]*flex:\s*0 0 20vw/s);
    assert.match(desktopStyle, /\.feed-section\s*\{[^}]*align-self:\s*stretch/s);
    assert.match(desktopStyle, /\.feed-section\s*\{[^}]*max-height:\s*none/s);
});

test('desktop attendance meter replaces the QR hints and keeps mobile hidden', () => {
    assert.match(pageStyle, /\.attendance-progress\s*\{[^}]*display:\s*none/s);
    assert.match(desktopStyle, /\.countdown-row,\s*\.brightness-hint\s*\{[^}]*display:\s*none/s);
    assert.match(desktopStyle, /\.attendance-progress\s*\{[^}]*display:\s*block/s);
    assert.match(pageStyle, /@keyframes attendance-shimmer/);
    assert.match(pageStyle, /\.attendance-fill\s*\{[^}]*background:\s*\$button-gradient/s);
    assert.match(pageStyle, /\.attendance-fill\s*\{[^}]*box-shadow:[^}]*0 0 34px/s);

    assert.match(pageSource, /const attendancePercent = computed/);
    assert.match(pageSource, /Math\.min\(100, Math\.round\(\(totalScanCount\.value \/ registeredCount\.value\) \* 100\)\)/);
    assert.match(pageSource, /loadRegisteredCount\(\)/);
    assert.match(pageSource, /getActivityDetailForStudent\(id\)/);
    assert.match(pageSource, /\{\{ attendancePercent \}\}%<\/text>/);
    assert.match(pageSource, /registeredCount \|\| '—'/);
});
