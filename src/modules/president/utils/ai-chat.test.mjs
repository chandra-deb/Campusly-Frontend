import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CHAT_MESSAGES,
  appendChatTurn,
  isConfirmationPending,
  isProviderErrorNotice,
  toRequestHistory,
} from './ai-chat.ts';

test('isProviderErrorNotice only matches provider infrastructure replies', () => {
  assert.equal(isProviderErrorNotice('The AI provider returned HTTP 429'), true);
  assert.equal(isProviderErrorNotice('The AI provider is unavailable right now'), true);
  assert.equal(isProviderErrorNotice('You have 3 activities: ...'), false);
  assert.equal(isProviderErrorNotice(' The AI provider is unavailable'), false);
});

test('appendChatTurn appends the user and assistant messages in order', () => {
  const history = [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }];

  const next = appendChatTurn(history, 'List my activities', 'You have 3 activities.');

  assert.deepEqual(next, [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello' },
    { role: 'user', content: 'List my activities' },
    { role: 'assistant', content: 'You have 3 activities.', isError: false },
  ]);
  // The caller's array is not mutated.
  assert.equal(history.length, 2);
});

test('appendChatTurn flags provider errors without changing their text', () => {
  const next = appendChatTurn([], 'hi', 'The AI provider is unavailable');

  assert.equal(next[1].isError, true);
  assert.equal(next[1].content, 'The AI provider is unavailable');
});

test('appendChatTurn trims the oldest turns but keeps message pairs intact', () => {
  const history = Array.from({ length: MAX_CHAT_MESSAGES }, (_, index) => ({
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `m${index}`,
  }));

  const next = appendChatTurn(history, 'new', 'reply');

  assert.equal(next.length, MAX_CHAT_MESSAGES);
  assert.equal(next[0].content, 'm2');
  assert.equal(next[next.length - 2].content, 'new');
  assert.equal(next[next.length - 1].content, 'reply');
  assert.equal(next[0].role, 'user');
  assert.equal(next[1].role, 'assistant');
});

test('isConfirmationPending matches a preview reply that asks the president to confirm', () => {
  const reply = 'These 4 students would be blocked. Should I proceed? Please confirm.';

  assert.equal(isConfirmationPending(reply), true);
});

test('isConfirmationPending matches the confirm=true write gate', () => {
  const reply = 'This is a write operation; call again with confirm=true to proceed.';

  assert.equal(isConfirmationPending(reply), true);
});

test('isConfirmationPending stays false for ordinary attendance answers and block results', () => {
  assert.equal(isConfirmationPending('You have 12 absent, 3 partial, and 20 full students.'), false);
  assert.equal(isConfirmationPending('Blocked 4 students; 1 was already blocked and skipped.'), false);
  assert.equal(isConfirmationPending('No current or upcoming activity found; specify activity_id.'), false);
  assert.equal(isConfirmationPending(''), false);
});

test('toRequestHistory strips UI-only flags from outgoing messages', () => {
  const messages = [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'The AI provider is unavailable', isError: true },
  ];

  assert.deepEqual(toRequestHistory(messages), [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'The AI provider is unavailable' },
  ]);
});
