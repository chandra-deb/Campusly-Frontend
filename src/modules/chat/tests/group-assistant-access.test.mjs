import test from 'node:test';
import assert from 'node:assert/strict';
import { flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

function makeDetail(overrides = {}) {
  return {
    conversation: {
      id: 'g-1',
      kind: 'group',
      title: 'Algorithms Study',
      subtitle: 'Weekly problem sets',
      lastMessage: 'Hello',
      lastMessageAt: '2026-12-22T10:00:00Z',
      lastMessageSenderId: 'u-bob',
      unreadCount: 0,
      assistantMode: 'auto',
      assistantPaused: false,
      isLeader: false,
      isAdmin: false,
      canManageAssistant: true,
      memberCount: 2,
      activityTitles: ['Code Sprint 2026'],
      peerId: null,
      openQuestionCount: 1,
    },
    group: {
      id: 'g-1',
      orgId: 'org-12',
      orgNumericId: 12,
      orgName: 'CESS',
      name: 'Algorithms Study',
      description: 'Weekly problem sets',
      memberCount: 2,
      members: [
        { id: 'u-tom', name: 'Tom Chen', role: 'member', joinedAt: '2026-12-15T09:00:00Z' },
        { id: 'u-manager', name: 'Alice Chen', role: 'leader', joinedAt: '2026-12-15T09:00:00Z' },
      ],
      leaderIds: ['u-manager'],
      adminIds: ['u-manager'],
      activityIds: [101],
      assistant: { mode: 'auto', pausedUntil: null },
      assistantEnabled: true,
      inviteToken: 'SECRET-TOKEN',
      createdAt: '2026-12-15T09:00:00Z',
    },
    assistantActivityTitles: ['Code Sprint 2026'],
    coveredActivities: [
      { id: 101, orgId: 'org-12', title: 'Code Sprint 2026', status: 'PUBLISHED', description: '', dateLabel: '26 Dec 2026', venue: 'Hall B201', publicFacts: [], editableBy: ['u-manager'] },
    ],
    knowledge: [
      { id: 'k1', conversationId: 'g-1', topic: 'laptop', statement: 'Bring a laptop', authorId: 'u-manager', authorName: 'Alice', createdAt: '2026-12-22T10:00:00Z', status: 'answer' },
    ],
    openQuestions: [
      { id: 'q1', conversationId: 'g-1', questionMessageId: 'm1', questionText: 'Is there a dress code?', askerName: 'Bob', kind: 'question', status: 'open', createdAt: '2026-12-22T10:00:00Z' },
    ],
    conflicts: [],
    linkableActivities: [
      { id: 102, orgId: 'org-12', title: 'Code Sprint Finals', status: 'PUBLISHED', description: '', dateLabel: '27 Dec 2026', venue: 'Hall B201', publicFacts: [], editableBy: ['u-manager'] },
    ],
    viewer: { id: 'u-tom', name: 'Tom Chen' },
    assistantUnavailable: false,
    ...overrides,
  };
}

function makeHarness(detail = makeDetail(), errors = {}) {
  const calls = [];
  const repo = {
    source: 'api',
    async getGroupDetail(conversationId) {
      calls.push(conversationId);
      return detail;
    },
    async listEditableActivities() { return detail.linkableActivities; },
    async addKnowledge() {},
    async updateKnowledge() {},
    async removeKnowledge() {},
    async dismissOpenQuestion() {},
    async resolveConflict() { throw new Error('unused'); },
    async linkActivity() {},
    async unlinkActivity() {},
    async enableAssistant() {},
    async updateAssistantSettings() {},
    async listLedGroups() { return []; },
    async sendMessage() { return {}; },
    async leaveGroup() {},
    async deleteGroup() {},
    async regenerateInvite() {},
    async revokeInvite() {},
    async addLeader() {},
    async removeLeader() {},
    async draftReply() { throw new Error('unused'); },
  };
  if (errors.detail) {
    repo.getGroupDetail = async () => { throw errors.detail; };
  }
  const h = pageHarness('src/modules/chat/pages/group-info.vue', {
    '../data/chat.repository': { getChatRepository: () => repo },
    '../data/chat.config': { CHAT_DATA_SOURCE: 'api' },
    '../components/chat-avatar.vue': { default: { props: [], setup: () => () => null } },
    '../components/chat-sheet.vue': { default: { props: [], setup: () => () => null } },
    '../components/chat-action-sheet.vue': { default: { props: [], setup: () => () => null } },
    '../components/leader-panel/conflicts.vue': { default: { props: [], setup: () => () => null } },
    '../components/leader-panel/open-questions.vue': { default: { props: [], setup: () => () => null } },
    '../components/leader-panel/knowledge-list.vue': { default: { props: [], setup: () => () => null } },
    '../components/leader-panel/linked-activities.vue': { default: { props: [], setup: () => () => null } },
    '../components/leader-panel/assistant-settings.vue': { default: { props: [], setup: () => () => null } },
    '@/app/core/services/public-web-origin.service': { getPublicWebOrigin: () => 'https://ncams.tech' },
    uni: {
      showToast() {},
      showModal() {},
      navigateTo() {},
      navigateBack() {},
      reLaunch() {},
      pageScrollTo() {},
      setClipboardData() {},
      getStorageSync() { return ''; },
      setStorageSync() {},
    },
  });
  return { ...h, calls };
}

async function boot(h) {
  await h.fire('onLoad', { conversationId: 'g-1' });
  await flush();
}

test('group_assistant.manage non-manager gets a functional Assistant tab without Messaging admin controls', async () => {
  const h = makeHarness();
  await boot(h);
  let html = await h.html();
  assert.equal(h.state.isLeader.value, false);
  assert.equal(h.state.canManageAssistant.value, true);
  assert.equal(h.state.canViewInvite.value, false);
  assert.equal(h.state.canEnableAssistant.value, false);
  assert.equal(h.state.assistantEnableMuted.value, false);
  assert.match(html, />Assistant</);
  assert.match(html, />Group</);
  assert.doesNotMatch(html, /Invite people/);
  assert.doesNotMatch(html, /Delete group/);
  assert.doesNotMatch(html, /Add leader/);
  assert.match(html, /Algorithms Study/);

  h.state.switchTab('assistant');
  await flush();
  html = await h.html();
  assert.match(html, /Assistant/);
  assert.doesNotMatch(html, /Only leaders of this group can see this/);
});

test('group_assistant.manage non-manager can enable assistant when disabled and sees updated copy', async () => {
  const detail = makeDetail({
    conversation: { ...makeDetail().conversation, assistantMode: 'off', canManageAssistant: true },
    group: { ...makeDetail().group, assistantEnabled: false },
  });
  const h = makeHarness(detail);
  await boot(h);
  h.state.switchTab('assistant');
  await flush();
  assert.equal(h.state.canEnableAssistant.value, true);
  const html = await h.html();
  assert.match(html, /Enable Group Assistant/);
  assert.match(html, /Enable assistant/);
  assert.doesNotMatch(html, /Only an organization president or activity creator can enable the assistant/);

  const linked = h.state.mapAssistantError({ statusCode: 403, message: 'Only an organization president or activity creator can change linked activities.' });
  assert.equal(linked.message, 'Only an organization president, authorized member, or activity creator can change linked activities');
});

test('plain group member without canManageAssistant sees no Assistant tab and no invite controls', async () => {
  const detail = makeDetail({
    conversation: { ...makeDetail().conversation, canManageAssistant: false },
  });
  const h = makeHarness(detail);
  await boot(h);
  assert.equal(h.state.isLeader.value, false);
  assert.equal(h.state.canManageAssistant.value, false);
  assert.equal(h.state.canViewInvite.value, false);
  assert.equal(h.state.canEnableAssistant.value, false);
  const html = await h.html();
  assert.doesNotMatch(html, />Assistant</);
  assert.doesNotMatch(html, /Invite people/);
  assert.doesNotMatch(html, /Delete group/);
});

test('Messaging manager keeps invite and delete controls while canManageAssistant is implied', async () => {
  const detail = makeDetail({
    conversation: { ...makeDetail().conversation, isLeader: true, isAdmin: true, canManageAssistant: true },
  });
  const h = makeHarness(detail);
  await boot(h);
  assert.equal(h.state.canManageAssistant.value, true);
  assert.equal(h.state.canViewInvite.value, true);
  const html = await h.html();
  assert.match(html, /Invite people/);
  assert.match(html, /Delete group/);
  assert.match(html, />Assistant</);
});

test('group-info exposes the updated enable-assistant authorization copy in the source page', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const source = readFileSync(resolve(import.meta.dirname, '../pages/group-info.vue'), 'utf8');
  assert.match(source, /Only an organization president, authorized member, or activity creator can enable the assistant for a group\./);
  assert.match(source, /Only an organization president, authorized member, or activity creator can change linked activities/);
  assert.doesNotMatch(source, /Only an organization president or activity creator can enable/);
  assert.doesNotMatch(source, /Only an organization president or activity creator can change linked activities/);
});
