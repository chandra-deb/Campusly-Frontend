import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { render } = harness();
const MEMBERS = [
  { id: 'u-chandra', name: 'Chandra Deb', role: 'leader', joinedAt: '' },
  { id: 'u-ayesha', name: 'Ayesha Rahman', role: 'member', joinedAt: '' },
  { id: 'agent-assistant', name: 'Assistant', role: 'member', isAgent: true, joinedAt: '' },
];

function countMentionRows(html) {
  return (html.match(/class="mention-row(?:\s|")/g) ?? []).length;
}

test('mention picker renders the assistant once when enabled', async () => {
  const html = await render('modules/chat/components/mention-picker.vue', {
    show: true,
    query: '',
    members: MEMBERS,
    assistantEnabled: true,
    showAssistant: true,
  });
  assert.equal((html.match(/mention-row--agent/g) ?? []).length, 1);
  assert.equal(countMentionRows(html), 3, 'AI row plus two human members');
  assert.match(html, /Ask about an activity/);
});

test('mention picker hides the agent member when the assistant is disabled', async () => {
  const html = await render('modules/chat/components/mention-picker.vue', {
    show: true,
    query: '',
    members: MEMBERS,
    assistantEnabled: false,
    showAssistant: true,
  });
  assert.doesNotMatch(html, /mention-row--agent/);
  assert.equal(countMentionRows(html), 2, 'only human members remain');
  assert.doesNotMatch(html, /Assistant/);
});
