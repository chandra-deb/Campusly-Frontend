import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load, render } = harness();
const {
    normalizeInternalAppLink,
    parseMarkdown,
} = load('modules/chat/utils/markdown.ts');

test('internal app links accept routes and same-app/full H5 URLs, rejecting external or unsafe targets', () => {
    assert.equal(
        normalizeInternalAppLink('/modules/president/pages/president-activity-detail?activityId=12'),
        '/modules/president/pages/president-activity-detail?activityId=12',
    );
    assert.equal(
        normalizeInternalAppLink('modules/chat/pages/room?conversationId=abc'),
        '/modules/chat/pages/room?conversationId=abc',
    );
    assert.equal(
        normalizeInternalAppLink('http://127.0.0.1:5173/#/modules/chat/pages/room?conversationId=abc'),
        '/modules/chat/pages/room?conversationId=abc',
    );
    assert.equal(
        normalizeInternalAppLink('https://ncams.tech/modules/student/pages/activity-detail?id=3#top'),
        '/modules/student/pages/activity-detail?id=3',
    );
    assert.equal(normalizeInternalAppLink('https://example.com/modules/not-real'), null);
    assert.equal(normalizeInternalAppLink('/modules/not-a-route'), null);
    assert.equal(normalizeInternalAppLink('javascript:alert(1)'), null);
    assert.equal(normalizeInternalAppLink('data:text/html,<b>hi</b>'), null);
    assert.equal(normalizeInternalAppLink('//example.com/modules/chat/pages/room'), null);
    assert.equal(normalizeInternalAppLink('/modules/chat/pages/room?q=a b'), null);
});

test('markdown parser produces blocks, inline styles, lists, quotes, code and tables', () => {
    const blocks = parseMarkdown([
        '# Heading',
        '',
        'Hello **bold** and *italic* with `code`.',
        '',
        '- one',
        '- two',
        '  - nested',
        '',
        '> quoted',
        '',
        '```',
        'const x = 1;',
        '```',
        '',
        '| A | B |',
        '| - | - |',
        '| 1 | 2 |',
    ].join('\n'));

    assert.equal(blocks[0]?.kind, 'heading');
    assert.equal(blocks[0]?.level, 1);
    const paragraph = blocks.find((block) => block.kind === 'paragraph');
    assert.equal(paragraph?.kind, 'paragraph');
    const inline = paragraph.lines[0];
    assert.ok(inline.some((run) => run.bold && run.text === 'bold'));
    assert.ok(inline.some((run) => run.italic && run.text === 'italic'));
    assert.ok(inline.some((run) => run.code && run.text === 'code'));

    const listItems = blocks.filter((block) => block.marker);
    assert.deepEqual(
        listItems.map((item) => [item.marker, item.indent, item.lines[0]?.map((run) => run.text).join('')]),
        [
            ['•', 0, 'one'],
            ['•', 0, 'two'],
            ['•', 1, 'nested'],
        ],
    );
    assert.ok(blocks.some((block) => block.kind === 'paragraph' && block.quoteDepth === 1));
    assert.ok(blocks.some((block) => block.kind === 'code' && block.text === 'const x = 1;'));
    const table = blocks.find((block) => block.kind === 'table');
    assert.ok(table);
    assert.equal(table.rows.length, 2);
    assert.equal(table.rows[0].header, true);
    assert.equal(table.rows[0].cells[0][0].text, 'A');
});

test('markdown parser handles numbered lists from their start value', () => {
    const blocks = parseMarkdown('3. third\n4. fourth');
    assert.deepEqual(
        blocks.filter((block) => block.marker).map((item) => item.marker),
        ['3.', '4.'],
    );
});

test('unsafe and external markdown links stay plain text, internal links are tagged', () => {
    const unsafe = parseMarkdown('[click](javascript:alert(1))');
    const unsafeRuns = unsafe.flatMap((block) =>
        block.kind === 'paragraph' ? block.lines.flat() : [],
    );
    assert.equal(unsafeRuns.some((run) => run.link), false);
    assert.match(unsafeRuns.map((run) => run.text).join(''), /click/);

    const external = parseMarkdown('[click](https://example.com/page)');
    const externalRuns = external.flatMap((block) =>
        block.kind === 'paragraph' ? block.lines.flat() : [],
    );
    assert.equal(externalRuns.some((run) => run.link), false);
    assert.equal(externalRuns.map((run) => run.text).join(''), 'click');

    const safe = parseMarkdown('[Open activity](/modules/student/pages/activity-detail?id=7)');
    const safeRuns = safe.flatMap((block) =>
        block.kind === 'paragraph' ? block.lines.flat() : [],
    );
    assert.equal(safeRuns[0]?.link, '/modules/student/pages/activity-detail?id=7');
    assert.equal(safeRuns.map((run) => run.text).join(''), 'Open activity');
});

test('MarkdownBody renders safe Vue elements, escapes raw HTML and highlights mentions', async () => {
    const html = await render('modules/chat/components/markdown-body.vue', {
        content: [
            '# Heading',
            '',
            'Hello **bold** and *italic* with `code`.',
            '',
            '- one',
            '- two',
            '',
            '> quote',
            '',
            '[Open activity](/modules/student/pages/activity-detail?id=7)',
            '',
            'Hi @Lin and @assistant',
            '',
            '<img src=x onerror=alert(1)>',
        ].join('\n'),
        mentions: ['Lin'],
    });

    assert.match(html, /md-heading-1/);
    assert.match(html, /md-strong/);
    assert.match(html, /md-em/);
    assert.match(html, /md-code-inline/);
    assert.match(html, /md-marker/);
    assert.match(html, /md-quoted/);
    assert.match(html, /md-link/);
    assert.match(html, /md-link-arrow/);
    assert.match(html, /md-mention/);
    assert.match(html, /md-mention--agent/);
    assert.doesNotMatch(html, /<img/i);
    assert.match(html, /&lt;img/);
});
