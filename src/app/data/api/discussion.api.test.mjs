import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

let response = {};
let lastCall = null;
class ApiError extends Error {
  constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; }
}
const http = {
  ApiError,
  async request(args) { lastCall = args; return response; },
};
const constants = {
  API_CONFIG: { BASE_URL: 'https://cams.example/api' },
  DISCUSSION_ENDPOINTS: {
    ANNOUNCEMENT_LINK: (id) => `/activities/${id}/discussion/announcement-link`,
    RECOVER: (id) => `/activities/${id}/discussion/recover`,
    JOIN: '/discussions/join',
    MESSAGES: (id) => `/activities/${id}/discussion/messages`,
    READ_STATE: (id) => `/activities/${id}/discussion/read-state`,
    PIN: (id) => `/activities/${id}/discussion/pin`,
    DELETE: (id) => `/activities/${id}/discussion`,
    SUBSCRIPTION_TOKEN: (id) => `/activities/${id}/discussion/subscription-token`,
    WEBSOCKET: (id) => `/activities/${id}/discussion/ws`,
  },
};
const models = {
  mapAnnouncementLink: (v) => v,
  mapChatMessage: (v) => v,
  mapHistory: (v) => v,
  mapJoinResult: (v) => v,
  mapPinAction: (v) => v,
  mapReadState: (v) => v.last_seen_sequence,
  mapSubscriptionTicket: (v) => v,
};

const raw = readFileSync(new URL('./discussion.api.ts', import.meta.url), 'utf8');
const source = raw.replace(/import\.meta\.env/g, 'runtimeEnv');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', 'runtimeEnv', compiled)((specifier) => {
  if (specifier === '@/app/core/constants/api.constants') return constants;
  if (specifier === '@/app/data/api/http.client') return http;
  if (specifier === '@/app/data/models/discussion-error') return { asDiscussionError: (e) => e };
  if (specifier === '@/app/data/models/discussion.models') return models;
  throw new Error(`Unexpected dependency: ${specifier}`);
}, module, module.exports, { VITE_CHAT_WS_URL: undefined });
const api = module.exports;

test('join posts the opaque token to /discussions/join', async () => {
  response = { activity_id: 42, room_id: 'room' };
  await api.joinDiscussion('token-value');
  assert.equal(lastCall.url, '/discussions/join');
  assert.equal(lastCall.method, 'POST');
  assert.deepEqual(lastCall.data, { token: 'token-value' });
});

test('send uses canonical snake_case fields and accepts 201/200 responses', async () => {
  response = { id: 'm1' };
  const result = await api.sendMessage(42, { clientMessageId: 'key-1', body: ' hello ', kind: 'notice' });
  assert.equal(lastCall.url, '/activities/42/discussion/messages');
  assert.deepEqual(lastCall.data, { client_message_id: 'key-1', body: ' hello ', kind: 'notice' });
  assert.equal(result.id, 'm1');
  response = { id: 'm1', replay: true };
  assert.equal((await api.sendMessage(42, { clientMessageId: 'key-1', body: ' hello ', kind: 'notice' })).replay, true);
});

test('history passes exclusive cursor and bounded limit', async () => {
  response = { messages: [] };
  await api.getHistory(42, 12, 100);
  assert.equal(lastCall.url, '/activities/42/discussion/messages?after_sequence=12&limit=100');
  assert.equal(lastCall.method, 'GET');
});

test('read-state, pin/unpin and delete use the documented bodies', async () => {
  response = { last_seen_sequence: 7 };
  assert.equal(await api.acknowledgeRead(42, 7), 7);
  assert.deepEqual(lastCall.data, { sequence: 7 });

  response = { id: 3 };
  await api.pinNotice(42, null);
  assert.equal(lastCall.url, '/activities/42/discussion/pin');
  assert.deepEqual(lastCall.data, { sequence: null });

  response = undefined;
  await api.deleteGroup(42, 'exact text');
  assert.equal(lastCall.method, 'DELETE');
  assert.deepEqual(lastCall.data, { confirmation: 'exact text' });
});

test('subscription ticket and websocket URL target the discussion room', async () => {
  response = { token: 'ticket', room_id: 'room' };
  await api.getSubscriptionTicket(42);
  assert.equal(lastCall.url, '/activities/42/discussion/subscription-token');
  assert.equal(api.discussionWebSocketUrl(42), 'wss://cams.example/api/activities/42/discussion/ws');
});

test('server errors are converted by the discussion error mapper', async () => {
  const original = http.request;
  http.request = async () => { throw new ApiError('Request failed', 404, { detail: 'Discussion unavailable' }); };
  await assert.rejects(() => api.joinDiscussion('bad'), (error) => error.statusCode === 404);
  http.request = original;
});

test('private retry replays the same key, body, visibility and parent', async () => {
  const reply = { clientMessageId: 'key', body: 'Private reply', kind: 'text', visibility: 'private', replyToMessageId: 'parent' };
  await api.sendMessage(42, reply);
  const original = lastCall;
  await api.sendMessage(42, reply);
  assert.deepEqual(lastCall, original);
  assert.deepEqual(lastCall.data, {
    client_message_id: 'key', body: 'Private reply', kind: 'text', visibility: 'private', reply_to_message_id: 'parent',
  });
});
