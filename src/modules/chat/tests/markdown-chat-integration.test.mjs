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

test('compact assistant replies and personal cards render markdown with message text fallback', async () => {
    const compactHtml = await render('modules/chat/components/assistant-reply.vue', {
        message: baseMessage({
            text: '**Passed** to organizers',
            assistant: {
                outcome: 'passed-on',
                headline: 'Passed on',
                body: '',
                sources: [],
                suggestions: [],
            },
        }),
    });
    assert.match(compactHtml, /assistant-row--compact/);
    assert.match(compactHtml, /md-strong/);
    assert.match(compactHtml, /Passed/);

    const replyHtml = await render('modules/chat/components/personal-assistant/personal-reply.vue', {
        message: baseMessage({
            text: '- **fallback reply**',
            personalAssistant: {
                kind: 'reply',
                headline: 'Reply',
                body: '',
                suggestions: [],
            },
        }),
    });
    assert.match(replyHtml, /md-strong/);
    assert.match(replyHtml, /md-marker/);

    const reportHtml = await render(
        'modules/chat/components/personal-assistant/personal-report-card.vue',
        {
            message: baseMessage({
                text: '**fallback report**',
                personalAssistant: {
                    kind: 'report',
                    headline: 'Report',
                    body: '',
                    reportType: 'attendance',
                    metrics: [],
                    suggestions: [],
                },
            }),
        },
    );
    assert.match(reportHtml, /md-strong/);
    assert.match(reportHtml, /fallback report/);

    const proposalHtml = await render(
        'modules/chat/components/personal-assistant/personal-proposal-card.vue',
        {
            message: baseMessage({
                text: '**fallback proposal**',
                personalAssistant: {
                    kind: 'proposal',
                    headline: 'Proposal',
                    body: '',
                    proposalId: 'p-1',
                    revision: 1,
                    proposalKind: 'create_activity_bundle',
                    summary: 'Summary',
                    suggestions: [],
                },
            }),
        },
    );
    assert.match(proposalHtml, /md-strong/);
    assert.match(proposalHtml, /fallback proposal/);
});

test('external markdown links stay non-clickable in message bubbles', async () => {
    const html = await render('modules/chat/components/message-bubble.vue', {
        message: baseMessage({
            senderId: 'u-1',
            senderName: 'Lin',
            senderKind: 'human',
            text: '[site](https://example.com/modules/chat/pages/room)',
        }),
        mine: false,
    });
    assert.doesNotMatch(html, /md-link/);
    assert.match(html, /site/);
});
