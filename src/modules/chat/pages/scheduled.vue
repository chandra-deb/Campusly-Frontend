<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import type {
    PatchScheduledActionRequest,
    ResumeScheduledActionRequest,
    ScheduledActionResponse,
    ScheduledActionStatus,
} from '../models/chat.models';
import { getChatRepository } from '../data/chat.repository';
import {
    campusDateTimeToIso,
    formatCampusDateValue,
    formatCampusTimeValue,
    isValidScheduledRunAt,
    isScheduledActiveStatus,
    isScheduledHistoryStatus,
    pauseReasonCopy,
    readUiError,
    requiresResumeTrigger,
    scheduledActionTypeLabel,
    scheduledDeliverySummary,
    scheduledRuleLabel,
    scheduledRunLabel,
    scheduledStatusMeta,
} from '../utils/scheduled-actions';
import ChatSheet from '../components/chat-sheet.vue';

type TabKey = 'upcoming' | 'history';

interface ScheduleSheetState {
    origin: 'edit' | 'resume';
    mode: 'reschedule' | 'edit_waiting' | 'resume';
    itemId: string;
    itemTitle: string;
    editRev: number;
    actionType: string;
    status: ScheduledActionStatus;
    requiresTrigger: boolean;
    showTimePicker: boolean;
    showNoticeFields: boolean;
    showDelayField: boolean;
    date: string;
    time: string;
    delayMinutes: string;
    noticeTitle: string;
    noticeText: string;
    originalNoticeTitle: string;
    originalNoticeText: string;
}

const repo = getChatRepository();

const items = ref<ScheduledActionResponse[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const errorMessage = ref('');
const activeTab = ref<TabKey>('upcoming');
const selectedOrgId = ref<number | null>(null);
const highlightId = ref('');
const activeHighlightId = ref('');
const scrollIntoView = ref('');
const busyId = ref('');
const sheet = ref<ScheduleSheetState | null>(null);
const sheetBusy = ref(false);
const sheetError = ref('');

let loadedOnce = false;
let loadedOnLoad = false;

function showToast(title: string): void {
    uni.showToast({ title, icon: 'none' });
}

function readNoticeOriginal(item: ScheduledActionResponse): { title: string; text: string } {
    const payload =
        item.action_payload && typeof item.action_payload === 'object'
            ? item.action_payload
            : {};
    return {
        title: typeof payload.title === 'string' ? payload.title : '',
        text: typeof payload.text === 'string' ? payload.text : '',
    };
}

function defaultDateTimeParts(item: ScheduledActionResponse): { date: string; time: string } {
    const nowMs = Date.now();
    if (item.run_at) {
        const runMs = Date.parse(item.run_at);
        if (Number.isFinite(runMs) && runMs > nowMs + 60_000) {
            return {
                date: formatCampusDateValue(runMs),
                time: formatCampusTimeValue(runMs),
            };
        }
    }
    const futureMs = nowMs + 3_600_000;
    return {
        date: formatCampusDateValue(futureMs),
        time: formatCampusTimeValue(futureMs),
    };
}

const orgFilters = computed(() => {
    const seen = new Map<number, string>();
    for (const item of items.value) {
        if (!item || typeof item.org_id !== 'number') continue;
        if (!seen.has(item.org_id)) {
            seen.set(item.org_id, item.org_name || `Organization ${item.org_id}`);
        }
    }
    return Array.from(seen.entries())
        .map(([orgId, orgName]) => ({ org_id: orgId, org_name: orgName }))
        .sort((a, b) => a.org_name.localeCompare(b.org_name));
});

const showOrgFilters = computed(() => orgFilters.value.length > 1);

const orgScopedItems = computed(() =>
    items.value.filter((item) => {
        if (!item) return false;
        return selectedOrgId.value === null || item.org_id === selectedOrgId.value;
    }),
);

const statusOrder: Record<string, number> = {
    paused_stale: 0,
    running: 1,
    pending: 2,
    waiting_parent: 3,
};

function itemSortTime(item: ScheduledActionResponse): number {
    if (item.run_at) {
        const ms = Date.parse(item.run_at);
        if (Number.isFinite(ms)) return ms;
    }
    const created = Date.parse(item.created_at);
    return Number.isFinite(created) ? created : Number.MAX_SAFE_INTEGER;
}

const upcomingItems = computed(() =>
    orgScopedItems.value
        .filter((item) => isScheduledActiveStatus(item.status))
        .sort((a, b) => {
            const rank = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
            if (rank !== 0) return rank;
            const timeDelta = itemSortTime(a) - itemSortTime(b);
            if (timeDelta !== 0) return timeDelta;
            return a.id.localeCompare(b.id);
        }),
);

const historyItems = computed(() =>
    orgScopedItems.value
        .filter((item) => isScheduledHistoryStatus(item.status))
        .sort((a, b) => {
            const aMs = Date.parse(a.executed_at || a.cancelled_at || a.created_at);
            const bMs = Date.parse(b.executed_at || b.cancelled_at || b.created_at);
            const aSafe = Number.isFinite(aMs) ? aMs : 0;
            const bSafe = Number.isFinite(bMs) ? bMs : 0;
            if (aSafe !== bSafe) return bSafe - aSafe;
            return a.id.localeCompare(b.id);
        }),
);

const filteredItems = computed(() =>
    activeTab.value === 'upcoming' ? upcomingItems.value : historyItems.value,
);

function canRunNowItem(item: ScheduledActionResponse): boolean {
    return item.status === 'pending';
}

function canEditItem(item: ScheduledActionResponse): boolean {
    return item.status === 'pending' || item.status === 'waiting_parent';
}

function canResumeItem(item: ScheduledActionResponse): boolean {
    return item.status === 'paused_stale';
}

function canEditResumeItem(item: ScheduledActionResponse): boolean {
    return item.status === 'paused_stale' && item.action_type === 'post_group_notice';
}

function canCancelItem(item: ScheduledActionResponse): boolean {
    return (
        item.status === 'pending' ||
        item.status === 'waiting_parent' ||
        item.status === 'paused_stale'
    );
}

function scheduleTimeLine(item: ScheduledActionResponse): string {
    const runLabel = scheduledRunLabel(item);
    if (item.trigger_type === 'relative_to_event') {
        const rule = scheduledRuleLabel(item);
        if (rule && runLabel) return `${rule} · ${runLabel}`;
        return rule || runLabel || 'Resolving event time';
    }
    if (item.trigger_type === 'after_schedule') {
        if (runLabel) return runLabel;
        return item.depends_on_title
            ? `After ${item.depends_on_title}`
            : 'After previous step';
    }
    return runLabel || 'Not scheduled yet';
}

function succeededSummary(item: ScheduledActionResponse): string {
    const delivery = scheduledDeliverySummary(item);
    if (delivery) return delivery;
    return item.execution_result?.summary ?? '';
}

function succeededWarning(item: ScheduledActionResponse): string {
    if (item.error_code === 'group_create_failed') {
        return (
            item.error_message ||
            'Activity published, but creating the activity group failed.'
        );
    }
    return '';
}

function succeededDeliveryParts(item: ScheduledActionResponse): {
    hasFailure: boolean;
    delivered: string;
    failed: string;
} {
    const summary = succeededSummary(item);
    const parts = summary.split(' · ');
    const failedGroups = item.execution_result?.failed_groups;
    const hasFailure = (Array.isArray(failedGroups) && failedGroups.length > 0) || parts.length > 1;
    return {
        hasFailure,
        delivered: parts[0] ?? summary,
        failed: parts.slice(1).join(' · '),
    };
}

function focusHighlight(): void {
    const targetId = highlightId.value.trim();
    if (!targetId) return;
    const found = items.value.find((item) => item && item.id === targetId);
    if (!found) return;
    activeTab.value = isScheduledHistoryStatus(found.status) ? 'history' : 'upcoming';
    if (selectedOrgId.value !== null && selectedOrgId.value !== found.org_id) {
        selectedOrgId.value = null;
    }
    activeHighlightId.value = targetId;
    scrollIntoView.value = '';
    void nextTick(() => {
        scrollIntoView.value = `sched-${targetId}`;
    });
}

async function load(): Promise<void> {
    if (refreshing.value) return;
    refreshing.value = true;
    if (items.value.length === 0) loading.value = true;
    errorMessage.value = '';
    try {
        const response = await repo.listScheduledActions({ limit: 50 });
        items.value = Array.isArray(response?.items)
            ? response.items.filter((item): item is ScheduledActionResponse =>
                  Boolean(item && typeof item.id === 'string'),
              )
            : [];
        focusHighlight();
    } catch (error) {
        if (items.value.length === 0) {
            errorMessage.value =
                readUiError(error).message || 'Could not load scheduled actions.';
        }
    } finally {
        loading.value = false;
        refreshing.value = false;
        loadedOnce = true;
    }
}

onLoad((query) => {
    const raw = query && typeof query.highlight === 'string' ? query.highlight.trim() : '';
    highlightId.value = raw;
    loadedOnLoad = true;
    void load();
});

onShow(() => {
    if (loadedOnLoad) {
        loadedOnLoad = false;
        return;
    }
    if (loadedOnce) void load();
});

onPullDownRefresh(async () => {
    try {
        await load();
    } finally {
        if (typeof uni !== 'undefined' && typeof uni.stopPullDownRefresh === 'function') {
            uni.stopPullDownRefresh();
        }
    }
});

function goBack(): void {
    uni.navigateBack();
}

function setTab(tab: TabKey): void {
    activeTab.value = tab;
}

function selectOrg(orgId: number | null): void {
    selectedOrgId.value = orgId;
}

async function refreshList(): Promise<void> {
    await load();
}

async function handleActionError(error: unknown, fallbackMessage: string): Promise<void> {
    const info = readUiError(error);
    if (
        info.status === 409 &&
        (info.code === 'stale_scheduled_action' ||
            /stale_scheduled_action/i.test(`${info.code} ${info.message}`))
    ) {
        await load();
        showToast('Updated elsewhere — refreshed');
        return;
    }
    if (
        info.status === 409 &&
        (info.code === 'schedule_paused_stale' ||
            info.code === 'invalid_scheduled_action_state')
    ) {
        await load();
    }
    showToast(info.message || fallbackMessage);
}

async function performItemAction(
    item: ScheduledActionResponse,
    action: () => Promise<ScheduledActionResponse>,
    successTitle: string,
): Promise<void> {
    if (busyId.value) return;
    busyId.value = item.id;
    try {
        await action();
        showToast(successTitle);
        await load();
    } catch (error) {
        await handleActionError(error, 'Could not update scheduled action.');
    } finally {
        busyId.value = '';
    }
}

function confirmRunNow(item: ScheduledActionResponse): void {
    if (!canRunNowItem(item) || busyId.value) return;
    uni.showModal({
        title: 'Run this action now?',
        content: `“${item.title}” will run as soon as a worker is available.`,
        confirmText: 'Run Now',
        cancelText: 'Not now',
        success: (result) => {
            if (!result?.confirm) return;
            void performItemAction(
                item,
                () =>
                    repo.runScheduledActionNow(item.id, {
                        expected_edit_rev: item.edit_rev,
                    }),
                'Queued to run now…',
            );
        },
    });
}

function confirmCancel(item: ScheduledActionResponse): void {
    if (!canCancelItem(item) || busyId.value) return;
    uni.showModal({
        title: 'Cancel this scheduled action?',
        content: `“${item.title}” will be cancelled. Any waiting chained steps will also cancel.`,
        confirmText: 'Cancel Action',
        cancelText: 'Keep',
        confirmColor: '#b42318',
        success: (result) => {
            if (!result?.confirm) return;
            void performItemAction(
                item,
                () =>
                    repo.cancelScheduledAction(item.id, {
                        expected_edit_rev: item.edit_rev,
                    }),
                'Action cancelled',
            );
        },
    });
}

function openEditSheet(item: ScheduledActionResponse): void {
    if (!canEditItem(item)) return;
    const notice = readNoticeOriginal(item);
    const timeParts = defaultDateTimeParts(item);
    sheetError.value = '';
    sheet.value = {
        origin: 'edit',
        mode: item.status === 'waiting_parent' ? 'edit_waiting' : 'reschedule',
        itemId: item.id,
        itemTitle: item.title,
        editRev: item.edit_rev,
        actionType: item.action_type,
        status: item.status,
        requiresTrigger: false,
        showTimePicker: item.status === 'pending',
        showNoticeFields: item.action_type === 'post_group_notice',
        showDelayField: item.status === 'waiting_parent',
        date: timeParts.date,
        time: timeParts.time,
        delayMinutes: `${item.delay_minutes}`,
        noticeTitle: notice.title,
        noticeText: notice.text,
        originalNoticeTitle: notice.title,
        originalNoticeText: notice.text,
    };
}

function openResumeSheet(item: ScheduledActionResponse): void {
    if (!canResumeItem(item)) return;
    const notice = readNoticeOriginal(item);
    const timeParts = defaultDateTimeParts(item);
    const requiresTrigger = requiresResumeTrigger(item, Date.now());
    sheetError.value = '';
    sheet.value = {
        origin: 'resume',
        mode: 'resume',
        itemId: item.id,
        itemTitle: item.title,
        editRev: item.edit_rev,
        actionType: item.action_type,
        status: item.status,
        requiresTrigger,
        showTimePicker: requiresTrigger,
        showNoticeFields: item.action_type === 'post_group_notice',
        showDelayField: false,
        date: timeParts.date,
        time: timeParts.time,
        delayMinutes: `${item.delay_minutes}`,
        noticeTitle: notice.title,
        noticeText: notice.text,
        originalNoticeTitle: notice.title,
        originalNoticeText: notice.text,
    };
}

async function resumeItem(
    item: ScheduledActionResponse,
    payload: ResumeScheduledActionRequest,
): Promise<void> {
    await performItemAction(
        item,
        () => repo.resumeScheduledAction(item.id, payload),
        'Action resumed',
    );
}

function onResumeTap(item: ScheduledActionResponse): void {
    if (!canResumeItem(item) || busyId.value) return;
    if (requiresResumeTrigger(item, Date.now())) {
        openResumeSheet(item);
        return;
    }
    void resumeItem(item, { expected_edit_rev: item.edit_rev });
}

const sheetTitle = computed(() => {
    const current = sheet.value;
    if (!current) return '';
    if (current.origin === 'resume') {
        return current.showTimePicker ? 'Pick a new time & resume' : 'Resume action';
    }
    return current.mode === 'edit_waiting' ? 'Edit waiting step' : 'Reschedule action';
});

const sheetSubtitle = computed(() => {
    const current = sheet.value;
    if (!current) return '';
    const parts = [current.itemTitle];
    if (current.showTimePicker) parts.push('Campus time · Asia/Shanghai (UTC+8)');
    if (current.mode === 'edit_waiting') {
        parts.push('Stays chained to the previous step');
    }
    return parts.filter(Boolean).join(' · ');
});

const sheetSubmitLabel = computed(() => {
    const current = sheet.value;
    if (!current) return 'Save changes';
    if (current.origin === 'resume') return 'Resume Action';
    return current.mode === 'edit_waiting' ? 'Save changes' : 'Reschedule Action';
});

function closeSheet(): void {
    if (sheetBusy.value) return;
    sheet.value = null;
    sheetError.value = '';
}

function onSheetDateChange(event: unknown): void {
    const detail = (event as { detail?: { value?: string } } | null)?.detail;
    if (!sheet.value || typeof detail?.value !== 'string') return;
    sheet.value = { ...sheet.value, date: detail.value };
}

function onSheetTimeChange(event: unknown): void {
    const detail = (event as { detail?: { value?: string } } | null)?.detail;
    if (!sheet.value || typeof detail?.value !== 'string') return;
    sheet.value = { ...sheet.value, time: detail.value };
}

function onSheetDelayInput(event: unknown): void {
    const detail = (event as { detail?: { value?: string } } | null)?.detail;
    if (!sheet.value || detail?.value === undefined) return;
    sheet.value = { ...sheet.value, delayMinutes: String(detail.value) };
}

function onSheetNoticeTitleInput(event: unknown): void {
    const detail = (event as { detail?: { value?: string } } | null)?.detail;
    if (!sheet.value || detail?.value === undefined) return;
    sheet.value = { ...sheet.value, noticeTitle: String(detail.value) };
}

function onSheetNoticeTextInput(event: unknown): void {
    const detail = (event as { detail?: { value?: string } } | null)?.detail;
    if (!sheet.value || detail?.value === undefined) return;
    sheet.value = { ...sheet.value, noticeText: String(detail.value) };
}

function noticeUpdatesFromSheet(
    current: ScheduleSheetState,
): { updated_notice_title?: string | null; updated_notice_text?: string } {
    const updates: { updated_notice_title?: string | null; updated_notice_text?: string } = {};
    if (!current.showNoticeFields) return updates;
    const title = current.noticeTitle.trim();
    const text = current.noticeText.trim();
    if (title !== current.originalNoticeTitle.trim()) {
        updates.updated_notice_title = title;
    }
    if (text !== current.originalNoticeText.trim()) {
        updates.updated_notice_text = text;
    }
    return updates;
}

async function submitSheet(): Promise<void> {
    const current = sheet.value;
    if (!current || sheetBusy.value) return;
    sheetError.value = '';
    let triggerIso = '';
    if (current.showTimePicker) {
        triggerIso = campusDateTimeToIso(current.date, current.time) || '';
        if (!triggerIso) {
            sheetError.value = 'Pick a valid campus date and time.';
            return;
        }
        if (!isValidScheduledRunAt(triggerIso, Date.now())) {
            sheetError.value = 'Choose a time at least 1 minute from now and within one year.';
            return;
        }
    }
    if (current.origin === 'resume' && current.requiresTrigger && !triggerIso) {
        sheetError.value = 'Pick a new campus time before resuming this action.';
        return;
    }

    sheetBusy.value = true;
    try {
        if (current.origin === 'resume') {
            const payload: ResumeScheduledActionRequest = {
                expected_edit_rev: current.editRev,
            };
            if (triggerIso) {
                payload.trigger = { type: 'at_time', run_at: triggerIso };
            }
            Object.assign(payload, noticeUpdatesFromSheet(current));
            await repo.resumeScheduledAction(current.itemId, payload);
            sheet.value = null;
            showToast('Action resumed');
            await load();
            return;
        }
        if (current.mode === 'edit_waiting') {
            const delay = Number(current.delayMinutes.trim());
            if (!Number.isInteger(delay) || delay < 0 || delay > 10080) {
                sheetError.value = 'Enter a delay from 0 to 10080 minutes.';
                return;
            }
            const payload: PatchScheduledActionRequest = {
                expected_edit_rev: current.editRev,
                delay_minutes: delay,
                ...noticeUpdatesFromSheet(current),
            };
            await repo.patchScheduledAction(current.itemId, payload);
            sheet.value = null;
            showToast('Waiting step updated');
            await load();
            return;
        }
        const payload: PatchScheduledActionRequest = {
            expected_edit_rev: current.editRev,
            trigger: { type: 'at_time', run_at: triggerIso },
            ...noticeUpdatesFromSheet(current),
        };
        await repo.patchScheduledAction(current.itemId, payload);
        sheet.value = null;
        showToast('Action rescheduled');
        await load();
    } catch (error) {
        const info = readUiError(error);
        if (
            info.status === 409 &&
            (info.code === 'stale_scheduled_action' ||
                /stale_scheduled_action/i.test(`${info.code} ${info.message}`))
        ) {
            sheet.value = null;
            await load();
            showToast('Updated elsewhere — refreshed');
        } else if (
            info.status === 409 &&
            (info.code === 'schedule_paused_stale' ||
                info.code === 'invalid_scheduled_action_state')
        ) {
            sheet.value = null;
            await load();
            showToast(info.message || 'Updated elsewhere — refreshed');
        } else {
            sheetError.value = info.message || 'Could not save these changes.';
        }
    } finally {
        sheetBusy.value = false;
    }
}
</script>

<template>
  <view class="scheduled-page">
    <view class="sched-head">
      <view
        class="back-btn"
        role="button"
        tabindex="0"
        aria-label="Back"
        @click="goBack"
        @keydown.enter.prevent="goBack"
        @keydown.space.prevent="goBack"
      >
        <up-icon name="arrow-left" color="#1C1917" size="20" />
      </view>
      <view class="head-copy">
        <text class="head-title">Scheduled</text>
        <text class="head-subtitle">Review, reschedule or cancel actions</text>
      </view>
      <view
        class="refresh-btn"
        role="button"
        tabindex="0"
        aria-label="Refresh scheduled actions"
        @click="refreshList"
        @keydown.enter.prevent="refreshList"
        @keydown.space.prevent="refreshList"
      >
        <up-icon name="reload" color="#57534E" size="20" />
      </view>
    </view>

    <view class="sched-tabs" role="tablist">
      <view
        :class="['sched-tab', { 'sched-tab--active': activeTab === 'upcoming' }]"
        data-tab="upcoming"
        role="tab"
        tabindex="0"
        :aria-selected="activeTab === 'upcoming'"
        @click="setTab('upcoming')"
        @keydown.enter.prevent="setTab('upcoming')"
        @keydown.space.prevent="setTab('upcoming')"
      >
        <text>Upcoming</text>
        <text class="sched-tab-count">{{ upcomingItems.length }}</text>
      </view>
      <view
        :class="['sched-tab', { 'sched-tab--active': activeTab === 'history' }]"
        data-tab="history"
        role="tab"
        tabindex="0"
        :aria-selected="activeTab === 'history'"
        @click="setTab('history')"
        @keydown.enter.prevent="setTab('history')"
        @keydown.space.prevent="setTab('history')"
      >
        <text>History</text>
        <text class="sched-tab-count">{{ historyItems.length }}</text>
      </view>
    </view>

    <view v-if="showOrgFilters" class="org-filter-row">
      <view
        :class="['org-chip', { 'org-chip--active': selectedOrgId === null }]"
        role="button"
        tabindex="0"
        aria-label="All organizations"
        @click="selectOrg(null)"
        @keydown.enter.prevent="selectOrg(null)"
        @keydown.space.prevent="selectOrg(null)"
      >
        <text>All organizations</text>
      </view>
      <view
        v-for="org in orgFilters"
        :key="org.org_id"
        :class="['org-chip', { 'org-chip--active': selectedOrgId === org.org_id }]"
        :data-org-id="org.org_id"
        role="button"
        tabindex="0"
        :aria-label="org.org_name"
        @click="selectOrg(org.org_id)"
        @keydown.enter.prevent="selectOrg(org.org_id)"
        @keydown.space.prevent="selectOrg(org.org_id)"
      >
        <text>{{ org.org_name }}</text>
      </view>
    </view>

    <view v-if="loading" class="state-card">
      <view class="state-spinner" />
      <text class="state-text">Loading scheduled actions…</text>
    </view>

    <view v-else-if="errorMessage" class="state-card state-card--error">
      <text class="state-title">Could not load Scheduled</text>
      <text class="state-text">{{ errorMessage }}</text>
      <button class="state-btn" @click="refreshList">Try again</button>
    </view>

    <view v-else-if="filteredItems.length === 0" class="state-card state-card--empty">
      <view class="empty-mark">◷</view>
      <text class="state-title">
        {{ activeTab === 'upcoming' ? 'Nothing scheduled yet' : 'No scheduled history yet' }}
      </text>
      <text class="state-text">
        {{
          activeTab === 'upcoming'
            ? 'Schedule a group notice from your Personal Assistant DM to see it here.'
            : 'Completed, failed and cancelled actions will appear here.'
        }}
      </text>
    </view>

    <scroll-view
      v-else
      scroll-y
      class="sched-list"
      :scroll-into-view="scrollIntoView"
      :scroll-with-animation="true"
      :show-scrollbar="false"
    >
      <view class="sched-section-label">
        <text>{{ activeTab === 'upcoming' ? 'Upcoming & paused' : 'History' }} · {{ filteredItems.length }}</text>
      </view>

      <view
        v-for="item in filteredItems"
        :key="item.id"
        :id="`sched-${item.id}`"
        :class="[
          'sched-card',
          `sched-card--${scheduledStatusMeta(item.status).tone}`,
          {
            'sched-card--paused': item.status === 'paused_stale',
            'sched-card--partial-failure':
              item.status === 'succeeded' && succeededDeliveryParts(item).hasFailure,
            'sched-card--highlight': activeHighlightId === item.id,
            'sched-card--chained': Boolean(item.depends_on_schedule_id),
          },
        ]"
        :data-scheduled-id="item.id"
        :data-status="item.status"
        :data-edit-rev="item.edit_rev"
      >
        <view class="sched-card-top">
          <view class="sched-title-copy">
            <text class="sched-kicker">
              {{ scheduledActionTypeLabel(item.action_type) }} · {{ item.org_name }}
            </text>
            <text class="sched-title">{{ item.title }}</text>
          </view>
          <view
            :class="[
              'sched-status-pill',
              `sched-status-pill--${scheduledStatusMeta(item.status).tone}`,
            ]"
          >
            <view v-if="scheduledStatusMeta(item.status).running" class="running-dot" />
            <text>{{ scheduledStatusMeta(item.status).label }}</text>
          </view>
        </view>

        <view class="sched-time-row">
          <up-icon name="clock" size="13" color="#6E6862" />
          <text class="sched-time-text">{{ scheduleTimeLine(item) }}</text>
        </view>

        <view v-if="item.depends_on_schedule_id" class="sched-chain-badge">
          <text v-if="item.status === 'waiting_parent'">
            Starts automatically after {{ item.depends_on_title || 'the previous step' }} succeeds
          </text>
          <text v-else>Runs after: {{ item.depends_on_title || 'previous step' }}</text>
        </view>

        <view v-if="item.status === 'paused_stale'" class="sched-paused-box">
          <text class="sched-paused-copy">{{ pauseReasonCopy(item.pause_reason) }}</text>
        </view>

        <view
          v-if="item.status === 'succeeded' && (succeededSummary(item) || succeededWarning(item))"
          class="sched-outcome-box sched-outcome-box--success"
        >
          <view v-if="succeededSummary(item)" class="sched-outcome-pills">
            <template v-if="succeededDeliveryParts(item).hasFailure">
              <text class="sched-mini-pill sched-mini-pill--warning">
                {{ succeededDeliveryParts(item).delivered }}
              </text>
              <text class="sched-outcome-sep">·</text>
              <text class="sched-mini-pill sched-mini-pill--danger">
                {{ succeededDeliveryParts(item).failed }}
              </text>
            </template>
            <text v-else class="sched-mini-pill sched-mini-pill--success">
              {{ succeededSummary(item) }}
            </text>
          </view>
          <text v-if="succeededWarning(item)" class="sched-outcome-note">
            {{ succeededWarning(item) }}
          </text>
        </view>

        <view v-if="item.status === 'failed'" class="sched-outcome-box sched-outcome-box--danger">
          <text class="sched-outcome-text">
            {{ item.error_message || 'This scheduled action could not run.' }}
          </text>
        </view>

        <view class="sched-actions">
          <view
            v-if="canRunNowItem(item)"
            :class="['sched-action', 'sched-action--primary', { 'sched-action--busy': busyId === item.id }]"
            data-action="run-now"
            role="button"
            tabindex="0"
            aria-label="Run Now"
            @click="confirmRunNow(item)"
            @keydown.enter.prevent="confirmRunNow(item)"
            @keydown.space.prevent="confirmRunNow(item)"
          >
            <text>Run Now</text>
          </view>
          <view
            v-if="canEditItem(item)"
            class="sched-action"
            data-action="edit"
            role="button"
            tabindex="0"
            :aria-label="item.status === 'pending' ? 'Reschedule' : 'Edit'"
            @click="openEditSheet(item)"
            @keydown.enter.prevent="openEditSheet(item)"
            @keydown.space.prevent="openEditSheet(item)"
          >
            <text>{{ item.status === 'pending' ? 'Reschedule' : 'Edit' }}</text>
          </view>
          <view
            v-if="canResumeItem(item)"
            :class="['sched-action', 'sched-action--primary', { 'sched-action--busy': busyId === item.id }]"
            data-action="resume"
            role="button"
            tabindex="0"
            aria-label="Resume"
            @click="onResumeTap(item)"
            @keydown.enter.prevent="onResumeTap(item)"
            @keydown.space.prevent="onResumeTap(item)"
          >
            <text>Resume</text>
          </view>
          <view
            v-if="canEditResumeItem(item)"
            class="sched-action"
            data-action="edit-resume"
            role="button"
            tabindex="0"
            aria-label="Edit & Resume"
            @click="openResumeSheet(item)"
            @keydown.enter.prevent="openResumeSheet(item)"
            @keydown.space.prevent="openResumeSheet(item)"
          >
            <text>Edit &amp; Resume</text>
          </view>
          <view
            v-if="canCancelItem(item)"
            class="sched-action sched-action--danger"
            data-action="cancel"
            role="button"
            tabindex="0"
            aria-label="Cancel"
            @click="confirmCancel(item)"
            @keydown.enter.prevent="confirmCancel(item)"
            @keydown.space.prevent="confirmCancel(item)"
          >
            <text>Cancel</text>
          </view>
        </view>
      </view>
      <view class="scroll-bottom-space" />
    </scroll-view>

    <ChatSheet
      :show="sheet !== null"
      :title="sheetTitle"
      :subtitle="sheetSubtitle"
      @close="closeSheet"
    >
      <view v-if="sheet" class="sheet-body">
        <view v-if="sheet.showTimePicker" class="sheet-field">
          <text class="field-label">New campus time (UTC+8)</text>
          <view class="time-picker-row">
            <picker
              class="time-picker"
              mode="date"
              :value="sheet.date"
              @change="onSheetDateChange"
            >
              <view class="picker-box" data-field="date">
                <up-icon name="calendar" size="15" color="#57534E" />
                <text>{{ sheet.date || 'Pick date' }}</text>
              </view>
            </picker>
            <picker
              class="time-picker"
              mode="time"
              :value="sheet.time"
              @change="onSheetTimeChange"
            >
              <view class="picker-box" data-field="time">
                <up-icon name="clock" size="15" color="#57534E" />
                <text>{{ sheet.time || 'Pick time' }}</text>
              </view>
            </picker>
          </view>
          <text class="field-hint">
            Fixed Asia/Shanghai (UTC+8) time. Must be at least 1 minute from now.
          </text>
        </view>

        <view v-if="sheet.showDelayField" class="sheet-field">
          <text class="field-label">Delay after previous step (minutes)</text>
          <input
            class="sheet-input"
            inputmode="numeric"
            :value="sheet.delayMinutes"
            placeholder="0–10080"
            @input="onSheetDelayInput"
          />
          <text class="field-hint">
            Stays chained to {{ sheet.itemTitle }}'s parent step until that step succeeds.
          </text>
        </view>

        <view v-if="sheet.showNoticeFields" class="sheet-field">
          <text class="field-label">Notice title (optional)</text>
          <input
            class="sheet-input"
            :value="sheet.noticeTitle"
            placeholder="Notice title"
            :maxlength="120"
            @input="onSheetNoticeTitleInput"
          />
          <text class="field-label">Notice text</text>
          <textarea
            class="sheet-textarea"
            :value="sheet.noticeText"
            placeholder="Notice text"
            :maxlength="2000"
            @input="onSheetNoticeTextInput"
          />
        </view>

        <view v-if="sheetError" class="sheet-error">
          <text>{{ sheetError }}</text>
        </view>

        <view class="sheet-actions">
          <button class="sheet-btn sheet-btn--secondary" :disabled="sheetBusy" @click="closeSheet">
            Cancel
          </button>
          <button
            class="sheet-btn sheet-btn--primary"
            :disabled="sheetBusy"
            @click="submitSheet"
          >
            {{ sheetBusy ? 'Saving…' : sheetSubmitLabel }}
          </button>
        </view>
      </view>
    </ChatSheet>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.scheduled-page {
  @include chat-theme;
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  padding-top: var(--app-safe-top, env(safe-area-inset-top, 0px));
  background: $chat-page;
  box-sizing: border-box;
  overflow: hidden;
}

.scheduled-page :deep(.u-popup) {
  flex: 0 0 auto;
}

.sched-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  padding: 10px 16px;
  background: $chat-surface;
  border-bottom: 1px solid $chat-divider;
  box-sizing: border-box;
}

.back-btn,
.refresh-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.head-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.head-title {
  font-size: $chat-text-title;
  line-height: $chat-text-title-line;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: $chat-ink;
}

.head-subtitle {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.sched-tabs {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
  padding: 12px 16px 4px;
}

.sched-tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.sched-tab--active {
  background: $chat-ink;
  border-color: $chat-ink;
  color: #FFFFFF;
}

.sched-tab-count {
  padding: 0 6px;
  min-height: 20px;
  line-height: 20px;
  border-radius: $chat-radius-pill;
  background: $chat-soft;
  color: $chat-ink-secondary;
  font-size: $chat-text-meta;
  line-height: 20px;
  font-weight: 600;
}

.sched-tab--active .sched-tab-count {
  background: rgba(255, 255, 255, 0.18);
  color: #FFFFFF;
}

.org-filter-row {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
  padding: 6px 16px 2px;
  overflow-x: auto;
  white-space: nowrap;
}

.org-chip {
  @include chat-chip-hit(34px);
  flex-shrink: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.org-chip--active {
  color: #FFFFFF;

  &::before {
    background: $chat-ink;
    border-color: $chat-ink;
  }
}

.sched-list {
  flex: 1;
  min-height: 0;
  padding: 6px 16px 0;
  box-sizing: border-box;
}

.sched-section-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 2px 8px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.sched-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
  padding: 12px 14px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: inset 3px 0 0 $chat-border;
  box-sizing: border-box;
}

.sched-card--blue,
.sched-card--teal {
  box-shadow: inset 3px 0 0 $chat-brand-red;
}

.sched-card--amber,
.sched-card--slate {
  box-shadow: inset 3px 0 0 $chat-warn-fg;
}

.sched-card--green {
  box-shadow: inset 3px 0 0 $chat-ok-fg;
}

.sched-card--partial-failure {
  box-shadow: inset 3px 0 0 $chat-warn-fg;
}

.sched-card--red {
  box-shadow: inset 3px 0 0 $chat-err-fg;
}

.sched-card--neutral {
  box-shadow: inset 3px 0 0 $chat-border;
}

.sched-card--highlight {
  animation: sched-highlight 2.8s ease;
}

.sched-card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.sched-title-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sched-kicker {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: $chat-muted;
  word-break: break-word;
}

.sched-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
  word-break: break-word;
}

.sched-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  max-width: 46%;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  box-sizing: border-box;
  word-break: break-word;
}

.sched-status-pill--blue,
.sched-status-pill--teal {
  background: $chat-blush;
  border-color: $chat-blush-border;
  color: $chat-brand-ink;
}

.sched-status-pill--slate,
.sched-status-pill--amber {
  @include chat-pill-warning;
}

.sched-status-pill--green {
  @include chat-pill-success;
}

.sched-status-pill--red {
  @include chat-pill-danger;
}

.sched-status-pill--neutral {
  @include chat-pill-neutral;
}

.running-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $chat-brand-red;
  animation: sched-pulse 1.1s ease-in-out infinite;
}

.sched-time-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.sched-time-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.sched-chain-badge {
  align-self: flex-start;
  max-width: 100%;
  padding: 4px 8px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  word-break: break-word;
}

.sched-wait-box {
  display: none;
}

.sched-paused-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  border-left: 3px solid $chat-warn-fg;
  box-sizing: border-box;
}

.sched-paused-title {
  display: none;
}

.sched-paused-copy {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-warn-fg;
  word-break: break-word;
}

.sched-outcome-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  box-sizing: border-box;
}

.sched-outcome-box--danger {
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-err-border;
  border-left: 3px solid $chat-err-fg;
}

.sched-outcome-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.sched-mini-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.sched-mini-pill--success {
  @include chat-pill-success;
}

.sched-mini-pill--warning {
  @include chat-pill-warning;
}

.sched-mini-pill--danger {
  @include chat-pill-danger;
}

.sched-outcome-sep {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-muted;
}

.sched-outcome-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-err-fg;
  word-break: break-word;
}

.sched-outcome-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-warn-fg;
  word-break: break-word;
}

.sched-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 4px;
}

.sched-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 14px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  font-size: $chat-text-body;
  line-height: 1;
  font-weight: 600;
  color: $chat-ink;
  @include chat-focus-ring;
}

.sched-action:active {
  background: $chat-soft;
}

.sched-action--primary {
  min-height: 48px;
  padding: 0 18px;
  border-color: transparent;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.sched-action--danger {
  border-color: $chat-err-border;
  background: $chat-err-bg;
  color: $chat-err-fg;
}

.sched-action--busy {
  opacity: 0.55;
}

.state-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 16px;
  padding: 24px 16px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  text-align: center;
  box-sizing: border-box;
}

.state-card--error {
  background: $chat-surface;
  border-color: $chat-err-border;
  border-left: 3px solid $chat-err-fg;
}

.state-spinner {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 3px solid $chat-blush-border;
  border-top-color: $chat-brand-red;
  animation: sched-spin 0.8s linear infinite;
}

.state-title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  color: $chat-ink;
}

.state-text {
  max-width: 280px;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.state-btn {
  margin: 4px 0 0;
  min-height: 48px;
  padding: 0 18px;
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

.empty-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-red;
  font-size: $chat-text-heading;
}

.scroll-bottom-space {
  height: 24px;
}

.sheet-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sheet-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.field-hint {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.time-picker-row {
  display: flex;
  gap: 8px;
}

.time-picker {
  flex: 1;
  min-width: 0;
}

.picker-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  font-size: $chat-text-body;
  font-weight: 600;
  color: $chat-ink;
  word-break: break-word;
}

.sheet-input {
  width: 100%;
  min-height: 44px;
  height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: none;
  box-shadow: inset 0 0 0 1px $chat-border;
  box-sizing: border-box;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  color: $chat-ink;
}

.sheet-textarea {
  width: 100%;
  min-height: 96px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  color: $chat-ink;
}

.sheet-input :deep(.uni-input-wrapper),
.sheet-input :deep(.uni-input-input) {
  height: 100%;
}

.sheet-error {
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-err-fg;
  word-break: break-word;
}

.sheet-actions {
  display: flex;
  gap: 8px;
  padding-top: 4px;
}

.sheet-btn {
  flex: 1;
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

.sheet-btn::after {
  border: none;
}

.sheet-btn--secondary {
  background: $chat-surface;
  border: 1px solid $chat-border;
  color: $chat-ink;
  font-weight: 600;
}

.sheet-btn--primary {
  border: none;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.sheet-btn[disabled] {
  opacity: 0.55;
}

@keyframes sched-highlight {
  0%,
  100% {
    outline: 2px solid transparent;
    outline-offset: 0;
  }
  15% {
    outline: 2px solid $chat-brand-red;
    outline-offset: 2px;
  }
  60% {
    outline: 2px solid rgba(230, 57, 70, 0.45);
    outline-offset: 2px;
  }
}

@keyframes sched-spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@keyframes sched-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}
</style>
