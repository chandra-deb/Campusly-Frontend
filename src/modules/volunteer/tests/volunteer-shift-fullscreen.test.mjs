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

test('attendance meter is fully removed and the QR hints are kept on desktop', () => {
    assert.doesNotMatch(pageSource, /attendance-progress|attendancePercent|registeredCount|loadRegisteredCount/);
    assert.doesNotMatch(pageStyle, /attendance-progress|attendance-fill|attendance-shimmer/);
    assert.match(pageSource, /class="countdown-row"/);
    assert.match(pageSource, /class="brightness-hint"/);
    assert.doesNotMatch(desktopStyle, /\.brightness-hint\s*\{\s*display:\s*none/);
});
