import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load } = harness();
const { MockChatRepository } = load('modules/chat/data/mock/chat.mock.ts');

const NOW = '2026-12-13T09:00:00+08:00';

function makeRepo() {
  return new MockChatRepository({
    now: () => new Date(NOW),
    assistantDelayMs: 0,
    persist: false,
  });
}

async function ask(repo, conversationId, text) {
  const message = await repo.sendMessage({ conversationId, text });
  await repo.settle();
  const room = await repo.getRoom(conversationId);
  return {
    message,
    room,
    reply: room.messages.find(
      (item) => item.replyToId === message.id && item.senderKind === 'agent',
    ),
  };
}

test('the seeded inbox has groups, DMs, unread counts and an assistant indicator', async () => {
  const repo = makeRepo();
  const conversations = await repo.listConversations();
  assert.ok(conversations.length >= 5);
  const codeSprint = conversations.find((item) => item.id === 'g-code-sprint');
  assert.equal(codeSprint.kind, 'group');
  assert.equal(codeSprint.assistantEnabled, true);
  assert.ok(codeSprint.unreadCount > 0);
  assert.ok(conversations.some((item) => item.kind === 'direct'));
});

test('opening a room marks it read', async () => {
  const repo = makeRepo();
  await repo.getRoom('g-code-sprint');
  await repo.markRead('g-code-sprint');
  const conversations = await repo.listConversations();
  assert.equal(conversations.find((item) => item.id === 'g-code-sprint').unreadCount, 0);
});

test('a laptop question is answered from the activity page after the scripted delay', async () => {
  const repo = makeRepo();
  const { reply } = await ask(repo, 'g-code-sprint', 'Do we need to bring a laptop?');
  assert.ok(reply);
  assert.equal(reply.assistant.outcome, 'answer');
  assert.match(reply.text, /Python 3/);
});

test('Java is passed on, asked again, then answered by a leader and reused', async () => {
  const repo = makeRepo();
  const first = await ask(repo, 'g-code-sprint', 'Can we submit in Java?');
  assert.equal(first.reply.assistant.outcome, 'passed-on');

  let detail = await repo.getGroupDetail('g-code-sprint');
  const open = detail.openQuestions.find((item) => item.questionMessageId === first.message.id);
  assert.ok(open, 'the question is escalated');

  await repo.setViewerRole('leader');
  const notifications = await repo.listLeaderNotifications();
  assert.ok(
    notifications.some(
      (item) =>
        item.conversationId === 'g-code-sprint' &&
        item.text.includes('Java'),
    ),
  );

  await repo.setViewerRole('student');
  const second = await ask(repo, 'g-code-sprint', 'Can we submit in Java?');
  assert.equal(second.reply.assistant.outcome, 'already-escalated');

  detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    detail.openQuestions.filter((item) => item.questionText.includes('Java')).length,
    1,
    'asking twice must not create a second escalation',
  );

  await repo.setViewerRole('leader');
  const answer = await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'Java is fine',
  });
  await repo.settle();

  const afterAnswer = await repo.getRoom('g-code-sprint');
  const loop = afterAnswer.messages.find(
    (item) =>
      item.assistant?.outcome === 'closed-loop' &&
      item.replyToId === first.message.id,
  );
  assert.ok(loop, 'the assistant closes the loop on the original question');

  const resolved = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    resolved.openQuestions.some((item) => item.questionMessageId === first.message.id),
    false,
  );
  assert.equal(
    resolved.knowledge.find((item) => item.topic === 'java')?.status,
    'answer',
  );
  assert.ok(
    resolved.knowledge.some(
      (item) => item.topic === 'java' && item.sourceMessageId === answer.id,
    ),
  );

  await repo.setViewerRole('student');
  const later = await ask(repo, 'g-code-sprint', 'Can I use Java for the submission?');
  assert.equal(later.reply.assistant.outcome, 'answer');
  assert.match(later.reply.text, /Java is fine/);
});

test('a leader replying directly closes the question with no extra assistant message', async () => {
  const repo = makeRepo();
  const first = await ask(repo, 'g-code-sprint', 'Can we submit in Java?');
  await repo.setViewerRole('leader');
  await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'Java is fine.',
    replyToId: first.message.id,
  });
  await repo.settle();

  const room = await repo.getRoom('g-code-sprint');
  assert.equal(
    room.messages.some(
      (item) =>
        item.assistant?.outcome === 'closed-loop' &&
        item.replyToId === first.message.id,
    ),
    false,
    'a direct reply does not need a closed-loop assistant message',
  );
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    detail.openQuestions.some((item) => item.questionMessageId === first.message.id),
    false,
  );
  assert.ok(detail.knowledge.some((item) => item.topic === 'java'));
});

test('a leader statement turns pending certificate knowledge into an answer', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'Certificates ready Friday at B201.',
  });
  await repo.settle();

  const detail = await repo.getGroupDetail('g-code-sprint');
  const certificate = detail.knowledge.find((item) => item.topic === 'certificate');
  assert.equal(certificate.status, 'answer');
  assert.match(certificate.statement, /B201/);

  const room = await repo.getRoom('g-code-sprint');
  assert.ok(
    room.messages.some(
      (item) =>
        item.assistant?.outcome === 'closed-loop' && item.replyToId === 'm-cs-5',
    ),
  );

  await repo.setViewerRole('student');
  const later = await ask(repo, 'g-code-sprint', 'When do certificates come?');
  assert.equal(later.reply.assistant.outcome, 'answer');
  assert.match(later.reply.text, /Friday at B201/);
});

test('Draft reply grounds a leader’s DM answer in the activity details', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const draft = await repo.draftReply('dm-chandra-ayesha', 'm-dm-ca-1');
  assert.match(draft, /don’t need to register again/);
  assert.match(draft, /27 Dec/);

  await repo.setViewerRole('student');
  await assert.rejects(
    () => repo.draftReply('dm-chandra-ayesha', 'm-dm-ca-1'),
    /leaders/,
  );
});

test('pausing the assistant silences replies without losing the group', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.updateAssistantSettings('g-code-sprint', { pauseMinutes: 60 });
  await repo.setViewerRole('student');

  const roomBefore = await repo.getRoom('g-code-sprint');
  const sent = await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'Do we need a laptop?',
  });
  await repo.settle();
  const roomAfter = await repo.getRoom('g-code-sprint');
  assert.equal(
    roomAfter.messages.some((item) => item.replyToId === sent.id),
    false,
  );
  assert.equal(roomAfter.conversation.assistantPaused, true);
  assert.equal(roomAfter.messages.length, roomBefore.messages.length + 1);

  await repo.setViewerRole('leader');
  await repo.updateAssistantSettings('g-code-sprint', { pausedUntil: null });
  await repo.setViewerRole('student');
  const resumed = await ask(repo, 'g-code-sprint', 'Do we need a laptop?');
  assert.equal(resumed.reply.assistant.outcome, 'answer');
});

test('only a leader with edit rights can link an activity', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await assert.rejects(
    () => repo.linkActivity('g-code-sprint', 103),
    /edit rights/,
  );

  await repo.setViewerRole('president');
  await repo.linkActivity('g-code-sprint', 103);
  let detail = await repo.getGroupDetail('g-code-sprint');
  assert.ok(detail.group.activityIds.includes(103));

  await repo.unlinkActivity('g-code-sprint', 103);
  detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(detail.group.activityIds.includes(103), false);

  await repo.setViewerRole('student');
  await assert.rejects(
    () => repo.linkActivity('g-code-sprint', 101),
    /leaders/,
  );
});

test('creating a group makes the creator a leader and the invite link joins it', async () => {
  const repo = makeRepo();
  const created = await repo.createGroup({
    name: 'Study Circle',
    description: 'A quiet place to prepare.',
    activityIds: [],
  });
  assert.equal(created.isLeader, true);

  const asStudent = await repo.getGroupDetail(created.id);
  assert.equal(asStudent.group.leaderIds.length, 1);
  const token = asStudent.group.inviteToken;

  await repo.setViewerRole('leader');
  let conversations = await repo.listConversations();
  assert.equal(
    conversations.some((item) => item.id === created.id),
    false,
    'another user does not see the group until joining',
  );
  const preview = await repo.getInvitePreview(token);
  assert.equal(preview.groupName, 'Study Circle');
  assert.equal(preview.conversationId, created.id);
  assert.equal(preview.alreadyMember, false);

  const joined = await repo.joinGroup(token);
  assert.equal(joined.id, created.id);
  conversations = await repo.listConversations();
  assert.ok(conversations.some((item) => item.id === created.id));
});

test('Resetting the demo restores the seeded state', async () => {
  const repo = makeRepo();
  await ask(repo, 'g-code-sprint', 'Can we submit in Java?');
  await repo.setViewerRole('leader');
  await repo.updateAssistantSettings('g-code-sprint', { enabled: false });
  await repo.resetDemoData();
  const conversations = await repo.listConversations();
  const codeSprint = conversations.find((item) => item.id === 'g-code-sprint');
  assert.equal(codeSprint.assistantEnabled, true);
  assert.equal(codeSprint.isLeader, true);
  const room = await repo.getRoom('g-code-sprint');
  assert.equal(room.messages.some((item) => item.text.includes('Java')), false);
});
