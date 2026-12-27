import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { harness } from '../../student/tests/social-harness.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const CHAT_ROOT = resolve(ROOT, 'modules/chat');

function listVueFiles(dir) {
    const out = [];
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) out.push(...listVueFiles(full));
        else if (name.endsWith('.vue')) out.push(full);
    }
    return out;
}

function styleOf(source) {
    const start = source.indexOf('<style');
    const end = source.lastIndexOf('</style>');
    assert.ok(start >= 0 && end > start, 'SFC must have a style block');
    return source.slice(start, end);
}

test('chat tokens expose the locked Warm Blush palette, type, geometry, controls and semantic pairs', () => {
    const tokensPath = resolve(CHAT_ROOT, 'styles/chat-tokens.scss');
    assert.equal(existsSync(tokensPath), true);
    const tokens = readFileSync(tokensPath, 'utf8');
    for (const value of [
        '#1C1917', '#57534E', '#6E6862', '#FFFFFF', '#F6F5F3', '#F2EFEA', '#E8E4DE', '#F0ECE7',
        '#E63946', '#FF8C42', '#C82333', '#FFF0EB', '#F6D4C8', '#FFF2ED',
        'linear-gradient(135deg, #E63946 0%, #FF8C42 100%)',
        'linear-gradient(135deg, #E63946 0%, #F05B3D 58%, #FF8C42 100%)',
        '#0F6E47', '#ECFDF3', '#C7EEDB', '#9A4D08', '#FEF7E6', '#F5DFA8',
        '#B42318', '#FEF2F2', '#F7CECC',
        '#FDECE8', '#B53029', '#FDEFD9', '#9E4A16', '#E6F5EF', '#1E6B52',
        '#E8F1F8', '#2B5B84', '#EFECE8',
        '24px', '30px', '18px', '16px', '15px', '13px', '12px',
        '8px', '12px', '16px', '999px',
        '0 4px 16px rgba(28, 25, 23, 0.06)', '0 6px 16px rgba(230, 57, 70, 0.22)',
        '@mixin chat-theme', '@mixin chat-token-vars',
    ]) {
        assert.ok(tokens.includes(value), `missing locked token value: ${value}`);
    }
});

test('Plus Jakarta Sans is self-hosted as a local variable WOFF2 with font-display swap', () => {
    const fontPath = resolve(ROOT, 'static/fonts/plus-jakarta-sans-latin-variable.woff2');
    assert.equal(existsSync(fontPath), true);
    const font = readFileSync(fontPath);
    assert.equal(font.subarray(0, 4).toString('ascii'), 'wOF2');
    assert.ok(font.byteLength > 10000);
    const app = readFileSync(resolve(ROOT, 'App.vue'), 'utf8');
    assert.match(app, /@font-face\s*\{/);
    assert.match(app, /font-family:\s*'Plus Jakarta Sans'/);
    assert.match(app, /font-weight:\s*200 800/);
    assert.match(app, /font-display:\s*swap/);
    assert.match(app, /url\('\/static\/fonts\/plus-jakarta-sans-latin-variable\.woff2'\) format\('woff2'\)/);
    assert.match(app, /chat-tokens\.scss/);
    assert.match(app, /outline:\s*2px solid #\{\$chat-brand-red\}/);
});

test('all chat/assistant UI files use chat-tokens, fixed px text >=12px, and locked colors/gradients', () => {
    const files = listVueFiles(CHAT_ROOT);
    assert.ok(files.length >= 25, 'expected all chat/assistant UI files');
    const allowedSizes = new Set(['12', '13', '15', '16', '18', '24']);
    const legacyViolet = /#5b4bd6|#7c6cf0|#ede9fe|#f5f3ff|#4c1d95|#ff6b5e|#71717a|#18181b|#2563eb|#1d4ed8|#4338ca/i;
    for (const file of files) {
        const source = readFileSync(file, 'utf8');
        const rel = file.slice(CHAT_ROOT.length + 1);
        assert.match(source, /chat-tokens\.scss/, `${rel} must import chat-tokens.scss`);
        assert.doesNotMatch(source, /\b\d+(?:\.\d+)?rpx\b/, `${rel} still contains rpx`);
        const style = styleOf(source);
        assert.doesNotMatch(style, legacyViolet, `${rel} still contains legacy violet/old palette colors`);
        assert.doesNotMatch(style, /(?:linear|radial)-gradient\(/, `${rel} defines an ad-hoc gradient`);
        for (const match of style.matchAll(/font-size:\s*([0-9.]+)px/g)) {
            const size = Number(match[1]);
            assert.ok(size >= 12, `${rel} has font-size below 12px: ${match[1]}px`);
            assert.ok(allowedSizes.has(match[1]), `${rel} has off-scale font-size: ${match[1]}px`);
        }
        assert.doesNotMatch(style, /font-size:\s*(?:[0-9.]+(?:rpx|em|rem|%)|0\.[0-9])/, `${rel} has a relative/sub-12 font size`);
    }
});

test('chat avatars use five deterministic tonal pastels and the assistant SVG sparkle', async () => {
    const chatText = harness().load('modules/chat/utils/chat-text.ts');
    assert.equal(chatText.AVATAR_TONES.length, 5);
    assert.deepEqual(chatText.AVATAR_TONES[0], { background: '#FDECE8', foreground: '#B53029' });
    assert.deepEqual(chatText.AVATAR_TONES[4], { background: '#EFECE8', foreground: '#57534E' });
    assert.deepEqual(chatText.avatarTone('group-42'), chatText.avatarTone('group-42'));
    const avatar = readFileSync(resolve(CHAT_ROOT, 'components/chat-avatar.vue'), 'utf8');
    assert.match(avatar, /<linearGradient/);
    assert.match(avatar, /#E63946/);
    assert.match(avatar, /#FF8C42/);
    assert.doesNotMatch(avatar, /chat-avatar__badge|#34d399|#5b4bd6/);
});

test('P0 UI fixes stay wired: mock voice gate, scheduled reload icon, assistant mark, Markdown notices, partial-failure pills', () => {
    const composer = readFileSync(resolve(CHAT_ROOT, 'components/composer.vue'), 'utf8');
    assert.match(composer, /CHAT_DATA_SOURCE === 'mock'/);
    assert.match(composer, /if \(!isMock\) return;/);
    assert.match(composer, /v-if="isMock"[\s\S]{0,220}class="mic-btn"/);

    const scheduled = readFileSync(resolve(CHAT_ROOT, 'pages/scheduled.vue'), 'utf8');
    assert.match(scheduled, /name="reload"/);
    assert.doesNotMatch(scheduled, /name="refresh"/);
    assert.match(scheduled, /succeededDeliveryParts/);
    assert.match(scheduled, /sched-mini-pill--warning/);
    assert.match(scheduled, /sched-mini-pill--danger/);
    assert.match(scheduled, /sched-card--partial-failure/);

    const groupInfo = readFileSync(resolve(CHAT_ROOT, 'pages/group-info.vue'), 'utf8');
    assert.doesNotMatch(groupInfo, /assistant-panel-mark">L/);
    assert.match(groupInfo, /<ChatAvatar name="Campusly Assistant" :size="36" agent/);
    assert.match(groupInfo, /invite-preview-icon[\s\S]{0,260}<ChatAvatar/);

    const proposal = readFileSync(
        resolve(CHAT_ROOT, 'components/personal-assistant/personal-proposal-card.vue'),
        'utf8',
    );
    assert.match(proposal, /<MarkdownBody :content="card\.previewText" \/>/);
    assert.match(proposal, /<MarkdownBody :content="card\.inner\.previewText" \/>/);
    assert.doesNotMatch(proposal, /Activity #\$\{|Session #\$\{|Student #\$\{|Window #\$\{|Choose item #|rev \$\{/);

    const conflicts = readFileSync(resolve(CHAT_ROOT, 'components/leader-panel/conflicts.vue'), 'utf8');
    assert.match(conflicts, /confirmPending/);
    assert.match(conflicts, />\s*Confirm\s*</);
    assert.match(conflicts, />\s*Undo\s*</);

    const settings = readFileSync(
        resolve(CHAT_ROOT, 'components/leader-panel/assistant-settings.vue'),
        'utf8',
    );
    assert.match(settings, /\.settings-note\s*\{[\s\S]*?display:\s*block;[\s\S]*?margin-top:/);
});

test('composer voice capture renders only in mock mode', async () => {
    const props = { modelValue: '', members: [] };
    const apiHtml = await harness({
        '../data/chat.config': { CHAT_DATA_SOURCE: 'api' },
    }).render('modules/chat/components/composer.vue', props);
    const mockHtml = await harness({
        '../data/chat.config': { CHAT_DATA_SOURCE: 'mock' },
    }).render('modules/chat/components/composer.vue', props);
    assert.doesNotMatch(apiHtml, /class="mic-btn/);
    assert.match(mockHtml, /class="mic-btn/);
});

test('no direct clickable view/text controls remain without button semantics outside long-press gestures', () => {
    for (const file of listVueFiles(CHAT_ROOT)) {
        const source = readFileSync(file, 'utf8');
        const rel = file.slice(CHAT_ROOT.length + 1);
        for (const match of source.matchAll(/<(view|text)([^>]*?)>/gs)) {
            const attrs = match[2];
            if (!attrs.includes('@click')) continue;
            assert.match(attrs, /role=/, `${rel} has @click without role: ${match[0].slice(0, 120)}`);
            if (/@click/.test(attrs)) {
                assert.match(attrs, /tabindex=/, `${rel} has @click without tabindex: ${match[0].slice(0, 120)}`);
                assert.match(attrs, /@keydown\./, `${rel} has @click without keyboard handler: ${match[0].slice(0, 120)}`);
            }
        }
    }
});
