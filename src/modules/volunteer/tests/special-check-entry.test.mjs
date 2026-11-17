import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref } from 'vue';
import { ApiError, pageHarness, flush } from './special-check-harness.mjs';

const homePath = 'src/modules/student/pages/home.vue';

const readyWindow = () => ({
    status: 'ready', sessionId: 12, studentId: 456,
    activityTitle: 'Tree planting', orgName: 'Green Club', sessionNumber: 1,
    window: {
        id: 41,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(Date.now() + 600000).toISOString(),
    },
    message: null,
});

function homeFixture({ window: volunteerWindow = readyWindow(), resolved = 789, fail = false, startFail = false, startCode = '' } = {}) {
    const navigation = [], toasts = [], resolvedFor = [], starts = [];
    const h = pageHarness(homePath, {
        '@/app/store/auth.store': { useAuthStore: () => ({ user: ref(null), logout() {} }) },
        '@/modules/writing/utils/memory': {
            isWritingStateCurrent: () => true,
            registerWritingStateReset: () => () => {},
            writingStateGeneration: () => 1,
        },
        '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
        '@/app/core/services/pending-verification.service': { startPendingVerification: () => ({}) },
        '@/app/data/api/writing': { getWritingConfig: async () => ({ enabled: false }) },
        '@/app/data/api/auth.api': {
            meRequest: async () => ({ email: 'volunteer@example.com', name: 'Volunteer', email_verified: true }),
            updateProfileNameRequest: async () => ({}),
            updateProfileRequest: async () => ({}),
        },
        '@/app/data/repositories/competition-profiles.repository': {
            fetchStudentCompetitionProfiles: async () => [],
            linkCompetitionProfile: async () => ({}),
        },
        '@/app/data/api/volunteer.api': {
            getMyVolunteerWindow: async () => volunteerWindow,
            resolveVolunteerActivityId: async sessionId => {
                resolvedFor.push(sessionId);
                if (fail) throw new Error('Context offline');
                return resolved;
            },
            startVolunteerShift: async sessionId => {
                starts.push(sessionId);
                if (startCode) throw new ApiError('Already on shift', 400, { error_code: startCode });
                if (startFail) throw new ApiError('You are not assigned as a volunteer for this session.', 403, {});
                return { secretKey: 'memory-only' };
            },
        },
        uni: {
            navigateTo: options => navigation.push(options.url),
            showToast: options => toasts.push(options.title),
        },
    });
    return { ...h, navigation, toasts, resolvedFor, starts };
}

test('the Special Check entry lives on Home, not on the shift QR page', () => {
    const home = readFileSync(new URL('../../student/pages/home.vue', import.meta.url), 'utf8');
    assert.match(home, /@click="openSpecialCheck"/);
    assert.match(home, /Special Check/);
    const shift = readFileSync(new URL('../pages/volunteer-shift.vue', import.meta.url), 'utf8');
    assert.doesNotMatch(shift, /Special Check|VOLUNTEER_SPECIAL_CHECK_SCAN/);
});

test('Home Special Check resolves the activity, starts the shift, then opens the scanner', async () => {
    const h = homeFixture();
    await h.fire('mount');
    await flush();
    await h.state.openSpecialCheck();
    assert.deepEqual(h.resolvedFor, [12]);
    assert.deepEqual(h.starts, [12], 'special check auto-starts the shift for the session');
    assert.match(h.navigation.at(-1) ?? '', /special-check-scan\?activityId=789$/);
    assert.doesNotMatch(h.navigation.at(-1), /activityId=12$/);
    await h.state.openSpecialCheck();
    assert.deepEqual(h.resolvedFor, [12], 'resolved activity is cached per session');
});

test('Home Special Check tolerates an already-started shift', async () => {
    const h = homeFixture({ startCode: 'ALREADY_ON_SHIFT' });
    await h.fire('mount');
    await flush();
    await h.state.openSpecialCheck();
    assert.match(h.navigation.at(-1) ?? '', /special-check-scan\?activityId=789$/);
});

test('Home Special Check stays put when the shift cannot be started', async () => {
    const h = homeFixture({ startFail: true });
    await h.fire('mount');
    await flush();
    await h.state.openSpecialCheck();
    assert.equal(h.navigation.length, 0);
    assert.equal(h.toasts.at(-1), 'You are not assigned as a volunteer for this session.');
});

test('Home hides Special Check when the volunteer has no active window', async () => {
    const h = homeFixture({ window: { ...readyWindow(), status: 'none', sessionId: null } });
    await h.fire('mount');
    await flush();
    assert.equal(h.state.showVolunteerCard.value, false);
    await h.state.openSpecialCheck();
    assert.equal(h.navigation.length, 0);
});

test('Home Special Check reports an unresolved activity and stays put', async () => {
    const h = homeFixture({ resolved: null });
    await h.fire('mount');
    await flush();
    await h.state.openSpecialCheck();
    assert.equal(h.navigation.length, 0);
    assert.equal(h.toasts.at(-1), 'Special Check is unavailable for this activity');
});

test('Home Special Check reports a resolver failure and stays put', async () => {
    const h = homeFixture({ fail: true });
    await h.fire('mount');
    await flush();
    await h.state.openSpecialCheck();
    assert.equal(h.navigation.length, 0);
    assert.equal(h.toasts.at(-1), 'Could not open Special Check');
});

test('I1 known president activity-detail caller carries activityId into shift navigation', async () => {
    const navigation = [];
    const h = pageHarness('src/modules/president/pages/president-activity-detail.vue', {
        '../components/president-volunteer-manager.vue': {},
        '../composables/use-president-org': { usePresidentOrg: () => ({ org: ref(null), load: async () => null }) },
        uni: { navigateTo: ({ url }) => navigation.push(url) },
    });
    h.state.activity.value = { id: 789 };
    h.state.showQr({ id: 12 });
    assert.match(navigation[0], /sessionId=12&activityId=789$/);
});

test('I1 president list caller and copied shift link carry the known owning activity', () => {
    const navigation = [], copies = [];
    const h = pageHarness('src/modules/president/pages/president-activity-list.vue', {
        '../components/president-volunteer-manager.vue': {},
        '../composables/use-president-org': { usePresidentOrg: () => ({ org: ref(null), load: async () => null }) },
        uni: { navigateTo: ({ url }) => navigation.push(url), setClipboardData: ({ data }) => copies.push(data) },
    });
    h.state.activities.value = [{ id: 789, status: 'PUBLISHED' }];
    h.state.priorityDetail.value = { id: 789, sessions: [{ id: 12, status: 'SCHEDULED' }] };
    h.state.showShiftQr();
    h.state.copyVolunteerShiftLink();
    assert.match(navigation[0], /sessionId=12&activityId=789$/);
    assert.match(copies[0], /sessionId=12&activityId=789$/);
});

test('I1 president session-detail caller carries its known activity into shift navigation', async () => {
    const navigation = [];
    const h = pageHarness('src/modules/president/pages/president-session-detail.vue', {
        '../composables/use-president-org': {
            usePresidentOrg: () => ({ load: async () => null }), bounceOutOfPresidentArea() {},
        },
        uni: { navigateTo: ({ url }) => navigation.push(url) },
    });
    await h.fire('onLoad', { sessionId: '12', activityId: '789' });
    h.state.goShift();
    assert.match(navigation[0], /sessionId=12&activityId=789$/);
    await h.fire('onUnload');
});
