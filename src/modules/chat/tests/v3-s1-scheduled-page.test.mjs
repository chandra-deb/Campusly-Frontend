import test from 'node:test';
import assert from 'node:assert/strict';
import * as Vue from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';

const toasts = [];
const modals = [];
const navigations = [];
const stopPullDownCalls = [];

globalThis.uni = {
    showToast: (options) => toasts.push(options),
    showModal: (options) => modals.push(options),
    navigateTo: (options) => navigations.push(options),
    navigateBack() {},
    stopPullDownRefresh() {
        stopPullDownCalls.push(true);
    },
    getStorageSync() {
        return '';
    },
    setStorageSync() {},
    getClipboardData() {},
    setClipboardData() {},
    getSystemInfoSync() {
        return {};
    },
};

const FIXED_NOW = '2026-12-26T10:00:00+08:00';
const PA_ID = 'dm-personal-assistant';
const util = harness().load('modules/chat/utils/scheduled-actions.ts');

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function stripTags(html) {
    return html
        .replace(/<[^>]*>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();
}

function apiError(statusCode, code, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    error.code = code;
    error.data = { error: code, message };
    return error;
}

async function flush(times = 8) {
    for (let i = 0; i < times; i += 1) {
        await Promise.resolve();
        await Vue.nextTick();
        await new Promise((resolve) => setImmediate(resolve));
    }
}

function makePageItem(overrides = {}) {
    const now = Date.now();
    return {
        id: 'sa-1',
        org_id: 12,
        org_name: 'CESS',
        title: 'Publish Python Workshop',
        edit_rev: 3,
        action_type: 'publish_activity',
        action_payload: {
            type: 'publish_activity',
            activity_id: 105,
            expected_version: 'act-1234567890abcdef',
            create_group: true,
        },
        trigger_type: 'at_time',
        run_at: new Date(now + 2 * 3_600_000).toISOString(),
        run_at_local_label: 'Mon 28 Dec, 10:00',
        display_timezone: 'Asia/Shanghai',
        linked_activity_id: 105,
        linked_activity_title: 'Python Workshop',
        linked_session_id: null,
        relative_anchor: null,
        offset_minutes: null,
        depends_on_schedule_id: null,
        depends_on_title: null,
        delay_minutes: 0,
        stale_policy: 'pause_on_change',
        status: 'pending',
        pause_reason: null,
        attempts: 0,
        max_attempts: 4,
        execution_result: null,
        error_code: null,
        error_message: null,
        executed_at: null,
        cancelled_at: null,
        created_at: new Date(now - 3_600_000).toISOString(),
        events: [],
        ...overrides,
    };
}

function createScheduledFakeRepo(initialItems) {
    const state = {
        items: clone(initialItems),
        listCalls: [],
        patchCalls: [],
        resumeCalls: [],
        cancelCalls: [],
        runNowCalls: [],
        errors: {},
        listError: null,
    };
    const findItem = (id) => state.items.find((item) => item.id === id);
    const repo = {
        source: 'mock',
        async listScheduledActions(query) {
            state.listCalls.push(query);
            if (state.listError) {
                const error = state.listError;
                state.listError = null;
                throw error;
            }
            return { items: clone(state.items), total: state.items.length };
        },
        async getScheduledAction(id) {
            const item = findItem(id);
            return item ? clone(item) : null;
        },
        async patchScheduledAction(id, input) {
            state.patchCalls.push({ id, input: clone(input) });
            if (state.errors.patch) {
                const error = state.errors.patch;
                delete state.errors.patch;
                throw error;
            }
            const item = findItem(id);
            if (!item) throw new Error('missing item');
            item.edit_rev = input.expected_edit_rev + 1;
            if (input.trigger) {
                item.trigger_type = 'at_time';
                item.run_at = input.trigger.run_at;
                item.run_at_local_label = 'Rescheduled';
            }
            if (input.delay_minutes !== undefined) item.delay_minutes = input.delay_minutes;
            if (input.updated_notice_title !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    title: input.updated_notice_title,
                };
            }
            if (input.updated_notice_text !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    text: input.updated_notice_text,
                };
            }
            return clone(item);
        },
        async resumeScheduledAction(id, input) {
            state.resumeCalls.push({ id, input: clone(input) });
            if (state.errors.resume) {
                const error = state.errors.resume;
                delete state.errors.resume;
                throw error;
            }
            const item = findItem(id);
            if (!item) throw new Error('missing item');
            item.status = 'pending';
            item.pause_reason = null;
            item.edit_rev = input.expected_edit_rev + 1;
            if (input.trigger) {
                item.trigger_type = 'at_time';
                item.run_at = input.trigger.run_at;
            }
            if (input.updated_notice_title !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    title: input.updated_notice_title,
                };
            }
            if (input.updated_notice_text !== undefined) {
                item.action_payload = {
                    ...item.action_payload,
                    text: input.updated_notice_text,
                };
            }
            return clone(item);
        },
        async cancelScheduledAction(id, input) {
            state.cancelCalls.push({ id, input: clone(input) });
            if (state.errors.cancel) {
                const error = state.errors.cancel;
                delete state.errors.cancel;
                throw error;
            }
            const item = findItem(id);
            if (item) {
                item.status = 'cancelled';
                item.edit_rev = input.expected_edit_rev + 1;
                item.cancelled_at = new Date().toISOString();
            }
            return clone(item);
        },
        async runScheduledActionNow(id, input) {
            state.runNowCalls.push({ id, input: clone(input) });
            if (state.errors.runNow) {
                const error = state.errors.runNow;
                delete state.errors.runNow;
                throw error;
            }
            return clone(findItem(id));
        },
    };
    return { repo, state };
}

function setupScheduledPage(repo) {
    const h = harness({
        '../data/chat.repository': { getChatRepository: () => repo },
    });
    const scope = Vue.effectScope();
    const state = scope.run(() => h.setup('modules/chat/pages/scheduled.vue'));
    return { h, state, scope };
}

async function openScheduledPage(h, query = {}) {
    h.hooks.onLoad[0](query);
    await flush(10);
}

test('scheduled.vue groups Upcoming/Paused and History with statuses, reasons, chaining, org filter and highlight', async () => {
    toasts.length = 0;
    const now = Date.now();
    const future = new Date(now + 3 * 3_600_000).toISOString();
    const past = new Date(now - 3 * 3_600_000).toISOString();
    const items = [
        makePageItem({
            id: 'sa-pending',
            title: 'Publish Python Workshop',
            edit_rev: 3,
        }),
        makePageItem({
            id: 'sa-waiting',
            title: 'Announce Python Workshop in CESS Members',
            edit_rev: 1,
            action_type: 'post_group_notice',
            action_payload: {
                type: 'post_group_notice',
                conversation_ids: ['g-cess'],
                title: 'Notice title',
                text: 'Notice body',
            },
            status: 'waiting_parent',
            trigger_type: 'after_schedule',
            run_at: null,
            run_at_local_label: null,
            depends_on_schedule_id: 'sa-pending',
            depends_on_title: 'Publish Python Workshop',
        }),
        makePageItem({
            id: 'sa-paused',
            title: 'Remind CESS Members about Code Sprint',
            edit_rev: 2,
            action_type: 'post_group_notice',
            action_payload: {
                type: 'post_group_notice',
                linked_activity_id: 101,
                title: 'Code Sprint venue reminder',
                text: 'Original notice text',
            },
            status: 'paused_stale',
            pause_reason: 'activity_facts_changed',
            trigger_type: 'relative_to_event',
            relative_anchor: 'activity_start',
            offset_minutes: -1440,
            linked_activity_id: 101,
            linked_activity_title: 'Code Sprint 2026',
            run_at: future,
            run_at_local_label: 'Sun 27 Dec, 14:00',
        }),
        makePageItem({
            id: 'sa-succeeded',
            title: 'Send venue notice to 3 CESS groups',
            action_type: 'post_group_notice',
            status: 'succeeded',
            run_at: past,
            executed_at: new Date(now - 3_600_000).toISOString(),
            execution_result: {
                summary: 'Delivered to 2/3 groups · 1 failed.',
                created_session_ids: [],
                created_window_ids: [],
                assigned_volunteer_student_ids: [],
                delivered_groups: [{ group_id: 'g-1' }, { group_id: 'g-2' }],
                failed_groups: [{ group_id: 'g-3', error: 'Unavailable' }],
            },
        }),
        makePageItem({
            id: 'sa-failed',
            title: 'Publish Robotics Workshop',
            status: 'failed',
            run_at: past,
            executed_at: new Date(now - 2 * 3_600_000).toISOString(),
            error_code: 'permission_denied',
            error_message: 'Your organizer permission was removed before this action could run.',
        }),
        makePageItem({
            id: 'sa-cancelled',
            title: 'Old reminder',
            status: 'cancelled',
            run_at: past,
            cancelled_at: new Date(now - 3 * 3_600_000).toISOString(),
        }),
        makePageItem({
            id: 'sa-other-org',
            org_id: 19,
            org_name: 'Debate Society',
            title: 'Debate notice',
            status: 'pending',
            run_at: future,
            edit_rev: 1,
        }),
    ];
    const { repo } = createScheduledFakeRepo(items);
    const { h, state, scope } = setupScheduledPage(repo);
    try {
        await openScheduledPage(h, { highlight: 'sa-succeeded' });
        assert.equal(state.loading.value, false);
        assert.equal(state.errorMessage.value, '');
        assert.equal(state.activeTab.value, 'history');
        assert.equal(state.activeHighlightId.value, 'sa-succeeded');
        assert.equal(state.scrollIntoView.value, 'sched-sa-succeeded');

        assert.equal(state.upcomingItems.value[0].id, 'sa-paused');
        assert.deepEqual(
            state.upcomingItems.value.map((item) => item.id).sort(),
            ['sa-other-org', 'sa-paused', 'sa-pending', 'sa-waiting'],
        );
        assert.deepEqual(
            state.historyItems.value.map((item) => item.id),
            ['sa-succeeded', 'sa-failed', 'sa-cancelled'],
        );
        assert.equal(state.showOrgFilters.value, true);
        assert.deepEqual(
            state.orgFilters.value.map((org) => org.org_name),
            ['CESS', 'Debate Society'],
        );

        const pending = state.items.value.find((item) => item.id === 'sa-pending');
        const waiting = state.items.value.find((item) => item.id === 'sa-waiting');
        const paused = state.items.value.find((item) => item.id === 'sa-paused');
        const succeeded = state.items.value.find((item) => item.id === 'sa-succeeded');
        assert.equal(state.scheduleTimeLine(waiting), 'After Publish Python Workshop');
        assert.equal(
            state.scheduleTimeLine(paused),
            '24h before Code Sprint 2026 starts · Sun 27 Dec, 14:00',
        );
        assert.equal(state.scheduleTimeLine(pending), 'Mon 28 Dec, 10:00');
        assert.equal(state.succeededSummary(succeeded), '2/3 delivered · 1 failed');
        assert.equal(state.succeededWarning(succeeded), '');

        state.setTab('upcoming');
        assert.equal(state.filteredItems.value.length, 4);
        state.selectOrg(19);
        assert.deepEqual(
            state.filteredItems.value.map((item) => item.id),
            ['sa-other-org'],
        );
        state.selectOrg(null);
        state.setTab('history');
        assert.deepEqual(
            state.filteredItems.value.map((item) => item.id),
            ['sa-succeeded', 'sa-failed', 'sa-cancelled'],
        );
    } finally {
        scope.stop();
    }
});

test('scheduled.vue action availability keeps Run Now off paused rows and gates Edit/Resume/Cancel', () => {
    const items = [
        makePageItem({ id: 'pending', status: 'pending' }),
        makePageItem({
            id: 'waiting',
            status: 'waiting_parent',
            action_type: 'post_group_notice',
            trigger_type: 'after_schedule',
            run_at: null,
            run_at_local_label: null,
        }),
        makePageItem({
            id: 'paused-notice',
            status: 'paused_stale',
            pause_reason: 'activity_facts_changed',
            action_type: 'post_group_notice',
        }),
        makePageItem({
            id: 'paused-publish',
            status: 'paused_stale',
            pause_reason: 'activity_changed',
            action_type: 'publish_activity',
        }),
        makePageItem({ id: 'done', status: 'succeeded' }),
        makePageItem({ id: 'cancelled', status: 'cancelled' }),
    ];
    const { repo } = createScheduledFakeRepo(items);
    const { state, scope } = setupScheduledPage(repo);
    try {
        // Availability helpers drive the template action buttons.
        const pending = makePageItem({ id: 'p', status: 'pending' });
        const waiting = makePageItem({ id: 'w', status: 'waiting_parent' });
        const pausedNotice = makePageItem({
            id: 'pn',
            status: 'paused_stale',
            action_type: 'post_group_notice',
        });
        const pausedPublish = makePageItem({
            id: 'pp',
            status: 'paused_stale',
            action_type: 'publish_activity',
        });
        const done = makePageItem({ id: 'd', status: 'succeeded' });
        assert.equal(state.canRunNowItem(pending), true);
        assert.equal(state.canRunNowItem(waiting), false);
        assert.equal(state.canRunNowItem(pausedNotice), false);
        assert.equal(state.canRunNowItem(pausedPublish), false);
        assert.equal(state.canRunNowItem(done), false);
        assert.equal(state.canEditItem(pending), true);
        assert.equal(state.canEditItem(waiting), true);
        assert.equal(state.canEditItem(pausedNotice), false);
        assert.equal(state.canResumeItem(pausedNotice), true);
        assert.equal(state.canResumeItem(pausedPublish), true);
        assert.equal(state.canResumeItem(pending), false);
        assert.equal(state.canEditResumeItem(pausedNotice), true);
        assert.equal(state.canEditResumeItem(pausedPublish), false);
        assert.equal(state.canCancelItem(pending), true);
        assert.equal(state.canCancelItem(waiting), true);
        assert.equal(state.canCancelItem(pausedNotice), true);
        assert.equal(state.canCancelItem(done), false);
        assert.equal(state.canCancelItem(makePageItem({ id: 'c', status: 'cancelled' })), false);
    } finally {
        scope.stop();
    }
});

test('scheduled.vue Run Now and Cancel use confirmation modals, expected_edit_rev, toasts and refresh', async () => {
    const pending = makePageItem({ id: 'sa-pending', edit_rev: 3, status: 'pending' });
    const paused = makePageItem({
        id: 'sa-paused',
        edit_rev: 2,
        status: 'paused_stale',
        pause_reason: 'activity_facts_changed',
        action_type: 'post_group_notice',
        run_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
    });
    const waiting = makePageItem({
        id: 'sa-waiting',
        edit_rev: 1,
        status: 'waiting_parent',
        trigger_type: 'after_schedule',
        run_at: null,
    });
    const { repo, state: repoState } = createScheduledFakeRepo([pending, paused, waiting]);
    const { h, state, scope } = setupScheduledPage(repo);
    const originalShowModal = globalThis.uni.showModal;
    try {
        await openScheduledPage(h);
        const modalPrompts = [];
        globalThis.uni.showModal = (options) => {
            modalPrompts.push(options);
            options.success?.({ confirm: true, cancel: false });
        };

        toasts.length = 0;
        repoState.listCalls.length = 0;

        // Paused rows have no Run Now action.
        state.confirmRunNow(paused);
        await flush();
        assert.equal(modalPrompts.length, 0);
        assert.equal(repoState.runNowCalls.length, 0);

        state.confirmRunNow(pending);
        await flush(10);
        assert.equal(modalPrompts.length, 1);
        assert.match(modalPrompts[0].title, /Run this action now/i);
        assert.deepEqual(repoState.runNowCalls, [
            { id: 'sa-pending', input: { expected_edit_rev: 3 } },
        ]);
        assert.equal(toasts.at(-1).title, 'Queued to run now…');
        assert.ok(repoState.listCalls.length >= 1, 'list auto-refreshes after Run Now');

        repoState.cancelCalls.length = 0;
        toasts.length = 0;
        state.confirmCancel(waiting);
        await flush(10);
        assert.equal(modalPrompts.length, 2);
        assert.match(modalPrompts[1].content, /waiting chained steps will also cancel/i);
        assert.deepEqual(repoState.cancelCalls, [
            { id: 'sa-waiting', input: { expected_edit_rev: 1 } },
        ]);
        assert.equal(toasts.at(-1).title, 'Action cancelled');
        assert.ok(state.loading.value === false);
    } finally {
        globalThis.uni.showModal = originalShowModal;
        scope.stop();
    }
});

test('scheduled.vue Resume is 1-tap when safe and requires a new UTC+8 time when paused past the trigger', async () => {
    const now = Date.now();
    const futureRun = new Date(now + 3 * 3_600_000).toISOString();
    const pausedNotice = makePageItem({
        id: 'sa-paused',
        title: 'Remind CESS Members about Code Sprint',
        edit_rev: 2,
        action_type: 'post_group_notice',
        status: 'paused_stale',
        pause_reason: 'activity_facts_changed',
        run_at: futureRun,
        run_at_local_label: 'Sun 27 Dec, 14:00',
        action_payload: {
            type: 'post_group_notice',
            title: 'Original reminder title',
            text: 'Original reminder text',
        },
    });
    const { repo, state: repoState } = createScheduledFakeRepo([pausedNotice]);
    const { h, state, scope } = setupScheduledPage(repo);
    try {
        await openScheduledPage(h);
        toasts.length = 0;
        repoState.resumeCalls.length = 0;
        state.onResumeTap(pausedNotice);
        await flush(10);
        assert.equal(state.sheet.value, null);
        assert.deepEqual(repoState.resumeCalls, [
            { id: 'sa-paused', input: { expected_edit_rev: 2 } },
        ]);
        assert.equal(toasts.at(-1).title, 'Action resumed');

        // Edit & Resume opens an optional notice editor without forcing a time picker.
        repoState.resumeCalls.length = 0;
        state.openResumeSheet(pausedNotice);
        assert.ok(state.sheet.value);
        assert.equal(state.sheet.value.origin, 'resume');
        assert.equal(state.sheet.value.showTimePicker, false);
        assert.equal(state.sheet.value.showNoticeFields, true);
        state.onSheetNoticeTextInput({ detail: { value: 'Updated reminder text' } });
        await state.submitSheet();
        assert.deepEqual(repoState.resumeCalls, [
            {
                id: 'sa-paused',
                input: {
                    expected_edit_rev: 2,
                    updated_notice_text: 'Updated reminder text',
                },
            },
        ]);
        assert.equal(state.sheet.value, null);

        // trigger_time_passed requires a new campus time before resuming.
        const triggerPaused = makePageItem({
            id: 'sa-past',
            edit_rev: 1,
            action_type: 'post_group_notice',
            status: 'paused_stale',
            pause_reason: 'trigger_time_passed',
            run_at: null,
            run_at_local_label: null,
            action_payload: {
                type: 'post_group_notice',
                title: 'Past reminder',
                text: 'Body',
            },
        });
        repoState.items.push(clone(triggerPaused));
        await openScheduledPage(h);
        repoState.resumeCalls.length = 0;
        state.onResumeTap(triggerPaused);
        assert.ok(state.sheet.value);
        assert.equal(state.sheet.value.showTimePicker, true);
        assert.equal(state.sheet.value.requiresTrigger, true);
        state.onSheetDateChange({ detail: { value: '' } });
        await state.submitSheet();
        assert.equal(repoState.resumeCalls.length, 0, 'must not resume without a valid time');
        assert.match(state.sheetError.value, /valid campus date/i);
        await state.submitSheet();
        assert.equal(repoState.resumeCalls.length, 0);

        const futureMs = Date.now() + 3 * 86_400_000;
        const date = util.formatCampusDateValue(futureMs);
        const time = '10:00';
        state.onSheetDateChange({ detail: { value: date } });
        state.onSheetTimeChange({ detail: { value: time } });
        const expectedIso = util.campusDateTimeToIso(date, time);
        await state.submitSheet();
        assert.equal(repoState.resumeCalls.length, 1);
        assert.deepEqual(repoState.resumeCalls[0], {
            id: 'sa-past',
            input: {
                expected_edit_rev: 1,
                trigger: { type: 'at_time', run_at: expectedIso },
            },
        });
        assert.equal(state.sheet.value, null);

        // A future run_at inside 60 seconds also requires a new time.
        const almostDue = makePageItem({
            id: 'sa-almost-due',
            edit_rev: 1,
            status: 'paused_stale',
            pause_reason: 'activity_facts_changed',
            run_at: new Date(Date.now() + 30_000).toISOString(),
        });
        repoState.items.push(clone(almostDue));
        await openScheduledPage(h);
        repoState.resumeCalls.length = 0;
        state.onResumeTap(almostDue);
        assert.ok(state.sheet.value);
        assert.equal(state.sheet.value.showTimePicker, true);
    } finally {
        scope.stop();
    }
});

test('scheduled.vue Reschedule and Edit sheets send campus-time triggers, delays and notice edits', async () => {
    const pending = makePageItem({
        id: 'sa-pending',
        edit_rev: 3,
        status: 'pending',
        action_type: 'publish_activity',
    });
    const waitingNotice = makePageItem({
        id: 'sa-waiting',
        edit_rev: 1,
        status: 'waiting_parent',
        action_type: 'post_group_notice',
        trigger_type: 'after_schedule',
        run_at: null,
        run_at_local_label: null,
        delay_minutes: 0,
        action_payload: {
            type: 'post_group_notice',
            title: 'Notice title',
            text: 'Notice text',
        },
    });
    const { repo, state: repoState } = createScheduledFakeRepo([pending, waitingNotice]);
    const { h, state, scope } = setupScheduledPage(repo);
    try {
        await openScheduledPage(h);
        repoState.patchCalls.length = 0;
        toasts.length = 0;

        state.openEditSheet(pending);
        assert.ok(state.sheet.value);
        assert.equal(state.sheet.value.mode, 'reschedule');
        assert.equal(state.sheet.value.showTimePicker, true);
        assert.equal(state.sheet.value.showNoticeFields, false);
        assert.equal(state.sheet.value.showDelayField, false);
        const futureDate = util.formatCampusDateValue(Date.now() + 4 * 86_400_000);
        const futureTime = '09:30';
        state.onSheetDateChange({ detail: { value: futureDate } });
        state.onSheetTimeChange({ detail: { value: futureTime } });
        const expectedIso = util.campusDateTimeToIso(futureDate, futureTime);
        await state.submitSheet();
        assert.deepEqual(repoState.patchCalls, [
            {
                id: 'sa-pending',
                input: {
                    expected_edit_rev: 3,
                    trigger: { type: 'at_time', run_at: expectedIso },
                },
            },
        ]);
        assert.equal(toasts.at(-1).title, 'Action rescheduled');
        assert.equal(state.sheet.value, null);

        repoState.patchCalls.length = 0;
        state.openEditSheet(waitingNotice);
        assert.ok(state.sheet.value);
        assert.equal(state.sheet.value.mode, 'edit_waiting');
        assert.equal(state.sheet.value.showDelayField, true);
        assert.equal(state.sheet.value.showNoticeFields, true);
        assert.equal(state.sheet.value.showTimePicker, false);
        state.onSheetDelayInput({ detail: { value: '5' } });
        state.onSheetNoticeTitleInput({ detail: { value: 'Notice title' } });
        state.onSheetNoticeTextInput({ detail: { value: 'Notice text updated' } });
        await state.submitSheet();
        assert.deepEqual(repoState.patchCalls, [
            {
                id: 'sa-waiting',
                input: {
                    expected_edit_rev: 1,
                    delay_minutes: 5,
                    updated_notice_text: 'Notice text updated',
                },
            },
        ]);
        assert.equal('trigger' in repoState.patchCalls[0].input, false);
        assert.equal('updated_notice_title' in repoState.patchCalls[0].input, false);
        assert.equal(toasts.at(-1).title, 'Waiting step updated');

        // Invalid delay stays in the sheet with a clear message.
        repoState.patchCalls.length = 0;
        state.openEditSheet(waitingNotice);
        state.onSheetDelayInput({ detail: { value: '99999' } });
        await state.submitSheet();
        assert.equal(repoState.patchCalls.length, 0);
        assert.match(state.sheetError.value, /0 to 10080/);
    } finally {
        scope.stop();
    }
});

test('scheduled.vue handles 409 stale_scheduled_action by refreshing and showing the calm toast', async () => {
    const pending = makePageItem({ id: 'sa-pending', edit_rev: 3, status: 'pending' });
    const { repo, state: repoState } = createScheduledFakeRepo([pending]);
    const { h, state, scope } = setupScheduledPage(repo);
    const originalShowModal = globalThis.uni.showModal;
    try {
        await openScheduledPage(h);
        globalThis.uni.showModal = (options) => options.success?.({ confirm: true });
        toasts.length = 0;
        repoState.listCalls.length = 0;
        repoState.errors.runNow = apiError(
            409,
            'stale_scheduled_action',
            'This scheduled action changed elsewhere.',
        );
        state.confirmRunNow(pending);
        await flush(10);
        assert.ok(repoState.listCalls.length >= 1, 'conflict triggers list refresh');
        assert.equal(toasts.at(-1).title, 'Updated elsewhere — refreshed');
        assert.equal(state.errorMessage.value, '');

        // Sheet submit conflict also closes the sheet, refreshes and toasts calmly.
        toasts.length = 0;
        repoState.listCalls.length = 0;
        state.openEditSheet(pending);
        const futureDate = util.formatCampusDateValue(Date.now() + 5 * 86_400_000);
        state.onSheetDateChange({ detail: { value: futureDate } });
        state.onSheetTimeChange({ detail: { value: '10:00' } });
        repoState.errors.patch = apiError(
            409,
            'stale_scheduled_action',
            'This scheduled action changed elsewhere.',
        );
        await state.submitSheet();
        assert.equal(state.sheet.value, null);
        assert.ok(repoState.listCalls.length >= 1);
        assert.equal(toasts.at(-1).title, 'Updated elsewhere — refreshed');

        // Non-conflict save error keeps the sheet open with inline feedback.
        state.openEditSheet(pending);
        repoState.patchCalls.length = 0;
        repoState.errors.patch = apiError(422, 'validation_failed', 'Notice text is too long.');
        await state.submitSheet();
        assert.ok(state.sheet.value);
        assert.match(state.sheetError.value, /Notice text is too long/);
    } finally {
        globalThis.uni.showModal = originalShowModal;
        scope.stop();
    }
});

test('scheduled.vue pull-to-refresh reloads and stops the native refresh indicator', async () => {
    const { repo, state: repoState } = createScheduledFakeRepo([
        makePageItem({ id: 'sa-pending', status: 'pending' }),
    ]);
    const { h, scope } = setupScheduledPage(repo);
    try {
        await openScheduledPage(h);
        repoState.listCalls.length = 0;
        stopPullDownCalls.length = 0;
        await h.hooks.onPullDownRefresh[0]();
        assert.ok(repoState.listCalls.length >= 1);
        assert.ok(stopPullDownCalls.length >= 1);
    } finally {
        scope.stop();
    }
});

test('scheduled action helpers use fixed UTC+8 math, exact pause copy and resume trigger rules', () => {
    const util = harness().load('modules/chat/utils/scheduled-actions.ts');
    assert.equal(
        util.campusDateTimeToIso('2026-12-28', '10:00'),
        '2026-12-28T02:00:00.000Z',
    );
    assert.equal(
        util.formatShanghaiScheduleLabel('2026-12-28T02:00:00.000Z'),
        'Mon 28 Dec, 10:00',
    );
    assert.equal(util.formatCampusDateValue('2026-12-28T02:00:00.000Z'), '2026-12-28');
    assert.equal(util.formatCampusTimeValue('2026-12-28T02:00:00.000Z'), '10:00');
    assert.equal(util.campusDateTimeToIso('2026-02-31', '10:00'), null);
    assert.equal(util.relativeTriggerRuleLabel(-1440, 'session_start', 'Session 1'), '24h before Session 1 starts');
    assert.equal(util.relativeTriggerRuleLabel(-1440, 'activity_start', 'Code Sprint 2026'), '24h before Code Sprint 2026 starts');
    assert.equal(util.relativeTriggerRuleLabel(30, 'registration_close'), '30 min after registration closes');
    assert.equal(util.pauseReasonCopy('activity_changed'), 'Activity draft was edited after scheduling.');
    assert.equal(
        util.pauseReasonCopy('activity_facts_changed'),
        'Activity venue or schedule changed — review notice text before sending.',
    );
    assert.equal(
        util.pauseReasonCopy('anchor_session_deleted'),
        'The linked session was deleted — pick a new time.',
    );
    assert.equal(
        util.pauseReasonCopy('trigger_time_passed'),
        "The event moved and this reminder's time has already passed.",
    );
    assert.deepEqual(util.scheduledStatusMeta('waiting_parent'), {
        label: 'Waiting for previous step',
        tone: 'slate',
    });
    assert.equal(util.scheduledStatusMeta('running').label, 'Running…');
    assert.equal(util.scheduledStatusMeta('paused_stale').label, 'Paused · Review needed');
    assert.equal(util.scheduledStatusMeta('succeeded').label, 'Completed');

    const nowMs = Date.parse('2026-12-26T10:00:00+08:00');
    assert.equal(
        util.requiresResumeTrigger(
            { pause_reason: 'activity_facts_changed', run_at: '2026-12-27T06:00:00Z' },
            nowMs,
        ),
        false,
    );
    assert.equal(
        util.requiresResumeTrigger(
            { pause_reason: 'trigger_time_passed', run_at: '2026-12-27T06:00:00Z' },
            nowMs,
        ),
        true,
    );
    assert.equal(
        util.requiresResumeTrigger(
            { pause_reason: 'anchor_session_deleted', run_at: null },
            nowMs,
        ),
        true,
    );
    assert.equal(
        util.requiresResumeTrigger(
            { pause_reason: 'activity_changed', run_at: '2026-12-26T02:00:30Z' },
            nowMs,
        ),
        true,
    );
    assert.equal(util.isValidScheduledRunAt('2026-12-26T02:01:00Z', nowMs), true);
    assert.equal(util.isValidScheduledRunAt('2026-12-26T02:00:59Z', nowMs), false);
    assert.equal(util.scheduledActionTypeLabel('post_group_notice'), 'Group notice');
    assert.equal(util.readUiError(apiError(409, 'stale_scheduled_action', 'Stale')).code, 'stale_scheduled_action');
});

test('room.vue and inbox expose Scheduled navigation entry and starter chip deep links', async () => {
    const roomHarness = harness();
    const roomSourceFiles = {
        '../data/chat.repository': {
            getChatRepository: () => roomRepo,
        },
        '../data/chat.session': {
            useChatSession: () => ({
                viewer: { value: { id: 'u-lin', name: 'Lin Wei' } },
                role: { value: 'president' },
            }),
        },
        '../data/chat.config': {
            CHAT_DATA_SOURCE: 'mock',
            CHAT_HINTS_DISMISSED_KEY: 'chat-hints',
        },
    };
    const room = {
        source: 'mock',
        getViewer: () => ({ id: 'u-lin', name: 'Lin Wei' }),
        async getRoom() {
            return {
                conversation: {
                    id: PA_ID,
                    kind: 'direct',
                    title: 'Personal Assistant',
                    subtitle: 'Create, edit & manage activities',
                    lastMessage: 'No messages yet',
                    lastMessageAt: null,
                    lastMessageSenderId: null,
                    unreadCount: 0,
                    assistantMode: 'off',
                    assistantPaused: false,
                    isLeader: true,
                    isAdmin: false,
                    memberCount: 2,
                    activityTitles: [],
                    peerId: 'pa-u-lin',
                    openQuestionCount: 0,
                    isPersonalAssistant: true,
                },
                group: null,
                messages: [],
                activities: [],
                knowledge: [],
                viewerStatuses: [],
                viewer: { id: 'u-lin', name: 'Lin Wei' },
            };
        },
        async loadOlderMessages() {
            return [];
        },
        async enterRoom() {},
        async exitRoom() {},
        async markRead() {},
        subscribe() {
            return () => {};
        },
        async listLeaderNotifications() {
            return [];
        },
        async refreshRoomAssistant() {
            return {
                assistantMode: 'off',
                assistantPaused: false,
                pausedUntil: null,
                knowledge: [],
                assistantUnavailable: false,
            };
        },
        async listLedGroups() {
            return [];
        },
        async openPersonalAssistantDm() {
            return {
                eligible: true,
                conversationId: PA_ID,
                agentSub: 'pa-u-lin',
                assistantName: 'Campusly Assistant',
                defaultTimezone: 'Asia/Shanghai',
                organizations: [
                    {
                        orgId: 12,
                        name: 'CESS',
                        role: 'PRESIDENT',
                        isActing: false,
                        displayTitle: null,
                        powers: [
                            'activity.create',
                            'activity.publish',
                            'activity.read_internal',
                            'group_notice.send',
                            'personal_assistant.use',
                        ],
                    },
                ],
            };
        },
        async getProposal() {
            return null;
        },
        async decideProposal() {
            return {};
        },
        async sendMessage(input) {
            sends.push(input);
            return {
                id: 'sent-1',
                conversationId: input.conversationId,
                senderId: 'u-lin',
                senderName: 'Lin Wei',
                senderKind: 'human',
                text: input.text,
                createdAt: new Date().toISOString(),
                mentions: [],
            };
        },
        async getActivity() {
            return null;
        },
        async draftReply() {
            return {};
        },
    };
    const sends = [];
    let roomRepo = room;
    const h = harness(roomSourceFiles);
    const scope = Vue.effectScope();
    const state = scope.run(() => h.setup('modules/chat/pages/room.vue'));
    try {
        navigateReset();
        h.hooks.onLoad[0]({ conversationId: PA_ID });
        await flush(10);
        state.openScheduled('sa-paused-reminder');
        assert.equal(
            navigations.at(-1).url,
            '/modules/chat/pages/scheduled?highlight=sa-paused-reminder',
        );
        assert.ok(
            state.personalStarterChips.value.includes('Schedule a group notice'),
        );
        assert.ok(
            state.personalStarterChips.value.includes('Show my scheduled actions'),
        );
        assert.ok(state.personalStarterChips.value.length <= 4);

        navigateReset();
        sends.length = 0;
        state.useStarterPrompt('Show my scheduled actions');
        assert.equal(navigations.at(-1).url, '/modules/chat/pages/scheduled');
        assert.equal(sends.length, 0);

        state.useStarterPrompt('Schedule a group notice');
        await flush();
        assert.equal(sends.slice(-1)[0].text, 'Schedule a group notice');
    } finally {
        scope.stop();
        void roomSourceFiles;
    }

    // Inbox pinned card openScheduled navigation.
    const inboxHarness = harness({
        '../data/chat.repository': {
            getChatRepository: () => ({
                source: 'mock',
                getViewer: () => ({ id: 'u-lin', name: 'Lin Wei' }),
                async listConversations() {
                    return [];
                },
                async listLeaderNotifications() {
                    return [];
                },
                async openPersonalAssistantDm() {
                    return {
                        eligible: true,
                        conversationId: PA_ID,
                        agentSub: 'pa-u-lin',
                        assistantName: 'Campusly Assistant',
                        defaultTimezone: 'Asia/Shanghai',
                        organizations: [],
                    };
                },
                subscribe() {
                    return () => {};
                },
            }),
        },
        '../data/chat.session': {
            useChatSession: () => ({
                role: Vue.ref('president'),
                meta: Vue.ref({ label: 'President' }),
                viewer: Vue.ref({ id: 'u-lin', name: 'Lin Wei' }),
            }),
        },
        '../data/chat.config': {
            CHAT_DATA_SOURCE: 'mock',
            CHAT_HINTS_DISMISSED_KEY: 'chat-hints',
        },
    });
    const inboxScope = Vue.effectScope();
    const inboxState = inboxScope.run(() => inboxHarness.setup('modules/chat/pages/inbox.vue'));
    try {
        navigateReset();
        inboxState.openScheduled();
        assert.equal(navigations.at(-1).url, '/modules/chat/pages/scheduled');
    } finally {
        inboxScope.stop();
    }
});

function navigateReset() {
    navigations.length = 0;
}
