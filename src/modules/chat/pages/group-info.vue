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
    confirmColor: '#B42318',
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
      confirmColor: '#B42318',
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
    confirmColor: '#B42318',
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
    confirmColor: '#B42318',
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
    confirmColor: '#B42318',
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
    confirmColor: '#B42318',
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
      <view
        class="header-btn"
        role="button"
        tabindex="0"
        aria-label="Back"
        @click="goBack"
        @keydown.enter.prevent="goBack"
        @keydown.space.prevent="goBack"
      >
        <up-icon name="arrow-left" color="#1C1917" size="20" />
      </view>
      <text class="header-title">Group info</text>
      <view
        v-if="canViewInvite"
        class="header-btn header-btn--ghost"
        role="button"
        tabindex="0"
        aria-label="Share invite"
        @click="showInvite = true"
        @keydown.enter.prevent="showInvite = true"
        @keydown.space.prevent="showInvite = true"
      >
        <up-icon name="share" color="#1C1917" size="18" />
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
      <view v-if="isLeader || canManageAssistant" class="tab-bar" role="tablist">
        <view
          :class="['tab', { 'tab--active': activeTab === 'group' }]"
          role="tab"
          tabindex="0"
          :aria-selected="activeTab === 'group'"
          @click="switchTab('group')"
          @keydown.enter.prevent="switchTab('group')"
          @keydown.space.prevent="switchTab('group')"
        >
          <text>Group</text>
        </view>
        <view
          :class="['tab', { 'tab--active': activeTab === 'assistant' }]"
          role="tab"
          tabindex="0"
          :aria-selected="activeTab === 'assistant'"
          @click="switchTab('assistant')"
          @keydown.enter.prevent="switchTab('assistant')"
          @keydown.space.prevent="switchTab('assistant')"
        >
          <text>Assistant</text>
          <text v-if="assistantAttention" class="tab-badge">{{ assistantAttention }}</text>
        </view>
      </view>

      <template v-if="!(isLeader || canManageAssistant) || activeTab === 'group'">
        <view class="hero-card">
          <view class="hero-top">
            <ChatAvatar :name="group.name" :seed="group.id" :size="44" group gradient />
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
            <button class="invite-btn" @click="showInvite = true">
              <up-icon name="plus-people-fill" color="#FFFFFF" size="18" />
              <text>Invite people</text>
            </button>
            <button v-if="inviteLink" class="share-btn" @click="copyInvite">
              <up-icon name="share" color="#57534E" size="17" />
              <text>Copy link</text>
            </button>
          </view>
        </view>

        <view
          v-if="(isMock || isLeader || canManageAssistant) && !assistantUnavailable"
          class="assistant-card"
          :class="{ 'assistant-card--paused': assistantPaused || assistantMode === 'off' }"
        >
          <ChatAvatar name="Campusly Assistant" :size="36" agent />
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
          <view
            v-if="canManageAssistant"
            class="assistant-manage"
            role="button"
            tabindex="0"
            aria-label="Manage assistant"
            @click="switchTab('assistant')"
            @keydown.enter.prevent="switchTab('assistant')"
            @keydown.space.prevent="switchTab('assistant')"
          ><text>Manage</text></view>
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
            <view
              v-if="isLeader"
              class="section-action"
              role="button"
              tabindex="0"
              aria-label="Add leader"
              @click="showAddLeader = true"
              @keydown.enter.prevent="showAddLeader = true"
              @keydown.space.prevent="showAddLeader = true"
            ><text>Add leader</text></view>
          </view>

          <!-- TODO(F8): re-enable group assistant participant when AI consumer ships -->
          <view v-if="isMock" class="member-row member-row--agent">
            <ChatAvatar name="Assistant" :size="44" agent />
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
            <ChatAvatar :name="member.name" :seed="member.id" :size="44" />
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
              role="button"
              tabindex="0"
              :aria-label="`Manage ${member.name}`"
              @click="openMemberActions(member)"
              @keydown.enter.prevent="openMemberActions(member)"
              @keydown.space.prevent="openMemberActions(member)"
            >
              <up-icon name="more-dot-fill" color="#57534E" size="18" />
            </view>
          </view>
          <text v-if="displayedMembersNote" class="members-note">{{ displayedMembersNote }}</text>
        </view>

        <view class="section-card danger-card">
          <text class="danger-title">Group controls</text>
          <view
            class="danger-row"
            role="button"
            tabindex="0"
            aria-label="Leave group"
            @click="leaveGroup"
            @keydown.enter.prevent="leaveGroup"
            @keydown.space.prevent="leaveGroup"
          >
            <view class="danger-copy">
              <text class="danger-label">Leave group</text>
              <text class="danger-text">You can rejoin with an invite link.</text>
            </view>
            <up-icon name="arrow-right" color="#6E6862" size="15" />
          </view>
          <view
            v-if="isLeader"
            class="danger-row"
            role="button"
            tabindex="0"
            aria-label="Delete group"
            @click="deleteGroup"
            @keydown.enter.prevent="deleteGroup"
            @keydown.space.prevent="deleteGroup"
          >
            <view class="danger-copy">
              <text class="danger-label danger-label--delete">Delete group</text>
              <text class="danger-text">Deletes messages, knowledge and open questions for everyone.</text>
            </view>
            <up-icon name="trash" color="#B42318" size="17" />
          </view>
        </view>
      </template>

      <template v-else>
        <view class="assistant-panel-head">
          <ChatAvatar name="Campusly Assistant" :size="36" agent />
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
              <ChatAvatar name="Campusly Assistant" :size="36" agent />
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
                role="button"
                tabindex="0"
                :aria-label="`${enableSelectedIds.includes(activity.id) ? 'Unselect' : 'Select'} ${activity.title}`"
                @click="toggleEnableActivity(activity)"
                @keydown.enter.prevent="toggleEnableActivity(activity)"
                @keydown.space.prevent="toggleEnableActivity(activity)"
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
                    color="#FFFFFF"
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
          <view class="invite-preview-icon">
            <ChatAvatar :name="group?.name || 'Group'" :seed="group?.id || ''" :size="44" group />
          </view>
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
            role="button"
            tabindex="0"
            aria-label="Answer"
            @click="knowledgeStatus = 'answer'"
            @keydown.enter.prevent="knowledgeStatus = 'answer'"
            @keydown.space.prevent="knowledgeStatus = 'answer'"
          >Answer</view>
          <view
            :class="['knowledge-chip', { 'knowledge-chip--active': knowledgeStatus === 'pending' }]"
            role="button"
            tabindex="0"
            aria-label="Not decided yet"
            @click="knowledgeStatus = 'pending'"
            @keydown.enter.prevent="knowledgeStatus = 'pending'"
            @keydown.space.prevent="knowledgeStatus = 'pending'"
          >Not decided yet</view>
        </view>
      </view>
      <view v-if="coveredActivities.length" class="knowledge-form-row">
        <text class="knowledge-form-label">About</text>
        <view class="knowledge-chips">
          <view
            :class="['knowledge-chip', { 'knowledge-chip--active': knowledgeActivityId === null }]"
            role="button"
            tabindex="0"
            aria-label="General (this group)"
            @click="knowledgeActivityId = null"
            @keydown.enter.prevent="knowledgeActivityId = null"
            @keydown.space.prevent="knowledgeActivityId = null"
          >General (this group)</view>
          <view
            v-for="activity in coveredActivities"
            :key="activity.id"
            :class="['knowledge-chip', { 'knowledge-chip--active': knowledgeActivityId === activity.id }]"
            role="button"
            tabindex="0"
            :aria-label="activity.title"
            @click="knowledgeActivityId = activity.id"
            @keydown.enter.prevent="knowledgeActivityId = activity.id"
            @keydown.space.prevent="knowledgeActivityId = activity.id"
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
          role="button"
          tabindex="0"
          :aria-label="`Make ${member.name} a leader`"
          @click="addLeader(member)"
          @keydown.enter.prevent="addLeader(member)"
          @keydown.space.prevent="addLeader(member)"
        >
          <ChatAvatar :name="member.name" :seed="member.id" :size="44" />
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
@import '@/modules/chat/styles/chat-tokens.scss';

.info-page {
  @include chat-theme;
  min-height: 100vh;
  padding: 0 0 calc(24px + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: $chat-page;
  box-sizing: border-box;
}

.info-page :deep(button::after) {
  border: none;
}

.info-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(12px + var(--app-safe-top, env(safe-area-inset-top, 0px))) 16px 12px;
  margin-bottom: 12px;
  background: $chat-header-apricot;
  border-bottom: 1px solid $chat-apricot-border;
  box-sizing: border-box;
}

.header-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid $chat-peach-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.header-btn--ghost {
  background: rgba(255, 255, 255, 0.7);
  border-color: $chat-peach-border;
  box-shadow: none;
}

.header-spacer {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}

.header-title {
  flex: 1;
  text-align: center;
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
}

.info-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 16px;
  box-sizing: border-box;
}

.tab-bar {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
}

.tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.tab--active {
  background: $chat-surface;
  color: $chat-ink;
  font-weight: 700;
  box-shadow: $chat-elev-flat;
  border: 1px solid $chat-border;
}

.tab-badge {
  min-width: 20px;
  height: 20px;
  line-height: 20px;
  padding: 0 6px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  font-weight: 600;
  text-align: center;
  box-sizing: border-box;
  @include chat-pill-warning;
}

.hero-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.hero-top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.hero-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.hero-name {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
  word-break: break-word;
}

.hero-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.hero-description {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink-secondary;
}

.hero-actions {
  display: flex;
  gap: 8px;
}

.invite-btn,
.share-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 48px;
  margin: 0;
  padding: 0 14px;
  border-radius: $chat-radius-md;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.invite-btn {
  flex: 1;
  border: none;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.share-btn {
  background: $chat-surface;
  border: 1px solid $chat-border;
  color: $chat-ink;
  font-weight: 600;
}

.assistant-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-blush-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.assistant-card--paused {
  border-color: $chat-warn-border;
}

.assistant-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.assistant-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.assistant-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
}

.assistant-state {
  padding: 1px 8px;
  border-radius: $chat-radius-pill;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  text-transform: uppercase;
  @include chat-pill-success;
}

.assistant-state--paused {
  @include chat-pill-warning;
}

.assistant-state--off {
  @include chat-pill-neutral;
}

.assistant-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.assistant-manage {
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

.enable-assistant-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.enable-assistant-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.enable-assistant-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.enable-assistant-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
}

.enable-assistant-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.enable-activity-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.enable-activity-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.enable-activity-row--selected {
  border-color: $chat-blush-border;
  background: $chat-blush-subtle;
}

.enable-activity-row--disabled {
  opacity: 0.45;
}

.enable-activity-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  color: $chat-ink-secondary;
  font-size: $chat-text-label;
}

.enable-activity-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.enable-activity-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.enable-activity-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.enable-activity-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-sizing: border-box;
}

.enable-activity-check--on {
  border-color: $chat-brand-red;
  background: $chat-brand-red;
}

.enable-org-hint {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-warn-fg;
}

.enable-assistant-btn {
  margin: 0;
  min-height: 48px;
  padding: 0 16px;
  border: none;
  border-radius: $chat-radius-md;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
  @include chat-focus-ring;
}

.enable-assistant-btn:disabled {
  opacity: 0.55;
}

.enable-assistant-muted {
  padding: 12px 14px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
}

.enable-assistant-muted-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.section-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.section-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.section-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
}

.section-count {
  min-width: 22px;
  height: 22px;
  line-height: 22px;
  padding: 0 6px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  font-weight: 600;
  text-align: center;
  box-sizing: border-box;
  @include chat-pill-neutral;
}

.section-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.activity-chips {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.activity-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.activity-chip-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  color: $chat-ink-secondary;
  font-size: $chat-text-label;
}

.activity-chip-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.activity-chip-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.activity-chip-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.section-empty {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0;
}

.section-empty-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.section-empty-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.assistant-panel-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 2px 0;
}

.assistant-panel-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.assistant-panel-title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
}

.assistant-panel-subtitle {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.member-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 6px 0;
  border-bottom: 1px solid $chat-divider;
  box-sizing: border-box;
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
  gap: 1px;
  min-width: 0;
}

.member-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.member-name {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.member-role {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.leader-badge,
.agent-badge,
.you-tag {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.leader-badge {
  @include chat-pill-warning;
}

.agent-badge,
.you-tag {
  @include chat-pill-neutral;
}

.member-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.member-manage {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  background: $chat-soft;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.members-note {
  padding-top: 4px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  text-align: center;
}

.danger-card {
  gap: 2px;
}

.danger-title {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
  margin-bottom: 4px;
}

.danger-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 0;
  border-top: 1px solid $chat-divider;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.danger-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.danger-label {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.danger-label--delete {
  color: $chat-err-fg;
}

.danger-text {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.demo-note {
  text-align: center;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.invite-preview {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
}

.invite-preview-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}

.invite-preview-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.invite-preview-name {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.invite-preview-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.invite-link-box {
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
}

.invite-link-text {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-all;
}

.invite-copy-btn,
.invite-preview-btn {
  margin: 0;
  min-height: 48px;
  padding: 0 16px;
  border: none;
  border-radius: $chat-radius-md;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.invite-copy-btn {
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.invite-preview-btn {
  min-height: 44px;
  background: $chat-surface;
  border: 1px solid $chat-border;
  color: $chat-ink;
  font-weight: 600;
}

.invite-code-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
}

.invite-code-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.invite-code-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.invite-code-value {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: $chat-ink;
  word-break: break-all;
}

.invite-code-meta {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.invite-empty {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px dashed $chat-border;
}

.invite-empty-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.invite-empty-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.invite-manage {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}

.invite-manage-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.invite-manage-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.invite-manage-input {
  width: 100%;
  min-height: 44px;
  height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: none;
  box-shadow: inset 0 0 0 1px $chat-border;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  color: $chat-ink;
  box-sizing: border-box;
}

.invite-manage-placeholder {
  color: $chat-muted;
}

.invite-generate-btn,
.invite-revoke-btn {
  margin: 0;
  min-height: 48px;
  padding: 0 16px;
  border-radius: $chat-radius-md;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.invite-generate-btn {
  border: none;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.invite-revoke-btn {
  min-height: 44px;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  color: $chat-err-fg;
  font-weight: 600;
}

.invite-generate-btn[disabled],
.invite-revoke-btn[disabled] {
  opacity: 0.55;
}

.assistant-unavailable-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 16px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px dashed $chat-border;
  text-align: center;
}

.assistant-unavailable-title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  color: $chat-ink;
}

.assistant-unavailable-text {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.assistant-unavailable-retry {
  margin: 4px 0 0;
  min-height: 44px;
  padding: 0 20px;
  border: none;
  border-radius: $chat-radius-pill;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  box-shadow: $chat-elev-cta;
  @include chat-focus-ring;
}

.assistant-unavailable-retry[disabled] {
  opacity: 0.55;
}

.knowledge-topic-input {
  width: 100%;
  min-height: 44px;
  height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: none;
  box-shadow: inset 0 0 0 1px $chat-border;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  color: $chat-ink;
  box-sizing: border-box;
}

.knowledge-input {
  width: 100%;
  min-height: 88px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  color: $chat-ink;
  box-sizing: border-box;
}

.knowledge-placeholder {
  color: $chat-muted;
}

.knowledge-form-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.knowledge-form-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: $chat-muted;
}

.knowledge-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.knowledge-chip {
  @include chat-chip-hit(34px);
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.knowledge-chip--active {
  color: #FFFFFF;

  &::before {
    background: $chat-gradient-signature;
    border-color: transparent;
  }
}

.knowledge-save {
  margin: 4px 0 0;
  min-height: 48px;
  padding: 0 16px;
  border: none;
  border-radius: $chat-radius-md;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
  @include chat-focus-ring;
}

.knowledge-save[disabled] {
  opacity: 0.55;
}

.clarification-note {
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
}

.clarification-skip {
  margin: 0;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid $chat-border;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  color: $chat-ink-secondary;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 600;
  @include chat-focus-ring;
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
  gap: 10px;
  min-height: 56px;
  padding: 6px 2px;
  border-bottom: 1px solid $chat-divider;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.leader-picker-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.leader-picker-name {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.leader-picker-role {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.leader-picker-action {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
}

.leader-picker-empty {
  padding: 16px;
  text-align: center;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.info-skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 16px;
  box-sizing: border-box;
}

.skeleton-hero {
  height: 180px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-card {
  height: 120px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-card--short {
  height: 76px;
}

.info-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 32px;
  text-align: center;
}

.info-state-icon {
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

.info-state-title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  color: $chat-ink;
}

.info-state-text {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.info-state-btn,
.info-state-ghost {
  width: 220px;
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

.info-state-btn {
  border: none;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  box-shadow: $chat-elev-cta;
}

.info-state-ghost {
  min-height: 44px;
  background: $chat-surface;
  border: 1px solid $chat-border;
  color: $chat-ink;
  font-weight: 600;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
