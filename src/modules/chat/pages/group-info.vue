<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { getPublicWebOrigin } from '@/app/core/services/public-web-origin.service';
import type {
    AssistantMode,
    ChatActivity,
    ChatGroupDetail,
    ChatMember,
    EnableAssistantInput,
    KnowledgeItem,
    OpenQuestion,
    ResolveConflictInput,
} from '../models/chat.types';
import { getChatRepository } from '../data/chat.repository';
import { CHAT_DATA_SOURCE } from '../data/chat.config';
import { formatPauseUntil } from '../utils/chat-time';
import ChatAvatar from '../components/chat-avatar.vue';
import ChatSheet from '../components/chat-sheet.vue';
import ChatActionSheet from '../components/chat-action-sheet.vue';
import ConflictsPanel from '../components/leader-panel/conflicts.vue';
import OpenQuestionsPanel from '../components/leader-panel/open-questions.vue';
import KnowledgeList from '../components/leader-panel/knowledge-list.vue';
import LinkedActivities from '../components/leader-panel/linked-activities.vue';
import AssistantSettings from '../components/leader-panel/assistant-settings.vue';

const repo = getChatRepository();
const isMock = CHAT_DATA_SOURCE === 'mock';

const conversationId = ref('');
const detail = ref<ChatGroupDetail | null>(null);
const loading = ref(true);
const errorMessage = ref('');
const busy = ref(false);
const showInvite = ref(false);
const showAddLeader = ref(false);
const showMemberActions = ref(false);
const showKnowledgeSheet = ref(false);
const showClarificationSheet = ref(false);
const clarificationText = ref('');
const clarificationForeignNote = ref('');
const clarificationSending = ref(false);
const maxUsesInput = ref('');
const editingKnowledge = ref<KnowledgeItem | null>(null);
const knowledgeTopic = ref('');
const knowledgeStatement = ref('');
const knowledgeStatus = ref<'answer' | 'pending'>('answer');
const knowledgeActivityId = ref<number | null>(null);
const selectedMember = ref<ChatMember | null>(null);
const enableSelectedIds = ref<number[]>([]);
const activeTab = ref<'group' | 'assistant'>('group');
let loadedOnce = false;

const group = computed(() => detail.value?.group ?? null);
const conversation = computed(() => detail.value?.conversation ?? null);
const viewer = computed(() => detail.value?.viewer ?? { id: '', name: 'You' });
const isLeader = computed(() => conversation.value?.isLeader === true);
const isAdmin = computed(() => conversation.value?.isAdmin === true);
const canManageAssistant = computed(() => conversation.value?.canManageAssistant === true || isLeader.value);
const assistantEnabled = computed(() => group.value?.assistantEnabled !== false);
const assistantMode = computed<AssistantMode>(
  () => conversation.value?.assistantMode ?? 'off',
);
const assistantPaused = computed(() => conversation.value?.assistantPaused === true);
const pausedLabel = computed(() => formatPauseUntil(group.value?.assistant.pausedUntil ?? null));
const coveredActivities = computed<ChatActivity[]>(
  () => detail.value?.coveredActivities ?? [],
);
const linkableActivities = computed(() => detail.value?.linkableActivities ?? []);
const enableCandidates = computed(() =>
  linkableActivities.value.filter(
    (activity) => !coveredActivities.value.some((covered) => covered.id === activity.id),
  ),
);
const enableSelectedOrgKey = computed(() => {
  for (let i = 0; i < enableCandidates.value.length; i += 1) {
    const activity = enableCandidates.value[i];
    if (activity && enableSelectedIds.value.includes(activity.id)) {
      return activity.orgId;
    }
  }
  return '';
});
const enableNeedsActivitySelection = computed(
  () => group.value?.orgNumericId === null || group.value?.orgNumericId === undefined,
);
const enableSelectionReady = computed(
  () => !enableNeedsActivitySelection.value || enableSelectedIds.value.length > 0,
);
const canEnableAssistant = computed(
  () =>
    canManageAssistant.value &&
    !assistantEnabled.value &&
    (linkableActivities.value.length > 0 || group.value?.orgNumericId != null),
);
const assistantEnableMuted = computed(
  () => canManageAssistant.value && !assistantEnabled.value && !canEnableAssistant.value,
);
const conflicts = computed(() => detail.value?.conflicts ?? []);
const openQuestions = computed(() => detail.value?.openQuestions ?? []);
const assistantUnavailable = computed(() => detail.value?.assistantUnavailable === true);
const assistantAttention = computed(() => conflicts.value.length + openQuestions.value.length);
const modeLabel = computed(() => {
  if (assistantMode.value === 'off') return 'Off';
  if (assistantMode.value === 'mention_only') return 'Mention only';
  return 'Auto-answer';
});
const assistantStateLabel = computed(() => {
  if (assistantMode.value === 'off') return 'Off';
  if (assistantPaused.value) return 'Paused';
  return assistantMode.value === 'auto' ? 'On' : 'Mention only';
});
const members = computed(() => {
  const list = [...(group.value?.members ?? [])];
  return list.sort((a, b) => {
    if (a.role !== b.role) return a.role === 'leader' ? -1 : 1;
    if (a.id === viewer.value.id) return -1;
    if (b.id === viewer.value.id) return 1;
    return a.name.localeCompare(b.name);
  });
});
const addableMembers = computed(() =>
  members.value.filter((member) => member.role !== 'leader' && !member.isAgent),
);
const memberActions = computed(() => {
  const member = selectedMember.value;
  if (!member) return [];
  if (member.role === 'leader') {
    return [
      {
        key: 'remove-leader',
        label: 'Remove as leader',
        description: `${member.name} stays a member and keeps reading the group.`,
        icon: 'account',
        danger: true,
      },
    ];
  }
  return [
    {
      key: 'add-leader',
      label: 'Make leader',
      description: `${member.name} can answer questions, manage the assistant and invite people.`,
      icon: 'account-fill',
    },
  ];
});
const memberSheetTitle = computed(() =>
  selectedMember.value ? selectedMember.value.name : 'Member',
);
const displayedMembersNote = computed(() => {
  if (!group.value) return '';
  if (group.value.memberCount <= group.value.members.length) return '';
  return `Showing ${group.value.members.length} of ${group.value.memberCount} members`;
});

const canViewInvite = computed(() => isLeader.value);
const inviteToken = computed(() => group.value?.inviteToken?.trim() ?? '');
const inviteLink = computed(() => {
  if (!inviteToken.value) return '';
  const origin = getPublicWebOrigin().replace(/\/+$/, '');
  return `${origin}/#/modules/chat/pages/join?token=${encodeURIComponent(
    inviteToken.value,
  )}`;
});
const inviteUsesLabel = computed(() => {
  if (!inviteToken.value) return '';
  const maxUses = group.value?.inviteMaxUses ?? null;
  const uses = group.value?.inviteUseCount ?? 0;
  return maxUses === null ? `${uses} uses · unlimited` : `${uses} of ${maxUses} uses`;
});
const inviteAssistantMeta = computed(() => {
  const members = group.value?.memberCount ?? 0;
  if (!isMock) {
    return `${members} ${members === 1 ? 'member' : 'members'}`;
  }
  if (assistantMode.value === 'off') return `${members} members · Assistant off`;
  if (assistantPaused.value) return `${members} members · Assistant paused`;
  return `${members} members · Assistant ${modeLabel.value.toLowerCase()}`;
});

function toast(title: string, icon: 'none' | 'success' = 'none') {
  uni.showToast({ title, icon });
}

interface ErrorInfo {
  message: string;
  code: string;
  status: number;
}

function extractErrorInfo(error: unknown): ErrorInfo {
  if (!error || typeof error !== 'object') {
    return {
      message: typeof error === 'string' ? error : '',
      code: '',
      status: 0,
    };
  }
  const record = error as Record<string, unknown>;
  const data =
    record.data && typeof record.data === 'object'
      ? (record.data as Record<string, unknown>)
      : null;
  const message = typeof record.message === 'string' ? record.message : '';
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
  return { message, code, status };
}

function isLastManagerError(error: unknown): boolean {
  const { message, code } = extractErrorInfo(error);
  return (
    code === 'last_manager' ||
    /last[_ ]manager|at least one leader|sole manager/i.test(message)
  );
}

function roleErrorMessage(error: unknown, fallback: string): string {
  if (isLastManagerError(error)) {
    return 'A group needs at least one leader. Make someone else a leader first.';
  }
  const { message } = extractErrorInfo(error);
  return message || fallback;
}

function leaveErrorMessage(error: unknown, fallback: string): string {
  if (isLastManagerError(error)) {
    return 'Make another leader before leaving this group.';
  }
  const { message } = extractErrorInfo(error);
  return message || fallback;
}

interface AssistantErrorMapping {
  message: string;
  refresh: boolean;
}

function mapAssistantError(error: unknown): AssistantErrorMapping | null {
  const { code, status, message } = extractErrorInfo(error);
  if (code === 'conflict_already_closed') {
    return { message: 'This conflict was already resolved', refresh: true };
  }
  if (code === 'conflict_not_found') {
    return { message: 'This conflict is no longer available', refresh: true };
  }
  if (code === 'escalation_already_closed') {
    return { message: 'Already handled', refresh: true };
  }
  if (code === 'escalation_not_found') {
    return { message: 'That question is no longer available', refresh: true };
  }
  if (code === 'knowledge_inactive') {
    return { message: 'This item was already updated or removed', refresh: true };
  }
  if (code === 'knowledge_not_found') {
    return { message: 'This item is no longer available', refresh: true };
  }
  if (code === 'winning_item_inactive') {
    return { message: 'That option is no longer active', refresh: true };
  }
  if (code === 'invalid_winning_item') {
    return { message: 'That option is no longer available', refresh: true };
  }
  if (
    code === 'core_conflict_requires_confirm_core' ||
    code === 'not_a_core_conflict'
  ) {
    return { message: 'Keep the activity page for this conflict', refresh: true };
  }
  if (status === 409 || code === 'Conflict Error') {
    if (/organization|org_id|org\b/i.test(message)) {
      return {
        message: 'Activities must belong to the same organization',
        refresh: true,
      };
    }
    return { message: 'That change conflicts with the group’s current setup', refresh: true };
  }
  if (status === 403 || code === 'Authorization Error' || code === 'forbidden') {
    if (/president|creator|edit rights/i.test(message)) {
      return {
        message: 'Only an organization president, authorized member, or activity creator can change linked activities',
        refresh: true,
      };
    }
    return { message: 'Only group leaders or authorized organization members can change assistant settings', refresh: true };
  }
  if (status === 404 || code === 'Not Found') {
    return { message: 'That group or activity is no longer available', refresh: true };
  }
  if (code === 'group_not_found') {
    return { message: 'Assistant is temporarily unavailable', refresh: true };
  }
  if (status === 503) {
    return { message: 'Assistant is temporarily unavailable', refresh: false };
  }
  return null;
}

async function load() {
  if (!conversationId.value) return;
  if (!loadedOnce) loading.value = true;
  errorMessage.value = '';
  try {
    detail.value = await repo.getGroupDetail(conversationId.value);
    loadedOnce = true;
    if (detail.value.group.assistantEnabled !== false) {
      enableSelectedIds.value = [];
    }
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not load group info.';
  } finally {
    loading.value = false;
  }
}

async function runAction(
  action: () => Promise<unknown>,
  success?: string,
  formatError?: (error: unknown) => string,
  options: { assistant?: boolean } = {},
) {
  if (busy.value) return;
  busy.value = true;
  try {
    await action();
    if (success) toast(success, 'success');
    await load();
  } catch (error) {
    const mapped = options.assistant ? mapAssistantError(error) : null;
    if (mapped) {
      toast(mapped.message);
      if (mapped.refresh) await load();
    } else {
      toast(
        formatError
          ? formatError(error)
          : error instanceof Error
            ? error.message
            : 'That action could not be completed.',
      );
    }
  } finally {
    busy.value = false;
  }
}

function runAssistantAction(
  action: () => Promise<unknown>,
  success?: string,
  formatError?: (error: unknown) => string,
) {
  return runAction(action, success, formatError, { assistant: true });
}

async function retryAssistant() {
  if (busy.value) return;
  busy.value = true;
  try {
    await load();
  } finally {
    busy.value = false;
  }
}

function switchTab(tab: 'group' | 'assistant') {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
  uni.pageScrollTo({ scrollTop: 0, duration: 0, fail: () => {} });
}

function copyInvite() {
  if (!canViewInvite.value) return;
  if (!inviteLink.value) {
    toast('No active invite link. Generate one first.');
    return;
  }
  uni.setClipboardData({
    data: inviteLink.value,
    success: () => {
      toast('Invite link copied', 'success');
      showInvite.value = false;
    },
    fail: () => toast('Could not copy the invite link'),
  });
}

function previewInvite() {
  if (!group.value || !inviteToken.value) return;
  showInvite.value = false;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_JOIN)}?token=${encodeURIComponent(
      inviteToken.value,
    )}`,
  });
}

function generateInvite() {
  if (busy.value) return;
  const raw = maxUsesInput.value.trim();
  let maxUses: number | null = null;
  if (raw) {
    if (!/^\d+$/.test(raw)) {
      toast('Enter a whole number for max uses');
      return;
    }
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      toast('Max uses must be at least 1');
      return;
    }
    maxUses = parsed;
  }
  void runAction(async () => {
    await repo.regenerateInvite(conversationId.value, maxUses);
    maxUsesInput.value = '';
  }, 'Invite link generated');
}

function revokeInvite() {
  if (busy.value) return;
  uni.showModal({
    title: 'Revoke invite link?',
    content: 'Anyone with the current link will no longer be able to join.',
    confirmText: 'Revoke',
    confirmColor: '#B91C1C',
    success: (result) => {
      if (result.confirm) {
        void runAction(
          () => repo.revokeInvite(conversationId.value),
          'Invite link revoked',
        );
      }
    },
  });
}

function openMemberActions(member: ChatMember) {
  if (!isLeader.value) return;
  selectedMember.value = member;
  showMemberActions.value = true;
}

function selectMemberAction(key: string) {
  const member = selectedMember.value;
  showMemberActions.value = false;
  if (!member) return;
  if (key === 'remove-leader') {
    uni.showModal({
      title: 'Remove leader?',
      content: `${member.name} will stay in the group as a member.`,
      confirmText: 'Remove',
      confirmColor: '#B91C1C',
      success: (result) => {
        if (result.confirm) {
          void runAction(
            () => repo.removeLeader(conversationId.value, member.id),
            'Leader removed',
            (error) => roleErrorMessage(error, 'Could not remove that leader.'),
          );
        }
      },
    });
    return;
  }
  if (key === 'add-leader') {
    void runAction(
      () => repo.addLeader(conversationId.value, member.id),
      `${member.name} is now a leader`,
      (error) => roleErrorMessage(error, 'Could not make that member a leader.'),
    );
  }
}

function addLeader(member: ChatMember) {
  showAddLeader.value = false;
  void runAction(
    () => repo.addLeader(conversationId.value, member.id),
    `${member.name} is now a leader`,
    (error) => roleErrorMessage(error, 'Could not make that member a leader.'),
  );
}

function jumpToQuestion(question: OpenQuestion) {
  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
      conversationId.value,
    )}&highlight=${encodeURIComponent(question.questionMessageId)}&replyTo=${encodeURIComponent(
      question.questionMessageId,
    )}`,
  });
}

function jumpToMessage(messageId: string) {
  if (!messageId) return;
  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
      conversationId.value,
    )}&highlight=${encodeURIComponent(messageId)}`,
  });
}

function dismissQuestion(question: OpenQuestion) {
  void runAssistantAction(
    () => repo.dismissOpenQuestion(conversationId.value, question.id),
    'Question dismissed',
  );
}

function resolveConflict(question: OpenQuestion, input: ResolveConflictInput) {
  if (busy.value) return;
  void (async () => {
    busy.value = true;
    try {
      const result = await repo.resolveConflict(conversationId.value, question.id, input);
      clarificationText.value = result.clarificationSuggestion;
      clarificationForeignNote.value =
        result.unchangedForeignItemIds.length > 0
          ? 'Resolved in this group. Sibling group knowledge was left unchanged.'
          : '';
      showClarificationSheet.value = true;
      await load();
    } catch (error) {
      const mapped = mapAssistantError(error);
      if (mapped) {
        toast(mapped.message);
        if (mapped.refresh) await load();
      } else {
        toast(error instanceof Error ? error.message : 'Could not resolve that conflict.');
      }
    } finally {
      busy.value = false;
    }
  })();
}

function closeClarificationSheet(force = false) {
  if (clarificationSending.value && !force) return;
  showClarificationSheet.value = false;
  clarificationText.value = '';
  clarificationForeignNote.value = '';
}

async function sendClarification() {
  const text = clarificationText.value.trim();
  if (!text) {
    toast('Write a clarification first');
    return;
  }
  if (clarificationSending.value) return;
  clarificationSending.value = true;
  try {
    await repo.sendMessage({ conversationId: conversationId.value, text });
    closeClarificationSheet(true);
    toast('Clarification sent', 'success');
    await load();
  } catch (error) {
    toast(
      error instanceof Error ? error.message : 'Could not send the clarification',
    );
  } finally {
    clarificationSending.value = false;
  }
}

function updateActivity(question: OpenQuestion) {
  const title =
    coveredActivities.value.find(
      (activity) => activity.id === question.conflictDetails?.activityId,
    )?.title ?? 'the activity';
  toast(`Open ${title} in Core to update it`);
}

function removeKnowledge(item: KnowledgeItem) {
  uni.showModal({
    title: 'Remove this knowledge?',
    content:
      'The assistant will stop using this answer. Students may need an organizer again.',
    confirmText: 'Remove',
    confirmColor: '#B91C1C',
    success: (result) => {
      if (result.confirm) {
        void runAssistantAction(
          () => repo.removeKnowledge(conversationId.value, item.id),
          'Knowledge removed',
        );
      }
    },
  });
}

function openKnowledgeSheet(item?: KnowledgeItem) {
  editingKnowledge.value = item ?? null;
  knowledgeTopic.value = item?.topic ?? '';
  knowledgeStatement.value = item?.statement ?? '';
  knowledgeStatus.value = item?.status ?? 'answer';
  knowledgeActivityId.value = item
    ? (item.activityId ?? null)
    : (coveredActivities.value[0]?.id ?? null);
  showKnowledgeSheet.value = true;
}

function closeKnowledgeSheet() {
  showKnowledgeSheet.value = false;
  editingKnowledge.value = null;
  knowledgeTopic.value = '';
  knowledgeStatement.value = '';
  knowledgeActivityId.value = null;
}

async function saveKnowledge() {
  if (busy.value) return;
  const topic = knowledgeTopic.value.trim();
  if (!topic) {
    toast('Add a short topic');
    return;
  }
  const statement = knowledgeStatement.value.trim();
  if (!statement) {
    toast('Write what the assistant should remember');
    return;
  }
  const input = {
    topic,
    statement,
    status: knowledgeStatus.value,
    activityId: knowledgeActivityId.value,
  };
  const editing = editingKnowledge.value;
  busy.value = true;
  try {
    if (editing) {
      await repo.updateKnowledge(conversationId.value, editing.id, input);
    } else {
      await repo.addKnowledge(conversationId.value, input);
    }
    toast(editing ? 'Knowledge updated' : 'Knowledge added', 'success');
    closeKnowledgeSheet();
    await load();
  } catch (error) {
    const mapped = mapAssistantError(error);
    if (mapped) {
      toast(mapped.message);
      if (mapped.refresh) await load();
    } else {
      toast(
        error instanceof Error ? error.message : 'That action could not be completed.',
      );
    }
  } finally {
    busy.value = false;
  }
}

function linkActivity(activity: ChatActivity) {
  void runAssistantAction(
    () => repo.linkActivity(conversationId.value, activity.id),
    `${activity.title} linked`,
  );
}

function unlinkActivity(activity: ChatActivity) {
  uni.showModal({
    title: `Unlink ${activity.title}?`,
    content: 'The assistant will stop using this activity’s details in this group.',
    confirmText: 'Unlink',
    confirmColor: '#B91C1C',
    success: (result) => {
      if (result.confirm) {
        void runAssistantAction(
          () => repo.unlinkActivity(conversationId.value, activity.id),
          'Activity unlinked',
        );
      }
    },
  });
}

function isEnableCandidateDisabled(activity: ChatActivity): boolean {
  if (enableSelectedIds.value.includes(activity.id)) return false;
  return (
    Boolean(enableSelectedOrgKey.value) && activity.orgId !== enableSelectedOrgKey.value
  );
}

function toggleEnableActivity(activity: ChatActivity) {
  if (isEnableCandidateDisabled(activity)) {
    toast('Same organization only');
    return;
  }
  if (enableSelectedIds.value.includes(activity.id)) {
    enableSelectedIds.value = enableSelectedIds.value.filter((id) => id !== activity.id);
  } else {
    enableSelectedIds.value = [...enableSelectedIds.value, activity.id];
  }
}

function enableAssistantForGroup() {
  if (busy.value || !group.value) return;
  if (!enableSelectionReady.value) {
    toast('Pick an activity to enable the assistant');
    return;
  }
  const groupOrgId = group.value.orgNumericId ?? undefined;
  const activityIds = enableSelectedIds.value.slice();
  const input: EnableAssistantInput = { mode: 'auto' };
  if (groupOrgId !== undefined) input.orgId = groupOrgId;
  if (activityIds.length > 0) input.activityIds = activityIds;
  void runAssistantAction(
    async () => {
      await repo.enableAssistant(conversationId.value, input);
      enableSelectedIds.value = [];
    },
    'Group assistant enabled',
  );
}

function setMode(mode: AssistantMode) {
  if (mode === assistantMode.value) return;
  void runAssistantAction(
    () => repo.updateAssistantSettings(conversationId.value, { mode }),
    mode === 'off'
      ? 'Assistant turned off'
      : mode === 'mention_only'
        ? 'Assistant set to mention only'
        : 'Assistant set to auto-answer',
  );
}

function pauseAssistant(minutes: number | null) {
  if (minutes === null) {
    void runAssistantAction(
      () => repo.updateAssistantSettings(conversationId.value, { pausedUntil: null }),
      'Assistant resumed',
    );
    return;
  }
  if (minutes >= 720) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    void runAssistantAction(
      () =>
        repo.updateAssistantSettings(conversationId.value, {
          pausedUntil: tomorrow.toISOString(),
        }),
      'Assistant paused until tomorrow',
    );
    return;
  }
  void runAssistantAction(
    () => repo.updateAssistantSettings(conversationId.value, { pauseMinutes: minutes }),
    `Assistant paused for ${minutes / 60} hour${minutes === 60 ? '' : 's'}`,
  );
}

function leaveGroup() {
  uni.showModal({
    title: 'Leave this group?',
    content: 'You will need an invite link to rejoin.',
    confirmText: 'Leave',
    confirmColor: '#B91C1C',
    success: (result) => {
      if (!result.confirm) return;
      void (async () => {
        try {
          await repo.leaveGroup(conversationId.value);
          uni.showToast({ title: 'You left the group', icon: 'none' });
          setTimeout(() => {
            uni.navigateBack({
              fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) }),
            });
          }, 300);
        } catch (error) {
          toast(leaveErrorMessage(error, 'Could not leave the group'));
        }
      })();
    },
  });
}

function deleteGroup() {
  uni.showModal({
    title: 'Delete this group?',
    content:
      'This deletes the group, its messages, the assistant’s knowledge and all open questions for everyone.',
    confirmText: 'Delete',
    confirmColor: '#B91C1C',
    success: (result) => {
      if (!result.confirm) return;
      void (async () => {
        try {
          await repo.deleteGroup(conversationId.value);
          uni.showToast({ title: 'Group deleted', icon: 'none' });
          setTimeout(() => {
            uni.reLaunch({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) });
          }, 300);
        } catch (error) {
          toast(error instanceof Error ? error.message : 'Could not delete the group');
        }
      })();
    },
  });
}

function goBack() {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) }),
  });
}

onLoad((query) => {
  conversationId.value = String(query?.conversationId ?? '');
  if (String(query?.panel ?? '') === 'leader') {
    activeTab.value = 'assistant';
  }
  if (!conversationId.value) {
    errorMessage.value = 'Missing group id.';
    loading.value = false;
    return;
  }
  void load();
});

onShow(() => {
  if (loadedOnce) void load();
});
</script>

<template>
  <view class="info-page">
    <view class="info-header">
      <view class="header-btn" @click="goBack">
        <up-icon name="arrow-left" color="#18181b" size="20" />
      </view>
      <text class="header-title">Group info</text>
      <view
        v-if="canViewInvite"
        class="header-btn header-btn--ghost"
        @click="showInvite = true"
      >
        <up-icon name="share" color="#18181b" size="18" />
      </view>
      <view v-else class="header-spacer" />
    </view>

    <view v-if="loading && !detail" class="info-skeleton">
      <view class="skeleton-hero" />
      <view class="skeleton-card" />
      <view class="skeleton-card skeleton-card--short" />
      <view class="skeleton-card" />
    </view>

    <view v-else-if="errorMessage" class="info-state">
      <view class="info-state-icon">!</view>
      <text class="info-state-title">Could not load group info</text>
      <text class="info-state-text">{{ errorMessage }}</text>
      <button class="info-state-btn" @click="load()">Try again</button>
      <button class="info-state-ghost" @click="goBack">Back</button>
    </view>

    <view v-else-if="detail && group" class="info-content">
      <view v-if="isLeader || canManageAssistant" class="tab-bar">
        <view
          :class="['tab', { 'tab--active': activeTab === 'group' }]"
          @click="switchTab('group')"
        >
          <text>Group</text>
        </view>
        <view
          :class="['tab', { 'tab--active': activeTab === 'assistant' }]"
          @click="switchTab('assistant')"
        >
          <text>Assistant</text>
          <text v-if="assistantAttention" class="tab-badge">{{ assistantAttention }}</text>
        </view>
      </view>

      <template v-if="!(isLeader || canManageAssistant) || activeTab === 'group'">
        <view class="hero-card">
          <view class="hero-top">
            <ChatAvatar :name="group.name" :seed="group.id" :size="120" group ring />
            <view class="hero-copy">
              <text class="hero-name">{{ group.name }}</text>
              <text class="hero-meta">
                {{ group.memberCount }} {{ group.memberCount === 1 ? 'member' : 'members' }}
                <template v-if="isMock">
                  · {{ coveredActivities.length }}
                  {{ coveredActivities.length === 1 ? 'activity' : 'activities' }}
                </template>
              </text>
            </view>
          </view>
          <text v-if="group.description" class="hero-description">{{ group.description }}</text>
          <view v-if="canViewInvite" class="hero-actions">
            <view class="invite-btn" @click="showInvite = true">
              <up-icon name="plus-people-fill" color="#ffffff" size="18" />
              <text>Invite people</text>
            </view>
            <view v-if="inviteLink" class="share-btn" @click="copyInvite">
              <up-icon name="share" color="#3f3f46" size="17" />
              <text>Copy link</text>
            </view>
          </view>
        </view>

        <view
          v-if="(isMock || isLeader || canManageAssistant) && !assistantUnavailable"
          class="assistant-card"
          :class="{ 'assistant-card--paused': assistantPaused || assistantMode === 'off' }"
        >
          <view class="assistant-mark">✦</view>
          <view class="assistant-copy">
            <view class="assistant-title-row">
              <text class="assistant-title">Group assistant</text>
              <text
                :class="[
                  'assistant-state',
                  {
                    'assistant-state--off': assistantMode === 'off',
                    'assistant-state--paused': assistantPaused,
                  },
                ]"
              >
                {{ assistantStateLabel }}
              </text>
            </view>
            <text class="assistant-text">
              {{
                assistantPaused
                  ? `Paused${pausedLabel ? ` until ${pausedLabel}` : ''}. Questions will wait.`
                  : assistantMode === 'off'
                    ? 'Off. It won’t answer or learn until a leader turns it back on.'
                    : assistantMode === 'mention_only'
                      ? 'Answers only when someone mentions @assistant.'
                      : 'Answers activity questions from its details and what leaders say.'
              }}
            </text>
          </view>
          <text
            v-if="canManageAssistant"
            class="assistant-manage"
            @click="switchTab('assistant')"
          >Manage</text>
        </view>

        <view v-if="isMock || coveredActivities.length" class="section-card">
          <view class="section-head">
            <text class="section-title">Activities</text>
            <text class="section-count">{{ coveredActivities.length }}</text>
          </view>
          <view v-if="coveredActivities.length" class="activity-chips">
            <view v-for="activity in coveredActivities" :key="activity.id" class="activity-chip">
              <text class="activity-chip-icon">◎</text>
              <view class="activity-chip-copy">
                <text class="activity-chip-title">{{ activity.title }}</text>
                <text class="activity-chip-meta">{{ activity.dateLabel }} · {{ activity.venue }}</text>
              </view>
            </view>
          </view>
          <view v-else class="section-empty">
            <text class="section-empty-title">No activities linked</text>
            <text class="section-empty-text">
              {{
                canManageAssistant
                  ? 'Open the Assistant tab to link one so the assistant can answer from its details.'
                  : 'The organizers can link activities here.'
              }}
            </text>
          </view>
        </view>

        <view class="section-card">
          <view class="section-head">
            <view class="section-title-row">
              <text class="section-title">Members</text>
              <text class="section-count">{{ group.memberCount }}</text>
            </view>
            <text v-if="isLeader" class="section-action" @click="showAddLeader = true">Add leader</text>
          </view>

          <!-- TODO(F8): re-enable group assistant participant when AI consumer ships -->
          <view v-if="isMock" class="member-row member-row--agent">
            <ChatAvatar name="Assistant" :size="76" agent />
            <view class="member-copy">
              <view class="member-name-row">
                <text class="member-name">Assistant</text>
                <text class="agent-badge">AI</text>
              </view>
              <text class="member-role">Group assistant</text>
            </view>
            <text class="member-note">Participant</text>
          </view>

          <view
            v-for="member in members"
            :key="member.id"
            class="member-row"
            @longpress="isLeader && openMemberActions(member)"
          >
            <ChatAvatar :name="member.name" :seed="member.id" :size="76" />
            <view class="member-copy">
              <view class="member-name-row">
                <text class="member-name">{{ member.name }}</text>
                <text v-if="member.id === viewer.id" class="you-tag">You</text>
                <text v-if="member.role === 'leader'" class="leader-badge">Leader</text>
              </view>
              <text class="member-role">{{ member.headline ?? 'Member' }}</text>
            </view>
            <view
              v-if="isLeader"
              class="member-manage"
              @click="openMemberActions(member)"
            >
              <up-icon name="more-dot-fill" color="#71717a" size="18" />
            </view>
          </view>
          <text v-if="displayedMembersNote" class="members-note">{{ displayedMembersNote }}</text>
        </view>

        <view class="section-card danger-card">
          <text class="danger-title">Group controls</text>
          <view class="danger-row" @click="leaveGroup">
            <view class="danger-copy">
              <text class="danger-label">Leave group</text>
              <text class="danger-text">You can rejoin with an invite link.</text>
            </view>
            <up-icon name="arrow-right" color="#71717a" size="15" />
          </view>
          <view
            v-if="isLeader"
            class="danger-row"
            @click="deleteGroup"
          >
            <view class="danger-copy">
              <text class="danger-label danger-label--delete">Delete group</text>
              <text class="danger-text">Deletes messages, knowledge and open questions for everyone.</text>
            </view>
            <up-icon name="trash" color="#dc2626" size="17" />
          </view>
        </view>
      </template>

      <template v-else>
        <view class="assistant-panel-head">
          <view class="assistant-panel-mark">L</view>
          <view class="assistant-panel-copy">
            <text class="assistant-panel-title">Assistant</text>
            <text class="assistant-panel-subtitle">Only group leaders and authorized organization members can see this.</text>
          </view>
        </view>

        <view v-if="assistantUnavailable" class="assistant-unavailable-card">
          <text class="assistant-unavailable-title">Assistant unavailable right now</text>
          <text class="assistant-unavailable-text">
            Assistant is temporarily unavailable. Group chat continues normally.
          </text>
          <button
            class="assistant-unavailable-retry"
            :disabled="busy"
            @click="retryAssistant"
          >
            {{ busy ? 'Retrying…' : 'Retry' }}
          </button>
        </view>

        <template v-else>
          <template v-if="assistantEnabled">
            <ConflictsPanel
              :conflicts="conflicts"
              :busy="busy"
              @resolve="resolveConflict"
              @update-activity="updateActivity"
              @jump="jumpToQuestion"
            />
            <OpenQuestionsPanel
              :questions="openQuestions"
              @jump="jumpToQuestion"
              @dismiss="dismissQuestion"
            />
            <KnowledgeList
              :items="detail.knowledge"
              @remove="removeKnowledge"
              @edit="openKnowledgeSheet"
              @add="openKnowledgeSheet()"
              @jump="jumpToMessage"
            />
          </template>

          <view v-else-if="canEnableAssistant" class="enable-assistant-card">
            <view class="enable-assistant-head">
              <view class="enable-assistant-mark">✦</view>
              <view class="enable-assistant-copy">
                <text class="enable-assistant-title">Enable Group Assistant</text>
                <text class="enable-assistant-text">
                  {{
                    enableNeedsActivitySelection
                      ? 'Pick the activities this group should cover, then turn on the assistant.'
                      : `Turn on the assistant for ${group.orgName || 'this organization'} and its linked activities.`
                  }}
                </text>
              </view>
            </view>

            <view
              v-if="enableNeedsActivitySelection && enableCandidates.length"
              class="enable-activity-list"
            >
              <view
                v-for="activity in enableCandidates"
                :key="activity.id"
                :class="[
                  'enable-activity-row',
                  {
                    'enable-activity-row--selected': enableSelectedIds.includes(activity.id),
                    'enable-activity-row--disabled': isEnableCandidateDisabled(activity),
                  },
                ]"
                @click="toggleEnableActivity(activity)"
              >
                <view class="enable-activity-icon">◎</view>
                <view class="enable-activity-copy">
                  <text class="enable-activity-title">{{ activity.title }}</text>
                  <text class="enable-activity-meta">{{ activity.dateLabel }} · {{ activity.venue }}</text>
                </view>
                <view
                  :class="[
                    'enable-activity-check',
                    { 'enable-activity-check--on': enableSelectedIds.includes(activity.id) },
                  ]"
                >
                  <up-icon
                    v-if="enableSelectedIds.includes(activity.id)"
                    name="checkmark"
                    size="12"
                    color="#ffffff"
                  />
                </view>
              </view>
              <text
                v-if="
                  enableSelectedIds.length &&
                  enableCandidates.some((activity) => activity.orgId !== enableSelectedOrgKey)
                "
                class="enable-org-hint"
              >Same organization only</text>
            </view>

            <button
              class="enable-assistant-btn"
              :disabled="busy || !enableSelectionReady"
              @click="enableAssistantForGroup"
            >
              {{ busy ? 'Working…' : 'Enable assistant' }}
            </button>
          </view>

          <view v-else-if="assistantEnableMuted" class="enable-assistant-muted">
            <text class="enable-assistant-muted-text">
              Only an organization president, authorized member, or activity creator can enable the assistant for a group.
            </text>
          </view>

          <LinkedActivities
            v-if="canManageAssistant && (coveredActivities.length || linkableActivities.length)"
            :covered="coveredActivities"
            :linkable="linkableActivities"
            :can-manage="canManageAssistant"
            @link="linkActivity"
            @unlink="unlinkActivity"
          />
          <AssistantSettings
            v-if="assistantEnabled"
            :mode="assistantMode"
            :paused="assistantPaused"
            :paused-label="pausedLabel"
            @mode="setMode"
            @pause="pauseAssistant"
          />
        </template>
      </template>

      <text v-if="isMock" class="demo-note">Previewing with demo data. Role: {{ viewer.name }}.</text>
    </view>

    <ChatSheet
      :show="showInvite && canViewInvite"
      :title="`Invite to ${group?.name || 'this group'}`"
      subtitle="Anyone with this link can join the group."
      @close="showInvite = false"
    >
      <template v-if="canViewInvite">
        <view class="invite-preview">
          <view class="invite-preview-icon">#</view>
          <view class="invite-preview-copy">
            <text class="invite-preview-name">{{ group?.name }}</text>
            <text class="invite-preview-meta">{{ inviteAssistantMeta }}</text>
          </view>
        </view>
        <view v-if="!isMock && inviteToken" class="invite-code-row">
          <view class="invite-code-copy">
            <text class="invite-code-label">Invite code</text>
            <text class="invite-code-value">{{ inviteToken }}</text>
          </view>
          <text class="invite-code-meta">{{ inviteUsesLabel }}</text>
        </view>
        <view v-if="inviteLink" class="invite-link-box">
          <text class="invite-link-text">{{ inviteLink }}</text>
        </view>
        <view v-else-if="!isMock" class="invite-empty">
          <text class="invite-empty-title">No active invite link</text>
          <text class="invite-empty-text">
            Generate a new link to invite people to this group.
          </text>
        </view>
        <button v-if="inviteLink" class="invite-copy-btn" @click="copyInvite">
          Copy invite link
        </button>
        <button v-if="inviteLink" class="invite-preview-btn" @click="previewInvite">
          Preview invite page
        </button>
        <view v-if="!isMock" class="invite-manage">
          <view class="invite-manage-field">
            <text class="invite-manage-label">Max uses (optional)</text>
            <input
              v-model="maxUsesInput"
              class="invite-manage-input"
              type="number"
              placeholder="Leave blank for unlimited"
              placeholder-class="invite-manage-placeholder"
              :maxlength="6"
            />
          </view>
          <button class="invite-generate-btn" :disabled="busy" @click="generateInvite">
            {{ busy ? 'Working…' : 'Generate new link' }}
          </button>
          <button
            v-if="inviteToken"
            class="invite-revoke-btn"
            :disabled="busy"
            @click="revokeInvite"
          >
            Revoke link
          </button>
        </view>
      </template>
    </ChatSheet>

    <ChatSheet
      :show="showClarificationSheet"
      title="Post a clarification? (optional)"
      subtitle="Students will see this as a message from you."
      @close="closeClarificationSheet"
    >
      <text v-if="clarificationForeignNote" class="clarification-note">
        {{ clarificationForeignNote }}
      </text>
      <textarea
        v-model="clarificationText"
        class="knowledge-input"
        :maxlength="1000"
        :show-confirm-bar="false"
        placeholder="Add a quick update for students…"
        placeholder-class="knowledge-placeholder"
      />
      <button
        class="knowledge-save"
        :disabled="clarificationSending"
        @click="sendClarification"
      >
        {{ clarificationSending ? 'Sending…' : 'Send to group' }}
      </button>
      <button
        class="clarification-skip"
        :disabled="clarificationSending"
        @click="closeClarificationSheet"
      >
        Done without posting
      </button>
    </ChatSheet>

    <ChatSheet
      :show="showKnowledgeSheet"
      :title="editingKnowledge ? 'Edit knowledge' : 'Add knowledge'"
      subtitle="The assistant reuses this when students ask. You can remove it any time."
      @close="closeKnowledgeSheet"
    >
      <view class="knowledge-form-row">
        <text class="knowledge-form-label">Topic</text>
        <input
          v-model="knowledgeTopic"
          class="knowledge-topic-input"
          :maxlength="120"
          placeholder="e.g. Laptop, Parking, Certificates"
          placeholder-class="knowledge-placeholder"
        />
      </view>
      <view class="knowledge-form-row">
        <text class="knowledge-form-label">Statement</text>
        <textarea
          v-model="knowledgeStatement"
          class="knowledge-input"
          :maxlength="1000"
          :show-confirm-bar="false"
          placeholder="e.g. Java is fine for the submission."
          placeholder-class="knowledge-placeholder"
        />
      </view>
      <view class="knowledge-form-row">
        <text class="knowledge-form-label">Status</text>
        <view class="knowledge-chips">
          <view
            :class="['knowledge-chip', { 'knowledge-chip--active': knowledgeStatus === 'answer' }]"
            @click="knowledgeStatus = 'answer'"
          >Answer</view>
          <view
            :class="['knowledge-chip', { 'knowledge-chip--active': knowledgeStatus === 'pending' }]"
            @click="knowledgeStatus = 'pending'"
          >Not decided yet</view>
        </view>
      </view>
      <view v-if="coveredActivities.length" class="knowledge-form-row">
        <text class="knowledge-form-label">About</text>
        <view class="knowledge-chips">
          <view
            :class="['knowledge-chip', { 'knowledge-chip--active': knowledgeActivityId === null }]"
            @click="knowledgeActivityId = null"
          >General (this group)</view>
          <view
            v-for="activity in coveredActivities"
            :key="activity.id"
            :class="['knowledge-chip', { 'knowledge-chip--active': knowledgeActivityId === activity.id }]"
            @click="knowledgeActivityId = activity.id"
          >{{ activity.title }}</view>
        </view>
      </view>
      <button class="knowledge-save" :disabled="busy" @click="saveKnowledge">
        {{
          busy
            ? 'Saving…'
            : editingKnowledge
              ? 'Save changes'
              : 'Add knowledge'
        }}
      </button>
    </ChatSheet>

    <ChatSheet
      :show="showAddLeader"
      title="Add a leader"
      subtitle="Leaders can answer questions, manage the assistant and invite people."
      @close="showAddLeader = false"
    >
      <scroll-view scroll-y class="leader-picker">
        <view
          v-for="member in addableMembers"
          :key="member.id"
          class="leader-picker-row"
          @click="addLeader(member)"
        >
          <ChatAvatar :name="member.name" :seed="member.id" :size="68" />
          <view class="leader-picker-copy">
            <text class="leader-picker-name">{{ member.name }}</text>
            <text class="leader-picker-role">{{ member.headline ?? 'Member' }}</text>
          </view>
          <text class="leader-picker-action">Make leader</text>
        </view>
        <view v-if="!addableMembers.length" class="leader-picker-empty">
          Everyone in this group is already a leader.
        </view>
      </scroll-view>
    </ChatSheet>

    <ChatActionSheet
      :show="showMemberActions"
      :title="memberSheetTitle"
      subtitle="Leader permissions"
      :actions="memberActions"
      @select="selectMemberAction"
      @close="showMemberActions = false"
    />
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.info-page {
  font-family: $font-family;
  -webkit-font-smoothing: antialiased;
  min-height: 100vh;
  padding: calc(20rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 32rpx
    calc(40rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: #f7f7f9;
  box-sizing: border-box;
}

.info-header {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 22rpx;
}

.header-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  box-shadow: 0 4rpx 12rpx rgba(24, 24, 27, 0.04);
}

.header-btn--ghost {
  background: #f4f4f5;
  border-color: transparent;
  box-shadow: none;
}

.header-spacer {
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
}

.header-title {
  flex: 1;
  text-align: center;
  font-size: 30rpx;
  font-weight: 800;
  color: #18181b;
}

.info-content {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.tab-bar {
  display: flex;
  gap: 6rpx;
  padding: 6rpx;
  border-radius: 999rpx;
  background: #ececef;
}

.tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  height: 64rpx;
  border-radius: 999rpx;
  font-size: 23rpx;
  font-weight: 700;
  color: #52525b;
}

.tab--active {
  background: #ffffff;
  color: #18181b;
  font-weight: 800;
  box-shadow: 0 4rpx 12rpx rgba(24, 24, 27, 0.08);
}

.tab-badge {
  min-width: 28rpx;
  height: 28rpx;
  line-height: 28rpx;
  padding: 0 7rpx;
  border-radius: 999rpx;
  background: #f59e0b;
  color: #ffffff;
  font-size: 16rpx;
  font-weight: 800;
  text-align: center;
  box-sizing: border-box;
}

.hero-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 28rpx;
  border-radius: 28rpx;
  background: linear-gradient(145deg, #ffffff 0%, #fffafa 100%);
  border: 1rpx solid #f3e7e7;
  box-shadow: 0 14rpx 32rpx rgba(24, 24, 27, 0.06);
}

.hero-top {
  display: flex;
  align-items: center;
  gap: 20rpx;
}

.hero-copy {
  display: flex;
  flex-direction: column;
  gap: 5rpx;
  min-width: 0;
}

.hero-name {
  font-size: 38rpx;
  line-height: 1.2;
  font-weight: 800;
  color: #18181b;
}

.hero-meta {
  font-size: 20rpx;
  line-height: 1.4;
  color: #71717a;
}

.hero-description {
  font-size: 23rpx;
  line-height: 1.5;
  color: #52525b;
}

.hero-actions {
  display: flex;
  gap: 12rpx;
}

.invite-btn,
.share-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  height: 80rpx;
  border-radius: 20rpx;
  font-size: 23rpx;
  font-weight: 800;
}

.invite-btn {
  flex: 1;
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  color: #ffffff;
  box-shadow: 0 10rpx 22rpx rgba(230, 57, 70, 0.22);
}

.share-btn {
  padding: 0 22rpx;
  background: #ffffff;
  border: 1rpx solid #ececef;
  color: #3f3f46;
}

.assistant-card {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 22rpx;
  border-radius: 24rpx;
  background: #fbfaff;
  border: 1rpx solid #ece7ff;
}

.assistant-card--paused {
  background: #fffbf3;
  border-color: #f8ecd2;
}

.assistant-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48rpx;
  height: 48rpx;
  flex-shrink: 0;
  border-radius: 16rpx;
  background: #ede9fe;
  color: #6d5bd0;
  font-size: 22rpx;
}

.assistant-card--paused .assistant-mark {
  background: #fef3c7;
  color: #b45309;
}

.assistant-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.assistant-title-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.assistant-title {
  font-size: 25rpx;
  font-weight: 800;
  color: #3b2f86;
}

.assistant-card--paused .assistant-title {
  color: #78350f;
}

.assistant-state {
  padding: 2rpx 8rpx;
  border-radius: 5rpx;
  background: #e9e3ff;
  color: #5b4bd6;
  font-size: 15rpx;
  font-weight: 800;
  text-transform: uppercase;
}

.assistant-state--paused {
  background: #fef3c7;
  color: #92400e;
}

.assistant-state--off {
  background: #f4f4f5;
  color: #52525b;
}

.assistant-text {
  font-size: 20rpx;
  line-height: 1.4;
  color: #5b4bd6;
}

.assistant-card--paused .assistant-text {
  color: #92400e;
}

.assistant-manage {
  flex-shrink: 0;
  font-size: 20rpx;
  font-weight: 800;
  color: #6d5bd0;
}

.enable-assistant-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 24rpx;
  border-radius: 24rpx;
  background: #fbfaff;
  border: 1rpx solid #ece7ff;
}

.enable-assistant-head {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
}

.enable-assistant-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48rpx;
  height: 48rpx;
  flex-shrink: 0;
  border-radius: 16rpx;
  background: #ede9fe;
  color: #6d5bd0;
  font-size: 22rpx;
}

.enable-assistant-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.enable-assistant-title {
  font-size: 26rpx;
  font-weight: 800;
  color: #3b2f86;
}

.enable-assistant-text {
  font-size: 20rpx;
  line-height: 1.45;
  color: #5b4bd6;
}

.enable-activity-list {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.enable-activity-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 14rpx;
  border-radius: 16rpx;
  background: #ffffff;
  border: 1rpx solid #eceef2;
}

.enable-activity-row--selected {
  border-color: #d6cdfa;
  background: #f7f4ff;
}

.enable-activity-row--disabled {
  opacity: 0.45;
}

.enable-activity-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42rpx;
  height: 42rpx;
  flex-shrink: 0;
  border-radius: 12rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 20rpx;
}

.enable-activity-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.enable-activity-title {
  font-size: 22rpx;
  font-weight: 700;
  color: #27272a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.enable-activity-meta {
  font-size: 18rpx;
  color: #71717a;
}

.enable-activity-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34rpx;
  height: 34rpx;
  flex-shrink: 0;
  border-radius: 50%;
  border: 2rpx solid #d4d4d8;
  background: #ffffff;
  box-sizing: border-box;
}

.enable-activity-check--on {
  border-color: #6d5bd0;
  background: #6d5bd0;
}

.enable-org-hint {
  font-size: 18rpx;
  font-weight: 700;
  color: #b45309;
}

.enable-assistant-btn {
  margin: 0;
  height: 76rpx;
  line-height: 76rpx;
  border: none;
  border-radius: 18rpx;
  background: linear-gradient(135deg, #6d5bd0 0%, #8b7cf6 100%);
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 800;
}

.enable-assistant-btn:disabled {
  opacity: 0.55;
}

.enable-assistant-btn::after {
  border: none;
}

.enable-assistant-muted {
  padding: 20rpx 24rpx;
  border-radius: 20rpx;
  background: #f7f7f9;
  border: 1rpx solid #efeff1;
}

.enable-assistant-muted-text {
  font-size: 20rpx;
  line-height: 1.45;
  color: #71717a;
}

.section-card {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  padding: 24rpx;
  border-radius: 24rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  box-shadow: 0 10rpx 24rpx rgba(24, 24, 27, 0.04);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.section-title-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.section-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.section-count {
  min-width: 34rpx;
  height: 34rpx;
  line-height: 34rpx;
  padding: 0 8rpx;
  border-radius: 999rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 18rpx;
  font-weight: 800;
  text-align: center;
  box-sizing: border-box;
}

.section-action {
  font-size: 21rpx;
  font-weight: 800;
  color: #e63946;
}

.activity-chips {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.activity-chip {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 14rpx 16rpx;
  border-radius: 18rpx;
  background: #fafafa;
  border: 1rpx solid #f2f2f4;
}

.activity-chip-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
  border-radius: 12rpx;
  background: #f0f0f2;
  color: #52525b;
  font-size: 20rpx;
}

.activity-chip-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.activity-chip-title {
  font-size: 23rpx;
  font-weight: 700;
  color: #27272a;
}

.activity-chip-meta {
  font-size: 19rpx;
  color: #71717a;
}

.section-empty {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 8rpx 0;
}

.section-empty-title {
  font-size: 23rpx;
  font-weight: 700;
  color: #3f3f46;
}

.section-empty-text {
  font-size: 20rpx;
  line-height: 1.4;
  color: #71717a;
}

.assistant-panel-head {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 4rpx 4rpx 0;
}

.assistant-panel-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56rpx;
  height: 56rpx;
  border-radius: 18rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 800;
}

.assistant-panel-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.assistant-panel-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.assistant-panel-subtitle {
  font-size: 19rpx;
  color: #71717a;
}

.member-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 0;
  border-bottom: 1rpx solid #f6f6f7;
}

.member-row:last-of-type {
  border-bottom: none;
}

.member-row--agent {
  padding-top: 0;
}

.member-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.member-name-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}

.member-name {
  font-size: 25rpx;
  font-weight: 700;
  color: #27272a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.member-role {
  font-size: 19rpx;
  color: #71717a;
}

.leader-badge {
  flex-shrink: 0;
  padding: 2rpx 7rpx;
  border-radius: 5rpx;
  background: #fef3c7;
  color: #92400e;
  font-size: 15rpx;
  font-weight: 800;
}

.agent-badge {
  flex-shrink: 0;
  padding: 2rpx 7rpx;
  border-radius: 5rpx;
  background: #ede9fe;
  color: #5b4bd6;
  font-size: 15rpx;
  font-weight: 800;
}

.you-tag {
  flex-shrink: 0;
  padding: 2rpx 7rpx;
  border-radius: 5rpx;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 15rpx;
  font-weight: 800;
}

.member-note {
  font-size: 18rpx;
  color: #71717a;
}

.member-manage {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48rpx;
  height: 48rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #fafafa;
}

.members-note {
  padding-top: 10rpx;
  font-size: 18rpx;
  color: #71717a;
  text-align: center;
}

.danger-card {
  gap: 4rpx;
}

.danger-title {
  font-size: 23rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
  text-transform: uppercase;
  color: #71717a;
  margin-bottom: 6rpx;
}

.danger-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 16rpx 0;
  border-top: 1rpx solid #f6f6f7;
}

.danger-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.danger-label {
  font-size: 24rpx;
  font-weight: 700;
  color: #27272a;
}

.danger-label--delete {
  color: #b91c1c;
}

.danger-text {
  font-size: 19rpx;
  line-height: 1.4;
  color: #71717a;
}

.demo-note {
  text-align: center;
  font-size: 18rpx;
  color: #71717a;
}

.invite-preview {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 18rpx;
  border-radius: 20rpx;
  background: #fafafa;
}

.invite-preview-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72rpx;
  height: 72rpx;
  border-radius: 22rpx;
  background: linear-gradient(145deg, #e63946 0%, #ff8c42 100%);
  color: #ffffff;
  font-size: 30rpx;
  font-weight: 800;
}

.invite-preview-copy {
  display: flex;
  flex-direction: column;
  gap: 3rpx;
}

.invite-preview-name {
  font-size: 26rpx;
  font-weight: 800;
  color: #18181b;
}

.invite-preview-meta {
  font-size: 20rpx;
  color: #71717a;
}

.invite-link-box {
  padding: 16rpx;
  border-radius: 16rpx;
  background: #f7f7f9;
  border: 1rpx solid #efeff1;
}

.invite-link-text {
  font-size: 19rpx;
  line-height: 1.4;
  color: #52525b;
  word-break: break-all;
}

.invite-copy-btn,
.invite-preview-btn {
  margin: 0;
  height: 86rpx;
  line-height: 86rpx;
  border: none;
  border-radius: 20rpx;
  font-size: 25rpx;
  font-weight: 800;
}

.invite-copy-btn {
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  color: #ffffff;
}

.invite-preview-btn {
  background: #f4f4f5;
  color: #52525b;
}

.invite-code-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  padding: 14rpx 16rpx;
  border-radius: 16rpx;
  background: #fafafa;
  border: 1rpx solid #efeff1;
}

.invite-code-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.invite-code-label {
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.6rpx;
  text-transform: uppercase;
  color: #71717a;
}

.invite-code-value {
  font-size: 26rpx;
  font-weight: 800;
  letter-spacing: 1rpx;
  color: #18181b;
  word-break: break-all;
}

.invite-code-meta {
  flex-shrink: 0;
  font-size: 18rpx;
  color: #71717a;
}

.invite-empty {
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  padding: 16rpx;
  border-radius: 16rpx;
  background: #fafafa;
  border: 1rpx dashed #e4e4e7;
}

.invite-empty-title {
  font-size: 23rpx;
  font-weight: 800;
  color: #3f3f46;
}

.invite-empty-text {
  font-size: 20rpx;
  line-height: 1.4;
  color: #71717a;
}

.invite-manage {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  padding-top: 4rpx;
}

.invite-manage-field {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.invite-manage-label {
  font-size: 20rpx;
  font-weight: 700;
  color: #3f3f46;
}

.invite-manage-input {
  width: 100%;
  height: 78rpx;
  padding: 0 18rpx;
  border-radius: 16rpx;
  background: #f7f7f9;
  border: 1rpx solid #efeff1;
  font-size: 24rpx;
  color: #18181b;
  box-sizing: border-box;
}

.invite-manage-placeholder {
  color: #a1a1aa;
}

.invite-generate-btn,
.invite-revoke-btn {
  margin: 0;
  height: 84rpx;
  line-height: 84rpx;
  border: none;
  border-radius: 20rpx;
  font-size: 24rpx;
  font-weight: 800;
}

.invite-generate-btn {
  background: #18181b;
  color: #ffffff;
}

.invite-revoke-btn {
  background: #fef2f2;
  color: #b91c1c;
  border: 1rpx solid #fecaca;
}

.invite-generate-btn[disabled],
.invite-revoke-btn[disabled] {
  opacity: 0.55;
}

.assistant-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10rpx;
  padding: 60rpx 34rpx;
  border-radius: 26rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  text-align: center;
}

.assistant-placeholder-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72rpx;
  height: 72rpx;
  border-radius: 24rpx;
  background: #f5f3ff;
  color: #6d5bd0;
  font-size: 30rpx;
}

.assistant-placeholder-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.assistant-placeholder-text {
  font-size: 21rpx;
  line-height: 1.45;
  color: #71717a;
}

.assistant-unavailable-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10rpx;
  padding: 48rpx 30rpx;
  border-radius: 24rpx;
  background: #fafafa;
  border: 1rpx dashed #e4e4e7;
  text-align: center;
}

.assistant-unavailable-title {
  font-size: 26rpx;
  font-weight: 800;
  color: #3f3f46;
}

.assistant-unavailable-text {
  font-size: 21rpx;
  line-height: 1.45;
  color: #71717a;
}

.assistant-unavailable-retry {
  margin: 10rpx 0 0;
  height: 74rpx;
  line-height: 74rpx;
  padding: 0 44rpx;
  border: none;
  border-radius: 999rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 23rpx;
  font-weight: 800;
}

.assistant-unavailable-retry[disabled] {
  opacity: 0.55;
}

.knowledge-topic-input {
  width: 100%;
  height: 82rpx;
  padding: 0 18rpx;
  border-radius: 18rpx;
  background: #f7f7f9;
  border: 1rpx solid #efeff1;
  font-size: 24rpx;
  color: #18181b;
  box-sizing: border-box;
}

.knowledge-input {
  width: 100%;
  min-height: 150rpx;
  padding: 18rpx;
  border-radius: 18rpx;
  background: #f7f7f9;
  border: 1rpx solid #efeff1;
  font-size: 24rpx;
  line-height: 1.5;
  color: #18181b;
  box-sizing: border-box;
}

.knowledge-placeholder {
  color: #71717a;
}

.knowledge-form-row {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.knowledge-form-label {
  font-size: 19rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
  text-transform: uppercase;
  color: #71717a;
}

.knowledge-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.knowledge-chip {
  padding: 9rpx 16rpx;
  border-radius: 999rpx;
  background: #fafafa;
  border: 1rpx solid #efeff1;
  font-size: 20rpx;
  font-weight: 600;
  color: #52525b;
}

.knowledge-chip--active {
  background: #f5f3ff;
  border-color: #ddd6fe;
  color: #5b4bd6;
  font-weight: 800;
}

.knowledge-save {
  margin: 6rpx 0 0;
  height: 86rpx;
  line-height: 86rpx;
  border: none;
  border-radius: 20rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 25rpx;
  font-weight: 800;
}

.knowledge-save[disabled] {
  opacity: 0.55;
}

.clarification-note {
  padding: 14rpx 16rpx;
  border-radius: 14rpx;
  background: #f5f3ff;
  color: #5b4bd6;
  font-size: 20rpx;
  line-height: 1.4;
}

.clarification-skip {
  margin: 0;
  height: 80rpx;
  line-height: 80rpx;
  border: none;
  border-radius: 20rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 24rpx;
  font-weight: 700;
}

.clarification-skip[disabled] {
  opacity: 0.55;
}

.leader-picker {
  max-height: 52vh;
}

.leader-picker-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 4rpx;
  border-bottom: 1rpx solid #f6f6f7;
}

.leader-picker-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.leader-picker-name {
  font-size: 25rpx;
  font-weight: 700;
  color: #27272a;
}

.leader-picker-role {
  font-size: 19rpx;
  color: #71717a;
}

.leader-picker-action {
  font-size: 20rpx;
  font-weight: 800;
  color: #e63946;
}

.leader-picker-empty {
  padding: 30rpx;
  text-align: center;
  font-size: 22rpx;
  color: #71717a;
}

.info-skeleton {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.skeleton-hero {
  height: 320rpx;
  border-radius: 28rpx;
  background: #ffffff;
  border: 1rpx solid #f4f4f5;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-card {
  height: 220rpx;
  border-radius: 24rpx;
  background: #ffffff;
  border: 1rpx solid #f4f4f5;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-card--short {
  height: 140rpx;
}

.info-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10rpx;
  padding: 60rpx 30rpx;
  text-align: center;
}

.info-state-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 80rpx;
  height: 80rpx;
  border-radius: 50%;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 34rpx;
  font-weight: 800;
}

.info-state-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.info-state-text {
  font-size: 22rpx;
  color: #71717a;
}

.info-state-btn,
.info-state-ghost {
  width: 300rpx;
  margin: 8rpx 0 0;
  height: 80rpx;
  line-height: 80rpx;
  border: none;
  border-radius: 20rpx;
  font-size: 24rpx;
  font-weight: 700;
}

.info-state-btn {
  background: #18181b;
  color: #ffffff;
}

.info-state-ghost {
  background: #ffffff;
  border: 1rpx solid #ececef;
  color: #52525b;
}

.info-page :deep(button::after) {
  border: none;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
