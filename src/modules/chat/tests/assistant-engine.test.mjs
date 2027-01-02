import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load } = harness();
const engine = load('modules/chat/data/mock/assistant-engine.ts');
const seed = load('modules/chat/data/mock/seed.ts');

const now = new Date('2026-12-13T09:00:00+08:00');
const state = seed.createSeedState(now);
const activities = seed.DEMO_ACTIVITIES;
const groups = Object.values(state.groups);

function contextFor(groupId, overrides = {}) {
  return {
    group: overrides.group ?? state.groups[groupId],
    groups: overrides.groups ?? groups,
    activities,
    knowledge: overrides.knowledge ?? state.knowledge,
    openQuestions: overrides.openQuestions ?? state.openQuestions,
    askerName: overrides.askerName ?? 'Arjun',
    pendingQuestion: overrides.pendingQuestion,
  };
}

const codeSprint = contextFor('g-code-sprint');
const cess = contextFor('g-cess');
const finals = contextFor('g-finals');

test('activity questions are answered from the page, never invented', () => {
  const laptop = engine.decideAssistantReply('Do we need to bring a laptop?', codeSprint);
  assert.equal(laptop.outcome, 'answer');
  assert.match(laptop.body, /Python 3/);
  assert.equal(laptop.sources[0].label, 'From Code Sprint 2026');
  assert.equal(laptop.sources[0].activityId, 101);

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

test('this group’s knowledge answers questions that are not on the page', () => {
  const reply = engine.decideAssistantReply('Can we submit in Java?', codeSprint);
  assert.equal(reply.outcome, 'answer');
  assert.equal(reply.body, 'Java is fine for the submission.');
  assert.match(reply.sources[0].label, /Chandra/);
  assert.equal(reply.sources[0].messageId, 'm-cs-15');
});

test('same-org knowledge from another group is cited without a room jump link', () => {
  const reply = engine.decideAssistantReply(
    'Can we submit Code Sprint in Java?',
    cess,
  );
  assert.equal(reply.outcome, 'answer');
  assert.equal(reply.body, 'Java is fine for the submission.');
  assert.match(reply.sources[0].label, /Chandra/);
  assert.match(reply.sources[0].label, /Code Sprint 2026/);
  assert.equal(
    reply.sources[0].messageId,
    undefined,
    'a cross-group source must not link into another room',
  );
});

test('another organization’s activity gets public details only', () => {
  const reply = engine.decideAssistantReply(
    'When does Debate Cup registration close?',
    codeSprint,
  );
  assert.equal(reply.outcome, 'public-only');
  assert.match(reply.body, /20 Dec/);
  assert.match(reply.body, /ask its organizers/);
  assert.doesNotMatch(reply.body, /smart casual/i);
});

test('a student’s own registration status is pointed at the activity bar', () => {
  const registered = engine.decideAssistantReply('Am I registered?', codeSprint);
  assert.equal(registered.outcome, 'personal-status');
  assert.match(registered.body, /activity bar/);
  assert.doesNotMatch(registered.body, /waitlist #/i);

  const waitlist = engine.decideAssistantReply('What’s my waitlist status?', codeSprint);
  assert.equal(waitlist.outcome, 'personal-status');
});

test('another student’s information is declined in place', () => {
  const reply = engine.decideAssistantReply(
    'What is Raam’s registration status?',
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

test('two leader statements in conflict become organizers-confirming', () => {
  const reply = engine.decideAssistantReply('Is the deadline Thursday or Friday?', codeSprint);
  assert.equal(reply.outcome, 'confirming');
  assert.match(reply.body, /confirming/);
  assert.ok(reply.sources.some((source) => source.messageId === 'm-cs-9'));
  assert.ok(reply.sources.some((source) => source.messageId === 'm-cs-10'));
});

test('a leader-vs-Core conflict becomes organizers-confirming', () => {
  const reply = engine.decideAssistantReply('Where are the finals?', finals);
  assert.equal(reply.outcome, 'confirming');
  assert.ok(reply.sources.some((source) => source.messageId === 'm-fin-3'));
});

test('a 2–3 activity group answers a short venue question in one reply', () => {
  const reply = engine.decideAssistantReply('What’s the venue?', cess);
  assert.equal(reply.outcome, 'answer');
  assert.match(reply.body, /Code Sprint 2026/);
  assert.match(reply.body, /Code Sprint Finals/);
  assert.match(reply.body, /Innovation Hall B201/);
  assert.equal(reply.sources.length, 2);
});

test('a short schedule question lists each covered activity', () => {
  const reply = engine.decideAssistantReply('What day is it?', cess);
  assert.equal(reply.outcome, 'answer');
  assert.match(reply.body, /18–20 Dec 2026/);
  assert.match(reply.body, /27 Dec 2026/);
});

test('a longer ambiguous question still asks which activity with natural chips', () => {
  const reply = engine.decideAssistantReply('When do we get certificates?', cess);
  assert.equal(reply.outcome, 'choose-activity');
  assert.equal(reply.suggestions.length, 2);
  assert.equal(reply.suggestions[0].label, 'Code Sprint 2026');
  assert.equal(reply.suggestions[0].message, 'Code Sprint 2026');
  assert.ok(!/About /.test(reply.suggestions[0].message));
  assert.equal(reply.pendingQuestion, 'When do we get certificates?');
});

test('a natural activity-name chip resolves the pending question', () => {
  const reply = engine.decideAssistantReply('Code Sprint 2026', {
    ...cess,
    pendingQuestion: 'When do we get certificates?',
  });
  assert.equal(reply.outcome, 'undecided');
  assert.match(reply.sources[0].label, /Code Sprint 2026/);
});

test('more than three activities always asks which activity', () => {
  const wide = {
    ...cess,
    group: { ...state.groups['g-cess'], activityIds: [101, 102, 103, 104] },
  };
  const reply = engine.decideAssistantReply('What’s the venue?', wide);
  assert.equal(reply.outcome, 'choose-activity');
});

test('an @assistant or @Maya question is handled even in a mention-only social group', () => {
  const reply = engine.decideAssistantReply(
    '@assistant what can you do?',
    contextFor('g-tech'),
  );
  assert.equal(reply.outcome, 'answer');
  assert.match(reply.body, /doesn’t cover an activity/);

  const mayaReply = engine.decideAssistantReply(
    '@Maya what can you do?',
    contextFor('g-tech'),
  );
  assert.equal(mayaReply.outcome, 'answer');
  assert.equal(engine.isAssistantMentioned('@MAYA hello'), true);
  assert.equal(engine.isAssistantMentioned('@assistant hello'), true);
  assert.equal(engine.isAssistantMentioned('@Vishnu hello'), false);
});

test('mention-only groups stay silent on unmentioned messages', () => {
  assert.equal(
    engine.decideAssistantReply('Where is the standup?', contextFor('g-tech')),
    null,
  );
});

test('off mode stays silent even when mentioned', () => {
  const group = {
    ...state.groups['g-code-sprint'],
    assistant: { mode: 'off', pausedUntil: null },
  };
  assert.equal(
    engine.decideAssistantReply('@assistant do we need a laptop?', contextFor('g-code-sprint', { group })),
    null,
  );
});

test('a message aimed at a human peer is left alone', () => {
  assert.equal(
    engine.decideAssistantReply('@Vishnu are you coming?', codeSprint),
    null,
  );
});

test('an unlinked same-org activity is answered from its knowledge', () => {
  const reply = engine.decideAssistantReply(
    '@assistant Can we submit Code Sprint in Java?',
    contextFor('g-tech'),
  );
  assert.equal(reply.outcome, 'answer');
  assert.equal(reply.body, 'Java is fine for the submission.');
  assert.match(reply.sources[0].label, /Code Sprint 2026/);
});

test('leader chatter is not learned, but a direct reply to an escalation is', () => {
  assert.equal(engine.readLeaderStatement('ok', codeSprint, 'm-leader'), null);
  assert.equal(engine.readLeaderStatement('haha', codeSprint, 'm-leader'), null);
  const open = [
    ...state.openQuestions,
    {
      id: 'q-java',
      conversationId: 'g-code-sprint',
      questionMessageId: 'm-java',
      questionText: 'Can we submit in Java?',
      askerName: 'Arjun',
      kind: 'question',
      status: 'open',
      createdAt: now.toISOString(),
    },
  ];
  const context = { ...codeSprint, openQuestions: open };
  const reply = engine.readLeaderStatement('Yes', context, 'm-leader', 'm-java');
  assert.ok(reply);
  assert.deepEqual(reply.answersQuestionIds, ['q-java']);
  assert.equal(reply.topic, 'java');
});

test('a leader statement reports the conflict it settles, without a closed-loop reply', () => {
  const effect = engine.readLeaderStatement(
    'Let’s be clear: the submission deadline is Friday 23:59.',
    codeSprint,
    'm-friday',
  );
  assert.deepEqual(effect.resolvesConflictIds, ['q-deadline']);
  assert.equal(engine.closedLoopReply, undefined);
});
