<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type {
    ProposalDecisionOverrides,
    ProposalDetailResponse,
    ProposalStatus,
    ProposalVariant,
} from '../models/chat.models';
import type {
  ChatActivity,
  ChatConversation,
  ChatMessage,
  ChatRoom,
  DraftReplyOutcome,
  DraftReplySaveTarget,
  DraftReplySource,
  KnowledgeItem,
  LeaderNotification,
  PersonalAssistantDmInfo,
} from '../models/chat.types';
import { getChatRepository } from '../data/chat.repository';
import { useChatSession } from '../data/chat.session';
import { CHAT_DATA_SOURCE, CHAT_HINTS_DISMISSED_KEY } from '../data/chat.config';
import { dayKey, formatDayLabel, formatPauseUntil } from '../utils/chat-time';
import { normalizeDraftSources } from '../utils/draft-sources';
import { missingPowerLabel } from '../utils/personal-proposal-preview';
import type { AssistantEntranceLink } from '../utils/assistant-entrance-links';
import ChatAvatar from '../components/chat-avatar.vue';
import MessageBubble from '../components/message-bubble.vue';
import AssistantReply from '../components/assistant-reply.vue';
import PersonalAssistantTurn from '../components/personal-assistant/personal-assistant-turn.vue';
import PersonalTyping from '../components/personal-assistant/personal-typing.vue';
import Composer from '../components/composer.vue';
import ChatActionSheet from '../components/chat-action-sheet.vue';
import ChatSheet from '../components/chat-sheet.vue';

interface RoomItem {
  message: ChatMessage;
  replyTo: ChatMessage | null;
  senderRole: 'leader' | 'member' | null;
  previousId: string;
  continued: boolean;
}

interface DaySection {
  key: string;
  label: string;
  items: RoomItem[];
}

interface PendingSavePrompt {
  text: string;
  topic: string;
  activityId: number | null;
  targets: DraftReplySaveTarget[];
}

interface DiscardedDraftSnapshot {
  draft: string;
  replyTo: ChatMessage | null;
  draftSource: string;
  draftSources: DraftReplySource[];
  draftOutcome: DraftReplyOutcome | null;
  draftNote: string;
  draftCanSave: boolean;
  draftSaveTargets: DraftReplySaveTarget[];
  draftTopic: string;
  draftActivityId: number | null;
  draftPrefill: string;
}

const repo = getChatRepository();
const session = useChatSession();
const isMock = CHAT_DATA_SOURCE === 'mock';

const conversationId = ref('');
const room = ref<ChatRoom | null>(null);
const messages = ref<ChatMessage[]>([]);
const loading = ref(true);
const errorMessage = ref('');
const draft = ref('');
const sending = ref(false);
const replyTo = ref<ChatMessage | null>(null);
const actionMessage = ref<ChatMessage | null>(null);
const showActions = ref(false);
const draftState = ref<'idle' | 'drafting' | 'ready'>('idle');
const assistantTyping = ref(false);
const draftSource = ref('');
const draftSources = ref<DraftReplySource[]>([]);
const showDraftSources = ref(false);
const draftSourceChips = computed(() =>
  normalizeDraftSources(draftSources.value, draftSource.value),
);
const draftOutcome = ref<DraftReplyOutcome | null>(null);
const draftNote = ref('');
const draftCanSave = ref(false);
const draftSaveTargets = ref<DraftReplySaveTarget[]>([]);
const draftTopic = ref('');
const draftActivityId = ref<number | null>(null);
const draftPrefill = ref('');
const scrollTarget = ref('');
const highlightId = ref('');
const scrolledUp = ref(false);
const pendingNew = ref(0);
const notifications = ref<LeaderNotification[]>([]);
const hintsVisible = ref(readHintsVisible());
const activitySheetId = ref<number | null>(null);
const activityLookup = ref<ChatActivity | null>(null);
const showQueue = ref(false);
const queueBusy = ref(false);
const postSendPrompt = ref<PendingSavePrompt | null>(null);
const discardedDraft = ref<DiscardedDraftSnapshot | null>(null);
let draftUndoTimer: ReturnType<typeof setTimeout> | null = null;
const showSaveSheet = ref(false);
const saveTargets = ref<DraftReplySaveTarget[]>([]);
const selectedSaveTargetId = ref('');
const saveTopic = ref('');
const saveActivityId = ref<number | null>(null);
const saveBusy = ref(false);
const ledGroups = ref<ChatConversation[]>([]);
const degraded = ref(false);
const terminalBanner = ref('');
const loadingOlder = ref(false);
const olderExhausted = ref(false);
const recallingId = ref('');
const actionOpenedAt = ref(0);
const proposalCache = ref<Record<string, ProposalDetailResponse>>({});
const proposalLoading = ref<Record<string, boolean>>({});
const proposalErrors = ref<Record<string, string>>({});
const proposalDecidingKeys = ref<Record<string, boolean>>({});
const proposalDecisionErrors = ref<Record<string, string>>({});
const proposalForbidden = ref<Record<string, boolean>>({});
const personalDm = ref<PersonalAssistantDmInfo | null>(null);

const canManageMembers = computed<boolean>(() => {
  const dm = personalDm.value;
  if (!dm) return false;
  const organizations = Array.isArray(dm.organizations) ? dm.organizations : [];
  return organizations.some(
    (org) =>
      org.canManageMembers === true ||
      org.can_manage_members === true ||
      org.role === 'PRESIDENT',
  );
});

const isPresident = computed<boolean>(() => {
  const dm = personalDm.value;
  if (!dm) return false;
  const organizations = Array.isArray(dm.organizations) ? dm.organizations : [];
  return organizations.some((org) => org.role === 'PRESIDENT');
});

const PERSONAL_STARTER_CHIPS = [
  'Create a workshop',
  'Clone a past activity',
  "Today's attendance report",
  "Assign volunteers for today's session",
];

const personalStarterChips = computed<string[]>(() => {
  const dm = personalDm.value;
  if (!dm) return PERSONAL_STARTER_CHIPS;
  const organizations = Array.isArray(dm.organizations) ? dm.organizations : [];
  if (organizations.length === 0) return [];
  const powers = new Set<string>();
  let canManageMembers = false;
  for (const org of organizations) {
    for (const power of Array.isArray(org.powers) ? org.powers : []) {
      if (typeof power === 'string' && power) powers.add(power);
    }
    if (org.canManageMembers === true || org.can_manage_members === true) {
      canManageMembers = true;
    }
  }
  const chips: string[] = [];
  if (powers.has('group_notice.send')) {
    chips.push('Publish a group notice');
    chips.push('Schedule a group notice');
  }
  if (powers.has('group_notice.send') || powers.has('activity.publish')) {
    chips.push('Show my scheduled actions');
  }
  if (powers.has('group_assistant.manage')) {
    chips.push('Check open group questions & conflicts');
  }
  if (canManageMembers) {
    chips.push('Show my org team & powers');
  }
  if (powers.has('activity.create')) {
    chips.push('Create a workshop', 'Clone a past activity');
  }
  if (powers.has('attendance.read_stats')) {
    chips.push("Today's attendance report");
  }
  if (powers.has('attendance.manage')) {
    chips.push('Open a check-in window');
  }
  if (powers.has('volunteer.manage')) {
    chips.push("Assign volunteers for today's session");
  }
  if (
    chips.length === 0 &&
    (powers.has('activity.read_internal') ||
      powers.has('registration.read') ||
      powers.has('group_assistant.manage'))
  ) {
    chips.push('Show our upcoming activities', "Check this week's schedule");
  }
  return chips.slice(0, 4);
});

function proposalMissingPowers(proposal: ProposalDetailResponse | null | undefined): string[] {
  if (!proposal) return [];
  const record = proposal as ProposalDetailResponse & { missingPowers?: unknown };
  const raw = Array.isArray(proposal.missing_powers)
    ? proposal.missing_powers
    : Array.isArray(record.missingPowers)
      ? record.missingPowers
      : [];
  const missing: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed && !missing.includes(trimmed)) missing.push(trimmed);
  }
  return missing;
}

async function refreshPersonalDmInfo(): Promise<void> {
  if (typeof repo.openPersonalAssistantDm !== 'function') return;
  try {
    personalDm.value = await repo.openPersonalAssistantDm();
  } catch {
    // Eligibility refresh is best-effort; keep the current view.
  }
}

const TERMINAL_PROPOSAL_STATUSES: ReadonlySet<ProposalStatus> = new Set([
  'executed',
  'cancelled',
  'expired',
  'superseded',
  'failed',
]);

const RECALL_WINDOW_MS = 30_000;
const PERSONAL_TYPING_TIMEOUT_MS = 20_000;
const KNOWLEDGE_REFRESH_DELAYS_MS = [2500, 6000];

let unsubscribe: (() => void) | null = null;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;
let pressedMessage: ChatMessage | null = null;
let pressStartedAt = 0;
let pressOpenTimer: ReturnType<typeof setTimeout> | null = null;
let lastTouchAt = 0;
let lastScrollTop = 0;
let highlightQuery = '';
let pendingReplyId = '';
let loadGeneration = 0;
let activeRoomId = '';
let enteringRoomId = '';
let ledGroupsLoadedFor = '';
let draftRequestSeq = 0;
let metaReloadTimer: ReturnType<typeof setTimeout> | null = null;
let assistantReloadTimer: ReturnType<typeof setTimeout> | null = null;
let assistantTypingTimer: ReturnType<typeof setTimeout> | null = null;
let knowledgeRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let knowledgeRefreshAttempt = 0;
let knowledgeRefreshTargetId = '';
let knowledgeRefreshExpect: 'present' | 'absent' = 'present';
let assistantRefreshSeq = 0;
let metaReloadInFlight = false;
let metaReloadQueued = false;
const undoingKnowledgeIds = new Set<string>();
const proposalRequestSeq = new Map<string, number>();
const proposalInFlight = new Map<string, Promise<void>>();

const viewer = computed(() => room.value?.viewer ?? session.viewer.value);
const conversation = computed(() => room.value?.conversation ?? null);
const group = computed(() => room.value?.group ?? null);
const isDirect = computed(() => conversation.value?.kind === 'direct');
const isPersonalAssistant = computed(() => conversation.value?.isPersonalAssistant === true);
const isLeader = computed(() => conversation.value?.isLeader === true);
const canDraftReply = computed(
  () =>
    isDirect.value &&
    !isPersonalAssistant.value &&
    (isMock ? isLeader.value : ledGroups.value.length > 0),
);
const composerPlaceholder = computed(() => {
  if (isPersonalAssistant.value) return 'Ask Personal Assistant…';
  return isDirect.value ? 'Write a message…' : 'Reply to group…';
});
const draftLoading = computed(() => draftState.value === 'drafting');
const selectedSaveTarget = computed(
  () =>
    saveTargets.value.find(
      (target) => target.conversationId === selectedSaveTargetId.value,
    ) ?? null,
);
const members = computed(() => group.value?.members ?? []);
const firstSeq = computed(() => {
  let lowest: number | null = null;
  for (const message of messages.value) {
    if (typeof message.seq !== 'number') continue;
    if (lowest === null || message.seq < lowest) lowest = message.seq;
  }
  return lowest;
});
const canLoadEarlier = computed(
  () =>
    !isMock &&
    !olderExhausted.value &&
    firstSeq.value !== null &&
    firstSeq.value > 1,
);
const assistantPaused = computed(() => conversation.value?.assistantPaused === true);
const assistantMode = computed(() => conversation.value?.assistantMode ?? 'off');
const assistantEnabled = computed(() => group.value?.assistantEnabled !== false);
const hasAgentMember = computed(() => members.value.some((member) => member.isAgent === true));
const assistantActive = computed(
  () => assistantMode.value !== 'off' && !assistantPaused.value,
);
const pausedLabel = computed(() => formatPauseUntil(group.value?.assistant.pausedUntil ?? null));
const roomNotifications = computed(() =>
  notifications.value.filter((item) => item.conversationId === conversationId.value),
);
const latestNotification = computed(() => roomNotifications.value[0] ?? null);
const showJump = computed(() => scrolledUp.value || pendingNew.value > 0);
const avatarSeed = computed(() =>
  isDirect.value
    ? conversation.value?.peerId ?? conversation.value?.id ?? ''
    : conversation.value?.id ?? '',
);

const coveredActivities = computed<ChatActivity[]>(() => room.value?.activities ?? []);
const viewerStatuses = computed(() => room.value?.viewerStatuses ?? []);
const statusByActivity = computed(() => {
  const map = new Map<number, (typeof viewerStatuses.value)[number]>();
  for (const status of viewerStatuses.value) map.set(status.activityId, status);
  return map;
});

const activityCountLabel = computed(() => {
  const count = coveredActivities.value.length;
  if (!count) return '';
  if (count === 1) return coveredActivities.value[0].title;
  return `${count} activities`;
});

const primaryActivity = computed(() => coveredActivities.value[0] ?? null);
const activityMeta = computed(() => {
  const activity = primaryActivity.value;
  if (!activity) return '';
  const extra =
    coveredActivities.value.length > 1 ? ` · +${coveredActivities.value.length - 1} more` : '';
  return `${activity.dateLabel} · ${activity.venue}${extra}`;
});
const primaryStatus = computed(() =>
  primaryActivity.value ? statusByActivity.value.get(primaryActivity.value.id) ?? null : null,
);
const multiStatusSummary = computed(() => {
  const statuses = coveredActivities.value
    .map((activity) => statusByActivity.value.get(activity.id) ?? null)
    .filter((status): status is NonNullable<typeof status> => Boolean(status));
  if (!statuses.length) return '';
  const unique = [...new Set(statuses.map((status) => status.label))];
  if (unique.length === 1) {
    return `${unique[0]} for ${statuses.length === 2 ? 'both' : 'all'}`;
  }
  return statuses.map((status) => status.label).join(' · ');
});
const multiStatusKind = computed(() => {
  const kinds = new Set(
    coveredActivities.value
      .map((activity) => statusByActivity.value.get(activity.id)?.kind)
      .filter((kind): kind is NonNullable<typeof kind> => Boolean(kind)),
  );
  return kinds.size === 1 ? [...kinds][0] ?? 'not-registered' : 'not-registered';
});

const activitySheet = computed<ChatActivity | null>(() => {
  if (activitySheetId.value === null) return null;
  return (
    coveredActivities.value.find((activity) => activity.id === activitySheetId.value) ??
    activityLookup.value
  );
});
const activitySheetStatus = computed(() =>
  activitySheet.value ? statusByActivity.value.get(activitySheet.value.id) ?? null : null,
);

const headerTitle = computed(() => {
  if (conversation.value) return conversation.value.title;
  return loading.value ? 'Opening chat' : 'Messages';
});

const assistantModeLabel = computed(() => {
  if (isDirect.value) return '';
  if (assistantMode.value === 'off') return 'Assistant off';
  if (assistantPaused.value) return 'Assistant paused';
  if (assistantMode.value === 'mention_only') return 'Mention only';
  return 'Assistant on';
});

const headerSubtitle = computed(() => {
  if (!conversation.value) return '';
  if (isPersonalAssistant.value) return 'Manage events & notices';
  if (isDirect.value) {
    return canDraftReply.value ? 'Direct message · Leader tools' : 'Direct message';
  }
  const memberLabel = `${conversation.value.memberCount} ${
    conversation.value.memberCount === 1 ? 'member' : 'members'
  }`;
  if (!assistantEnabled.value) return memberLabel;
  if (room.value?.assistantUnavailable) return memberLabel;
  const suffix = assistantPaused.value && pausedLabel.value ? ` until ${pausedLabel.value}` : '';
  return `${memberLabel} · ${assistantModeLabel.value}${suffix}`;
});

const noticeKind = computed<'none' | 'paused' | 'off' | 'no-activities'>(() => {
  if (!group.value || isDirect.value) return 'none';
  if (!assistantEnabled.value) return 'none';
  if (room.value?.assistantUnavailable) return 'none';
  if (assistantMode.value === 'off') return 'off';
  if (assistantPaused.value) return 'paused';
  if (!group.value.activityIds.length) return 'no-activities';
  return 'none';
});

const noticeText = computed(() => {
  if (noticeKind.value === 'off') {
    return 'The assistant is off. Leaders can turn it back on in Group info.';
  }
  if (noticeKind.value === 'paused') {
    return pausedLabel.value
      ? `Assistant paused until ${pausedLabel.value}. Questions will wait.`
      : 'Assistant is paused. Questions will wait.';
  }
  if (noticeKind.value === 'no-activities') {
    return 'No activities linked yet — the assistant can only answer @assistant mentions.';
  }
  return '';
});

function canRecallMessage(message: ChatMessage, nowMs = Date.now()): boolean {
  if (message.recalled || message.senderId !== viewer.value.id) return false;
  return nowMs - Date.parse(message.createdAt) <= RECALL_WINDOW_MS;
}

const messageActions = computed(() => {
  const message = actionMessage.value;
  if (!message || message.recalled) return [];
  const openedAt = actionOpenedAt.value || Date.now();
  const actions: Array<{
    key: string;
    label: string;
    description?: string;
    icon?: string;
    danger?: boolean;
  }> = [
    {
      key: 'reply',
      label: 'Reply',
      description: 'Quote this message in your next message.',
      icon: 'chat',
    },
    {
      key: 'copy',
      label: 'Copy text',
      description: 'Copy the message to the clipboard.',
      icon: 'file-text',
    },
  ];
  const sources = message.assistant?.sources ?? [];
  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index];
    if (!source) continue;
    actions.push({
      key: `source:${index}`,
      label: source.label,
      description: source.activityId
        ? 'Open linked activity'
        : source.messageId
          ? 'Jump to source message'
          : 'Source',
      icon: source.activityId ? 'bookmark' : 'arrow-up',
    });
  }
  if (
    canDraftReply.value &&
    !draftLoading.value &&
    message.senderKind === 'human' &&
    message.senderId !== viewer.value.id
  ) {
    actions.push({
      key: 'draft',
      label: 'Draft reply',
      description: 'The assistant writes a reply; you edit and send it as yourself.',
      icon: 'edit-pen',
    });
  }
  if (canRecallMessage(message, openedAt)) {
    actions.push({
      key: 'recall',
      label: 'Recall',
      description: 'Remove this message for everyone.',
      icon: 'trash',
      danger: true,
    });
  }
  return actions;
});

const actionTitle = computed(() => {
  const message = actionMessage.value;
  if (!message) return '';
  if (message.senderKind === 'agent') {
    return message.senderName?.trim() || 'Maya';
  }
  return message.senderName ?? '';
});

const actionSubtitle = computed(() => actionMessage.value?.text ?? '');

const replyMap = computed(() => {
  const map = new Map<string, ChatMessage>();
  for (const message of messages.value) map.set(message.id, message);
  return map;
});

const knowledgeByMessage = computed(() => {
  const map = new Map<string, KnowledgeItem[]>();
  for (const item of room.value?.knowledge ?? []) {
    if (!item.sourceMessageId) continue;
    const existing = map.get(item.sourceMessageId);
    if (existing) {
      existing.push(item);
    } else {
      map.set(item.sourceMessageId, [item]);
    }
  }
  return map;
});

const lastIncomingId = computed(() => {
  for (let index = messages.value.length - 1; index >= 0; index -= 1) {
    const message = messages.value[index];
    if (message && message.senderId !== viewer.value.id) return message.id;
  }
  return '';
});

const latestAssistantMessageId = computed(() => {
  for (let index = messages.value.length - 1; index >= 0; index -= 1) {
    const message = messages.value[index];
    if (message && message.senderKind === 'agent') return message.id;
  }
  return '';
});

const sections = computed<DaySection[]>(() => {
  const roleMap = new Map(members.value.map((member) => [member.id, member.role]));
  const result: DaySection[] = [];
  let previousId = '';
  let previousMessage: ChatMessage | null = null;
  for (const message of messages.value) {
    const key = dayKey(message.createdAt);
    let section = result[result.length - 1];
    if (!section || section.key !== key) {
      section = {
        key,
        label: formatDayLabel(message.createdAt),
        items: [],
      };
      result.push(section);
      previousId = '';
      previousMessage = null;
    }
    const continued =
      message.senderKind === 'human' &&
      previousMessage?.senderKind === 'human' &&
      previousMessage.senderId === message.senderId &&
      !message.recalled &&
      !previousMessage.recalled;
    section.items.push({
      message,
      replyTo: message.replyToId ? replyMap.value.get(message.replyToId) ?? null : null,
      senderRole: roleMap.get(message.senderId) ?? null,
      previousId,
      continued,
    });
    previousId = message.id;
    previousMessage = message;
  }
  return result;
});

const demoHints = computed(() => {
  if (!isMock || session.role.value !== 'student' || isDirect.value) return [];
  const byGroup: Record<string, string[]> = {
    'g-code-sprint': [
      'Do we need a laptop?',
      'When do we get certificates?',
      'Can we submit in Java?',
      'Is the deadline Thursday or Friday?',
      'Am I registered?',
      'What is Krishna Roy’s registration status?',
      'When does Debate Cup registration close?',
    ],
    'g-finals': [
      'Where are the finals?',
      'How do I check in?',
      'Am I registered?',
    ],
    'g-cess': [
      'What’s the venue?',
      'When do we get certificates?',
      'Is there a dress code for the finals?',
      'Am I registered?',
      'Can we submit in Java?',
    ],
  };
  return byGroup[conversationId.value] ?? [];
});

function readHintsVisible(): boolean {
  if (typeof uni === 'undefined') return true;
  try {
    return uni.getStorageSync(CHAT_HINTS_DISMISSED_KEY) !== '1';
  } catch {
    return true;
  }
}

function dismissHints() {
  hintsVisible.value = false;
  if (typeof uni !== 'undefined') {
    try {
      uni.setStorageSync(CHAT_HINTS_DISMISSED_KEY, '1');
    } catch {
      // Hints are cosmetic; storage failure should not block chat.
    }
  }
}

function compareMessages(a: ChatMessage, b: ChatMessage): number {
  if (typeof a.seq === 'number' && typeof b.seq === 'number' && a.seq !== b.seq) {
    return a.seq - b.seq;
  }
  const delta = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  return delta !== 0 ? delta : a.id.localeCompare(b.id);
}

function messageMatches(a: ChatMessage, b: ChatMessage): boolean {
  if (a.id === b.id) return true;
  return typeof a.seq === 'number' && typeof b.seq === 'number' && a.seq === b.seq;
}

function findMessageIndex(message: ChatMessage): number {
  return messages.value.findIndex((item) => messageMatches(item, message));
}

function upsert(message: ChatMessage) {
  const index = findMessageIndex(message);
  if (index === -1) {
    messages.value.push(message);
  } else {
    messages.value[index] = message;
  }
  messages.value.sort(compareMessages);
}

function applyRecall(incoming: ChatMessage) {
  const index = findMessageIndex(incoming);
  const recalledAt = incoming.redactedAt ?? new Date().toISOString();
  if (index === -1) {
    upsert({
      ...incoming,
      text: '',
      mentions: [],
      recalled: true,
      redactedAt: recalledAt,
      replyToId: undefined,
    });
  } else {
    const existing = messages.value[index];
    if (existing) {
      messages.value[index] = {
        ...existing,
        ...incoming,
        text: '',
        mentions: [],
        recalled: true,
        redactedAt: incoming.redactedAt ?? existing.redactedAt ?? recalledAt,
        replyToId: undefined,
      };
      messages.value.sort(compareMessages);
    }
  }
  if (actionMessage.value && messageMatches(actionMessage.value, incoming)) {
    showActions.value = false;
    actionMessage.value = null;
  }
  if (replyTo.value && messageMatches(replyTo.value, incoming)) {
    cancelPendingDraftRequest();
    replyTo.value = null;
  }
  if (room.value) {
    const remaining = (room.value.knowledge ?? []).filter(
      (item) => item.sourceMessageId !== incoming.id,
    );
    if (remaining.length !== (room.value.knowledge ?? []).length) {
      room.value = { ...room.value, knowledge: remaining };
    }
  }
  // Invalidate any assistant refresh already in flight so it cannot restore the
  // stale pre-redaction item after this tombstone handler ran.
  assistantRefreshSeq += 1;
}

async function markReadIfVisible() {
  if (!conversationId.value) return;
  try {
    await repo.markRead(conversationId.value);
  } catch {
    // Read markers are best-effort and never block the conversation.
  }
}

function clearAssistantTypingTimer() {
  if (assistantTypingTimer) {
    clearTimeout(assistantTypingTimer);
    assistantTypingTimer = null;
  }
}

function stopAssistantTyping() {
  clearAssistantTypingTimer();
  assistantTyping.value = false;
}

function startAssistantTyping() {
  if (!isPersonalAssistant.value) return;
  const wasTyping = assistantTyping.value;
  assistantTyping.value = true;
  clearAssistantTypingTimer();
  assistantTypingTimer = setTimeout(() => {
    assistantTypingTimer = null;
    assistantTyping.value = false;
  }, PERSONAL_TYPING_TIMEOUT_MS);
  if (!wasTyping && !scrolledUp.value) {
    void nextTick(() => scrollToId('assistant-typing'));
  }
}

async function loadEarlier() {
  if (loadingOlder.value) return;
  const before = firstSeq.value;
  if (before === null || before <= 1) return;
  loadingOlder.value = true;
  try {
    const older = await repo.loadOlderMessages(conversationId.value, before);
    if (!older.length) {
      olderExhausted.value = true;
      return;
    }
    let added = 0;
    for (const message of older) {
      if (findMessageIndex(message) === -1) added += 1;
      upsert(message);
    }
    hydrateProposalsFromMessages(older);
    if (!added) olderExhausted.value = true;
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not load earlier messages',
      icon: 'none',
    });
  } finally {
    loadingOlder.value = false;
  }
}

async function recallMessage(message: ChatMessage) {
  if (recallingId.value) return;
  recallingId.value = message.id;
  try {
    const updated = await repo.recallMessage(conversationId.value, message.id);
    applyRecall(updated);
    uni.showToast({ title: 'Message recalled', icon: 'none' });
  } catch (error) {
    const record =
      error && typeof error === 'object' ? (error as Record<string, unknown>) : null;
    const data =
      record?.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : null;
    const code =
      typeof record?.code === 'string'
        ? record.code
        : data && typeof data.code === 'string'
          ? data.code
          : '';
    const raw = error instanceof Error ? error.message : '';
    if (code === 'recall_window_expired' || /recall_window_expired/i.test(raw)) {
      uni.showToast({
        title: 'Messages can only be recalled within 30 seconds.',
        icon: 'none',
      });
    } else {
      uni.showToast({
        title: raw || 'Could not recall that message.',
        icon: 'none',
      });
    }
  } finally {
    recallingId.value = '';
  }
}

function scrollToId(id: string, highlight = false) {
  if (!id) return;
  scrollTarget.value = '';
  void nextTick(() => {
    scrollTarget.value = id;
    if (highlight) {
      highlightId.value = id.replace(/^msg-/, '');
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => {
        highlightId.value = '';
        highlightTimer = null;
      }, 3200);
    }
  });
}

function scrollToLatest() {
  const last = messages.value[messages.value.length - 1];
  const hadUnread = scrolledUp.value || pendingNew.value > 0;
  scrolledUp.value = false;
  pendingNew.value = 0;
  if (last) scrollToId(`msg-${last.id}`);
  if (hadUnread) void markReadIfVisible();
}

function jumpToMessage(id: string) {
  if (!id) return;
  if (!messages.value.some((message) => message.id === id)) {
    uni.showToast({ title: 'That message is not in this chat', icon: 'none' });
    return;
  }
  scrolledUp.value = false;
  pendingNew.value = 0;
  scrollToId(`msg-${id}`, true);
}

function onScroll(event: unknown) {
  const detail = (event as { detail?: { scrollTop?: number } }).detail;
  const top = detail?.scrollTop ?? 0;
  if (top < lastScrollTop - 8) {
    scrolledUp.value = true;
  }
  lastScrollTop = top;
}

function onBottom() {
  const hadPending = pendingNew.value > 0;
  scrolledUp.value = false;
  pendingNew.value = 0;
  if (hadPending) void markReadIfVisible();
}

async function refreshNotifications() {
  try {
    notifications.value = await repo.listLeaderNotifications();
  } catch {
    // The banner is a shortcut; a stale count never blocks chat.
  }
}

async function ensureRoomEntered() {
  const id = conversationId.value;
  if (!id) return;
  if (activeRoomId === id || enteringRoomId === id) {
    return;
  }
  if (activeRoomId && activeRoomId !== id) {
    exitActiveRoom();
  }
  enteringRoomId = id;
  try {
    await repo.enterRoom(id);
  } catch {
    // repo.enterRoom rolls back its own ref count on rejection; clear in-flight
    // marker so a subsequent onShow or "Try again" retries cleanly.
    if (enteringRoomId === id) enteringRoomId = '';
    return;
  }
  if (enteringRoomId !== id) {
    // The page left or switched rooms while enterRoom was still in flight.
    void repo.exitRoom(id);
    return;
  }
  enteringRoomId = '';
  activeRoomId = id;
}

function exitActiveRoom() {
  enteringRoomId = '';
  const id = activeRoomId;
  if (!id) return;
  activeRoomId = '';
  void repo.exitRoom(id);
}

function scheduleRoomMetaReload() {
  if (metaReloadTimer) clearTimeout(metaReloadTimer);
  metaReloadTimer = setTimeout(() => {
    metaReloadTimer = null;
    void reloadRoomMetadata();
  }, 180);
}

function clearKnowledgeRefreshTimer() {
  if (knowledgeRefreshTimer) {
    clearTimeout(knowledgeRefreshTimer);
    knowledgeRefreshTimer = null;
  }
  knowledgeRefreshAttempt = 0;
  knowledgeRefreshTargetId = '';
  knowledgeRefreshExpect = 'present';
}

function clearAssistantReloadTimer() {
  if (assistantReloadTimer) {
    clearTimeout(assistantReloadTimer);
    assistantReloadTimer = null;
  }
}

function cancelPendingReloads() {
  if (metaReloadTimer) {
    clearTimeout(metaReloadTimer);
    metaReloadTimer = null;
  }
  clearAssistantReloadTimer();
  clearKnowledgeRefreshTimer();
}

function scheduleAssistantReload(delayMs = 120) {
  if (!conversationId.value || !room.value) return;
  clearAssistantReloadTimer();
  assistantReloadTimer = setTimeout(() => {
    assistantReloadTimer = null;
    void reloadRoomAssistant();
  }, delayMs);
}

function scheduleNextKnowledgeRefresh() {
  const delay = KNOWLEDGE_REFRESH_DELAYS_MS[knowledgeRefreshAttempt];
  if (delay === undefined) {
    knowledgeRefreshTimer = null;
    return;
  }
  knowledgeRefreshAttempt += 1;
  knowledgeRefreshTimer = setTimeout(() => {
    knowledgeRefreshTimer = null;
    void runKnowledgeRefreshAttempt();
  }, delay);
}

function scheduleKnowledgeRefresh(
  targetMessageId = '',
  expect: 'present' | 'absent' = 'present',
) {
  if (!isLeader.value || isDirect.value) return;
  if (knowledgeRefreshTimer) {
    clearTimeout(knowledgeRefreshTimer);
    knowledgeRefreshTimer = null;
  }
  knowledgeRefreshAttempt = 0;
  knowledgeRefreshTargetId = targetMessageId;
  knowledgeRefreshExpect = expect;
  scheduleNextKnowledgeRefresh();
}

async function runKnowledgeRefreshAttempt() {
  const id = conversationId.value;
  if (!id || !room.value) return;
  const targetId = knowledgeRefreshTargetId;
  const expect = knowledgeRefreshExpect;
  await reloadRoomAssistant();
  if (id !== conversationId.value || !room.value) return;
  const targetPresent =
    Boolean(targetId) &&
    (room.value.knowledge ?? []).some((item) => item.sourceMessageId === targetId);
  const satisfied =
    Boolean(targetId) && (expect === 'absent' ? !targetPresent : targetPresent);
  if (satisfied) {
    clearKnowledgeRefreshTimer();
    return;
  }
  if (knowledgeRefreshAttempt < KNOWLEDGE_REFRESH_DELAYS_MS.length) {
    scheduleNextKnowledgeRefresh();
  }
}

async function reloadRoomAssistant() {
  if (!conversationId.value || !room.value) return;
  const id = conversationId.value;
  const generation = loadGeneration;
  const seq = ++assistantRefreshSeq;
  try {
    const state = await repo.refreshRoomAssistant(id);
    if (
      seq !== assistantRefreshSeq ||
      id !== conversationId.value ||
      generation !== loadGeneration ||
      !room.value
    ) {
      return;
    }
    const current = room.value;
    room.value = {
      ...current,
      conversation: {
        ...current.conversation,
        assistantMode: state.assistantMode,
        assistantPaused: state.assistantPaused,
      },
      group: current.group
        ? {
            ...current.group,
            assistant: {
              mode: state.assistantMode,
              pausedUntil: state.pausedUntil,
            },
          }
        : null,
      knowledge: state.knowledge,
      assistantUnavailable: state.assistantUnavailable,
    };
  } catch {
    // Assistant refresh is best-effort; keep the last known room state.
  }
}

async function reloadRoomMetadata() {
  if (!conversationId.value || !room.value) return;
  if (metaReloadInFlight) {
    metaReloadQueued = true;
    return;
  }
  metaReloadInFlight = true;
  const id = conversationId.value;
  const generation = loadGeneration;
  try {
    const data = await repo.getRoom(id);
    if (id !== conversationId.value || generation !== loadGeneration) return;
    const current = room.value;
    room.value = current
      ? {
          ...current,
          conversation: data.conversation,
          group: data.group,
          activities: data.activities,
          knowledge: data.knowledge,
          assistantUnavailable: data.assistantUnavailable,
          viewerStatuses: data.viewerStatuses,
          viewer: data.viewer,
        }
      : data;
    for (const message of data.messages) upsert(message);
    hydrateProposalsFromMessages(data.messages);
  } catch {
    // Metadata refresh is best-effort; keep the last known room state.
  } finally {
    metaReloadInFlight = false;
    if (metaReloadQueued) {
      metaReloadQueued = false;
      scheduleRoomMetaReload();
    }
  }
}

async function refreshLedGroups() {
  if (!isDirect.value || isMock) return;
  const id = conversationId.value;
  if (!id || ledGroupsLoadedFor === id) return;
  ledGroupsLoadedFor = id;
  try {
    const groups = await repo.listLedGroups();
    if (id === conversationId.value) {
      ledGroups.value = groups;
    }
  } catch {
    if (id === conversationId.value) {
      // Transient failure: allow a later onShow/load to retry discovery.
      ledGroupsLoadedFor = '';
    }
  }
}

async function load(silent = false) {
  if (!conversationId.value) return;
  const generation = ++loadGeneration;
  if (!silent) loading.value = true;
  errorMessage.value = '';
  try {
    // Load and enrich room history first so enterRoom() seeds RoomSyncer's
    // cursor from the latest page instead of replaying from cursor 0.
    const data = await repo.getRoom(conversationId.value);
    if (generation !== loadGeneration) return;
    room.value = data;
    messages.value = [...data.messages].sort(compareMessages);
    hydrateProposalsFromMessages(messages.value);
    if (isPersonalAssistant.value) void refreshPersonalDmInfo();
    if (isDirect.value) void refreshLedGroups();
    await ensureRoomEntered();
    if (generation !== loadGeneration) return;
    if (pendingReplyId) {
      const target = messages.value.find((message) => message.id === pendingReplyId);
      if (target) {
        replyTo.value = target;
        draftState.value = 'idle';
      }
      pendingReplyId = '';
    }
    await markReadIfVisible();
    if (isMock) await refreshNotifications();
    if (!silent) {
      if (highlightQuery) {
        const target = highlightQuery;
        highlightQuery = '';
        void nextTick(() => {
          setTimeout(() => jumpToMessage(target), 120);
        });
      } else {
        scrollToLatest();
      }
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not open this conversation.';
    if (room.value) {
      uni.showToast({ title: message, icon: 'none' });
    } else {
      errorMessage.value = message;
    }
  } finally {
    if (generation === loadGeneration) loading.value = false;
  }
}

async function dispatchMessage(text: string, replyToId?: string, options: { manual?: boolean } = {}) {
  const trimmed = text.trim();
  if (!trimmed || sending.value) return;
  clearDiscardedDraft();
  sending.value = true;
  errorMessage.value = '';
  const usedDraft = draftState.value === 'ready';
  const usedDraftUnchanged = usedDraft && trimmed === draftPrefill.value.trim();
  const pendingSave: PendingSavePrompt | null =
    options.manual && isDirect.value
      ? (() => {
          if (isMock) {
            if (usedDraft || !isLeader.value || trimmed.length < 12) return null;
            return { text: trimmed, topic: '', activityId: null, targets: [] };
          }
          if (
            !draftCanSave.value ||
            draftSaveTargets.value.length === 0 ||
            usedDraftUnchanged
          ) {
            return null;
          }
          return {
            text: trimmed,
            topic: draftTopic.value,
            activityId: draftActivityId.value,
            targets: [...draftSaveTargets.value],
          };
        })()
      : null;
  cancelPendingDraftRequest();
  try {
    if (isPersonalAssistant.value) startAssistantTyping();
    const message = await repo.sendMessage({
      conversationId: conversationId.value,
      text: trimmed,
      replyToId,
    });
    upsert(message);
    draft.value = '';
    replyTo.value = null;
    draftState.value = 'idle';
    draftSource.value = '';
    draftSources.value = [];
    draftOutcome.value = null;
    draftNote.value = '';
    draftPrefill.value = '';
    draftCanSave.value = false;
    draftSaveTargets.value = [];
    draftTopic.value = '';
    draftActivityId.value = null;
    if (pendingSave) {
      postSendPrompt.value = pendingSave;
    }
    if (!isMock) scheduleKnowledgeRefresh(message.id);
    await nextTick();
    if (isPersonalAssistant.value && assistantTyping.value) {
      scrollToId('assistant-typing');
    } else {
      scrollToLatest();
    }
  } catch (error) {
    stopAssistantTyping();
    uni.showToast({
      title: error instanceof Error ? error.message : 'Message was not sent',
      icon: 'none',
    });
  } finally {
    sending.value = false;
  }
}

function send() {
  void dispatchMessage(draft.value, replyTo.value?.id, {
    manual: canDraftReply.value,
  });
}

function resetDraftMeta() {
  draftOutcome.value = null;
  draftNote.value = '';
  draftCanSave.value = false;
  draftSaveTargets.value = [];
  draftTopic.value = '';
  draftActivityId.value = null;
  draftPrefill.value = '';
  showDraftSources.value = false;
}

function cancelPendingDraftRequest() {
  draftRequestSeq += 1;
  if (draftState.value === 'drafting') {
    draftState.value = 'idle';
    draftSource.value = '';
    draftSources.value = [];
  }
}

function clearDraftNote() {
  draftNote.value = '';
  draftOutcome.value = null;
}

function useHint(question: string) {
  cancelPendingDraftRequest();
  clearDiscardedDraft();
  draft.value = question;
  replyTo.value = null;
  draftState.value = 'idle';
  draftSource.value = '';
  draftSources.value = [];
  resetDraftMeta();
  postSendPrompt.value = null;
  void nextTick(() => scrollToLatest());
}

function onVoiceTranscript(value: string) {
  cancelPendingDraftRequest();
  clearDiscardedDraft();
  draft.value = draft.value.trim() ? `${draft.value.trim()} ${value}` : value;
  draftState.value = 'idle';
  draftSource.value = '';
  draftSources.value = [];
  resetDraftMeta();
}

function onCancelRecording() {
  // Cancelling voice input leaves the existing draft untouched.
}

function onSuggestion(message: string) {
  void dispatchMessage(message, replyTo.value?.id);
}

function useStarterPrompt(prompt: string) {
  if (sending.value) return;
  if (prompt === 'Show my scheduled actions') {
    openScheduled();
    return;
  }
  void dispatchMessage(prompt);
}

function openScheduled(scheduledActionId = '') {
  const id = typeof scheduledActionId === 'string' ? scheduledActionId.trim() : '';
  const query = id ? `?highlight=${encodeURIComponent(id)}` : '';
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_SCHEDULED)}${query}`,
  });
}

function proposalForMessage(message: ChatMessage): ProposalDetailResponse | null {
  const pointer = message.personalAssistant;
  if (!pointer) return null;
  const proposalId =
    pointer.kind === 'proposal'
      ? pointer.proposalId
      : pointer.kind === 'reply'
        ? pointer.proposalId ?? ''
        : '';
  if (!proposalId) return null;
  return proposalCache.value[proposalId] ?? null;
}

function proposalLoadingForMessage(message: ChatMessage): boolean {
  const pointer = message.personalAssistant;
  if (!pointer || pointer.kind !== 'proposal') return false;
  return proposalLoading.value[pointer.proposalId] === true;
}

function proposalErrorForMessage(message: ChatMessage): string {
  const pointer = message.personalAssistant;
  if (!pointer || pointer.kind !== 'proposal') return '';
  return proposalErrors.value[pointer.proposalId] ?? '';
}

function proposalDecisionKey(message: ChatMessage): string {
  const pointer = message.personalAssistant;
  if (!pointer || pointer.kind !== 'proposal') return '';
  return `${pointer.proposalId}:${pointer.revision}`;
}

function proposalSubmittingForMessage(message: ChatMessage): boolean {
  const key = proposalDecisionKey(message);
  return Boolean(key && proposalDecidingKeys.value[key] === true);
}

function proposalDecisionErrorForMessage(message: ChatMessage): string {
  const key = proposalDecisionKey(message);
  return key ? proposalDecisionErrors.value[key] ?? '' : '';
}

function proposalForbiddenForMessage(message: ChatMessage): boolean {
  const pointer = message.personalAssistant;
  if (!pointer || pointer.kind !== 'proposal') return false;
  return proposalForbidden.value[pointer.proposalId] === true;
}

function normalizeSuggestionText(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function replySuggestionKeys(message: ChatMessage): string[] {
  const pointer = message?.personalAssistant;
  if (!message || message.senderKind !== 'agent' || !pointer || pointer.kind !== 'reply') {
    return [];
  }
  const keys: string[] = [];
  const suggestions = Array.isArray(pointer.suggestions) ? pointer.suggestions : [];
  for (const suggestion of suggestions) {
    if (!suggestion) continue;
    const label = normalizeSuggestionText(suggestion.label);
    const text = normalizeSuggestionText(suggestion.message);
    if (label) keys.push(label);
    if (text) keys.push(text);
  }
  return keys;
}

const hiddenExecutedFollowUpMessageIds = computed<Record<string, boolean>>(() => {
  const hidden: Record<string, boolean> = {};
  const list = messages.value;
  for (let index = 0; index < list.length; index += 1) {
    const message = list[index];
    const pointer = message?.personalAssistant;
    if (
      !message ||
      message.senderKind !== 'agent' ||
      !pointer ||
      pointer.kind !== 'proposal'
    ) {
      continue;
    }
    const proposal = proposalCache.value[pointer.proposalId];
    const raw = proposal?.execution_result?.follow_up_suggestions;
    if (!Array.isArray(raw) || raw.length === 0) continue;
    const followUps = new Set<string>();
    for (const item of raw) {
      const key = normalizeSuggestionText(item);
      if (key) followUps.add(key);
    }
    if (followUps.size === 0) continue;
    for (let laterIndex = index + 1; laterIndex < list.length; laterIndex += 1) {
      const keys = replySuggestionKeys(list[laterIndex]);
      if (keys.some((key) => followUps.has(key))) {
        hidden[message.id] = true;
        break;
      }
    }
  }
  return hidden;
});

function shouldHideExecutedFollowUps(message: ChatMessage): boolean {
  return hiddenExecutedFollowUpMessageIds.value[message.id] === true;
}

async function refreshProposal(proposalId: string, force = false): Promise<void> {
  if (!proposalId) return;
  if (!force) {
    const existing = proposalInFlight.get(proposalId);
    if (existing) return existing;
    const cached = proposalCache.value[proposalId];
    if (cached && TERMINAL_PROPOSAL_STATUSES.has(cached.status)) return;
  }
  const seq = (proposalRequestSeq.get(proposalId) ?? 0) + 1;
  proposalRequestSeq.set(proposalId, seq);
  if (force || !proposalCache.value[proposalId]) {
    proposalLoading.value = { ...proposalLoading.value, [proposalId]: true };
  }
  const task = (async () => {
    try {
      const result = await repo.getProposal(proposalId);
      if (proposalRequestSeq.get(proposalId) !== seq) return;
      if (result) {
        proposalCache.value = { ...proposalCache.value, [proposalId]: result };
        if (proposalErrors.value[proposalId]) {
          const next = { ...proposalErrors.value };
          delete next[proposalId];
          proposalErrors.value = next;
        }
      } else {
        if (proposalCache.value[proposalId]) {
          const next = { ...proposalCache.value };
          delete next[proposalId];
          proposalCache.value = next;
        }
        proposalErrors.value = {
          ...proposalErrors.value,
          [proposalId]: 'Proposal details are unavailable.',
        };
      }
    } catch (error) {
      if (proposalRequestSeq.get(proposalId) !== seq) return;
      const info = readProposalError(error);
      if (info.status === 403 || info.code === 'permission_denied') {
        proposalForbidden.value = {
          ...proposalForbidden.value,
          [proposalId]: true,
        };
        if (!proposalCache.value[proposalId]) {
          proposalErrors.value = {
            ...proposalErrors.value,
            [proposalId]: info.message || 'Organizer access is no longer active',
          };
        }
        void refreshPersonalDmInfo();
      } else {
        proposalErrors.value = {
          ...proposalErrors.value,
          [proposalId]: info.message || 'Could not load live proposal details.',
        };
      }
    } finally {
      if (proposalRequestSeq.get(proposalId) === seq) {
        if (proposalLoading.value[proposalId]) {
          const next = { ...proposalLoading.value };
          delete next[proposalId];
          proposalLoading.value = next;
        }
      }
    }
  })();
  proposalInFlight.set(proposalId, task);
  try {
    await task;
  } finally {
    if (proposalInFlight.get(proposalId) === task) {
      proposalInFlight.delete(proposalId);
    }
  }
}

function hydrateProposalsFromMessages(list: ChatMessage[], force = false): void {
  const planned = new Set<string>();
  for (const message of list) {
    if (!message || message.senderKind !== 'agent') continue;
    const pointer = message.personalAssistant;
    if (!pointer) continue;
    if (pointer.kind === 'proposal') {
      planned.add(pointer.proposalId);
    } else if (pointer.kind === 'reply' && pointer.proposalId) {
      planned.add(pointer.proposalId);
    }
  }
  for (const proposalId of planned) {
    void refreshProposal(proposalId, force);
  }
}

function readProposalError(error: unknown): {
  code: string;
  status: number;
  message: string;
  currentProposal: ProposalDetailResponse | null;
} {
  if (!error || typeof error !== 'object') {
    return { code: '', status: 0, message: '', currentProposal: null };
  }
  const record = error as Record<string, unknown>;
  const rawData =
    record.data && typeof record.data === 'object' && !Array.isArray(record.data)
      ? (record.data as Record<string, unknown>)
      : null;
  const code =
    typeof record.code === 'string'
      ? record.code
      : rawData && typeof rawData.error === 'string'
        ? rawData.error
        : rawData && typeof rawData.code === 'string'
          ? rawData.code
          : '';
  const status =
    typeof record.statusCode === 'number'
      ? record.statusCode
      : typeof record.status === 'number'
        ? record.status
        : 0;
  const rawMessage = typeof record.message === 'string' ? record.message : '';
  const dataMessage =
    rawData && typeof rawData.message === 'string' ? rawData.message : '';
  const message =
    dataMessage ||
    (rawMessage && rawMessage !== 'Request failed' ? rawMessage : '');
  const rawCurrent =
    rawData && rawData.current_proposal && typeof rawData.current_proposal === 'object'
      ? rawData.current_proposal
      : null;
  const currentProposal =
    rawCurrent && isProposalDetail(rawCurrent)
      ? (rawCurrent as ProposalDetailResponse)
      : null;
  return { code, status, message, currentProposal };
}

function isProposalDetail(value: unknown): value is ProposalDetailResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.proposal_id === 'string' &&
    typeof record.revision === 'number' &&
    typeof record.status === 'string' &&
    Array.isArray(record.actions)
  );
}

async function onProposalDecision(
  message: ChatMessage,
  input: {
    decision: 'approve' | 'cancel';
    variant?: ProposalVariant;
    overrides?: ProposalDecisionOverrides | null;
  },
): Promise<ProposalDetailResponse | null> {
  const pointer = message.personalAssistant;
  if (!pointer || pointer.kind !== 'proposal') return null;
  const key = `${pointer.proposalId}:${pointer.revision}`;
  if (proposalDecidingKeys.value[key] || proposalForbidden.value[pointer.proposalId]) {
    return null;
  }
  proposalDecidingKeys.value = { ...proposalDecidingKeys.value, [key]: true };
  if (proposalDecisionErrors.value[key]) {
    const next = { ...proposalDecisionErrors.value };
    delete next[key];
    proposalDecisionErrors.value = next;
  }
  const payload: {
    revision: number;
    decision: 'approve' | 'cancel';
    variant?: ProposalVariant;
    overrides?: ProposalDecisionOverrides;
  } = {
    revision: pointer.revision,
    decision: input.decision,
  };
  if (input.decision === 'approve' && input.variant !== undefined) {
    payload.variant = input.variant;
  }
  if (
    input.decision === 'approve' &&
    input.overrides &&
    typeof input.overrides === 'object'
  ) {
    const overrides: ProposalDecisionOverrides = {};
    if (typeof input.overrides.send_notice === 'boolean') {
      overrides.send_notice = input.overrides.send_notice;
    }
    if (Array.isArray(input.overrides.selected_notice_conversation_ids)) {
      overrides.selected_notice_conversation_ids =
        input.overrides.selected_notice_conversation_ids.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0,
        );
    }
    if (typeof input.overrides.save_as_knowledge === 'boolean') {
      overrides.save_as_knowledge = input.overrides.save_as_knowledge;
    }
    if (typeof input.overrides.create_group === 'boolean') {
      overrides.create_group = input.overrides.create_group;
    }
    if (typeof input.overrides.publish_children === 'boolean') {
      overrides.publish_children = input.overrides.publish_children;
    }
    if (Object.keys(overrides).length > 0) {
      payload.overrides = overrides;
    }
  }
  try {
    const updated = await repo.decideProposal(pointer.proposalId, payload);
    proposalCache.value = { ...proposalCache.value, [pointer.proposalId]: updated };
    return updated;
  } catch (error) {
    const info = readProposalError(error);
    if (info.status === 403 || info.code === 'permission_denied') {
      if (info.currentProposal) {
        proposalCache.value = {
          ...proposalCache.value,
          [pointer.proposalId]: info.currentProposal,
        };
      }
      let refreshed: ProposalDetailResponse | null = null;
      let fullRevoked = false;
      try {
        refreshed = await repo.getProposal(pointer.proposalId);
      } catch (refreshError) {
        const refreshInfo = readProposalError(refreshError);
        if (refreshInfo.status === 403 || refreshInfo.code === 'permission_denied') {
          fullRevoked = true;
        }
      }
      if (refreshed) {
        proposalCache.value = {
          ...proposalCache.value,
          [pointer.proposalId]: refreshed,
        };
        const missing = proposalMissingPowers(refreshed);
        const title =
          info.message ||
          (missing.length > 0
            ? `You no longer have permission to approve this action (${missing
                .map(missingPowerLabel)
                .join(', ')}).`
            : 'This proposal changed and was refreshed.');
        uni.showToast({ title, icon: 'none' });
      } else if (fullRevoked) {
        proposalForbidden.value = {
          ...proposalForbidden.value,
          [pointer.proposalId]: true,
        };
        uni.showToast({ title: 'Organizer access is no longer active', icon: 'none' });
        void refreshPersonalDmInfo();
      } else {
        uni.showToast({
          title: info.message || 'Could not update this proposal',
          icon: 'none',
        });
      }
    } else if (info.status === 503 || info.code === 'assistant_unavailable') {
      uni.showToast({
        title: 'Assistant temporarily unavailable — please try again',
        icon: 'none',
      });
    } else if (info.status === 409 && info.code === 'proposal_superseded') {
      await refreshProposal(pointer.proposalId, true);
      uni.showToast({ title: 'A newer revision is below', icon: 'none' });
    } else if (
      info.status === 409 ||
      info.code === 'proposal_already_decided' ||
      info.code === 'proposal_expired' ||
      info.code === 'stale_activity' ||
      info.code === 'window_overlap' ||
      info.code === 'proposal_executing' ||
      info.code === 'invalid_variant'
    ) {
      if (info.currentProposal) {
        proposalCache.value = {
          ...proposalCache.value,
          [pointer.proposalId]: info.currentProposal,
        };
      } else {
        await refreshProposal(pointer.proposalId, true);
      }
      uni.showToast({
        title: info.message || 'This proposal changed and was refreshed.',
        icon: 'none',
      });
    } else if (info.status === 422 || info.code === 'validation_failed') {
      if (info.currentProposal) {
        proposalCache.value = {
          ...proposalCache.value,
          [pointer.proposalId]: info.currentProposal,
        };
        if (info.currentProposal.status === 'pending_approval') {
          proposalDecisionErrors.value = {
            ...proposalDecisionErrors.value,
            [key]: info.message || 'Could not apply this proposal.',
          };
        } else if (proposalDecisionErrors.value[key]) {
          const next = { ...proposalDecisionErrors.value };
          delete next[key];
          proposalDecisionErrors.value = next;
        }
      } else {
        proposalDecisionErrors.value = {
          ...proposalDecisionErrors.value,
          [key]: info.message || 'Could not apply this proposal.',
        };
      }
    } else {
      uni.showToast({
        title: info.message || 'Could not update this proposal',
        icon: 'none',
      });
    }
    return null;
  } finally {
    if (proposalDecidingKeys.value[key]) {
      const next = { ...proposalDecidingKeys.value };
      delete next[key];
      proposalDecidingKeys.value = next;
    }
  }
}

function onProposalRetry(message: ChatMessage): void {
  const pointer = message.personalAssistant;
  if (!pointer || pointer.kind !== 'proposal') return;
  void refreshProposal(pointer.proposalId, true);
}

async function onProposalSaveDraftAndEdit(message: ChatMessage): Promise<void> {
  const updated = await onProposalDecision(message, {
    decision: 'approve',
    variant: 'draft',
  });
  const activityId = updated?.execution_result?.activity_id;
  if (
    updated?.status === 'executed' &&
    typeof activityId === 'number' &&
    Number.isSafeInteger(activityId) &&
    activityId > 0
  ) {
    openPresidentActivity(activityId);
  }
}

function openPresidentActivity(activityId: number): void {
  if (!Number.isSafeInteger(activityId) || activityId <= 0) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${activityId}`,
  });
}

function openGroupConversation(groupConversationId: string): void {
  if (!groupConversationId) return;
  if (groupConversationId === conversationId.value) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
      groupConversationId,
    )}`,
  });
}

function onOpenEntranceLink(link: AssistantEntranceLink): void {
  if (!link) return;
  switch (link.kind) {
    case 'activity':
      if (typeof link.activityId === 'number') openPresidentActivity(link.activityId);
      return;
    case 'registrations':
      if (typeof link.activityId === 'number') {
        uni.navigateTo({
          url: `${toPageUrl(APP_ROUTES.PRESIDENT_REGISTRATIONS)}?activityId=${link.activityId}`,
        });
      }
      return;
    case 'roster':
      if (typeof link.activityId === 'number') {
        uni.navigateTo({
          url: `${toPageUrl(APP_ROUTES.PRESIDENT_ROSTER)}?activityId=${link.activityId}`,
        });
      }
      return;
    case 'session':
      if (typeof link.sessionId === 'number') {
        const query = [
          typeof link.activityId === 'number' ? `activityId=${link.activityId}` : '',
          `sessionId=${link.sessionId}`,
        ]
          .filter(Boolean)
          .join('&');
        uni.navigateTo({
          url: `${toPageUrl(APP_ROUTES.PRESIDENT_SESSION_DETAIL)}?${query}`,
        });
      }
      return;
    case 'group':
      if (link.conversationId) openGroupConversation(link.conversationId);
      return;
    case 'group_info':
      if (link.conversationId) {
        uni.navigateTo({
          url: `${toPageUrl(APP_ROUTES.CHAT_GROUP_INFO)}?conversationId=${encodeURIComponent(
            link.conversationId,
          )}&panel=leader`,
        });
      }
      return;
    case 'scheduled':
      openScheduled(link.scheduledActionId || '');
      return;
    case 'org_team':
      uni.navigateTo({
        url: toPageUrl(APP_ROUTES.PRESIDENT_ORG_TEAM),
      });
      return;
    default:
      return;
  }
}

function handleLongPress(message: ChatMessage) {
  if (message.recalled) return;
  actionOpenedAt.value = Date.now();
  actionMessage.value = message;
  showActions.value = true;
}

/**
 * H5's native `longpress` event is dispatched on the deepest text node and does
 * not bubble to the bubble wrapper. Resolve the gesture on release instead, so
 * the sheet never appears under the finger that is still holding the message.
 */
function startMessagePress(message: ChatMessage) {
  endMessagePress();
  pressedMessage = message;
  pressStartedAt = Date.now();
}

function startTouchPress(message: ChatMessage) {
  lastTouchAt = Date.now();
  startMessagePress(message);
}

function endTouchPress() {
  lastTouchAt = Date.now();
  endMessagePress();
}

function startMousePress(message: ChatMessage) {
  // Touchend is followed by synthesized mouse events; the touch gesture already
  // handled the press, so ignore the duplicates.
  if (Date.now() - lastTouchAt < 800) return;
  startMessagePress(message);
}

function endMousePress() {
  if (Date.now() - lastTouchAt < 800) return;
  endMessagePress();
}

function endMessagePress() {
  const message = pressedMessage;
  const heldFor = Date.now() - pressStartedAt;
  pressedMessage = null;
  pressStartedAt = 0;
  if (pressOpenTimer) {
    clearTimeout(pressOpenTimer);
    pressOpenTimer = null;
  }
  if (!message || heldFor < 460) return;
  pressOpenTimer = setTimeout(() => {
    pressOpenTimer = null;
    handleLongPress(message);
  }, 50);
}

function clearDiscardedDraft() {
  if (draftUndoTimer) {
    clearTimeout(draftUndoTimer);
    draftUndoTimer = null;
  }
  discardedDraft.value = null;
}

function discardDraft() {
  const snapshot: DiscardedDraftSnapshot | null =
    draftState.value === 'ready' && draft.value.trim()
      ? {
          draft: draft.value,
          replyTo: replyTo.value,
          draftSource: draftSource.value,
          draftSources: [...draftSources.value],
          draftOutcome: draftOutcome.value,
          draftNote: draftNote.value,
          draftCanSave: draftCanSave.value,
          draftSaveTargets: [...draftSaveTargets.value],
          draftTopic: draftTopic.value,
          draftActivityId: draftActivityId.value,
          draftPrefill: draftPrefill.value,
        }
      : null;
  cancelPendingDraftRequest();
  draft.value = '';
  draftSource.value = '';
  draftSources.value = [];
  draftState.value = 'idle';
  replyTo.value = null;
  resetDraftMeta();
  if (snapshot) {
    clearDiscardedDraft();
    discardedDraft.value = snapshot;
    draftUndoTimer = setTimeout(() => {
      draftUndoTimer = null;
      discardedDraft.value = null;
    }, 6000);
  }
}

function restoreDiscardedDraft() {
  const snapshot = discardedDraft.value;
  if (!snapshot) return;
  if (draftState.value !== 'idle' || draft.value.trim() || replyTo.value) {
    uni.showToast({ title: 'Clear your current reply first', icon: 'none' });
    return;
  }
  clearDiscardedDraft();
  draft.value = snapshot.draft;
  replyTo.value = snapshot.replyTo;
  draftSource.value = snapshot.draftSource;
  draftSources.value = snapshot.draftSources;
  draftOutcome.value = snapshot.draftOutcome;
  draftNote.value = snapshot.draftNote;
  draftCanSave.value = snapshot.draftCanSave;
  draftSaveTargets.value = snapshot.draftSaveTargets;
  draftTopic.value = snapshot.draftTopic;
  draftActivityId.value = snapshot.draftActivityId;
  draftPrefill.value = snapshot.draftPrefill;
  draftState.value = snapshot.draft.trim() ? 'ready' : 'idle';
  const target = snapshot.replyTo;
  if (target && messages.value.some((message) => message.id === target.id)) {
    jumpToMessage(target.id);
  }
}

function openDraftSources() {
  if (draftSourceChips.value.length > 0) {
    showDraftSources.value = true;
  }
}

function jumpToDraftReply() {
  if (replyTo.value) {
    jumpToMessage(replyTo.value.id);
  }
}

function cancelReply() {
  cancelPendingDraftRequest();
  replyTo.value = null;
}

function defaultDraftNote(outcome: DraftReplyOutcome): string {
  if (outcome === 'confirming') {
    return 'Sources conflict on this topic — check the Leader Panel before replying.';
  }
  if (outcome === 'ambiguous') {
    return 'More than one activity matched — narrow the question or reply manually.';
  }
  if (outcome === 'unanswered') {
    return 'No matching activity details or group knowledge found.';
  }
  if (outcome === 'decline') {
    return 'Cannot share another student’s private status or non-public data.';
  }
  return '';
}

function draftErrorMessage(error: unknown): string {
  const { code, status } = readErrorInfo(error);
  if (status === 403 || code === 'not_a_group_leader') {
    return 'Only group leaders can draft replies';
  }
  if (status === 429 || code === 'rate_limited') {
    return 'Too many draft requests — please wait a moment';
  }
  if (
    status === 503 ||
    code === 'assistant_unavailable' ||
    code === 'draft_unavailable' ||
    code === 'assistant_busy'
  ) {
    return 'Draft reply is temporarily unavailable';
  }
  if (status === 422) {
    return 'Check the message and try again';
  }
  if (error instanceof Error && error.message && error.message !== 'Request failed') {
    return error.message;
  }
  return 'Could not draft a reply';
}

async function createDraftReply(message: ChatMessage) {
  if (!canDraftReply.value || draftLoading.value || sending.value) return;
  if (message.recalled || message.senderKind !== 'human' || message.senderId === viewer.value.id) {
    return;
  }
  const requestConversationId = conversationId.value;
  const targetMessageId = message.id;
  const requestSeq = ++draftRequestSeq;
  clearDiscardedDraft();
  draftState.value = 'drafting';
  draftSource.value = '';
  draftSources.value = [];
  resetDraftMeta();
  replyTo.value = message;
  postSendPrompt.value = null;
  showSaveSheet.value = false;
  try {
    const result = await repo.draftReply(requestConversationId, targetMessageId);
    if (isMock) await new Promise((resolve) => setTimeout(resolve, 700));
    if (
      requestSeq !== draftRequestSeq ||
      requestConversationId !== conversationId.value
    ) {
      return;
    }
    const currentTarget = messages.value.find((item) => item.id === targetMessageId);
    if (!currentTarget || currentTarget.recalled) {
      draftState.value = 'idle';
      draftSource.value = '';
      draftSources.value = [];
      if (replyTo.value && replyTo.value.id === targetMessageId) {
        replyTo.value = null;
      }
      return;
    }
    const outcome = result.outcome ?? 'answer';
    draftOutcome.value = outcome;
    const canSave = outcome !== 'decline' && result.canSaveToKnowledge === true;
    draftCanSave.value = canSave;
    draftSaveTargets.value = canSave ? result.saveTargets ?? [] : [];
    draftTopic.value = result.topic ?? '';
    draftActivityId.value = result.activityId ?? null;
    if (outcome === 'answer' || outcome === 'undecided' || outcome === 'public-only') {
      const text = result.text ?? '';
      draft.value = text;
      draftSource.value = result.sourceLabel;
      draftSources.value = result.sources ?? [];
      draftPrefill.value = text;
      draftState.value = text.trim() ? 'ready' : 'idle';
      if (!text.trim()) {
        draftNote.value = result.note?.trim() || defaultDraftNote('unanswered');
        draftOutcome.value = 'unanswered';
      }
    } else {
      draftState.value = 'idle';
      draftSource.value = '';
      draftSources.value = [];
      draftPrefill.value = '';
      draftNote.value = result.note?.trim() || defaultDraftNote(outcome);
      if (outcome === 'decline') {
        draftCanSave.value = false;
        draftSaveTargets.value = [];
      }
    }
    void nextTick(() => scrollToLatest());
  } catch (error) {
    if (
      requestSeq !== draftRequestSeq ||
      requestConversationId !== conversationId.value
    ) {
      return;
    }
    draftState.value = 'idle';
    replyTo.value = null;
    resetDraftMeta();
    const info = readErrorInfo(error);
    if (info.status === 403 || info.code === 'not_a_group_leader') {
      ledGroups.value = [];
    }
    uni.showToast({
      title: draftErrorMessage(error),
      icon: 'none',
    });
  }
}

function selectAction(key: string) {
  const message = actionMessage.value;
  showActions.value = false;
  if (!message) return;
  if (message.recalled) return;
  if (key.startsWith('source:')) {
    const index = Number(key.slice('source:'.length));
    const source = Number.isInteger(index) ? message.assistant?.sources?.[index] : undefined;
    if (!source) return;
    if (source.activityId) {
      openActivitySheet(source.activityId);
    } else if (source.messageId) {
      jumpToMessage(source.messageId);
    } else {
      uni.showToast({ title: source.label, icon: 'none' });
    }
    return;
  }
  if (key === 'reply') {
    cancelPendingDraftRequest();
    clearDiscardedDraft();
    replyTo.value = message;
    draftState.value = 'idle';
    draftSource.value = '';
    draftSources.value = [];
    return;
  }
  if (key === 'copy') {
    if (!message.text) return;
    uni.setClipboardData({
      data: message.text,
      success: () => uni.showToast({ title: 'Copied', icon: 'none' }),
    });
    return;
  }
  if (key === 'recall') {
    void recallMessage(message);
    return;
  }
  if (key === 'draft') {
    void createDraftReply(message);
  }
}

function openInfo() {
  if (!conversation.value || isDirect.value) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_GROUP_INFO)}?conversationId=${encodeURIComponent(
      conversation.value.id,
    )}`,
  });
}

function openLeaderPanel() {
  if (!conversation.value) return;
  showQueue.value = false;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_GROUP_INFO)}?conversationId=${encodeURIComponent(
      conversation.value.id,
    )}&panel=leader`,
  });
}

function prefillReply(notification: LeaderNotification) {
  const target = messages.value.find(
    (message) => message.id === notification.questionMessageId,
  );
  if (target) {
    cancelPendingDraftRequest();
    clearDiscardedDraft();
    replyTo.value = target;
    draftState.value = 'idle';
    draftSource.value = '';
    draftSources.value = [];
  }
  showQueue.value = false;
  jumpToMessage(notification.questionMessageId);
}

function openNotification(notification: LeaderNotification) {
  prefillReply(notification);
}

async function dismissNotification(notification: LeaderNotification) {
  if (queueBusy.value) return;
  queueBusy.value = true;
  try {
    await repo.dismissOpenQuestion(conversationId.value, notification.id);
    await refreshNotifications();
    await load(true);
    uni.showToast({ title: 'Question dismissed', icon: 'none' });
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not dismiss that question',
      icon: 'none',
    });
  } finally {
    queueBusy.value = false;
  }
}

function readErrorInfo(error: unknown): { code: string; status: number } {
  if (!error || typeof error !== 'object') return { code: '', status: 0 };
  const record = error as Record<string, unknown>;
  const data =
    record.data && typeof record.data === 'object'
      ? (record.data as Record<string, unknown>)
      : null;
  const dataCode =
    data && typeof data.code === 'string'
      ? data.code
      : data && typeof data.error === 'string'
        ? data.error
        : '';
  const code = typeof record.code === 'string' ? record.code : dataCode;
  const status =
    typeof record.statusCode === 'number'
      ? record.statusCode
      : typeof record.status === 'number'
        ? record.status
        : 0;
  return { code, status };
}

function assistantErrorTitle(error: unknown, fallback: string): string {
  const { code, status } = readErrorInfo(error);
  if (status === 503 || code === 'group_not_found') {
    return 'Assistant is temporarily unavailable';
  }
  if (status === 403 || code === 'forbidden') {
    return 'Only group leaders can change assistant settings';
  }
  if (error instanceof Error && error.message && error.message !== 'Request failed') {
    return error.message;
  }
  return fallback;
}

async function undoKnowledge(message: ChatMessage) {
  if (undoingKnowledgeIds.has(message.id)) return;
  const items = knowledgeByMessage.value.get(message.id) ?? [];
  if (!items.length) return;
  undoingKnowledgeIds.add(message.id);
  try {
    const removedIds = new Set<string>();
    let removedCount = 0;
    let inactiveCount = 0;
    let notFoundCount = 0;
    let firstError: unknown = null;
    const results = await Promise.allSettled(
      items.map((item) => repo.removeKnowledge(conversationId.value, item.id)),
    );
    for (let i = 0; i < results.length; i += 1) {
      const result = results[i];
      const item = items[i];
      if (!result || !item) continue;
      if (result.status === 'fulfilled') {
        removedIds.add(item.id);
        removedCount += 1;
        continue;
      }
      const { code } = readErrorInfo(result.reason);
      if (code === 'knowledge_inactive') {
        removedIds.add(item.id);
        inactiveCount += 1;
      } else if (code === 'knowledge_not_found') {
        removedIds.add(item.id);
        notFoundCount += 1;
      } else if (!firstError) {
        firstError = result.reason;
      }
    }
    if (removedIds.size > 0 && room.value) {
      room.value = {
        ...room.value,
        knowledge: (room.value.knowledge ?? []).filter(
          (item) => !removedIds.has(item.id),
        ),
      };
    }
    if (removedIds.size > 0) {
      cancelPendingReloads();
      await reloadRoomAssistant();
    }
    if (firstError) {
      uni.showToast({
        title: assistantErrorTitle(firstError, 'Could not remove that knowledge'),
        icon: 'none',
      });
    } else if (removedCount > 0 && inactiveCount > 0) {
      uni.showToast({
        title: 'Removed; another item was already updated in the Leader Panel',
        icon: 'none',
      });
    } else if (removedCount > 0) {
      uni.showToast({ title: 'Removed from what the assistant knows', icon: 'none' });
    } else if (inactiveCount > 0) {
      uni.showToast({
        title: 'This item was already updated in the Leader Panel',
        icon: 'none',
      });
    } else if (notFoundCount > 0) {
      uni.showToast({ title: 'This item is no longer available', icon: 'none' });
    }
  } finally {
    undoingKnowledgeIds.delete(message.id);
  }
}

function openActivitySheet(activityId: number) {
  activitySheetId.value = activityId;
  activityLookup.value = null;
  if (coveredActivities.value.some((activity) => activity.id === activityId)) return;
  void (async () => {
    try {
      const activity = await repo.getActivity(activityId);
      if (activity) {
        activityLookup.value = activity;
      } else {
        activitySheetId.value = null;
        uni.showToast({ title: 'Activity details are unavailable', icon: 'none' });
      }
    } catch {
      activitySheetId.value = null;
      uni.showToast({ title: 'Could not open the activity', icon: 'none' });
    }
  })();
}

function closeActivitySheet() {
  activitySheetId.value = null;
  activityLookup.value = null;
}

async function resumeAssistant() {
  try {
    await repo.updateAssistantSettings(conversationId.value, { pausedUntil: null });
    cancelPendingReloads();
    await reloadRoomAssistant();
    uni.showToast({ title: 'Assistant resumed', icon: 'success' });
  } catch (error) {
    uni.showToast({
      title: assistantErrorTitle(error, 'Could not resume the assistant'),
      icon: 'none',
    });
  }
}

function conversationToSaveTarget(conversation: ChatConversation): DraftReplySaveTarget {
  const subtitle = conversation.subtitle?.trim() ?? '';
  const looksLikeOrg =
    subtitle.length > 0 &&
    subtitle !== 'Group chat' &&
    subtitle !== 'Group' &&
    subtitle !== 'Direct message' &&
    !/^\d+\s+members?\b/i.test(subtitle);
  return {
    groupId: conversation.id,
    conversationId: conversation.id,
    name: conversation.title,
    orgId: 0,
    orgName: looksLikeOrg ? subtitle : '',
    activityIds: conversation.activityIds ?? [],
  };
}

function saveTargetMeta(target: DraftReplySaveTarget): string {
  const parts: string[] = [];
  if (target.orgName?.trim()) parts.push(target.orgName.trim());
  if (target.activityIds.length > 0) {
    parts.push(
      `${target.activityIds.length} linked ${
        target.activityIds.length === 1 ? 'activity' : 'activities'
      }`,
    );
  }
  return parts.join(' · ') || 'Group';
}

function saveActivityLabel(activityId: number, index: number, total: number): string {
  const matched = coveredActivities.value.find((activity) => activity.id === activityId);
  if (matched?.title) return matched.title;
  return total > 1 ? `Linked activity ${index + 1}` : 'Linked activity';
}

function chooseSaveTarget(target: DraftReplySaveTarget) {
  selectedSaveTargetId.value = target.conversationId;
  if (
    saveActivityId.value !== null &&
    !target.activityIds.includes(saveActivityId.value)
  ) {
    saveActivityId.value = null;
  }
}

async function openSaveSheet() {
  const prompt = postSendPrompt.value;
  if (!prompt) return;
  showSaveSheet.value = true;
  saveBusy.value = false;
  let targets = prompt.targets.length > 0 ? [...prompt.targets] : [];
  if (targets.length === 0) {
    try {
      const groups = await repo.listLedGroups();
      ledGroups.value = groups;
      targets = groups.map(conversationToSaveTarget);
    } catch {
      targets = [];
    }
  }
  saveTargets.value = targets;
  selectedSaveTargetId.value =
    targets.length === 1 ? targets[0]?.conversationId ?? '' : '';
  saveTopic.value = prompt.topic || '';
  saveActivityId.value = prompt.activityId ?? null;
  const onlyTarget = targets.length === 1 ? targets[0] : undefined;
  if (
    onlyTarget &&
    saveActivityId.value !== null &&
    !onlyTarget.activityIds.includes(saveActivityId.value)
  ) {
    saveActivityId.value = null;
  }
}

async function saveToGroup() {
  const prompt = postSendPrompt.value;
  const target = selectedSaveTarget.value;
  if (!prompt || !target || saveBusy.value) return;
  saveBusy.value = true;
  try {
    const topic = saveTopic.value.trim();
    await repo.addKnowledge(target.conversationId, {
      ...(topic ? { topic } : {}),
      statement: prompt.text,
      status: 'answer',
      activityId: saveActivityId.value,
    });
    showSaveSheet.value = false;
    postSendPrompt.value = null;
    saveTargets.value = [];
    selectedSaveTargetId.value = '';
    saveTopic.value = '';
    saveActivityId.value = null;
    uni.showToast({ title: `Saved to ${target.name}`, icon: 'success' });
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not save that answer',
      icon: 'none',
    });
  } finally {
    saveBusy.value = false;
  }
}

function goBack() {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) }),
  });
}

function subscribe() {
  unsubscribe = repo.subscribe((event) => {
    if (event.type === 'notification') {
      if (isMock) void refreshNotifications();
      return;
    }
    if (event.type === 'conversation-changed') {
      if (event.conversationId !== conversationId.value) return;
      if (isMock) {
        void refreshNotifications();
        scheduleRoomMetaReload();
        return;
      }
      if (event.reason === 'read-ack') return;
      if (event.reason === 'assistant') {
        scheduleAssistantReload();
      }
      return;
    }
    if (event.conversationId !== conversationId.value) return;
    if (event.type === 'message') {
      upsert(event.message);
      if (isPersonalAssistant.value && event.message.senderKind === 'agent') {
        stopAssistantTyping();
        const pointer = event.message.personalAssistant;
        if (pointer?.kind === 'proposal') {
          void refreshProposal(pointer.proposalId, true);
        } else if (pointer?.kind === 'reply' && pointer.proposalId) {
          void refreshProposal(pointer.proposalId, true);
        }
      }
      if (
        !isMock &&
        isLeader.value &&
        event.message.senderKind === 'human' &&
        members.value.some(
          (member) =>
            member.id === event.message.senderId && member.role === 'leader',
        )
      ) {
        scheduleKnowledgeRefresh(event.message.id);
      }
      if (event.message.senderId !== viewer.value.id) {
        if (scrolledUp.value) {
          pendingNew.value += 1;
        } else {
          void nextTick(() => scrollToId(`msg-${event.message.id}`));
          void markReadIfVisible();
        }
      } else if (!scrolledUp.value) {
        void markReadIfVisible();
      }
      return;
    }
    if (event.type === 'message-recalled') {
      applyRecall(event.message);
      if (isMock) {
        scheduleRoomMetaReload();
      } else {
        scheduleKnowledgeRefresh(event.message.id, 'absent');
      }
      return;
    }
    if (event.type === 'room-degraded') {
      degraded.value = true;
      return;
    }
    if (event.type === 'room-ready') {
      degraded.value = false;
      terminalBanner.value = '';
      return;
    }
    if (event.type === 'room-error' && event.terminal) {
      terminalBanner.value = event.message;
    }
  });
}

watch(conversationId, (next, previous) => {
  if (!previous || previous === next) return;
  cancelPendingReloads();
  assistantRefreshSeq += 1;
  stopAssistantTyping();
  cancelPendingDraftRequest();
  clearDiscardedDraft();
  exitActiveRoom();
  ledGroupsLoadedFor = '';
  ledGroups.value = [];
  draft.value = '';
  draftState.value = 'idle';
  draftSource.value = '';
  draftSources.value = [];
  postSendPrompt.value = null;
  showSaveSheet.value = false;
  saveTargets.value = [];
  selectedSaveTargetId.value = '';
  saveBusy.value = false;
  resetDraftMeta();
  room.value = null;
  messages.value = [];
  proposalCache.value = {};
  proposalLoading.value = {};
  proposalErrors.value = {};
  proposalDecidingKeys.value = {};
  proposalDecisionErrors.value = {};
  proposalForbidden.value = {};
  personalDm.value = null;
  proposalRequestSeq.clear();
  proposalInFlight.clear();
  replyTo.value = null;
  actionMessage.value = null;
  showActions.value = false;
  scrolledUp.value = false;
  pendingNew.value = 0;
  degraded.value = false;
  terminalBanner.value = '';
  olderExhausted.value = false;
  loadingOlder.value = false;
  if (next) void load();
});

onLoad((query) => {
  conversationId.value = String(query?.conversationId ?? '');
  highlightQuery = query?.highlight ? String(query.highlight) : '';
  pendingReplyId = query?.replyTo ? String(query.replyTo) : '';
  if (!conversationId.value) {
    errorMessage.value = 'Missing conversation id.';
    loading.value = false;
    return;
  }
  subscribe();
  void load();
});

onShow(() => {
  if (room.value) {
    void load(true);
  }
});

function cleanup() {
  loadGeneration += 1;
  assistantRefreshSeq += 1;
  draftRequestSeq += 1;
  unsubscribe?.();
  unsubscribe = null;
  if (highlightTimer) {
    clearTimeout(highlightTimer);
    highlightTimer = null;
  }
  if (pressOpenTimer) {
    clearTimeout(pressOpenTimer);
    pressOpenTimer = null;
  }
  clearDiscardedDraft();
  stopAssistantTyping();
  cancelPendingReloads();
  undoingKnowledgeIds.clear();
  exitActiveRoom();
}

onUnload(() => {
  cleanup();
});

onUnmounted(() => {
  cleanup();
});
</script>

<template>
  <view class="room-page">
    <view class="room-header">
      <view class="room-header-top">
        <view
          class="back-btn"
          role="button"
          tabindex="0"
          aria-label="Back to messages"
          @click="goBack"
          @keydown.enter.prevent="goBack"
          @keydown.space.prevent="goBack"
        >
          <up-icon name="arrow-left" color="#1C1917" size="20" />
        </view>
        <view
          class="room-identity"
          role="button"
          tabindex="0"
          :aria-label="`Open info for ${headerTitle}`"
          @click="openInfo"
          @keydown.enter.prevent="openInfo"
          @keydown.space.prevent="openInfo"
        >
          <ChatAvatar
            v-if="conversation"
            :name="conversation.title"
            :seed="avatarSeed"
            :size="36"
            :group="!isDirect"
            :agent="isPersonalAssistant"
            :gradient="!isDirect && !isPersonalAssistant"
          />
          <view v-else class="identity-placeholder" />
          <view class="identity-copy">
            <view class="identity-title-row">
              <text class="room-title">{{ headerTitle }}</text>
            </view>
            <text class="room-subtitle">{{ headerSubtitle }}</text>
          </view>
        </view>
        <view
          v-if="isPersonalAssistant"
          class="schedule-header-btn"
          role="button"
          tabindex="0"
          aria-label="Scheduled actions"
          @click="openScheduled()"
          @keydown.enter.prevent="openScheduled()"
          @keydown.space.prevent="openScheduled()"
        >
          <up-icon name="clock" color="#C82333" size="14" />
          <text>Scheduled</text>
        </view>
        <view
          v-else-if="!isDirect && conversation"
          class="more-btn"
          role="button"
          tabindex="0"
          aria-label="Group info"
          @click="openInfo"
          @keydown.enter.prevent="openInfo"
          @keydown.space.prevent="openInfo"
        >
          <up-icon name="more-dot-fill" color="#57534E" size="20" />
        </view>
        <view v-else class="header-spacer" />
      </view>

      <view
        v-if="!isDirect && coveredActivities.length"
        class="event-pill-bar"
        role="button"
        tabindex="0"
        aria-label="View activity details"
        @click="openActivitySheet(coveredActivities[0].id)"
        @keydown.enter.prevent="openActivitySheet(coveredActivities[0].id)"
        @keydown.space.prevent="openActivitySheet(coveredActivities[0].id)"
      >
        <view class="event-pill-left">
          <view class="event-dot" />
          <text class="event-pill-text">{{ activityMeta || activityCountLabel }}</text>
        </view>
        <view class="event-pill-right">
          <text
            v-if="!isLeader && coveredActivities.length === 1 && primaryStatus"
            :class="['status-pill', `status-pill--${primaryStatus.kind}`]"
          >{{ primaryStatus.label }}</text>
          <text
            v-else-if="!isLeader && multiStatusSummary"
            :class="['status-pill', `status-pill--${multiStatusKind}`]"
          >{{ multiStatusSummary }}</text>
          <text v-if="isLeader" class="role-pill">Organizer</text>
          <text class="event-chev">›</text>
        </view>
      </view>
    </view>

    <view v-if="terminalBanner" class="degraded-banner">
      <view class="degraded-dot" />
      <text class="degraded-text">{{ terminalBanner }}</text>
    </view>
    <view v-else-if="degraded" class="degraded-banner">
      <view class="degraded-dot" />
      <text class="degraded-text">Live updates degraded — syncing via polling</text>
    </view>

    <view v-if="noticeKind !== 'none'" :class="['assistant-notice', `assistant-notice--${noticeKind}`]">
      <view class="notice-spark">✦</view>
      <text class="notice-text">{{ noticeText }}</text>
      <view
        v-if="noticeKind === 'paused' && isLeader"
        class="notice-resume"
        role="button"
        tabindex="0"
        aria-label="Resume assistant"
        @click.stop="resumeAssistant"
        @keydown.enter.stop.prevent="resumeAssistant"
        @keydown.space.stop.prevent="resumeAssistant"
      >
        <text>Resume</text>
      </view>
      <view
        v-else-if="isLeader"
        class="notice-manage"
        role="button"
        tabindex="0"
        aria-label="Manage assistant"
        @click="openLeaderPanel"
        @keydown.enter.prevent="openLeaderPanel"
        @keydown.space.prevent="openLeaderPanel"
      ><text>Manage</text></view>
    </view>

    <!-- TODO(F8): restore leader escalation alerts when AI consumer ships -->
    <view
      v-if="isMock && isLeader && latestNotification"
      class="leader-alert"
      role="button"
      tabindex="0"
      aria-label="Open latest waiting question"
      @click="openNotification(latestNotification)"
      @keydown.enter.prevent="openNotification(latestNotification)"
      @keydown.space.prevent="openNotification(latestNotification)"
    >
      <view class="leader-alert-mark">!</view>
      <view class="leader-alert-copy">
        <view class="leader-alert-top">
          <text class="leader-alert-kicker">Needs your answer</text>
          <text v-if="roomNotifications.length > 1" class="leader-alert-count">
            · +{{ roomNotifications.length - 1 }}
          </text>
        </view>
        <text class="leader-alert-question">{{ latestNotification.text }}</text>
      </view>
      <view
        class="leader-alert-action"
        role="button"
        tabindex="0"
        aria-label="Open question queue"
        @click.stop="showQueue = true"
        @keydown.enter.stop.prevent="showQueue = true"
        @keydown.space.stop.prevent="showQueue = true"
      >
        <text>Queue {{ roomNotifications.length }} ›</text>
      </view>
    </view>

    <view v-if="!loading && !errorMessage" class="message-stage">
      <scroll-view
        class="message-scroll"
        scroll-y
        :scroll-into-view="scrollTarget"
        :scroll-with-animation="true"
        :show-scrollbar="false"
        @scroll="onScroll"
        @scrolltolower="onBottom"
      >
      <view class="message-inner">
        <view v-if="canLoadEarlier" class="load-earlier-row">
          <view
            class="load-earlier-btn"
            role="button"
            tabindex="0"
            aria-label="Load earlier messages"
            @click="loadEarlier"
            @keydown.enter.prevent="loadEarlier"
            @keydown.space.prevent="loadEarlier"
          >
            <text>{{ loadingOlder ? 'Loading…' : 'Load earlier messages' }}</text>
          </view>
        </view>

        <view v-if="!sections.length" :class="['empty-room', { 'empty-room--personal': isPersonalAssistant }]">
          <view v-if="isMock || isPersonalAssistant" class="empty-room-art">
            <ChatAvatar
              :name="isPersonalAssistant ? 'Campusly Assistant' : 'Assistant'"
              :size="44"
              agent
            />
          </view>
          <template v-if="isPersonalAssistant">
            <text class="empty-room-title">Your Personal Assistant</text>
            <text class="empty-room-text">
              Create, edit &amp; manage activities. Pick a starter or ask in your own words, then review and confirm.
            </text>
            <view class="pa-starter-grid">
              <view
                v-for="chip in personalStarterChips"
                :key="chip"
                class="pa-starter-chip"
                role="button"
                tabindex="0"
                :aria-label="chip"
                @click="useStarterPrompt(chip)"
                @keydown.enter.prevent="useStarterPrompt(chip)"
                @keydown.space.prevent="useStarterPrompt(chip)"
              >
                <text>{{ chip }}</text>
              </view>
            </view>
          </template>
          <template v-else>
            <text class="empty-room-title">No messages yet</text>
            <text class="empty-room-text">
              {{
                isMock
                  ? 'Say hello, or ask the assistant about this group’s activities.'
                  : 'Say hello to get the conversation started.'
              }}
            </text>
          </template>
        </view>

        <view v-for="section in sections" :key="section.key" class="day-section">
          <view class="day-separator">
            <view class="day-line" />
            <text class="day-label">{{ section.label }}</text>
            <view class="day-line" />
          </view>

          <view
            v-for="item in section.items"
            :id="`msg-${item.message.id}`"
            :key="item.message.id"
            class="message-anchor"
            @touchstart="startTouchPress(item.message)"
            @touchend="endTouchPress"
            @touchcancel="endTouchPress"
            @touchmove="endTouchPress"
            @mousedown="startMousePress(item.message)"
            @mouseup="endMousePress"
            @mouseleave="endMousePress"
          >
            <template v-if="item.message.senderKind === 'agent'">
              <PersonalAssistantTurn
                v-if="item.message.personalAssistant"
                :message="item.message"
                :proposal="proposalForMessage(item.message)"
                :loading="proposalLoadingForMessage(item.message)"
                :error="proposalErrorForMessage(item.message)"
                :submitting="proposalSubmittingForMessage(item.message)"
                :decision-error="proposalDecisionErrorForMessage(item.message)"
                :forbidden="proposalForbiddenForMessage(item.message)"
                :hide-executed-follow-ups="shouldHideExecutedFollowUps(item.message)"
                :is-latest-assistant-turn="item.message.id === latestAssistantMessageId"
                :current-conversation-id="conversationId"
                :led-groups="ledGroups"
                :activities="coveredActivities"
                :can-manage-members="canManageMembers"
                :is-president="isPresident"
                @decision="onProposalDecision(item.message, $event)"
                @save-draft-edit="onProposalSaveDraftAndEdit(item.message)"
                @retry="onProposalRetry(item.message)"
                @entrance-link="onOpenEntranceLink"
                @suggestion="onSuggestion"
              />
              <AssistantReply
                v-else
                :message="item.message"
                :reply-to="item.replyTo"
                :previous-id="item.previousId"
                :highlight="highlightId === item.message.id"
                :is-latest-assistant-turn="item.message.id === latestAssistantMessageId"
                @jump="jumpToMessage"
                @suggestion="onSuggestion"
              />
            </template>
            <template v-else>
              <MessageBubble
                :message="item.message"
                :mine="item.message.senderId === viewer.id"
                :reply-to="item.replyTo"
                :highlight="highlightId === item.message.id"
                :continued="item.continued"
                :sender-role="item.senderRole"
                :remembered="
                  isLeader &&
                  !room?.assistantUnavailable &&
                  knowledgeByMessage.has(item.message.id)
                "
                @jump="jumpToMessage"
                @undo-knowledge="undoKnowledge"
                @open-scheduled="openScheduled"
              />
              <view
                v-if="
                  canDraftReply &&
                  draftState === 'idle' &&
                  !draftLoading &&
                  item.message.id === lastIncomingId &&
                  item.message.senderKind === 'human' &&
                  item.message.senderId !== viewer.id &&
                  !item.message.recalled &&
                  !postSendPrompt
                "
                class="draft-chip-row"
              >
                <view
                  class="draft-chip"
                  role="button"
                  tabindex="0"
                  aria-label="Draft a reply"
                  @click="createDraftReply(item.message)"
                  @keydown.enter.prevent="createDraftReply(item.message)"
                  @keydown.space.prevent="createDraftReply(item.message)"
                >
                  <text class="draft-chip-spark">✦</text>
                  <text class="draft-chip-label">Draft reply</text>
                </view>
              </view>
            </template>
          </view>
        </view>

        <PersonalTyping v-if="isPersonalAssistant && assistantTyping" />

        <view class="scroll-spacer" />
      </view>
      </scroll-view>

      <view
        v-if="showJump"
        class="jump-latest"
        role="button"
        tabindex="0"
        aria-label="Jump to latest messages"
        @click="scrollToLatest"
        @keydown.enter.prevent="scrollToLatest"
        @keydown.space.prevent="scrollToLatest"
      >
        <up-icon name="arrow-down" size="15" color="#FFFFFF" />
        <text>{{ pendingNew ? `${pendingNew} new` : 'Latest' }}</text>
      </view>
    </view>

    <view v-else-if="errorMessage" class="room-state">
      <view class="room-state-icon">!</view>
      <text class="room-state-title">Could not open this chat</text>
      <text class="room-state-text">{{ errorMessage }}</text>
      <button class="room-state-btn" @click="load()">Try again</button>
      <button class="room-state-ghost" @click="goBack">Back to messages</button>
    </view>

    <view v-else class="room-skeleton">
      <view v-for="index in 5" :key="index" :class="['skeleton-message', { 'skeleton-message--mine': index % 3 === 0 }]">
        <view class="skeleton-bubble">
          <view class="skeleton-line skeleton-line--short" />
          <view class="skeleton-line" />
        </view>
      </view>
    </view>

    <view v-if="discardedDraft" class="draft-undo" role="status">
      <text class="draft-undo-text">Draft discarded</text>
      <view
        class="draft-undo-btn"
        role="button"
        tabindex="0"
        aria-label="Undo discard draft"
        @click="restoreDiscardedDraft"
        @keydown.enter.prevent="restoreDiscardedDraft"
        @keydown.space.prevent="restoreDiscardedDraft"
      >
        <text>Undo</text>
      </view>
    </view>

    <view
      v-if="draftNote"
      class="draft-note"
      :class="draftOutcome ? `draft-note--${draftOutcome}` : ''"
    >
      <view class="draft-note-icon">✦</view>
      <text class="draft-note-text">{{ draftNote }}</text>
      <view
        class="draft-note-close"
        role="button"
        tabindex="0"
        aria-label="Dismiss draft note"
        @click="clearDraftNote"
        @keydown.enter.prevent="clearDraftNote"
        @keydown.space.prevent="clearDraftNote"
      >
        <up-icon name="close" size="13" color="#57534E" />
      </view>
    </view>

    <view v-if="postSendPrompt" class="save-prompt">
      <view
        class="save-prompt-main"
        role="button"
        tabindex="0"
        aria-label="Save this answer to a group’s knowledge"
        @click="openSaveSheet"
        @keydown.enter.prevent="openSaveSheet"
        @keydown.space.prevent="openSaveSheet"
      >
        <text class="save-prompt-spark">✦</text>
        <text class="save-prompt-text">Save this answer to a group’s knowledge?</text>
      </view>
      <view
        class="save-prompt-close"
        role="button"
        tabindex="0"
        aria-label="Dismiss save prompt"
        @click="postSendPrompt = null"
        @keydown.enter.prevent="postSendPrompt = null"
        @keydown.space.prevent="postSendPrompt = null"
      >
        <up-icon name="close" size="13" color="#57534E" />
      </view>
    </view>

    <!-- TODO(F8): restore mock question hints when AI consumer ships -->
    <view v-if="isMock && room && hintsVisible && demoHints.length" class="try-dock">
      <view class="try-dock-head">
        <view class="try-dock-title-row">
          <text class="try-dock-spark">✦</text>
          <text class="try-dock-title">Try a question</text>
          <text class="try-dock-hint">tap, then send</text>
        </view>
        <view
          class="try-dock-close"
          role="button"
          tabindex="0"
          aria-label="Dismiss question hints"
          @click="dismissHints"
          @keydown.enter.prevent="dismissHints"
          @keydown.space.prevent="dismissHints"
        >
          <up-icon name="close" size="13" color="#57534E" />
        </view>
      </view>
      <scroll-view scroll-x class="try-dock-scroll" :show-scrollbar="false">
        <view class="try-dock-row">
          <view
            v-for="hint in demoHints"
            :key="hint"
            class="try-dock-chip"
            role="button"
            tabindex="0"
            :aria-label="hint"
            @click="useHint(hint)"
            @keydown.enter.prevent="useHint(hint)"
            @keydown.space.prevent="useHint(hint)"
          >
            <text>{{ hint }}</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <Composer
      v-if="room && !errorMessage"
      v-model="draft"
      :placeholder="composerPlaceholder"
      :disabled="draftLoading"
      :sending="sending"
      :reply-to="replyTo"
      :draft-state="draftState"
      :draft-sources="draftSourceChips"
      :draft-prefill="draftPrefill"
      :members="members"
      :assistant-enabled="
        isPersonalAssistant
          ? false
          : isMock
            ? assistantActive
            : hasAgentMember && !room?.assistantUnavailable && assistantActive
      "
      :show-assistant="isPersonalAssistant ? false : isMock || hasAgentMember"
      :is-direct="isDirect"
      :allow-mentions="!isDirect"
      @send="send"
      @cancel-reply="cancelReply"
      @dismiss-draft="discardDraft"
      @open-draft-sources="openDraftSources"
      @jump-to-reply="jumpToDraftReply"
      @cancel-recording="onCancelRecording"
      @voice-transcript="onVoiceTranscript"
    />

    <ChatActionSheet
      :show="showActions"
      :title="actionTitle"
      :subtitle="actionSubtitle"
      :actions="messageActions"
      @select="selectAction"
      @close="showActions = false"
    />

    <ChatSheet
      :show="activitySheetId !== null"
      :title="activitySheet?.title ?? 'Activity details'"
      subtitle="Public details, and your own status — only you can see it."
      @close="closeActivitySheet"
    >
      <scroll-view v-if="activitySheet" scroll-y class="activity-sheet-scroll">
        <view v-if="coveredActivities.length > 1" class="sheet-activity-tabs">
          <view
            v-for="activity in coveredActivities"
            :key="activity.id"
            :class="['sheet-activity-tab', { 'sheet-activity-tab--active': activity.id === activitySheetId }]"
            role="button"
            tabindex="0"
            :aria-label="activity.title"
            @click="activitySheetId = activity.id"
            @keydown.enter.prevent="activitySheetId = activity.id"
            @keydown.space.prevent="activitySheetId = activity.id"
          >{{ activity.title }}</view>
        </view>
        <view class="fact-grid">
          <view class="fact-row">
            <text class="fact-label">When</text>
            <text class="fact-value">{{ activitySheet.dateLabel }}</text>
          </view>
          <view class="fact-row">
            <text class="fact-label">Where</text>
            <text class="fact-value">{{ activitySheet.venue }}</text>
          </view>
          <view v-if="activitySheet.registrationCloseLabel" class="fact-row">
            <text class="fact-label">Registration</text>
            <text class="fact-value">{{ activitySheet.registrationCloseLabel }}</text>
          </view>
        </view>

        <view v-if="activitySheet.requirements?.length" class="requirement-block">
          <text class="requirement-title">Key requirements</text>
          <view
            v-for="requirement in activitySheet.requirements"
            :key="requirement"
            class="requirement-row"
          >
            <text class="requirement-dot">•</text>
            <text class="requirement-text">{{ requirement }}</text>
          </view>
        </view>

        <view v-if="activitySheetStatus" :class="['personal-card', `personal-card--${activitySheetStatus.kind}`]">
          <view class="personal-head">
            <text class="personal-kicker">Your status</text>
            <text :class="['status-pill', `status-pill--${activitySheetStatus.kind}`]">
              {{ activitySheetStatus.label }}
            </text>
          </view>
          <text class="personal-detail">{{ activitySheetStatus.detail }}</text>
        </view>

        <text class="activity-sheet-note">
          The assistant sees these public details too. Students never see each other’s status.
        </text>
      </scroll-view>
    </ChatSheet>

    <ChatSheet
      :show="showDraftSources"
      title="Draft sources"
      subtitle="Why the assistant suggested this reply"
      @close="showDraftSources = false"
    >
      <scroll-view scroll-y class="draft-source-sheet-scroll">
        <view
          v-for="(source, index) in draftSourceChips"
          :key="`draft-source-${index}`"
          class="draft-source-row"
        >
          <view class="draft-source-mark">
            <text>{{ source.kind === 'activity' ? '◈' : '✦' }}</text>
          </view>
          <view class="draft-source-copy">
            <text class="draft-source-row-kind">
              {{
                source.kind === 'activity'
                  ? 'Activity page'
                  : source.kind === 'knowledge'
                    ? 'Group knowledge'
                    : 'Assistant source'
              }}
            </text>
            <text class="draft-source-row-label">{{ source.detail }}</text>
          </view>
          <view
            v-if="source.kind === 'activity' && source.activityId"
            class="draft-source-open"
            role="button"
            tabindex="0"
            aria-label="Open activity"
            @click="openPresidentActivity(source.activityId)"
            @keydown.enter.prevent="openPresidentActivity(source.activityId)"
            @keydown.space.prevent="openPresidentActivity(source.activityId)"
          >
            <text>Open</text>
          </view>
        </view>
        <text class="draft-sources-note">
          The assistant used only activity details and group knowledge leaders can see.
          It never sends the reply for you.
        </text>
      </scroll-view>
    </ChatSheet>

    <ChatSheet
      v-if="isMock"
      :show="showQueue"
      title="Open questions"
      :subtitle="`${roomNotifications.length} waiting in this group`"
      @close="showQueue = false"
    >
      <scroll-view scroll-y class="queue-scroll">
        <view v-if="!roomNotifications.length" class="queue-empty">
          <text class="queue-empty-title">Nothing waiting</text>
          <text class="queue-empty-text">The assistant is handling routine questions.</text>
        </view>
        <view
          v-for="notification in roomNotifications"
          :key="notification.id"
          class="queue-row"
        >
          <view :class="['queue-mark', { 'queue-mark--conflict': notification.kind === 'conflict' }]">
            <text>{{ notification.kind === 'conflict' ? '!' : '?' }}</text>
          </view>
          <view class="queue-copy">
            <text class="queue-asker">{{ notification.askerName }} is waiting</text>
            <text class="queue-question">{{ notification.text }}</text>
            <view class="queue-actions">
              <view
                class="queue-reply"
                role="button"
                tabindex="0"
                aria-label="Reply to question"
                @click="prefillReply(notification)"
                @keydown.enter.prevent="prefillReply(notification)"
                @keydown.space.prevent="prefillReply(notification)"
              >
                <text>Reply</text>
              </view>
              <view
                class="queue-dismiss"
                role="button"
                tabindex="0"
                aria-label="Dismiss question"
                @click="dismissNotification(notification)"
                @keydown.enter.prevent="dismissNotification(notification)"
                @keydown.space.prevent="dismissNotification(notification)"
              >
                <text>Dismiss</text>
              </view>
            </view>
          </view>
        </view>
      </scroll-view>
      <view
        class="queue-shortcut"
        role="button"
        tabindex="0"
        aria-label="Open the Assistant tab"
        @click="openLeaderPanel"
        @keydown.enter.prevent="openLeaderPanel"
        @keydown.space.prevent="openLeaderPanel"
      >
        <text>Open the Assistant tab</text>
        <up-icon name="arrow-right" size="13" color="#C82333" />
      </view>
    </ChatSheet>

    <ChatSheet
      :show="showSaveSheet"
      title="Save to a group’s knowledge"
      subtitle="The assistant will reuse this answer when students ask."
      @close="showSaveSheet = false"
    >
      <scroll-view scroll-y class="save-scroll">
        <template v-if="saveTargets.length > 1">
          <view
            v-for="target in saveTargets"
            :key="target.conversationId"
            :class="[
              'save-row',
              'save-row--selectable',
              { 'save-row--selected': target.conversationId === selectedSaveTargetId },
            ]"
            role="button"
            tabindex="0"
            :aria-label="`Choose ${target.name}`"
            @click="chooseSaveTarget(target)"
            @keydown.enter.prevent="chooseSaveTarget(target)"
            @keydown.space.prevent="chooseSaveTarget(target)"
          >
            <ChatAvatar :name="target.name" :seed="target.conversationId" :size="44" group />
            <view class="save-copy">
              <text class="save-title">{{ target.name }}</text>
              <text class="save-meta">{{ saveTargetMeta(target) }}</text>
            </view>
            <text class="save-action">
              {{ target.conversationId === selectedSaveTargetId ? 'Selected' : 'Choose' }}
            </text>
          </view>
        </template>
        <view v-else-if="selectedSaveTarget" class="save-target-single">
          <ChatAvatar
            :name="selectedSaveTarget.name"
            :seed="selectedSaveTarget.conversationId"
            :size="44"
            group
          />
          <view class="save-copy">
            <text class="save-title">{{ selectedSaveTarget.name }}</text>
            <text class="save-meta">{{ saveTargetMeta(selectedSaveTarget) }}</text>
          </view>
        </view>

        <view v-if="selectedSaveTarget && postSendPrompt" class="save-form">
          <text class="save-field-label">Topic</text>
          <input
            v-model="saveTopic"
            class="save-topic-input"
            placeholder="e.g. submission language"
            :maxlength="120"
          />
          <template v-if="selectedSaveTarget.activityIds.length > 0">
            <text class="save-field-label">
              Linked activity <text class="save-field-optional">(optional)</text>
            </text>
            <view class="save-activity-row">
              <view
                class="save-activity-chip"
                :class="{ 'save-activity-chip--active': saveActivityId === null }"
                role="button"
                tabindex="0"
                aria-label="General group knowledge"
                @click="saveActivityId = null"
                @keydown.enter.prevent="saveActivityId = null"
                @keydown.space.prevent="saveActivityId = null"
              >General</view>
              <view
                v-for="(aid, index) in selectedSaveTarget.activityIds"
                :key="aid"
                class="save-activity-chip"
                :class="{ 'save-activity-chip--active': saveActivityId === aid }"
                role="button"
                tabindex="0"
                :aria-label="saveActivityLabel(aid, index, selectedSaveTarget.activityIds.length)"
                @click="saveActivityId = aid"
                @keydown.enter.prevent="saveActivityId = aid"
                @keydown.space.prevent="saveActivityId = aid"
              >{{ saveActivityLabel(aid, index, selectedSaveTarget.activityIds.length) }}</view>
            </view>
          </template>
          <view class="save-statement">
            <text class="save-field-label">Answer</text>
            <text class="save-statement-text">{{ postSendPrompt.text }}</text>
          </view>
          <view
            class="save-submit"
            :class="{ 'save-submit--busy': saveBusy }"
            role="button"
            tabindex="0"
            aria-label="Save to knowledge"
            @click="saveToGroup"
            @keydown.enter.prevent="saveToGroup"
            @keydown.space.prevent="saveToGroup"
          >
            <text>{{ saveBusy ? 'Saving…' : 'Save to knowledge' }}</text>
          </view>
        </view>

        <view v-else-if="!saveTargets.length" class="queue-empty">
          <text class="queue-empty-title">You don’t lead a group yet</text>
          <text class="queue-empty-text">Lead a group to save answers to its knowledge.</text>
        </view>
        <view v-else class="queue-empty">
          <text class="queue-empty-title">Choose a group</text>
          <text class="queue-empty-text">Pick where this answer should be remembered.</text>
        </view>
      </scroll-view>
    </ChatSheet>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.room-page {
  @include chat-theme;
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: $chat-page;
  box-sizing: border-box;
}

.room-page :deep(.u-popup) {
  flex: 0 0 auto;
}

.room-page :deep(button::after) {
  border: none;
}

.room-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
  padding: calc(8px + var(--app-safe-top, env(safe-area-inset-top, 0px))) 12px 10px 16px;
  background: $chat-header-apricot;
  border-bottom: 1px solid $chat-apricot-border;
  box-sizing: border-box;
  z-index: 5;
}

.room-header-top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
}

.back-btn,
.more-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: rgba(255, 255, 255, 0.7);
  box-sizing: border-box;
  @include chat-focus-ring;
}

.schedule-header-btn {
  @include chat-chip-hit(34px);
  flex-shrink: 0;
  gap: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-queue-btn-fg;

  &::before {
    background: $chat-surface;
    border-color: $chat-peach-border;
  }
}

.header-spacer {
  width: 44px;
  flex-shrink: 0;
}

.room-identity {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 44px;
  border-radius: $chat-radius-md;
  @include chat-focus-ring;
}

.identity-placeholder {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 10px;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.identity-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.identity-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.room-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 800;
  letter-spacing: -0.015em;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.room-subtitle {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.degraded-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding: 8px 16px;
  background: $chat-warn-bg;
  border-bottom: 1px solid $chat-warn-border;
}

.degraded-dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: $chat-warn-fg;
}

.degraded-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-warn-fg;
}

.event-pill-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-md;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid $chat-peach-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.event-pill-left {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.event-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: $chat-gradient-signature;
}

.event-pill-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-pill-right {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.role-pill {
  flex-shrink: 0;
  padding: 2px 7px;
  border-radius: $chat-radius-pill;
  background: $chat-role-pill-bg;
  color: $chat-role-pill-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  white-space: nowrap;
}

.event-chev {
  flex-shrink: 0;
  font-size: $chat-text-subhead;
  line-height: 1;
  font-weight: 700;
  color: $chat-muted;
}

.status-pill {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.status-pill--registered,
.status-pill--checked-in {
  @include chat-pill-success;
}

.status-pill--waitlist,
.status-pill--check-in-open {
  @include chat-pill-warning;
}

.status-pill--not-registered {
  @include chat-pill-neutral;
}

.assistant-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-height: 44px;
  margin: 8px 16px 0;
  padding: 4px 8px 4px 10px;
  border-radius: $chat-radius-md;
  background: $chat-queue-bg;
  border: 1px solid $chat-queue-border;
  box-sizing: border-box;
}

.assistant-notice--off {
  background: $chat-surface;
  border-color: $chat-border;
}

.assistant-notice--no-activities {
  background: $chat-blush-subtle;
  border-color: $chat-blush-border;
}

.notice-spark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: $chat-radius-sm;
  background: $chat-surface;
  color: $chat-queue-kicker-fg;
  font-size: $chat-text-meta;
}

.assistant-notice--off .notice-spark {
  background: $chat-soft;
  color: $chat-muted;
}

.assistant-notice--no-activities .notice-spark {
  background: $chat-surface;
  color: $chat-brand-red;
}

.notice-text {
  flex: 1;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-warn-fg;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-notice--off .notice-text {
  color: $chat-ink-secondary;
}

.assistant-notice--no-activities .notice-text {
  color: $chat-ink-secondary;
}

.notice-resume {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-size: $chat-text-label;
  line-height: 1;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.notice-manage {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 8px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.leader-alert {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
  min-height: 56px;
  margin: 8px 16px 0;
  padding: 8px 10px;
  border-radius: 13px;
  background: $chat-queue-bg;
  border: 1px solid $chat-queue-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.leader-alert-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 9px;
  background: $chat-gradient-signature;
  color: #FFFFFF;
  font-size: $chat-text-label;
  font-weight: 800;
}

.leader-alert-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.leader-alert-top {
  display: flex;
  align-items: center;
  gap: 5px;
}

.leader-alert-kicker {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: $chat-queue-kicker-fg;
}

.leader-alert-count {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-queue-kicker-fg;
}

.leader-alert-question {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.leader-alert-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-control;
  background: $chat-queue-btn-bg;
  border: none;
  color: $chat-queue-btn-fg;
  font-size: $chat-text-label;
  font-weight: 700;
  white-space: nowrap;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.message-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.message-scroll {
  flex: 1;
  min-height: 0;
  width: 100%;
  box-sizing: border-box;
}

.message-inner {
  padding: 12px 0 8px;
}

.load-earlier-row {
  display: flex;
  justify-content: center;
  padding: 0 16px 12px;
}

.load-earlier-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 14px;
  border-radius: $chat-radius-pill;
  background: $chat-surface;
  border: 1px solid $chat-border;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.load-earlier-btn:active {
  background: $chat-soft;
}

.draft-chip-row {
  display: flex;
  justify-content: flex-start;
  padding: 0 16px 0 54px;
  margin: 0 0 10px;
}

.draft-chip {
  @include chat-chip-hit(34px);
  gap: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;

  &::before {
    background: $chat-blush-subtle;
    border-color: $chat-blush-border;
  }
}

.draft-chip:active {
  &::before {
    background: $chat-blush;
  }
}

.draft-chip-spark {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-brand-red;
}

.draft-chip-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
}

.draft-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  flex-shrink: 0;
  margin: 0 16px 6px;
  padding: 8px 8px 8px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.draft-note--confirming {
  background: $chat-warn-bg;
  border-color: $chat-warn-border;
}

.draft-note--decline {
  background: $chat-err-bg;
  border-color: $chat-err-border;
}

.draft-note-icon {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-body-line;
  color: $chat-brand-red;
}

.draft-note--confirming .draft-note-icon,
.draft-note--decline .draft-note-icon {
  color: inherit;
}

.draft-note--confirming .draft-note-icon {
  color: $chat-warn-fg;
}

.draft-note--decline .draft-note-icon {
  color: $chat-err-fg;
}

.draft-note-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.draft-note--confirming .draft-note-text {
  color: $chat-warn-fg;
}

.draft-note--decline .draft-note-text {
  color: $chat-err-fg;
}

.draft-note-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -6px -4px -6px 0;
  flex-shrink: 0;
  border-radius: 50%;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.draft-undo {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  margin: 0 16px 6px;
  padding: 0 6px 0 12px;
  min-height: 48px;
  border-radius: $chat-radius-md;
  background: $chat-ink;
  color: #FFFFFF;
}

.draft-undo-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
}

.draft-undo-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-pill;
  background: $chat-surface;
  color: $chat-ink;
  font-size: $chat-text-label;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.try-dock {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 16px 6px;
  background: $chat-surface;
  border-top: 1px solid $chat-divider;
  box-shadow: $chat-elev-lift;
}

.try-dock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.try-dock-title-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.try-dock-spark {
  font-size: $chat-text-meta;
  color: $chat-brand-red;
}

.try-dock-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
}

.try-dock-hint {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.try-dock-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.try-dock-scroll {
  width: 100%;
  white-space: nowrap;
}

.try-dock-row {
  display: block;
  padding-right: 16px;
  white-space: nowrap;
}

.try-dock-chip {
  @include chat-chip-hit(34px);
  flex-shrink: 0;
  margin-right: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;

  &::before {
    background: $chat-surface;
    border-color: $chat-border;
  }
}

.try-dock-chip:active {
  &::before {
    background: $chat-soft;
  }
}

.save-prompt {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  margin: 0 16px 6px;
  padding: 0 2px 0 10px;
  min-height: 48px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  box-sizing: border-box;
}

.save-prompt-main {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 44px;
  @include chat-focus-ring;
}

.save-prompt-spark {
  font-size: $chat-text-meta;
  color: $chat-brand-red;
}

.save-prompt-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.save-prompt-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.day-section {
  display: flex;
  flex-direction: column;
}

.day-separator {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 24px 12px;
}

.day-line {
  flex: 1;
  height: 1px;
  background: $chat-divider;
}

.day-label {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: $chat-muted;
}

.message-anchor {
  scroll-margin-top: 12px;
}

.scroll-spacer {
  height: 20px;
}

.empty-room {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 36px 20px;
  text-align: center;
}

.empty-room-art {
  margin-bottom: 12px;
}

.empty-room--personal {
  padding-top: 16px;
}

.pa-starter-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
  margin-top: 16px;
  box-sizing: border-box;
}

.pa-starter-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  width: calc(50% - 4px);
  min-height: 48px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-blush-border;
  box-shadow: $chat-elev-flat;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  text-align: center;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-starter-chip:active {
  background: $chat-blush-subtle;
}

.empty-room-title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
}

.empty-room-text {
  max-width: 280px;
  margin-top: 4px;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.room-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px 16px;
  text-align: center;
}

.room-state-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: $chat-err-bg;
  color: $chat-err-fg;
  font-size: $chat-text-heading;
  font-weight: 700;
}

.room-state-title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  color: $chat-ink;
}

.room-state-text {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.room-state-btn,
.room-state-ghost {
  width: 240px;
  max-width: 100%;
  margin: 4px 0 0;
  min-height: 48px;
  padding: 0 16px;
  border-radius: $chat-radius-md;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.room-state-btn {
  border: none;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.room-state-ghost {
  min-height: 44px;
  background: $chat-surface;
  color: $chat-ink;
  border: 1px solid $chat-border;
  font-weight: 600;
}

.room-skeleton {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.skeleton-message {
  display: flex;
}

.skeleton-message--mine {
  justify-content: flex-end;
}

.skeleton-bubble {
  width: 62%;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
}

.skeleton-line {
  width: 100%;
  height: 12px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--short {
  width: 46%;
}

.jump-latest {
  position: absolute;
  right: 16px;
  bottom: 12px;
  z-index: 12;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: $chat-radius-pill;
  background: $chat-gradient-signature;
  color: #FFFFFF;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  box-shadow: $chat-elev-cta;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.activity-sheet-scroll,
.queue-scroll,
.save-scroll,
.draft-source-sheet-scroll {
  max-height: 56vh;
}

.draft-source-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid $chat-divider;
}

.draft-source-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-red;
  font-size: $chat-text-body;
}

.draft-source-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.draft-source-row-kind {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.draft-source-row-label {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.draft-source-open {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
  font-size: $chat-text-label;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.draft-sources-note {
  display: block;
  padding: 12px 0 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.sheet-activity-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 0 0 6px;
}

.sheet-activity-tab {
  @include chat-chip-hit(34px);
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.sheet-activity-tab--active {
  color: #FFFFFF;

  &::before {
    background: $chat-gradient-signature;
    border-color: transparent;
  }
}

.fact-grid {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0 10px;
}

.fact-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid $chat-divider;
}

.fact-label {
  width: 96px;
  flex-shrink: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.fact-value {
  flex: 1;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 500;
  color: $chat-ink;
}

.requirement-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 0 12px;
}

.requirement-title {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.requirement-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.requirement-dot {
  font-size: $chat-text-body;
  color: $chat-muted;
}

.requirement-text {
  flex: 1;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink;
}

.personal-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-ok-border;
  box-sizing: border-box;
}

.personal-card--waitlist,
.personal-card--check-in-open {
  border-color: $chat-warn-border;
}

.personal-card--not-registered {
  border-color: $chat-border;
}

.personal-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.personal-kicker {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.personal-detail {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.activity-sheet-note {
  display: block;
  padding: 10px 0 4px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.queue-empty {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 0;
}

.queue-empty-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.queue-empty-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.queue-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid $chat-divider;
}

.queue-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-label;
  font-weight: 700;
}

.queue-mark--conflict {
  background: $chat-err-bg;
  border-color: $chat-err-border;
  color: $chat-err-fg;
}

.queue-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.queue-asker {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.queue-question {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
}

.queue-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
}

.queue-reply {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-control;
  background: $chat-gradient-signature;
  color: #FFFFFF;
  font-size: $chat-text-label;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.queue-dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-label;
  font-weight: 500;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.queue-shortcut {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
  font-size: $chat-text-label;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.save-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 64px;
  padding: 8px 0;
  border-bottom: 1px solid $chat-divider;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.save-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.save-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.save-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.save-action {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  color: $chat-ink-secondary;
  font-size: $chat-text-label;
  font-weight: 600;
  box-sizing: border-box;
}

.save-row--selectable {
  padding-right: 2px;
}

.save-row--selected .save-title {
  color: $chat-brand-ink;
}

.save-row--selected .save-action {
  background: $chat-blush;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
}

.save-target-single {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid $chat-divider;
}

.save-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 0 4px;
}

.save-field-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.save-field-optional {
  font-weight: 500;
  color: $chat-muted;
}

.save-topic-input {
  width: 100%;
  height: 44px;
  min-height: 44px;
  box-sizing: border-box;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: none;
  box-shadow: inset 0 0 0 1px $chat-border;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  color: $chat-ink;
}

.save-topic-input :deep(.uni-input-wrapper) {
  display: flex;
  align-items: center;
  width: 100%;
  height: 100%;
}

.save-topic-input :deep(.uni-input-input) {
  width: 100%;
  height: 100%;
  line-height: 1.4;
}

.save-activity-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.save-activity-chip {
  @include chat-chip-hit(34px);
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;

  &::before {
    border-radius: $chat-radius-sm;
    background: $chat-surface;
    border-color: $chat-border;
  }
}

.save-activity-chip--active {
  color: #FFFFFF;

  &::before {
    background: $chat-ink;
    border-color: $chat-ink;
  }
}

.save-statement {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
}

.save-statement-text {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  white-space: pre-wrap;
  word-break: break-word;
}

.save-submit {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  margin-top: 4px;
  padding: 0 16px;
  border-radius: $chat-radius-md;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-size: $chat-text-body;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.save-submit--busy {
  opacity: 0.65;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
