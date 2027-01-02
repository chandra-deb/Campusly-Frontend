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

test('the seeded inbox has groups, DMs, modes, unread counts and leader attention', async () => {
  const repo = makeRepo();
  const conversations = await repo.listConversations();
  assert.ok(conversations.length >= 6);
  const codeSprint = conversations.find((item) => item.id === 'g-code-sprint');
  assert.equal(codeSprint.kind, 'group');
  assert.equal(codeSprint.assistantMode, 'auto');
  assert.ok(codeSprint.unreadCount > 0);
  assert.equal(codeSprint.openQuestionCount, 0, 'students never see the leader queue');

  const finals = conversations.find((item) => item.id === 'g-finals');
  assert.ok(finals, 'the finals group exists');
  assert.equal(finals.activityTitles[0], 'Code Sprint Finals');

  const tech = conversations.find((item) => item.id === 'g-tech');
  assert.equal(tech.assistantMode, 'mention_only');
  assert.deepEqual(tech.activityTitles, []);
  assert.ok(conversations.some((item) => item.kind === 'direct'));
});

test('seeded group assistant appears as Maya and unmentioned passed-on replies are not in the timeline', async () => {
  const repo = makeRepo();
  const room = await repo.getRoom('g-code-sprint');
  const agentMessages = room.messages.filter((item) => item.senderKind === 'agent');
  assert.ok(agentMessages.length > 0);
  assert.ok(agentMessages.every((item) => item.senderName === 'Maya'));
  assert.equal(
    agentMessages.some((item) => item.assistant?.outcome === 'passed-on'),
    false,
  );
  const intro = room.messages.find((item) => item.id === 'm-cs-0');
  assert.match(intro.text, /@Maya/);
  assert.equal(
    room.messages.some((item) => item.id === 'm-cs-13' || item.id === 'm-cs-20'),
    false,
  );
  await repo.setViewerRole('leader');
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.ok(detail.openQuestions.some((item) => item.questionMessageId === 'm-cs-12'));
  assert.ok(detail.openQuestions.some((item) => item.questionMessageId === 'm-cs-18'));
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
  assert.equal(reply.assistant.sources[0].activityId, 101);
});

test('the room shows the viewer’s own private activity status', async () => {
  const repo = makeRepo();
  const room = await repo.getRoom('g-code-sprint');
  assert.equal(room.activities[0].title, 'Code Sprint 2026');
  const status = room.viewerStatuses.find((item) => item.activityId === 101);
  assert.equal(status.label, 'Registered');
  assert.match(status.detail, /registration is confirmed/);

  await repo.setViewerRole('leader');
  const leaderRoom = await repo.getRoom('g-code-sprint');
  assert.equal(
    leaderRoom.viewerStatuses.find((item) => item.activityId === 101).kind,
    'checked-in',
  );
});

test('asking about your own registration is answered with a pointer, not your data', async () => {
  const repo = makeRepo();
  const { reply } = await ask(repo, 'g-code-sprint', 'Am I registered?');
  assert.equal(reply.assistant.outcome, 'personal-status');
  assert.match(reply.text, /activity bar/);
  assert.doesNotMatch(reply.text, /waitlist #/i);
});

test('a 2–3 activity group answers a short venue question in one reply', async () => {
  const repo = makeRepo();
  const { reply } = await ask(repo, 'g-cess', 'What’s the venue?');
  assert.equal(reply.assistant.outcome, 'answer');
  assert.match(reply.text, /Code Sprint 2026/);
  assert.match(reply.text, /Code Sprint Finals/);
  assert.equal(reply.assistant.sources.length, 2);
});

test('same-org knowledge is reused without a broken cross-room jump link', async () => {
  const repo = makeRepo();
  const { reply } = await ask(repo, 'g-cess', 'Can we submit Code Sprint in Java?');
  assert.equal(reply.assistant.outcome, 'answer');
  assert.match(reply.text, /Java is fine/);
  const source = reply.assistant.sources[0];
  assert.match(source.label, /Code Sprint 2026/);
  assert.equal(source.messageId, undefined);
});

test('a natural activity chip resolves the multi-activity question', async () => {
  const repo = makeRepo();
  const first = await ask(repo, 'g-cess', 'When do we get certificates?');
  assert.equal(first.reply.assistant.outcome, 'choose-activity');
  assert.equal(first.reply.assistant.suggestions[0].message, 'Code Sprint 2026');

  const chosen = await ask(repo, 'g-cess', 'Code Sprint 2026');
  assert.equal(chosen.reply.assistant.outcome, 'undecided');
  assert.match(chosen.reply.text, /Not decided yet/);
  assert.match(chosen.reply.assistant.sources[0].label, /Code Sprint 2026/);
});

test('an unanswered unmentioned question is passed on silently, asked again, then answered without a bot echo', async () => {
  const repo = makeRepo();
  const first = await ask(repo, 'g-code-sprint', 'Is there a dress code?');
  assert.equal(first.reply, undefined, 'unmentioned passed-on stays silent in chat');
  const roomAfterFirst = await repo.getRoom('g-code-sprint');
  assert.equal(
    roomAfterFirst.messages.some((item) => item.replyToId === first.message.id),
    false,
    'no passed-on bot message appears in chat',
  );

  await repo.setViewerRole('leader');
  let detail = await repo.getGroupDetail('g-code-sprint');
  const open = detail.openQuestions.find((item) => item.questionMessageId === first.message.id);
  assert.ok(open, 'the question is escalated to the organizer queue');
  assert.equal(detail.conflicts.some((item) => item.questionMessageId === first.message.id), false);

  const notifications = await repo.listLeaderNotifications();
  assert.ok(
    notifications.some(
      (item) => item.conversationId === 'g-code-sprint' && item.text.includes('dress code'),
    ),
  );

  await repo.setViewerRole('student');
  const second = await ask(repo, 'g-code-sprint', 'Is there a dress code?');
  assert.equal(second.reply, undefined, 'unmentioned already-escalated also stays silent');

  await repo.setViewerRole('leader');
  detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    detail.openQuestions.filter((item) => item.questionText.includes('dress code')).length,
    1,
    'asking twice must not create a second escalation',
  );

  await repo.setViewerRole('student');
  const mentioned = await ask(repo, 'g-code-sprint', '@Maya Is there a dress code?');
  assert.ok(mentioned.reply);
  assert.equal(mentioned.reply.assistant.outcome, 'already-escalated');
  assert.equal(mentioned.reply.senderName, 'Maya');

  await repo.setViewerRole('leader');
  const before = (await repo.getRoom('g-code-sprint')).messages.length;
  const answer = await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'The dress code is smart casual.',
  });
  await repo.settle();
  const after = await repo.getRoom('g-code-sprint');
  assert.equal(after.messages.length, before + 1, 'no extra “Answered by …” bot message');
  assert.equal(
    after.messages.some((item) => item.assistant?.outcome === 'closed-loop'),
    false,
  );

  const resolved = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    resolved.openQuestions.some((item) => item.questionMessageId === first.message.id),
    false,
  );
  assert.equal(
    resolved.knowledge.find((item) => item.topic === 'dress')?.status,
    'answer',
  );
  assert.equal(
    resolved.knowledge.find((item) => item.topic === 'dress')?.sourceMessageId,
    answer.id,
  );

  await repo.setViewerRole('student');
  const later = await ask(repo, 'g-code-sprint', 'What should I wear?');
  assert.equal(later.reply.assistant.outcome, 'answer');
  assert.match(later.reply.text, /smart casual/i);
});

test('an @Maya question shows passed-on in chat while @assistant reuses the queued escalation', async () => {
  const repo = makeRepo();
  const first = await ask(repo, 'g-code-sprint', '@Maya Is there a dress code?');
  assert.ok(first.reply, 'mentioned passed-on is visible in chat');
  assert.equal(first.reply.assistant.outcome, 'passed-on');
  assert.equal(first.reply.senderName, 'Maya');

  const second = await ask(repo, 'g-code-sprint', '@assistant Is there a dress code?');
  assert.ok(second.reply, 'mentioned already-escalated is visible in chat');
  assert.equal(second.reply.assistant.outcome, 'already-escalated');
  assert.equal(second.reply.senderName, 'Maya');

  await repo.setViewerRole('leader');
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    detail.openQuestions.filter((item) => item.questionText.includes('dress code')).length,
    1,
    'both mentions share one escalation',
  );
});

test('a leader reply closes the question with no extra assistant message', async () => {
  const repo = makeRepo();
  const first = await ask(repo, 'g-code-sprint', 'Is there a dress code?');
  await repo.setViewerRole('leader');
  const before = await repo.getRoom('g-code-sprint');
  await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'The dress code is smart casual.',
    replyToId: first.message.id,
  });
  await repo.settle();

  const room = await repo.getRoom('g-code-sprint');
  assert.equal(room.messages.length, before.messages.length + 1);
  assert.equal(
    room.messages.filter((item) => item.senderKind === 'agent').length,
    before.messages.filter((item) => item.senderKind === 'agent').length,
    'no extra assistant message',
  );
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    detail.openQuestions.some((item) => item.questionMessageId === first.message.id),
    false,
  );
  assert.ok(detail.knowledge.some((item) => item.topic === 'dress'));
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
  assert.equal(
    room.messages.some(
      (item) => item.assistant?.outcome === 'closed-loop' && item.replyToId === 'm-cs-5',
    ),
    false,
  );

  await repo.setViewerRole('student');
  const later = await ask(repo, 'g-code-sprint', 'When do certificates come?');
  assert.equal(later.reply.assistant.outcome, 'answer');
  assert.match(later.reply.text, /Friday at B201/);
});

test('leader chatter is not learned', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.sendMessage({ conversationId: 'g-code-sprint', text: 'ok' });
  await repo.sendMessage({ conversationId: 'g-code-sprint', text: 'thanks!' });
  await repo.settle();
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    detail.knowledge.some((item) => item.statement === 'ok' || item.statement === 'thanks!'),
    false,
  );
});

test('a leader statement that disagrees with the activity page opens a Core conflict', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.sendMessage({
    conversationId: 'g-finals',
    text: 'The finals schedule starts at 9 AM.',
  });
  await repo.settle();

  const detail = await repo.getGroupDetail('g-finals');
  const conflict = detail.conflicts.find(
    (item) => item.conflictDetails?.topic === 'schedule',
  );
  assert.ok(conflict, 'a schedule conflict is created');
  assert.equal(conflict.conflictDetails.kind, 'leader-vs-core');
  assert.equal(conflict.conflictDetails.coreValue, '27 Dec 2026');
  assert.equal(
    detail.knowledge.some((item) => item.topic === 'schedule'),
    false,
    'disputed Core facts never become clean knowledge',
  );

  await repo.resetDemoData();
});

test('two leaders disagreeing on a leader-owned topic opens a leader-vs-leader conflict', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('president');
  await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'Java is not allowed at all.',
  });
  await repo.settle();

  const detail = await repo.getGroupDetail('g-code-sprint');
  const conflict = detail.conflicts.find(
    (item) => item.conflictDetails?.topic === 'java',
  );
  assert.ok(conflict);
  assert.equal(conflict.conflictDetails.kind, 'leader-vs-leader');
  assert.equal(conflict.conflictDetails.options.length, 2);
  assert.equal(
    detail.knowledge.some((item) => item.topic === 'java'),
    false,
    'conflicted knowledge is removed from the clean list',
  );

  await repo.setViewerRole('student');
  const reply = await ask(repo, 'g-code-sprint', 'Can we submit in Java?');
  assert.equal(reply.reply.assistant.outcome, 'confirming');
});

test('one-tap leader-vs-leader resolution saves the winning answer and returns a suggestion', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const result = await repo.resolveConflict('g-code-sprint', 'q-deadline', {
    action: 'choose_item',
    winningItemId: 'lin',
  });
  assert.equal(result.conflictId, 'q-deadline');
  assert.match(result.clarificationSuggestion, /Friday 23:59/);
  assert.deepEqual(result.unchangedForeignItemIds, []);
  assert.deepEqual(result.closedRelatedConflictIds, []);

  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(detail.conflicts.some((item) => item.id === 'q-deadline'), false);
  const item = detail.knowledge.find((entry) => entry.topic === 'deadline');
  assert.ok(item);
  assert.match(item.statement, /Friday 23:59/);
  assert.equal(item.sourceMessageId, 'm-cs-10');

  await repo.setViewerRole('student');
  const reply = await ask(repo, 'g-code-sprint', 'Is the deadline Thursday or Friday?');
  assert.equal(reply.reply.assistant.outcome, 'answer');
  assert.match(reply.reply.text, /Friday 23:59/);
});

test('resolving a conflict returns an editable suggestion and never auto-posts to chat', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const before = await repo.getRoom('g-code-sprint');
  const optionText = 'The submission deadline is Friday 23:59, per the activity page.';
  const beforeCount = before.messages.filter((item) => item.text === optionText).length;
  const result = await repo.resolveConflict('g-code-sprint', 'q-deadline', {
    action: 'choose_item',
    winningItemId: 'lin',
  });
  assert.equal(
    result.clarificationSuggestion,
    'Quick update on deadline: The submission deadline is Friday 23:59, per the activity page.',
  );
  const after = await repo.getRoom('g-code-sprint');
  assert.equal(after.messages.length, before.messages.length, 'resolve must not send a chat message');
  assert.equal(
    after.messages.filter((item) => item.text === optionText).length,
    beforeCount,
    'resolve must not duplicate the winning option into chat',
  );
  const detail = await repo.getGroupDetail('g-code-sprint');
  const item = detail.knowledge.find((entry) => entry.topic === 'deadline');
  assert.equal(item.sourceMessageId, 'm-cs-10');
});

test('one-tap leader-vs-Core resolution keeps the activity page authoritative', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const result = await repo.resolveConflict('g-finals', 'q-fin-venue', {
    action: 'confirm_core',
  });
  assert.equal(result.conflictId, 'q-fin-venue');
  assert.match(result.clarificationSuggestion, /Innovation Hall B201/);
  const detail = await repo.getGroupDetail('g-finals');
  assert.equal(detail.conflicts.some((item) => item.id === 'q-fin-venue'), false);
  assert.equal(
    detail.knowledge.some((item) => item.topic === 'venue'),
    false,
    'Core facts are never copied into knowledge',
  );

  await repo.setViewerRole('student');
  const reply = await ask(repo, 'g-finals', 'Where are the finals?');
  assert.equal(reply.reply.assistant.outcome, 'answer');
  assert.match(reply.reply.text, /Innovation Hall B201/);
});

test('recalling a leader message retracts knowledge and open questions derived from it', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const message = await repo.sendMessage({
    conversationId: 'g-code-sprint',
    text: 'Lunch is provided every day.',
  });
  await repo.settle();
  const learned = await repo.getRoom('g-code-sprint');
  assert.ok(
    learned.knowledge.some((item) => item.sourceMessageId === message.id),
    'the leader statement is learned',
  );

  await repo.recallMessage('g-code-sprint', message.id);
  const afterRecall = await repo.getRoom('g-code-sprint');
  assert.equal(
    afterRecall.knowledge.some((item) => item.sourceMessageId === message.id),
    false,
    'recalled knowledge is retracted from the room',
  );
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(
    detail.knowledge.some((item) => item.sourceMessageId === message.id),
    false,
    'recalled knowledge is retracted from the leader panel',
  );
});

test('recalling a message that opened a conflict closes that conflict', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const message = await repo.sendMessage({
    conversationId: 'g-finals',
    text: 'The finals schedule starts at 9 AM.',
  });
  await repo.settle();
  let detail = await repo.getGroupDetail('g-finals');
  assert.ok(detail.conflicts.some((item) => item.questionMessageId === message.id));

  await repo.recallMessage('g-finals', message.id);
  detail = await repo.getGroupDetail('g-finals');
  assert.equal(
    detail.conflicts.some((item) => item.questionMessageId === message.id),
    false,
    'the retracted conflict leaves the leader panel',
  );
});

test('leaders can add, edit and remove clean knowledge', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.addKnowledge('g-code-sprint', {
    topic: 'food',
    statement: 'Lunch is provided on all three days.',
    status: 'answer',
    activityId: 101,
  });
  let detail = await repo.getGroupDetail('g-code-sprint');
  const added = detail.knowledge.find((item) => item.statement.includes('Lunch is provided'));
  assert.ok(added);
  assert.equal(added.topic, 'food');
  assert.equal(added.status, 'answer');
  assert.equal(added.authorId, 'u-chandra');
  assert.equal(added.sourceKind, 'manual');
  assert.equal(added.activityId, 101);

  await repo.updateKnowledge('g-code-sprint', added.id, {
    topic: 'food',
    statement: 'Lunch is provided; bring your own water.',
    status: 'pending',
    activityId: null,
  });
  detail = await repo.getGroupDetail('g-code-sprint');
  const edited = detail.knowledge.find((item) => item.id === added.id);
  assert.equal(edited.status, 'pending');
  assert.equal(edited.topic, 'food');
  assert.equal(edited.activityId, undefined);
  assert.equal(edited.sourceKind, 'manual');
  assert.match(edited.statement, /bring your own water/);

  await repo.removeKnowledge('g-code-sprint', added.id);
  detail = await repo.getGroupDetail('g-code-sprint');
  assert.equal(detail.knowledge.some((item) => item.id === added.id), false);
});

test('only leaders see the room’s knowledge for inline Undo', async () => {
  const repo = makeRepo();
  const studentRoom = await repo.getRoom('g-code-sprint');
  assert.deepEqual(studentRoom.knowledge, []);

  await repo.setViewerRole('leader');
  const leaderRoom = await repo.getRoom('g-code-sprint');
  assert.ok(leaderRoom.knowledge.some((item) => item.sourceMessageId === 'm-cs-15'));
  const assistant = await repo.refreshRoomAssistant('g-code-sprint');
  assert.equal(assistant.assistantMode, 'auto');
  assert.ok(assistant.knowledge.some((item) => item.sourceMessageId === 'm-cs-15'));
  await repo.updateAssistantSettings('g-code-sprint', { mode: 'mention_only' });
  const updated = await repo.refreshRoomAssistant('g-code-sprint');
  assert.equal(updated.assistantMode, 'mention_only');
});

test('mention-only and auto modes gate replies, and off silences everything', async () => {
  const repo = makeRepo();
  const techSilent = await ask(repo, 'g-tech', 'Where is the standup?');
  assert.equal(techSilent.reply, undefined);
  const techMention = await ask(repo, 'g-tech', '@assistant what can you do?');
  assert.equal(techMention.reply.assistant.outcome, 'answer');

  await repo.setViewerRole('leader');
  await repo.updateAssistantSettings('g-code-sprint', { mode: 'mention_only' });
  await repo.setViewerRole('student');
  const plain = await ask(repo, 'g-code-sprint', 'Do we need a laptop?');
  assert.equal(plain.reply, undefined);
  const mentioned = await ask(repo, 'g-code-sprint', '@assistant Do we need a laptop?');
  assert.equal(mentioned.reply.assistant.outcome, 'answer');

  await repo.setViewerRole('leader');
  await repo.updateAssistantSettings('g-code-sprint', { mode: 'off' });
  await repo.setViewerRole('student');
  const off = await ask(repo, 'g-code-sprint', '@assistant Do we need a laptop?');
  assert.equal(off.reply, undefined);
});

test('a message aimed at a human peer gets no assistant reply', async () => {
  const repo = makeRepo();
  const { reply } = await ask(repo, 'g-code-sprint', '@Vishnu are you coming?');
  assert.equal(reply, undefined);
});

test('Draft reply returns the text and the source it used', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const draft = await repo.draftReply('dm-chandra-ayesha', 'm-dm-ca-1');
  assert.match(draft.text, /don’t need to register again/);
  assert.match(draft.text, /27 Dec/);
  assert.equal(draft.sourceLabel, 'Code Sprint Finals');

  await repo.setViewerRole('student');
  await assert.rejects(
    () => repo.draftReply('dm-chandra-ayesha', 'm-dm-ca-1'),
    /leaders/,
  );
});

test('a leader can list the groups they lead for one-tap knowledge saving', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  const led = await repo.listLedGroups();
  const ids = led.map((group) => group.id).sort();
  assert.deepEqual(ids, ['g-cess', 'g-code-sprint', 'g-finals', 'g-tech']);

  await repo.setViewerRole('student');
  assert.deepEqual(await repo.listLedGroups(), []);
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

test('mock repository enables the assistant on an existing group with mode and org guard', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.enableAssistant('g-tech', { activityIds: [101], mode: 'mention_only' });
  let detail = await repo.getGroupDetail('g-tech');
  assert.equal(detail.group.assistantEnabled, true);
  assert.deepEqual(detail.group.activityIds, [101]);
  assert.equal(detail.group.assistant.mode, 'mention_only');

  await repo.setViewerRole('president');
  await assert.rejects(
    () => repo.enableAssistant('g-code-sprint', { activityIds: [101, 103] }),
    /same organization/,
  );
  const unchanged = await repo.getGroupDetail('g-code-sprint');
  assert.equal(unchanged.group.activityIds.includes(103), false);

  await repo.setViewerRole('leader');
  const created = await repo.createGroup({
    name: 'Casual Chat',
    description: '',
    activityIds: [],
  });
  const before = await repo.getGroupDetail(created.id);
  assert.equal(before.group.assistantEnabled, false);
  await repo.enableAssistant(created.id, { activityIds: [101] });
  const after = await repo.getGroupDetail(created.id);
  assert.equal(after.group.assistantEnabled, true);
  assert.deepEqual(after.group.activityIds, [101]);
});

test('creating a group makes the creator a leader and the invite link joins it', async () => {
  const repo = makeRepo();
  const created = await repo.createGroup({
    name: 'Study Circle',
    description: 'A quiet place to prepare.',
    activityIds: [],
  });
  assert.equal(created.isLeader, true);
  assert.equal(created.assistantMode, 'mention_only');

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
  assert.equal(preview.assistantMode, 'mention_only');

  const joined = await repo.joinGroup(token);
  assert.equal(joined.id, created.id);
  conversations = await repo.listConversations();
  assert.ok(conversations.some((item) => item.id === created.id));
});

test('Resetting the demo restores the seeded state and modes', async () => {
  const repo = makeRepo();
  await ask(repo, 'g-code-sprint', 'Can we submit in Java?');
  await repo.setViewerRole('leader');
  await repo.updateAssistantSettings('g-code-sprint', { mode: 'off' });
  await repo.addKnowledge('g-code-sprint', {
    statement: 'A temporary answer that should disappear.',
    status: 'answer',
  });
  await repo.resolveConflict('g-code-sprint', 'q-deadline', {
    action: 'choose_item',
    winningItemId: 'lin',
  });
  await repo.resetDemoData();
  const conversations = await repo.listConversations();
  const codeSprint = conversations.find((item) => item.id === 'g-code-sprint');
  assert.equal(codeSprint.assistantMode, 'auto');
  assert.equal(codeSprint.isLeader, true);
  const room = await repo.getRoom('g-code-sprint');
  assert.equal(room.messages.some((item) => item.text.includes('Java is fine for the submission.')), true);
  assert.equal(
    room.messages.some((item) => item.text.includes('A temporary answer')),
    false,
  );
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.ok(detail.conflicts.some((item) => item.id === 'q-deadline'));
});

test('saving a General answer in mock mode omits the linked activity', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.addKnowledge('g-code-sprint', {
    topic: 'general',
    statement: 'This answer applies to the whole group.',
    status: 'answer',
    activityId: null,
  });
  const detail = await repo.getGroupDetail('g-code-sprint');
  const general = detail.knowledge.find(
    (item) => item.statement === 'This answer applies to the whole group.',
  );
  assert.ok(general);
  assert.equal(general.activityId, undefined);
});

test('students never receive the leader panel data', async () => {
  const repo = makeRepo();
  const detail = await repo.getGroupDetail('g-code-sprint');
  assert.deepEqual(detail.knowledge, []);
  assert.deepEqual(detail.openQuestions, []);
  assert.deepEqual(detail.conflicts, []);

  await repo.setViewerRole('leader');
  const leaderDetail = await repo.getGroupDetail('g-code-sprint');
  assert.ok(leaderDetail.knowledge.length > 0);
  assert.ok(leaderDetail.conflicts.length > 0);
});

test('a live Core fact beats stored knowledge on the same topic', async () => {
  const repo = makeRepo();
  await repo.setViewerRole('leader');
  await repo.addKnowledge('g-code-sprint', {
    statement: 'The venue is the old library.',
    status: 'answer',
    activityId: 101,
  });
  await repo.setViewerRole('student');
  const { reply } = await ask(repo, 'g-code-sprint', 'Where is Code Sprint?');
  assert.equal(reply.assistant.outcome, 'answer');
  assert.match(reply.text, /Innovation Hall B201/);
  assert.doesNotMatch(reply.text, /old library/);
});
