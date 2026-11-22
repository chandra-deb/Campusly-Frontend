import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('./discussion.models.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(() => { throw new Error('no deps'); }, module, module.exports);
const M = module.exports;

const UUID = '8b1f4e5a-2b7d-4a90-9f31-0d6e5b7c1a22';
const KEY = '3f1c6f0e-9a44-4d6a-8a15-2bb1a4f1f000';
const message = (overrides = {}) => ({
  id: UUID,
  room_id: UUID,
  sender_id: 7,
  president_post: false,
  client_message_id: KEY,
  sequence: 3,
  kind: 'text',
  body: 'hello',
  private_owner_id: null,
  reply_to_message_id: null,
  created_at: '2026-11-21T02:01:43+00:00',
  ...overrides,
});

test('mapChatMessage accepts timezone offsets and constructs only declared fields', () => {
  const mapped = M.mapChatMessage(message({ extra: 'ignored' }));
  assert.equal(mapped.createdAt, '2026-11-21T02:01:43+00:00');
  assert.equal(mapped.sequence, 3);
  assert.equal(mapped.roomId, UUID);
  assert.equal('extra' in mapped, false);
});

test('mapChatMessage maps an optional sender name and stays null when absent', () => {
  const named = M.mapChatMessage(message({ sender_name: 'Alice Student' }));
  assert.equal(named.senderName, 'Alice Student');
  assert.equal(M.mapChatMessage(message()).senderName, null);
  assert.equal(M.mapChatMessage(message({ sender_name: null })).senderName, null);
});

test('mapChatMessage fails closed on malformed payloads', () => {
  assert.throws(() => M.mapChatMessage({ ...message(), id: 'not-a-uuid' }), /Invalid discussion response/);
  assert.throws(() => M.mapChatMessage({ ...message(), kind: 'system' }), /Invalid discussion response/);
  assert.throws(() => M.mapChatMessage({ ...message(), sender_id: -1 }), /Invalid discussion response/);
});

test('mapHistory maps pin, unpins and last seen sequence', () => {
  const history = M.mapHistory({
    room_id: UUID,
    messages: [message()],
    pin: { id: 4, room_id: UUID, sequence: 3, actor_id: 2, created_at: '2026-11-21T02:02:00Z' },
    last_seen_sequence: 3,
  });
  assert.equal(history.pin.sequence, 3);
  assert.equal(history.messages.length, 1);
  const unpinned = M.mapHistory({ room_id: UUID, messages: [], pin: { id: 5, room_id: UUID, sequence: null, actor_id: 2, created_at: '2026-11-21T02:03:00Z' }, last_seen_sequence: 0 });
  assert.equal(unpinned.pin.sequence, null);
});

test('mapLiveEvent ignores readiness frames and validates event metadata', () => {
  assert.equal(M.mapLiveEvent({ type: 'ready' }), null);
  const event = M.mapLiveEvent({
    event_id: 'e-1', event_type: 'chat.message.created', version: 1, org_id: 7,
    room_id: UUID, entity_id: UUID, sequence: 12, occurred_at: '2026-11-21T02:01:43+00:00',
  });
  assert.equal(event.type, 'chat.message.created');
  assert.equal(event.sequence, 12);
  assert.equal(event.eventId, 'e-1');
});

test('tokenFromAnnouncementUrl reads the fragment token', () => {
  const token = 'a'.repeat(64);
  const url = `https://cams.example/#/pages/discussion/join?token=${token}`;
  assert.equal(M.tokenFromAnnouncementUrl(url), token);
  assert.deepEqual(M.discussionTokensInPost(`Announcement ${url}. ${url}`), [token]);
  assert.deepEqual(M.discussionTokensInPost(url + '&manage=1'), []);
  assert.deepEqual(M.discussionTokensInPost(url.replace('https:', 'http:')), []);
  assert.equal(M.tokenFromAnnouncementUrl('https://cams.example/'), null);
});

test('canonical deduplication preserves different senders using the same key', () => {
  const first = M.mapChatMessage(message({ sequence: 9 }));
  const second = M.mapChatMessage(message({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', sequence: 2, sender_id: 8 }));
  assert.deepEqual(M.mergeMessages([first], [first, second]), [second, first]);
});

test('private inquiries and replies preserve the audience throughout composition', () => {
  const parent = M.mapChatMessage(message({ private_owner_id: 7 }));
  const reply = M.mapChatMessage(message({ private_owner_id: 7, reply_to_message_id: UUID }));
  assert.equal(reply.visibility, 'private');
  assert.equal(reply.replyToMessageId, UUID);
  assert.throws(() => M.mapChatMessage(message({ private_owner_id: undefined })), /Invalid discussion response/);
  assert.deepEqual(M.discussionDraft('reply', false, 'text', parent), {
    body: 'reply', visibility: 'private', replyToMessageId: UUID, valid: true,
  });
  assert.equal(M.discussionDraft('/private question', false, 'text').visibility, 'private');
  assert.equal(M.discussionDraft('/private', false, 'text').valid, false);
  assert.equal(M.discussionDraft('/private question', false, 'text', M.mapChatMessage(message())).valid, false);
  assert.equal(M.discussionDraft('/private question', false, 'notice').valid, false);
});
