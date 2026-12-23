import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { render } = harness();

const NOW = '2026-12-23T10:00:00+08:00';

function baseMessage(overrides = {}) {
    return {
        id: 'm-1',
        conversationId: 'c-1',
        senderId: 'assistant',
        senderName: 'Assistant',
        senderKind: 'agent',
        text: '',
        createdAt: NOW,
        mentions: [],
        ...overrides,
    };
}

test('assistant replies render markdown bodies', async () => {
    const message = baseMessage({
        text: '**Heads up**',
        assistant: {
            outcome: 'answer',
            headline: 'Answer',
            body: '**Heads up** — [open details](/modules/student/pages/activity-detail?id=7)',
            sources: [],
            suggestions: [],
            topic: 'activity',
        },
    });
    const html = await render('modules/chat/components/assistant-reply.vue', { message });
    assert.match(html, /md-strong/);
    assert.match(html, /md-link/);
    assert.match(html, /md-link-arrow/);
    assert.match(html, /Heads up/);

    const personalPointer = {
        kind: 'reply',
        headline: 'Details',
        body: '- **one**\n- two',
        suggestions: [],
    };
    const personalHtml = await render(
        'modules/chat/components/personal-assistant/personal-reply.vue',
        {
            message: baseMessage({
                text: personalPointer.body,
                personalAssistant: personalPointer,
            }),
        },
    );
    assert.match(personalHtml, /md-strong/);
    assert.match(personalHtml, /md-marker/);
});

test('human message bubbles render markdown and preserve mention highlighting', async () => {
    const html = await render('modules/chat/components/message-bubble.vue', {
        message: baseMessage({
            senderId: 'u-1',
            senderName: 'Lin',
            senderKind: 'human',
            text: '**Hello** @Assistant and [details](/modules/chat/pages/room?conversationId=c-2)',
            mentions: [],
        }),
        mine: false,
    });
    assert.match(html, /md-strong/);
    assert.match(html, /md-mention/);
    assert.match(html, /md-link/);
    assert.match(html, /md-link-arrow/);
    assert.match(html, /md-mention--agent/);
});
