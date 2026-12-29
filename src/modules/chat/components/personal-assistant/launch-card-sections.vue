<script setup lang="ts">
import { computed } from 'vue';
import type {
    LaunchCardState,
    LaunchCardView,
    LaunchNoticeGroupView,
    LaunchSectionKey,
    NoticeGroupFilter,
} from '../../utils/launch-proposal-view';
import {
    defaultSectionExpanded,
    launchNoticeEffectiveSend,
    launchNoticeSelectedCount,
} from '../../utils/launch-proposal-view';
import MarkdownBody from '../markdown-body.vue';

const props = withDefaults(
    defineProps<{
        view: LaunchCardView;
        state: LaunchCardState;
        interactive?: boolean;
        lockNote?: string;
    }>(),
    {
        interactive: false,
        lockNote: '',
    },
);

const emit = defineEmits<{
    (event: 'toggle-section', key: LaunchSectionKey): void;
    (event: 'toggle-send-notice'): void;
    (event: 'toggle-notice-group', conversationId: string): void;
    (event: 'set-notice-filter', filter: NoticeGroupFilter): void;
    (event: 'toggle-save-knowledge'): void;
    (event: 'toggle-create-group'): void;
    (event: 'toggle-publish-children'): void;
    (event: 'toggle-notice-preview'): void;
}>();

const notice = computed(() => props.view.notice);
const selectedCount = computed(() => launchNoticeSelectedCount(props.view, props.state));
const effectiveSend = computed(() =>
    launchNoticeEffectiveSend(props.view, props.state),
);
const rolesSectionVisible = computed(
    () => props.view.roles.length > 0 || props.view.canTogglePublishChildren,
);
const rolesSectionTitle = computed(() =>
    props.view.roles.length > 0
        ? `Roles & Capacity (${props.view.roleCount})`
        : 'Roles & Publishing',
);
const hasBothKinds = computed(() => {
    const current = notice.value;
    return Boolean(current && current.orgGroups.length > 0 && current.activityGroups.length > 0);
});
const visibleOrgGroups = computed<LaunchNoticeGroupView[]>(() => {
    const current = notice.value;
    if (!current) return [];
    if (props.state.noticeFilter === 'org') return current.orgGroups;
    return current.orgGroups;
});
const visibleActivityGroups = computed<LaunchNoticeGroupView[]>(() => {
    const current = notice.value;
    if (!current) return [];
    if (props.state.noticeFilter === 'org') return [];
    return current.activityGroups;
});
const noticeLong = computed(() => {
    const text = notice.value?.text ?? '';
    return text.length > 140 || text.split('\n').length > 3;
});
const noticeSectionSummary = computed(() => {
    const current = notice.value;
    if (!current) return '';
    if (!effectiveSend.value) return '📢 Off · announcement skipped';
    const parts: string[] = [];
    if (selectedCount.value > 0) {
        parts.push(`📢 ${selectedCount.value}/${current.totalEligibleCount} groups`);
    } else {
        parts.push('📢 New activity group');
    }
    if (current.totalSkippedCount > 0) {
        parts.push(`${current.totalSkippedCount} skipped`);
    }
    if (props.state.saveAsKnowledge) {
        parts.push('saves knowledge');
    }
    return parts.join(' · ');
});
const rolesSectionSummary = computed(() => {
    const view = props.view;
    if (view.roles.length === 0) {
        if (!view.canTogglePublishChildren) return '';
        return props.state.publishChildren
            ? 'Child roles publish with the host activity'
            : 'Child roles saved as drafts';
    }
    const summary = view.rolesSummary;
    if (
        (!view.roles.every((role) => role.host) || view.canTogglePublishChildren) &&
        !props.state.publishChildren
    ) {
        return summary ? `${summary} · children as drafts` : 'children as drafts';
    }
    return summary;
});

function isExpanded(key: LaunchSectionKey): boolean {
    const override = props.state.expandedSections[key];
    if (typeof override === 'boolean') return override;
    return defaultSectionExpanded(props.view, key);
}

function toggleSection(key: LaunchSectionKey): void {
    emit('toggle-section', key);
}

function isNoticeSelected(conversationId: string): boolean {
    return props.state.selectedNoticeIds.includes(conversationId);
}

function toggleGroupChip(conversationId: string): void {
    if (!props.interactive || !props.state.sendNotice) return;
    emit('toggle-notice-group', conversationId);
}

function onToggleSendNotice(): void {
    if (!props.interactive) return;
    emit('toggle-send-notice');
}

function onToggleSaveKnowledge(): void {
    if (!props.interactive || !effectiveSend.value) return;
    emit('toggle-save-knowledge');
}

function onToggleCreateGroup(): void {
    if (!props.interactive) return;
    emit('toggle-create-group');
}

function onTogglePublishChildren(): void {
    if (!props.interactive) return;
    emit('toggle-publish-children');
}

function setFilter(filter: NoticeGroupFilter): void {
    emit('set-notice-filter', filter);
}

function togglePreview(): void {
    emit('toggle-notice-preview');
}

function memberCountLabel(group: LaunchNoticeGroupView): string {
    if (typeof group.memberCount === 'number' && group.memberCount >= 0) {
        return `${group.memberCount}`;
    }
    return '';
}
</script>

<template>
  <view class="pa-launch" data-role="launch-sections">
    <!-- Event & Schedule -->
    <view
      :class="['pa-accordion', { 'pa-accordion--expanded': isExpanded('event') }]"
      data-section="event"
    >
      <view
        class="pa-accordion-head"
        role="button"
        tabindex="0"
        :aria-expanded="isExpanded('event') ? 'true' : 'false'"
        aria-label="Event and schedule"
        @click="toggleSection('event')"
        @keydown.enter.prevent="toggleSection('event')"
        @keydown.space.prevent="toggleSection('event')"
      >
        <view class="pa-accordion-head-copy">
          <text class="pa-accordion-title">Event &amp; Schedule</text>
          <text class="pa-accordion-summary">{{ view.eventSummary }}</text>
        </view>
        <text class="pa-accordion-chevron">{{ isExpanded('event') ? '▾' : '▸' }}</text>
      </view>
      <view v-show="isExpanded('event')" class="pa-accordion-body">
        <text v-if="view.description" class="pa-launch-description">{{ view.description }}</text>
        <view class="pa-launch-meta-grid">
          <view v-if="view.isPublishActivity" class="pa-launch-meta-row" data-role="publish-activity-meta">
            <text class="pa-launch-meta-label">Activity</text>
            <text class="pa-launch-meta-value">
              {{ view.activityTitle }}<template v-if="view.activityStatusLabel"> · {{ view.activityStatusLabel }}</template>
            </text>
          </view>
          <view v-else class="pa-launch-meta-row">
            <text class="pa-launch-meta-label">Host role</text>
            <text class="pa-launch-meta-value">{{ view.hostRole.roleLabel }} · {{ view.hostRole.capacityLabel }}</text>
          </view>
          <view v-if="view.registrationWindow" class="pa-launch-meta-row">
            <text class="pa-launch-meta-label">Registration</text>
            <text class="pa-launch-meta-value">{{ view.registrationWindow }}</text>
          </view>
          <view v-if="view.teamGraceNote" class="pa-launch-meta-row" data-role="team-grace-note">
            <text class="pa-launch-meta-label">Team grace</text>
            <text class="pa-launch-meta-value">{{ view.teamGraceNote }}</text>
          </view>
        </view>
        <view v-if="view.sessions.length" class="pa-launch-sessions">
          <text class="pa-launch-subtitle">Sessions</text>
          <view
            v-for="session in view.sessions"
            :key="session.key"
            class="pa-launch-session"
          >
            <view class="pa-launch-session-index"><text>{{ session.index }}</text></view>
            <view class="pa-launch-session-copy">
              <text class="pa-launch-session-date">{{ session.date || 'Date to be announced' }}</text>
              <text class="pa-launch-session-meta">{{ session.time }} · {{ session.location }}</text>
            </view>
          </view>
        </view>
        <view
          v-if="view.isCreateBundle || view.isPublishActivity"
          class="pa-launch-toggle-row"
          data-toggle="create-group"
        >
          <view class="pa-launch-toggle-copy">
            <text class="pa-launch-toggle-title">Create activity group</text>
            <text class="pa-launch-toggle-note">
              {{ state.createGroup ? 'Creates a linked Messaging group on publish.' : 'No activity group will be created.' }}
            </text>
          </view>
          <view
            :class="[
              'pa-switch',
              {
                'pa-switch--on': state.createGroup,
                'pa-switch--disabled': !interactive,
              },
            ]"
            role="switch"
            tabindex="0"
            :aria-checked="state.createGroup ? 'true' : 'false'"
            :aria-disabled="interactive ? 'false' : 'true'"
            aria-label="Create activity group"
            @click="onToggleCreateGroup"
            @keydown.enter.prevent="onToggleCreateGroup"
            @keydown.space.prevent="onToggleCreateGroup"
          >
            <view class="pa-switch-knob" />
          </view>
        </view>
      </view>
    </view>

    <!-- Roles & Capacity -->
    <view
      v-if="rolesSectionVisible"
      :class="['pa-accordion', { 'pa-accordion--expanded': isExpanded('roles') }]"
      data-section="roles"
    >
      <view
        class="pa-accordion-head"
        role="button"
        tabindex="0"
        :aria-expanded="isExpanded('roles') ? 'true' : 'false'"
        aria-label="Roles and capacity"
        @click="toggleSection('roles')"
        @keydown.enter.prevent="toggleSection('roles')"
        @keydown.space.prevent="toggleSection('roles')"
      >
        <view class="pa-accordion-head-copy">
          <text class="pa-accordion-title">{{ rolesSectionTitle }}</text>
          <text class="pa-accordion-summary">{{ rolesSectionSummary }}</text>
        </view>
        <text class="pa-accordion-chevron">{{ isExpanded('roles') ? '▾' : '▸' }}</text>
      </view>
      <view v-show="isExpanded('roles')" class="pa-accordion-body">
        <view
          v-for="role in view.roles"
          :key="role.key"
          class="pa-role-card"
          :data-role="role.host ? 'role-host' : 'role-child'"
        >
          <view class="pa-role-head">
            <view class="pa-role-title-wrap">
              <text class="pa-role-label">{{ role.roleLabel }}</text>
              <view v-if="role.host" class="pa-role-host-pill"><text>Host</text></view>
            </view>
            <view :class="['pa-mode-pill', `pa-mode-pill--${role.modeKind}`]">
              <text>{{ role.modeLabel }}</text>
            </view>
          </view>
          <text v-if="!role.host && role.title && role.title !== role.roleLabel" class="pa-role-title">
            {{ role.title }}
          </text>
          <text v-if="role.description" class="pa-role-description">{{ role.description }}</text>
          <view class="pa-role-meta">
            <text class="pa-role-capacity" data-role="role-capacity">{{ role.capacityLabel }}</text>
            <text v-if="role.modeKind === 'team' && role.teamSizeMin" class="pa-role-detail">
              Teams of {{ role.teamSizeMin }}<template v-if="role.teamSizeMax && role.teamSizeMax !== role.teamSizeMin">–{{ role.teamSizeMax }}</template>
            </text>
            <text v-if="role.modeKind === 'team' && role.maxWaitlistedTeams" class="pa-role-detail">
              {{ role.maxWaitlistedTeams }} waitlisted teams
            </text>
            <text v-if="role.modeKind === 'team' && role.teamGraceLabel" class="pa-role-detail">
              {{ role.teamGraceLabel }}
            </text>
            <text v-if="role.hasWaitlist && role.modeKind !== 'team'" class="pa-role-detail">
              Waitlist up to {{ role.waitlistMax || 0 }}
            </text>
          </view>
          <view v-if="role.registrationWindow" class="pa-role-line">
            <text class="pa-role-line-label">Registration</text>
            <text class="pa-role-line-value">{{ role.registrationWindow }}</text>
          </view>
          <view v-if="role.priorityAudiences.length" class="pa-role-pills">
            <view
              v-for="audience in role.priorityAudiences"
              :key="`${role.key}-${audience}`"
              class="pa-role-pill"
            >
              <text>{{ audience }}</text>
            </view>
          </view>
          <view v-if="role.sessionPills.length || role.requiresApproval" class="pa-role-pills">
            <view
              v-for="pill in role.sessionPills"
              :key="`${role.key}-${pill}`"
              class="pa-role-pill pa-role-pill--session"
            >
              <text>{{ pill }}</text>
            </view>
            <view v-if="role.requiresApproval" class="pa-role-pill pa-role-pill--approval">
              <text>Approval required</text>
            </view>
          </view>
        </view>
        <view
          v-if="view.roles.length > 1 || view.canTogglePublishChildren"
          class="pa-launch-toggle-row"
          data-toggle="publish-children"
        >
          <view class="pa-launch-toggle-copy">
            <text class="pa-launch-toggle-title">Publish child roles together</text>
            <text class="pa-launch-toggle-note">
              {{ state.publishChildren ? 'Child roles go live with the host activity.' : 'Child roles are saved as drafts until you publish them.' }}
            </text>
          </view>
          <view
            :class="[
              'pa-switch',
              {
                'pa-switch--on': state.publishChildren,
                'pa-switch--disabled': !interactive,
              },
            ]"
            role="switch"
            tabindex="0"
            :aria-checked="state.publishChildren ? 'true' : 'false'"
            :aria-disabled="interactive ? 'false' : 'true'"
            aria-label="Publish child roles together"
            @click="onTogglePublishChildren"
            @keydown.enter.prevent="onTogglePublishChildren"
            @keydown.space.prevent="onTogglePublishChildren"
          >
            <view class="pa-switch-knob" />
          </view>
        </view>
      </view>
    </view>

    <!-- Launch Announcement -->
    <view
      v-if="notice"
      :class="['pa-accordion', { 'pa-accordion--expanded': isExpanded('notice') }]"
      data-section="notice"
    >
      <view
        class="pa-accordion-head"
        role="button"
        tabindex="0"
        :aria-expanded="isExpanded('notice') ? 'true' : 'false'"
        aria-label="Launch announcement"
        @click="toggleSection('notice')"
        @keydown.enter.prevent="toggleSection('notice')"
        @keydown.space.prevent="toggleSection('notice')"
      >
        <view class="pa-accordion-head-copy">
          <text class="pa-accordion-title">Launch Announcement</text>
          <text class="pa-accordion-summary">{{ noticeSectionSummary }}</text>
        </view>
        <text class="pa-accordion-chevron">{{ isExpanded('notice') ? '▾' : '▸' }}</text>
      </view>
      <view v-show="isExpanded('notice')" class="pa-accordion-body">
        <view class="pa-launch-toggle-row" data-toggle="send-notice">
          <view class="pa-launch-toggle-copy">
            <text class="pa-launch-toggle-title">Send announcement on publish</text>
            <text class="pa-launch-toggle-note">
              {{ state.sendNotice ? 'Posts a notice to the selected groups right after publishing.' : 'Announcement will be skipped. Publishing still creates the activity and roles.' }}
            </text>
          </view>
          <view
            :class="[
              'pa-switch',
              {
                'pa-switch--on': state.sendNotice,
                'pa-switch--disabled': !interactive,
              },
            ]"
            role="switch"
            tabindex="0"
            :aria-checked="state.sendNotice ? 'true' : 'false'"
            :aria-disabled="interactive ? 'false' : 'true'"
            aria-label="Send announcement on publish"
            @click="onToggleSendNotice"
            @keydown.enter.prevent="onToggleSendNotice"
            @keydown.space.prevent="onToggleSendNotice"
          >
            <view class="pa-switch-knob" />
          </view>
        </view>
        <view v-if="lockNote" class="pa-launch-lock-note" role="note">
          <text>{{ lockNote }}</text>
        </view>
        <view :class="['pa-notice-card', { 'pa-notice-card--off': !state.sendNotice }]">
          <text class="pa-launch-subtitle">Notice preview</text>
          <text v-if="notice.title" class="pa-notice-title">{{ notice.title }}</text>
          <view
            v-if="notice.text"
            :class="[
              'pa-notice-text',
              { 'pa-notice-text--clamped': noticeLong && !state.noticePreviewExpanded },
            ]"
          >
            <MarkdownBody :content="notice.text" />
          </view>
          <view
            v-if="noticeLong"
            class="pa-expand-toggle"
            role="button"
            tabindex="0"
            aria-label="Toggle full notice preview"
            @click="togglePreview"
            @keydown.enter.prevent="togglePreview"
            @keydown.space.prevent="togglePreview"
          >
            <text>{{ state.noticePreviewExpanded ? 'Show less' : 'Show full notice' }}</text>
          </view>
        </view>
        <view v-if="hasBothKinds" class="pa-notice-filter-row">
          <view
            :class="['pa-filter-pill', { 'pa-filter-pill--active': state.noticeFilter === 'all' }]"
            role="button"
            tabindex="0"
            data-notice-filter="all"
            :aria-pressed="state.noticeFilter === 'all' ? 'true' : 'false'"
            @click="setFilter('all')"
            @keydown.enter.prevent="setFilter('all')"
            @keydown.space.prevent="setFilter('all')"
          >
            <text>All ({{ notice.totalEligibleCount }})</text>
          </view>
          <view
            :class="['pa-filter-pill', { 'pa-filter-pill--active': state.noticeFilter === 'org' }]"
            role="button"
            tabindex="0"
            data-notice-filter="org"
            :aria-pressed="state.noticeFilter === 'org' ? 'true' : 'false'"
            @click="setFilter('org')"
            @keydown.enter.prevent="setFilter('org')"
            @keydown.space.prevent="setFilter('org')"
          >
            <text>Org only ({{ notice.orgGroups.length }})</text>
          </view>
        </view>
        <view v-if="visibleOrgGroups.length" class="pa-notice-group-block">
          <text class="pa-launch-subtitle">Org Groups ({{ notice.orgGroups.length }})</text>
          <view class="pa-notice-chip-wrap">
            <view
              v-for="group in visibleOrgGroups"
              :key="group.conversationId"
              :class="[
                'pa-target-chip',
                {
                  'pa-target-chip--selected': isNoticeSelected(group.conversationId) && state.sendNotice,
                  'pa-target-chip--excluded': !isNoticeSelected(group.conversationId) || !state.sendNotice,
                  'pa-target-chip--disabled': !interactive || !state.sendNotice,
                },
              ]"
              role="button"
              tabindex="0"
              data-group-chip
              :data-conversation-id="group.conversationId"
              :data-selected="
                isNoticeSelected(group.conversationId) && state.sendNotice ? 'true' : 'false'
              "
              :aria-pressed="
                isNoticeSelected(group.conversationId) && state.sendNotice ? 'true' : 'false'
              "
              :aria-label="`${group.name} notice target`"
              @click="toggleGroupChip(group.conversationId)"
              @keydown.enter.prevent="toggleGroupChip(group.conversationId)"
              @keydown.space.prevent="toggleGroupChip(group.conversationId)"
            >
              <text class="pa-target-chip-mark">
                {{ isNoticeSelected(group.conversationId) && state.sendNotice ? '✓' : '○' }}
              </text>
              <text class="pa-target-chip-name">{{ group.name }}</text>
              <text v-if="memberCountLabel(group)" class="pa-target-chip-count">
                · {{ memberCountLabel(group) }}
              </text>
            </view>
          </view>
        </view>
        <view v-if="visibleActivityGroups.length" class="pa-notice-group-block">
          <text class="pa-launch-subtitle">
            Recent Activity Groups ({{ notice.activityGroups.length }})
          </text>
          <view class="pa-notice-chip-wrap">
            <view
              v-for="group in visibleActivityGroups"
              :key="group.conversationId"
              :class="[
                'pa-target-chip',
                {
                  'pa-target-chip--selected': isNoticeSelected(group.conversationId) && state.sendNotice,
                  'pa-target-chip--excluded': !isNoticeSelected(group.conversationId) || !state.sendNotice,
                  'pa-target-chip--disabled': !interactive || !state.sendNotice,
                },
              ]"
              role="button"
              tabindex="0"
              data-group-chip
              :data-conversation-id="group.conversationId"
              :data-selected="
                isNoticeSelected(group.conversationId) && state.sendNotice ? 'true' : 'false'
              "
              :aria-pressed="
                isNoticeSelected(group.conversationId) && state.sendNotice ? 'true' : 'false'
              "
              :aria-label="`${group.name} notice target`"
              @click="toggleGroupChip(group.conversationId)"
              @keydown.enter.prevent="toggleGroupChip(group.conversationId)"
              @keydown.space.prevent="toggleGroupChip(group.conversationId)"
            >
              <text class="pa-target-chip-mark">
                {{ isNoticeSelected(group.conversationId) && state.sendNotice ? '✓' : '○' }}
              </text>
              <text class="pa-target-chip-name">{{ group.name }}</text>
              <text v-if="memberCountLabel(group)" class="pa-target-chip-count">
                · {{ memberCountLabel(group) }}
              </text>
            </view>
          </view>
        </view>
        <view v-if="notice.includeCreatedGroup && state.createGroup" class="pa-new-group-note">
          <view class="pa-new-group-pill">
            <text>+ New activity group (created on publish)</text>
          </view>
        </view>
        <view v-if="notice.skippedGroups.length" class="pa-skipped-note" role="note">
          <text class="pa-skipped-title">
            Skipped ({{ notice.skippedGroups.length }})
          </text>
          <view
            v-for="group in notice.skippedGroups"
            :key="`skipped-${group.conversationId}`"
            class="pa-skipped-row"
          >
            <text class="pa-skipped-text">{{ group.name }} — {{ group.ineligibleLabel }}</text>
          </view>
        </view>
        <view
          :class="[
            'pa-launch-toggle-row',
            { 'pa-launch-toggle-row--disabled': !effectiveSend },
          ]"
          data-toggle="save-knowledge"
        >
          <view class="pa-launch-toggle-copy">
            <text class="pa-launch-toggle-title">Save to group knowledge</text>
            <text class="pa-launch-toggle-note">
              <template v-if="notice.knowledgeTopic">Topic: {{ notice.knowledgeTopic }}</template>
              <template v-else>Uses notice title &amp; text</template>
            </text>
          </view>
          <view
            :class="[
              'pa-switch',
              {
                'pa-switch--on': state.saveAsKnowledge,
                'pa-switch--disabled': !interactive || !effectiveSend,
              },
            ]"
            role="switch"
            tabindex="0"
            :aria-checked="state.saveAsKnowledge ? 'true' : 'false'"
            :aria-disabled="interactive && effectiveSend ? 'false' : 'true'"
            aria-label="Save to group knowledge"
            @click="onToggleSaveKnowledge"
            @keydown.enter.prevent="onToggleSaveKnowledge"
            @keydown.space.prevent="onToggleSaveKnowledge"
          >
            <view class="pa-switch-knob" />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.pa-launch {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
  min-width: 0;
}

.pa-accordion {
  border-radius: $chat-radius-md;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-sizing: border-box;
  overflow: hidden;
  min-width: 0;
}

.pa-accordion--expanded {
  border-color: $chat-ai-card-border;
  background: $chat-surface;
}

.pa-accordion-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  background: $chat-soft;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-accordion--expanded .pa-accordion-head {
  background: $chat-blush-subtle;
}

.pa-accordion-head-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.pa-accordion-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink;
}

.pa-accordion-summary {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-accordion-chevron {
  flex-shrink: 0;
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-brand-ink;
  transition: transform 0.16s ease;
}

.pa-accordion--expanded .pa-accordion-chevron {
  transform: translateY(-1px);
}

.pa-accordion-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px 12px;
  border-top: 1px solid $chat-divider;
  box-sizing: border-box;
  min-width: 0;
}

.pa-launch-description {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-launch-meta-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pa-launch-meta-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 8px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  box-sizing: border-box;
}

.pa-launch-meta-label {
  flex-shrink: 0;
  width: 86px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-muted;
}

.pa-launch-meta-value {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-launch-subtitle {
  display: block;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: $chat-muted;
}

.pa-launch-sessions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pa-launch-session {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  box-sizing: border-box;
}

.pa-launch-session-index {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: $chat-radius-pill;
  background: $chat-blush;
  color: $chat-brand-ink;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
}

.pa-launch-session-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.pa-launch-session-date {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
}

.pa-launch-session-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-launch-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 6px 8px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  box-sizing: border-box;
}

.pa-launch-toggle-row--disabled {
  opacity: 0.65;
}

.pa-launch-toggle-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.pa-launch-toggle-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
}

.pa-launch-toggle-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  word-break: break-word;
}

.pa-switch {
  position: relative;
  flex-shrink: 0;
  width: 46px;
  height: 28px;
  border-radius: $chat-radius-pill;
  background: $chat-border;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  transition: background 0.18s ease, border-color 0.18s ease;
  @include chat-focus-ring;
}

.pa-switch--on {
  background: $chat-brand-red;
  border-color: $chat-brand-red;
}

.pa-switch--disabled {
  opacity: 0.55;
}

.pa-switch-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: $chat-surface;
  box-shadow: 0 1px 2px rgba(28, 25, 23, 0.18);
  transition: transform 0.18s ease;
}

.pa-switch--on .pa-switch-knob {
  transform: translateX(18px);
}

.pa-role-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px;
  border-radius: $chat-radius-md;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-sizing: border-box;
  min-width: 0;
}

.pa-role-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pa-role-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pa-role-label {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
  word-break: break-word;
}

.pa-role-host-pill {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-blush;
  border: 1px solid $chat-blush-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-brand-ink;
}

.pa-role-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-role-description {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.pa-mode-pill {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.pa-mode-pill--team {
  @include chat-pill-warning;
}

.pa-mode-pill--individual {
  background: $chat-blush;
  border-color: $chat-blush-border;
  color: $chat-brand-ink;
}

.pa-mode-pill--walkin {
  @include chat-pill-success;
}

.pa-role-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.pa-role-capacity {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink;
}

.pa-role-detail {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-role-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.pa-role-line-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-muted;
}

.pa-role-line-value {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.pa-role-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.pa-role-pill {
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-neu-fg;
}

.pa-role-pill--session {
  background: $chat-soft;
  border-color: $chat-border;
  color: $chat-ink-secondary;
}

.pa-role-pill--approval {
  @include chat-pill-warning;
}

.pa-launch-lock-note {
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-warn-fg;
  word-break: break-word;
}

.pa-notice-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
}

.pa-notice-card--off {
  opacity: 0.6;
}

.pa-notice-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
  word-break: break-word;
}

.pa-notice-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-ink;
  word-break: break-word;
}

.pa-notice-text--clamped {
  max-height: 66px;
  overflow: hidden;
}

.pa-expand-toggle {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  min-height: 44px;
  padding: 0 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-notice-filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pa-filter-pill {
  @include chat-chip-hit(34px);
  padding: 0 12px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-ink-secondary;

  &::before {
    background: $chat-surface;
    border-color: $chat-border;
  }
}

.pa-filter-pill--active {
  color: $chat-brand-ink;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
  }
}

.pa-notice-group-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pa-notice-chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
}

.pa-target-chip {
  @include chat-chip-hit(34px);
  gap: 4px;
  padding: 0 12px;
  max-width: 100%;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-ink-secondary;

  &::before {
    background: $chat-surface;
    border-color: $chat-border;
    border-style: dashed;
  }
}

.pa-target-chip--selected {
  color: $chat-brand-ink;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
    border-style: solid;
  }
}

.pa-target-chip--excluded {
  color: $chat-muted;
}

.pa-target-chip--disabled {
  opacity: 0.62;
}

.pa-target-chip-mark {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
}

.pa-target-chip-name {
  min-width: 0;
  word-break: break-word;
}

.pa-target-chip-count {
  flex-shrink: 0;
  font-weight: 500;
  opacity: 0.85;
}

.pa-new-group-note {
  display: flex;
}

.pa-new-group-pill {
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  @include chat-pill-success;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.pa-skipped-note {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  box-sizing: border-box;
}

.pa-skipped-title {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-warn-fg;
}

.pa-skipped-row {
  display: flex;
}

.pa-skipped-text {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-warn-fg;
  word-break: break-word;
}
</style>
