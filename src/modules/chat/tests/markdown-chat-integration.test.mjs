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
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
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

test('assistant replies quote a non-adjacent question with the normal bubble quoted block', async () => {
    const question = baseMessage({
        id: 'm-q',
        senderId: 'u-1',
        senderName: 'Arjun',
        senderKind: 'human',
        text: 'Do we need to bring our own laptops with Python installed?',
    });
    const passedOn = baseMessage({
        id: 'm-pass',
        senderName: 'Maya',
        text: 'I’ve passed this to the organizers.',
        assistant: {
            outcome: 'passed-on',
            headline: 'Passed to the organizers',
            body: 'I’ve passed this to the organizers.',
            sources: [],
            suggestions: [],
            topic: 'lunch',
        },
    });

    const quoted = await render('modules/chat/components/assistant-reply.vue', {
        message: passedOn,
        replyTo: question,
        previousId: 'm-answer',
    });
    assert.match(quoted, /class="quoted"/);
    assert.match(quoted, /class="quoted-name"[^>]*>Arjun<\/text>/);
    assert.match(
        quoted,
        /class="quoted-text"[^>]*>Do we need to bring our own laptops with Python installed\?<\/text>/,
    );
    assert.doesNotMatch(quoted, /assistant-compact-quote|↳/);

    const adjacent = await render('modules/chat/components/assistant-reply.vue', {
        message: passedOn,
        replyTo: question,
        previousId: question.id,
    });
    assert.doesNotMatch(adjacent, /class="quoted"/);

    const recalled = await render('modules/chat/components/assistant-reply.vue', {
        message: passedOn,
        replyTo: { ...question, text: '' },
        previousId: 'm-answer',
    });
    assert.doesNotMatch(recalled, /class="quoted"/);
});

test('human message bubbles render markdown and preserve mention highlighting', async () => {
    const html = await render('modules/chat/components/message-bubble.vue', {
        message: baseMessage({
            senderId: 'u-1',
            senderName: 'Shiva',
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

test('assistant replies and personal assistant turns render markdown with message text fallback', async () => {
    const compactHtml = await render('modules/chat/components/assistant-reply.vue', {
        message: baseMessage({
            senderName: 'Maya',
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
    assert.match(compactHtml, /class="message-card message-card--other"/);
    assert.match(compactHtml, /md-strong/);
    assert.match(compactHtml, /Passed/);
    assert.doesNotMatch(compactHtml, /assistant-label|assistant-row--compact/);

    const replyHtml = await render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
        {
            message: baseMessage({
                text: '- **fallback reply**',
                personalAssistant: {
                    kind: 'reply',
                    headline: 'Reply',
                    body: '',
                    suggestions: [],
                },
            }),
        },
    );
    assert.match(replyHtml, /md-strong/);
    assert.match(replyHtml, /md-marker/);
    assert.doesNotMatch(replyHtml, /assistant-card/);

    const reportHtml = await render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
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
    assert.doesNotMatch(reportHtml, /assistant-card/);

    const proposalHtml = await render(
        'modules/chat/components/personal-assistant/personal-assistant-turn.vue',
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
    assert.doesNotMatch(proposalHtml, /assistant-card/);
});

test('external markdown links stay non-clickable in message bubbles', async () => {
    const html = await render('modules/chat/components/message-bubble.vue', {
        message: baseMessage({
            senderId: 'u-1',
            senderName: 'Shiva',
            senderKind: 'human',
            text: '[site](https://example.com/modules/chat/pages/room)',
        }),
        mine: false,
    });
    assert.doesNotMatch(html, /md-link/);
    assert.match(html, /site/);
});
