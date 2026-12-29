import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { harness } from '../../student/tests/social-harness.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const { load, render } = harness();
const emoji = load('modules/chat/utils/emoji.ts');

const ALL_CATEGORY_EMOJIS = emoji.EMOJI_CATEGORIES.flatMap((category) =>
    category.emojis.map((entry) => ({ ...entry, category: category.id })),
);

test('emoji catalog exposes eight populated, de-duplicated categories', () => {
    assert.equal(emoji.EMOJI_CATEGORIES.length, 8);
    const ids = new Set(emoji.EMOJI_CATEGORIES.map((category) => category.id));
    assert.equal(ids.size, 8);
    const seen = new Set();
    for (const category of emoji.EMOJI_CATEGORIES) {
        assert.ok(category.label.length > 0, `${category.id} has a label`);
        assert.ok(category.icon.length > 0, `${category.id} has a tab icon`);
        assert.ok(category.emojis.length >= 24, `${category.id} has at least 24 emoji`);
        for (const entry of category.emojis) {
            assert.ok(entry.char.length > 0, `${category.id} entry has a glyph`);
            assert.ok(entry.name.length > 0, `${entry.char} has a name`);
            assert.ok(entry.keywords.length > 0, `${entry.char} has keywords`);
            assert.equal(seen.has(entry.char), false, `${entry.char} appears once`);
            seen.add(entry.char);
        }
    }
    assert.ok(ALL_CATEGORY_EMOJIS.length >= 240);
});

test('searchEmojis matches names, keywords, and glyphs case-insensitively', () => {
    const laugh = emoji.searchEmojis('LAUGH').map((entry) => entry.char);
    assert.ok(laugh.includes('😂'));
    assert.ok(laugh.includes('🤣'));

    const heart = emoji.searchEmojis('heart').map((entry) => entry.char);
    assert.ok(heart.includes('❤️'));

    const exact = emoji.searchEmojis('🍕').map((entry) => entry.char);
    assert.deepEqual(exact, ['🍕']);

    assert.deepEqual(emoji.searchEmojis('   '), []);
    assert.deepEqual(emoji.searchEmojis('zzzzzz'), []);
});

test('insertEmojiAtSelection inserts at the caret, selection, or end', () => {
    assert.deepEqual(emoji.insertEmojiAtSelection('Hello', '😊', 5), {
        value: 'Hello😊',
        cursor: 7,
        inserted: true,
    });
    assert.deepEqual(emoji.insertEmojiAtSelection('Hello world', '😊', 5), {
        value: 'Hello😊 world',
        cursor: 7,
        inserted: true,
    });
    assert.deepEqual(emoji.insertEmojiAtSelection('Hello world', '😊', 6, 11), {
        value: 'Hello 😊',
        cursor: 8,
        inserted: true,
    });
    assert.deepEqual(emoji.insertEmojiAtSelection('Hello', '😊', null), {
        value: 'Hello😊',
        cursor: 7,
        inserted: true,
    });
    assert.deepEqual(emoji.insertEmojiAtSelection('Hi', '😊', 99), {
        value: 'Hi😊',
        cursor: 4,
        inserted: true,
    });
    assert.deepEqual(emoji.insertEmojiAtSelection('Hi', '😊', -3), {
        value: '😊Hi',
        cursor: 2,
        inserted: true,
    });
});

test('insertEmojiAtSelection respects the composer text limit', () => {
    const full = 'a'.repeat(1999);
    const blocked = emoji.insertEmojiAtSelection(full, '😊', 10, null, 2000);
    assert.deepEqual(blocked, { value: full, cursor: 10, inserted: false });

    const fits = emoji.insertEmojiAtSelection('a'.repeat(1998), '😊', 1998, null, 2000);
    assert.equal(fits.inserted, true);
    assert.equal(fits.value.length, 2000);
    assert.equal(fits.cursor, 2000);
});

test('recent emoji helpers de-duplicate, cap, sanitize, and persist', () => {
    assert.deepEqual(emoji.withRecentEmoji(['😊', '🎉', '👍'], '🎉'), ['🎉', '😊', '👍']);
    assert.deepEqual(emoji.withRecentEmoji(['😊'], 'not-an-emoji'), ['😊']);

    const many = ALL_CATEGORY_EMOJIS.slice(0, 20).map((entry) => entry.char);
    const capped = emoji.withRecentEmoji(many, '🔥');
    assert.equal(capped.length, emoji.RECENT_EMOJI_LIMIT);
    assert.equal(capped[0], '🔥');
    assert.equal(new Set(capped).size, emoji.RECENT_EMOJI_LIMIT);

    assert.deepEqual(
        emoji.sanitizeRecentEmojis(['😊', '😊', 'nope', 42, null, '🎉']),
        ['😊', '🎉'],
    );
    assert.deepEqual(emoji.sanitizeRecentEmojis('😊'), []);

    const store = new Map();
    const previousUni = globalThis.uni;
    globalThis.uni = {
        getStorageSync(key) {
            return store.get(key) ?? '';
        },
        setStorageSync(key, value) {
            store.set(key, value);
        },
        removeStorageSync(key) {
            store.delete(key);
        },
    };
    try {
        assert.deepEqual(emoji.loadRecentEmojis(), []);
        emoji.saveRecentEmojis(['🔥', '🔥', 'invalid', '😊']);
        assert.deepEqual(emoji.loadRecentEmojis(), ['🔥', '😊']);
        assert.ok(store.has('cams.chat.recentEmojis'));
    } finally {
        if (previousUni === undefined) delete globalThis.uni;
        else globalThis.uni = previousUni;
    }

    const brokenUni = globalThis.uni;
    globalThis.uni = {
        getStorageSync() {
            throw new Error('storage unavailable');
        },
        setStorageSync() {
            throw new Error('quota exceeded');
        },
    };
    try {
        assert.deepEqual(emoji.loadRecentEmojis(), []);
        assert.doesNotThrow(() => emoji.saveRecentEmojis(['😊']));
    } finally {
        if (brokenUni === undefined) delete globalThis.uni;
        else globalThis.uni = brokenUni;
    }
});

test('emoji picker renders tabs, search, and recent emoji by default', async () => {
    const html = await render('modules/chat/components/emoji-picker.vue', {
        recent: ['😊', '🎉'],
    });
    assert.match(html, /aria-label="Emoji picker"/);
    assert.doesNotMatch(html, /class="emoji-tray-title"/);
    assert.match(html, /placeholder="Search emoji"/);
    assert.equal((html.match(/role="tab"/g) ?? []).length, 9);
    assert.match(html, /aria-label="Recent emoji"/);
    assert.match(html, /aria-selected="true"[^>]*aria-label="Recent emoji"|aria-label="Recent emoji"[^>]*aria-selected="true"/);
    assert.match(html, /aria-label="Insert smiling face with smiling eyes"/);
    assert.match(html, /aria-label="Insert party popper"/);
    assert.equal((html.match(/class="emoji-cell"/g) ?? []).length, 2);
    assert.doesNotMatch(html, /Insert grinning face/);
    assert.match(html, /class="emoji-grid-scroll"[^>]*style="height:42px;?"/);
});

test('emoji picker falls back to faces when there are no recents', async () => {
    const html = await render('modules/chat/components/emoji-picker.vue', { recent: [] });
    assert.match(html, /aria-label="Insert grinning face"/);
    assert.match(html, /aria-label="Smileys &amp; faces"/);
    assert.doesNotMatch(html, /Insert party popper/);
});

test('emoji picker shows the empty state when recent entries are invalid', async () => {
    const emptyRecentHtml = await render('modules/chat/components/emoji-picker.vue', {
        recent: ['not-an-emoji'],
    });
    assert.match(emptyRecentHtml, /aria-label="Emoji picker"/);
    assert.match(emptyRecentHtml, /No recent emoji yet/);
    assert.equal((emptyRecentHtml.match(/class="emoji-cell"/g) ?? []).length, 0);
});

test('composer renders the emoji toggle and keeps the picker closed initially', async () => {
    for (const source of ['api', 'mock']) {
        const html = await harness({
            '../data/chat.config': { CHAT_DATA_SOURCE: source },
        }).render('modules/chat/components/composer.vue', {
            modelValue: '',
            members: [],
        });
        assert.match(html, /aria-label="Open emoji picker"/);
        assert.match(html, /aria-expanded="false"/);
        assert.doesNotMatch(html, /aria-label="Emoji picker"/);
    }
});

test('composer wires the docked emoji tray, caret tracking, and recent storage', () => {
    const source = readFileSync(resolve(ROOT, 'modules/chat/components/composer.vue'), 'utf8');
    assert.match(source, /<EmojiPicker[\s\S]*?:recent="recentEmojis"[\s\S]*?@select="insertEmoji"[\s\S]*?@close="closeEmojiPicker"/);
    assert.match(source, /@focus="onFocus"/);
    assert.match(source, /@blur="onBlur"/);
    assert.match(source, /insertEmojiAtSelection\(/);
    assert.match(source, /loadRecentEmojis\(\)/);
    assert.match(source, /saveRecentEmojis\(/);
    assert.match(source, /composer-wrap--emoji-open/);
});
