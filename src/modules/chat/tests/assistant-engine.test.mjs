import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load } = harness();
const engine = load('modules/chat/data/mock/assistant-engine.ts');
const seed = load('modules/chat/data/mock/seed.ts');

const now = new Date('2026-12-13T09:00:00+08:00');
const state = seed.createSeedState(now);
const activities = seed.DEMO_ACTIVITIES;

function contextFor(groupId, overrides = {}) {
  return {
    group: overrides.group ?? state.groups[groupId],
    activities,
    knowledge: overrides.knowledge ?? state.knowledge,
    openQuestions: overrides.openQuestions ?? state.openQuestions,
    askerName: overrides.askerName ?? 'Ayesha Rahman',
  };
}

const codeSprint = contextFor('g-code-sprint');

test('activity questions are answered from the page, never invented', () => {
  const laptop = engine.decideAssistantReply('Do we need to bring a laptop?', codeSprint);
  assert.equal(laptop.outcome, 'answer');
  assert.match(laptop.body, /Python 3/);
  assert.equal(laptop.sources[0].label, 'From the activity page');

  const venue = engine.decideAssistantReply('Where is Code Sprint?', codeSprint);
  assert.equal(venue.outcome, 'answer');
  assert.match(venue.body, /Innovation Hall B201/);
});

test('pending knowledge produces an honest not-decided reply', () => {
  const reply = engine.decideAssistantReply('When do we get certificates?', codeSprint);
  assert.equal(reply.outcome, 'undecided');
  assert.match(reply.body, /Not decided yet/);
  assert.match(reply.sources[0].label, /Chandra/);
});

test('an unanswered question is passed on once, then acknowledged as already open', () => {
  const first = engine.decideAssistantReply('Can we submit in Java?', codeSprint);
  assert.equal(first.outcome, 'passed-on');
  assert.equal(first.escalate.kind, 'question');

  const open = [
    ...state.openQuestions,
    {
      id: 'q-java',
      conversationId: 'g-code-sprint',
      questionMessageId: 'm-java',
      questionText: 'Can we submit in Java?',
      askerName: 'Ayesha Rahman',
      kind: 'question',
      status: 'open',
      createdAt: now.toISOString(),
    },
  ];
  const again = engine.decideAssistantReply(
    'Can we submit in Java?',
    contextFor('g-code-sprint', { openQuestions: open }),
  );
  assert.equal(again.outcome, 'already-escalated');
  assert.match(again.body, /organizers have it/);
});

test('conflicting leader statements become organizers-confirming', () => {
  const reply = engine.decideAssistantReply('Is the deadline Thursday or Friday?', codeSprint);
  assert.equal(reply.outcome, 'confirming');
  assert.match(reply.body, /confirming/);
});

test('a published activity the group does not cover gets public details only', () => {
  const reply = engine.decideAssistantReply(
    'When does Debate Cup registration close?',
    codeSprint,
  );
  assert.equal(reply.outcome, 'public-only');
  assert.match(reply.body, /20 Dec/);
  assert.match(reply.body, /ask its organizers/);
});

test('a multi-activity group asks which activity with quick replies', () => {
  const reply = engine.decideAssistantReply(
    'What’s the venue?',
    contextFor('g-cess'),
  );
  assert.equal(reply.outcome, 'choose-activity');
  assert.equal(reply.suggestions.length, 2);
  assert.equal(reply.suggestions[0].label, 'Code Sprint 2026');
  assert.match(reply.suggestions[0].message, /About Code Sprint 2026/);
});

test('another student’s information is declined in place', () => {
  const reply = engine.decideAssistantReply(
    'What is Rahim’s registration status?',
    codeSprint,
  );
  assert.equal(reply.outcome, 'decline');
  assert.match(reply.body, /can’t share that here/);
});

test('chatter and non-questions are ignored', () => {
  assert.equal(engine.decideAssistantReply('same', codeSprint), null);
  assert.equal(engine.decideAssistantReply('thanks!', codeSprint), null);
  assert.equal(engine.decideAssistantReply('🎉', codeSprint), null);
  assert.equal(engine.decideAssistantReply('The finals are going to be fun.', codeSprint), null);
});

test('an @assistant question is handled even in a social group', () => {
  const reply = engine.decideAssistantReply(
    '@assistant what can you do?',
    contextFor('g-tech'),
  );
  assert.equal(reply.outcome, 'answer');
  assert.match(reply.body, /doesn’t cover an activity/);
});

test('a leader statement closes the matching open question and teaches knowledge', () => {
  const context = contextFor('g-code-sprint', {
    openQuestions: [
      ...state.openQuestions,
      {
        id: 'q-java',
        conversationId: 'g-code-sprint',
        questionMessageId: 'm-java',
        questionText: 'Can we submit in Java?',
        askerName: 'Ayesha Rahman',
        kind: 'question',
        status: 'open',
        createdAt: now.toISOString(),
      },
    ],
  });
  const effect = engine.readLeaderStatement('Java is fine', context, 'm-leader', undefined);
  assert.equal(effect.topic, 'java');
  assert.deepEqual(effect.answersQuestionIds, ['q-java']);
  assert.equal(effect.statement, 'Java is fine');
});

test('a leader reply closes the question without a closed-loop assistant message', () => {
  const context = contextFor('g-code-sprint', {
    openQuestions: [
      ...state.openQuestions,
      {
        id: 'q-java',
        conversationId: 'g-code-sprint',
        questionMessageId: 'm-java',
        questionText: 'Can we submit in Java?',
        askerName: 'Ayesha Rahman',
        kind: 'question',
        status: 'open',
        createdAt: now.toISOString(),
      },
    ],
  });
  const effect = engine.readLeaderStatement(
    'Java is fine, use it.',
    context,
    'm-leader',
    'm-java',
  );
  assert.deepEqual(effect.answersQuestionIds, ['q-java']);
});

test('a short direct reply still closes the question', () => {
  const context = contextFor('g-code-sprint', {
    openQuestions: [
      ...state.openQuestions,
      {
        id: 'q-java',
        conversationId: 'g-code-sprint',
        questionMessageId: 'm-java',
        questionText: 'Can we submit in Java?',
        askerName: 'Ayesha Rahman',
        kind: 'question',
        status: 'open',
        createdAt: now.toISOString(),
      },
    ],
  });
  const effect = engine.readLeaderStatement('Yes', context, 'm-leader', 'm-java');
  assert.ok(effect);
  assert.deepEqual(effect.answersQuestionIds, ['q-java']);
  assert.equal(effect.topic, 'java');
});

test('the closed-loop reply points at the leader message', () => {
  const reply = engine.closedLoopReply('Chandra Deb', 'm-leader');
  assert.equal(reply.outcome, 'closed-loop');
  assert.equal(reply.body, 'Answered by Chandra ↓');
  assert.equal(reply.sources[0].messageId, 'm-leader');
});
