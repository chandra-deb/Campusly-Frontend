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

test('mergeMessages deduplicates by id and key, orders by sequence, and replaces optimistic sends', () => {
  const canonicalId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const localId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const canonical = M.mapChatMessage(message({ id: canonicalId, sequence: 9 }));
  const optimistic = M.mapChatMessage(message({ id: localId, sequence: 0 }));
  optimistic.delivery = 'pending';
  const merged = M.mergeMessages([optimistic], [canonical]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, canonicalId);
  assert.equal(merged[0].delivery, undefined);

  const ordered = M.mergeMessages(
    [M.mapChatMessage(message({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', sequence: 5, client_message_id: KEY }))],
    [M.mapChatMessage(message({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', sequence: 2, client_message_id: '11111111-1111-4111-8111-111111111111' }))],
  );
  assert.deepEqual(ordered.map((m) => m.sequence), [2, 5]);
});
